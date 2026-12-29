import { ownerHeaders } from './ownerAuth.ts';
export type VoiceStatus = 'idle' | 'listening' | 'executing' | 'speaking' | 'unsupported';
export type VoiceLang = 'bn-BD' | 'en-US';

export interface VoiceAgentCallbacks {
  onStatusChange: (status: VoiceStatus) => void;
  onLangChange?: (lang: VoiceLang) => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
}

/** Detects whether text contains Bengali Unicode characters. */
export function isBanglaText(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function normalizeForDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Detects whether a recognized mic phrase is actually echo of ALO AI's own TTS reply. */
function looksLikeSelfEcho(heard: string, recentSpoken: string[]): boolean {
  const h = normalizeForDedup(heard);
  if (!h || h.length < 4) return false;
  const hWords = h.split(' ').filter((w) => w.length >= 2);

  for (const spoken of recentSpoken) {
    const s = normalizeForDedup(spoken);
    if (!s) continue;
    if (s.includes(h) && h.length >= 5) return true;
    if (hWords.length >= 2) {
      const sSet = new Set(s.split(' '));
      let overlap = 0;
      for (const w of hWords) {
        if (sSet.has(w)) overlap++;
      }
      if (overlap / hWords.length >= 0.6) return true;
    }
  }
  return false;
}

/** Detects duplicate or progressive overlapping final transcripts (common in Chrome bn-BD continuous mode). */
function isDuplicateOrProgressiveFinal(currentNorm: string, lastNorm: string, elapsedMs: number): boolean {
  if (!currentNorm || !lastNorm || elapsedMs > 6000) return false;
  if (currentNorm === lastNorm) return true;
  if (elapsedMs < 3500 && (currentNorm.startsWith(lastNorm) || lastNorm.startsWith(currentNorm))) {
    return true;
  }
  return false;
}

/**
 * Echo-safe, deduplicated bilingual (Bangla + English) Web Speech API agent.
 * Fixes the classic continuous-mode repeat/echo loop via:
 *  - Hard recognition.abort() before TTS speaks (kills async mic tail immediately)
 *  - 1100ms post-TTS acoustic cooldown window before listening resumes
 *  - Strict resultIndex + normalized text deduplication
 *  - Self-echo overlap detector discarding transcripts matching the last spoken reply
 */
export class VoiceAgent {
  private recognition: SpeechRecognition | null = null;
  private status: VoiceStatus = 'idle';
  private lang: VoiceLang = 'bn-BD';
  private listeningDesired = false;
  private speakEnabled = true;
  private supported = false;
  private isSpeaking = false;
  private isExecuting = false;
  private suppressUntil = 0;
  private restartTimer: number | null = null;
  private networkRetries = 0;
  private pausedByVisibility = false;
  private recentSpokenTexts: string[] = [];
  private lastFinalNorm = '';
  private lastFinalAt = 0;
  private processedResults = new Set<string>();
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private activeAudio: HTMLAudioElement | null = null;
  private readonly callbacks: VoiceAgentCallbacks;

  private readonly handleVoicesChanged = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.cachedVoices = window.speechSynthesis.getVoices();
    }
  };

  private readonly handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      if (this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
        this.pausedByVisibility = true;
        this.abortRecognitionSilently();
      }
    } else if (this.pausedByVisibility) {
      this.pausedByVisibility = false;
      if (this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
        this.scheduleRestart(450);
      }
    }
  };

  constructor(callbacks: VoiceAgentCallbacks, initialLang: VoiceLang = 'bn-BD') {
    this.callbacks = callbacks;
    this.lang = initialLang;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.cachedVoices = window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', this.handleVoicesChanged);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognition;
      webkitSpeechRecognition?: new () => SpeechRecognition;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (RecCtor) {
      this.supported = true;
      const rec = new RecCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = this.lang;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        this.processedResults.clear();
        this.networkRetries = 0;
        if (!this.isSpeaking && !this.isExecuting) {
          this.setStatus('listening');
        }
      };

      rec.onresult = (event: SpeechRecognitionEvent) => {
        this.networkRetries = 0;
        // Hard echo guard: ignore anything picked up while speaking, working, or during cooldown
        if (this.isSpeaking || this.isExecuting || Date.now() < this.suppressUntil) {
          return;
        }

        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunk = res[0]?.transcript ?? '';
          if (res.isFinal) {
            const key = `${i}:${normalizeForDedup(chunk)}`;
            if (!this.processedResults.has(key)) {
              this.processedResults.add(key);
              finalText += `${chunk} `;
            }
          } else {
            interim += chunk;
          }
        }

        const cleanInterim = interim.trim();
        if (cleanInterim && !looksLikeSelfEcho(cleanInterim, this.recentSpokenTexts)) {
          this.callbacks.onTranscript(cleanInterim, false);
        }

        const cleanFinal = finalText.trim();
        if (!cleanFinal) return;

        // Drop speaker echo matching any of Zara's last 5 spoken replies
        if (looksLikeSelfEcho(cleanFinal, this.recentSpokenTexts)) {
          return;
        }

        // Drop duplicate or progressive overlapping recognition fires (Chrome bn-BD quirk)
        const norm = normalizeForDedup(cleanFinal);
        const now = Date.now();
        if (!norm || isDuplicateOrProgressiveFinal(norm, this.lastFinalNorm, now - this.lastFinalAt)) {
          return;
        }
        this.lastFinalNorm = norm;
        this.lastFinalAt = now;

        this.callbacks.onTranscript(cleanFinal, true);
      };

      rec.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          if (this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
            this.scheduleRestart(Math.max(450, this.suppressUntil - Date.now()));
          } else if (!this.listeningDesired && !this.isSpeaking) {
            this.setStatus('idle');
          }
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          this.listeningDesired = false;
          this.setStatus('idle');
          this.callbacks.onError(
            this.lang === 'bn-BD'
              ? 'মাইক্রোফোনের অনুমতি দিন, অথবা নিচে লিখে পাঠান।'
              : 'Allow microphone permission to talk hands-free, or type below.',
          );
          return;
        }
        if (event.error === 'network') {
          if (this.listeningDesired && !this.isSpeaking && !this.isExecuting && !this.pausedByVisibility) {
            const backoffMs = Math.min(10_000, 1200 * Math.pow(2, this.networkRetries));
            this.networkRetries = Math.min(4, this.networkRetries + 1);
            this.scheduleRestart(backoffMs);
          }
          return;
        }
        this.callbacks.onError(`Voice error: ${event.error}`);
      };

      rec.onend = () => {
        if (this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
          this.scheduleRestart(Math.max(450, this.suppressUntil - Date.now()));
        } else if (!this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
          this.setStatus('idle');
        }
      };

      this.recognition = rec;
    } else {
      this.supported = false;
      this.status = 'unsupported';
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private abortRecognitionSilently(): void {
    this.clearRestartTimer();
    try {
      this.recognition?.abort();
    } catch {
      /* ignore */
    }
  }

  private scheduleRestart(delayMs: number): void {
    this.clearRestartTimer();
    const wait = Math.max(250, delayMs);
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      if (!this.listeningDesired || !this.recognition || this.isSpeaking || this.isExecuting) return;
      try {
        this.processedResults.clear();
        this.recognition.lang = this.lang;
        this.recognition.start();
      } catch {
        // Already running or transitioning
      }
    }, wait);
  }

  public getLang(): VoiceLang {
    return this.lang;
  }

  public setLang(next: VoiceLang): void {
    if (this.lang === next) return;
    this.lang = next;
    this.callbacks.onLangChange?.(next);
    if (this.recognition && this.listeningDesired && !this.isSpeaking && !this.isExecuting) {
      this.abortRecognitionSilently();
      this.scheduleRestart(350);
    }
  }

  public toggleLang(): VoiceLang {
    const next: VoiceLang = this.lang === 'bn-BD' ? 'en-US' : 'bn-BD';
    this.setLang(next);
    return next;
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public isListening(): boolean {
    return this.listeningDesired;
  }

  public isSpeakEnabled(): boolean {
    return this.speakEnabled;
  }

  public setSpeakEnabled(enabled: boolean): void {
    this.speakEnabled = enabled;
    if (!enabled) {
      this.stopActiveAudio();
      this.isSpeaking = false;
      if (this.listeningDesired) {
        this.setStatus('listening');
        this.scheduleRestart(350);
      } else if (this.status !== 'unsupported') {
        this.setStatus('idle');
      }
    }
  }

  /** Returns the matched Web Speech API female voice details for Bangla or English. */
  public getSelectedVoiceInfo(wantBangla = this.lang === 'bn-BD'): {
    name: string;
    lang: string;
    supported: boolean;
  } {
    const voice = this.pickVoice(wantBangla);
    if (voice) {
      return { name: voice.name, lang: voice.lang, supported: true };
    }
    return {
      name: wantBangla ? 'Server TTS (Kore bn-BD) / Default' : 'Server TTS (Kore en-US) / Default',
      lang: wantBangla ? 'bn-BD' : 'en-US',
      supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
    };
  }

  public getStatus(): VoiceStatus {
    return this.status;
  }

  public setStatus(next: VoiceStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.isExecuting = next === 'executing';
    if (next === 'executing') {
      // Pause mic while AI backend thinks so background noise cannot queue duplicate calls
      this.abortRecognitionSilently();
    }
    this.callbacks.onStatusChange(next);
  }

  /** Resumes hands-free listening cleanly after a non-spoken command completes. */
  public resumeListeningAfterTask(): void {
    this.isExecuting = false;
    if (this.listeningDesired && !this.isSpeaking) {
      this.suppressUntil = Date.now() + 450;
      this.setStatus('listening');
      this.scheduleRestart(500);
    } else if (!this.isSpeaking) {
      this.setStatus('idle');
    }
  }

  public startListening(): boolean {
    if (!this.supported || !this.recognition) {
      this.callbacks.onError(
        this.lang === 'bn-BD'
          ? 'এই ব্রাউজারে লাইভ ভয়েস নেই — Chrome/Edge ব্যবহার করুন বা নিচে লিখুন।'
          : 'Live Web Speech API is unavailable here — use Chrome/Edge or type below.',
      );
      return false;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isSpeaking = false;
    this.isExecuting = false;
    this.suppressUntil = 0;
    this.listeningDesired = true;
    this.processedResults.clear();
    try {
      this.recognition.lang = this.lang;
      this.recognition.start();
      this.setStatus('listening');
      return true;
    } catch {
      this.setStatus('listening');
      return true;
    }
  }

  public stopListening(): void {
    this.listeningDesired = false;
    this.isExecuting = false;
    this.abortRecognitionSilently();
    if (!this.isSpeaking && this.status !== 'unsupported') {
      this.setStatus('idle');
    }
  }

  public toggleListening(): boolean {
    if (this.listeningDesired) {
      this.stopListening();
      return false;
    }
    return this.startListening();
  }

  /**
   * Initializes hands-free continuous listening AND immediately delivers a verbal confirmation.
   * Because speak() aborts recognition during playback and resumes after the 1100ms cooldown,
   * Zara greets the user aloud with zero self-echo loop.
   */
  public announceAndListen(confirmationText: string): boolean {
    if (!this.supported || !this.recognition) {
      this.speak(confirmationText);
      return false;
    }
    this.listeningDesired = true;
    this.isExecuting = false;
    this.processedResults.clear();
    if (this.speakEnabled) {
      this.speak(confirmationText);
      return true;
    }
    return this.startListening();
  }

  private stopActiveAudio(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        /* ignore */
      }
      this.activeAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  private pickVoice(wantBangla: boolean): SpeechSynthesisVoice | null {
    const voices = this.cachedVoices.length
      ? this.cachedVoices
      : typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis.getVoices()
        : [];
    if (voices.length === 0) return null;

    const isMaleHint = (name: string) =>
      /\b(bashkar|pradeep|male|man|rishi|david|mark|alex|daniel|fred|tom)\b/i.test(name);
    const isFemaleHint = (name: string) =>
      /\b(nabanita|tanisha|kalpana|aditi|heera|female|woman|zira|aria|samantha|victoria|karen|sara|zara|google বাংলা)\b/i.test(name);

    if (wantBangla) {
      const bnBd = voices.filter((v) => v.lang.toLowerCase().startsWith('bn-bd'));
      const bnAny = voices.filter((v) => v.lang.toLowerCase().startsWith('bn'));
      return (
        bnBd.find((v) => isFemaleHint(v.name) && !isMaleHint(v.name)) ||
        bnBd.find((v) => !isMaleHint(v.name)) ||
        bnAny.find((v) => isFemaleHint(v.name) && !isMaleHint(v.name)) ||
        bnAny.find((v) => !isMaleHint(v.name)) ||
        bnBd[0] ||
        bnAny[0] ||
        null
      );
    }
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('en-in') && isFemaleHint(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-us') && isFemaleHint(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en') && !isMaleHint(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }

  private speakBrowserFallback(spoken: string, wantBangla: boolean, finishSpeaking: () => void): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      finishSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = wantBangla ? 'bn-BD' : 'en-US';
    const matchedVoice = this.pickVoice(wantBangla);
    if (matchedVoice) utter.voice = matchedVoice;
    utter.rate = wantBangla ? 0.98 : 1.02;
    utter.pitch = 1.08;
    let done = false;
    let safetyTimer: number | null = null;
    const finishOnce = () => {
      if (done) return;
      done = true;
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      finishSpeaking();
    };
    safetyTimer = window.setTimeout(finishOnce, 12000);
    utter.onstart = () => {
      this.isSpeaking = true;
      this.setStatus('speaking');
    };
    utter.onend = finishOnce;
    utter.onerror = finishOnce;
    window.speechSynthesis.speak(utter);
  }

  /**
   * Speaks as Zara (warm South Asian Bangladeshi female voice) using server-side
   * gemini-3.8-flash-lite-tts (Kore) first, with graceful fallback to browser bn-BD female TTS.
   * Hard-aborts mic input + enforces 1100ms post-speech cooldown to prevent self-echo loops.
   */
  public speak(text: string): void {
    this.isExecuting = false;
    const clean = text.replace(/[*`#]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) {
      this.resumeListeningAfterTask();
      return;
    }

    if (!this.speakEnabled) {
      this.resumeListeningAfterTask();
      return;
    }

    const wantBangla = isBanglaText(clean);
    const spoken = clean.slice(0, 240);
    this.recentSpokenTexts = [spoken, ...this.recentSpokenTexts].slice(0, 5);
    this.isSpeaking = true;
    this.abortRecognitionSilently();
    this.stopActiveAudio();
    this.setStatus('speaking');

    const finishSpeaking = () => {
      this.activeAudio = null;
      this.isSpeaking = false;
      this.suppressUntil = Date.now() + 1400;
      if (this.listeningDesired) {
        this.setStatus('listening');
        this.scheduleRestart(1450);
      } else {
        this.setStatus('idle');
      }
    };

    // Try real South Asian female voice from /api/tts (timeout promptly to Web Speech API fallback)
    const controller = new AbortController();
    const abortTimer = window.setTimeout(() => controller.abort(), 4500);
    const ttsHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    const authToken = getBrahmaToken();
    if (authToken) ttsHeaders.Authorization = `Bearer ${authToken}`;
    fetch('/api/tts', {
      method: 'POST',
      headers: ownerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        text: spoken,
        lang: wantBangla ? 'bn-BD' : 'en-US',
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        window.clearTimeout(abortTimer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (!data.audioBase64) throw new Error('Missing audio data');
        if (!this.speakEnabled) {
          finishSpeaking();
          return;
        }
        const mime = data.mimeType || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
        this.activeAudio = audio;
        audio.onended = finishSpeaking;
        audio.onerror = () => this.speakBrowserFallback(spoken, wantBangla, finishSpeaking);
        await audio.play();
      })
      .catch(() => {
        window.clearTimeout(abortTimer);
        if (!this.speakEnabled) {
          finishSpeaking();
          return;
        }
        this.speakBrowserFallback(spoken, wantBangla, finishSpeaking);
      });
  }

  public dispose(): void {
    this.listeningDesired = false;
    this.isSpeaking = false;
    this.isExecuting = false;
    this.abortRecognitionSilently();
    this.stopActiveAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.removeEventListener?.('voiceschanged', this.handleVoicesChanged);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.recognition = null;
  }
}
