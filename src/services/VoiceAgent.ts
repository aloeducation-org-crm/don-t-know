export type VoiceStatus = 'idle' | 'listening' | 'executing' | 'speaking' | 'unsupported';

export interface VoiceAgentCallbacks {
  onStatusChange: (status: VoiceStatus) => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
}

/**
 * Real-time conversational Web Speech API wrapper (SpeechRecognition + speechSynthesis).
 * Works live in Chrome/Edge/Android XR with zero external API keys and degrades gracefully
 * on unsupported browsers so typed command parity always remains available.
 */
export class VoiceAgent {
  private recognition: SpeechRecognition | null = null;
  private status: VoiceStatus = 'idle';
  private listeningDesired = false;
  private speakEnabled = true;
  private supported = false;
  private readonly callbacks: VoiceAgentCallbacks;

  constructor(callbacks: VoiceAgentCallbacks) {
    this.callbacks = callbacks;

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognition;
      webkitSpeechRecognition?: new () => SpeechRecognition;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (RecCtor) {
      this.supported = true;
      const rec = new RecCtor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        this.setStatus('listening');
      };

      rec.onresult = (event: SpeechRecognitionEvent) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunk = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += chunk;
          } else {
            interim += chunk;
          }
        }
        if (interim.trim()) {
          this.callbacks.onTranscript(interim.trim(), false);
        }
        if (finalText.trim()) {
          this.callbacks.onTranscript(finalText.trim(), true);
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          this.setStatus('idle');
          return;
        }
        this.listeningDesired = false;
        this.setStatus('idle');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          this.callbacks.onError('Microphone access denied — allow mic permission or type commands below.');
        } else {
          this.callbacks.onError(`Voice input error: ${event.error}`);
        }
      };

      rec.onend = () => {
        if (this.listeningDesired && this.status !== 'speaking') {
          // Restart briefly for natural hands-free conversational flow
          window.setTimeout(() => {
            if (this.listeningDesired && this.recognition) {
              try {
                this.recognition.start();
              } catch {
                this.listeningDesired = false;
                this.setStatus('idle');
              }
            }
          }, 220);
        } else if (this.status === 'listening') {
          this.setStatus('idle');
        }
      };

      this.recognition = rec;
    } else {
      this.supported = false;
      this.status = 'unsupported';
    }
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
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public getStatus(): VoiceStatus {
    return this.status;
  }

  public setStatus(next: VoiceStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatusChange(next);
  }

  public startListening(): boolean {
    if (!this.supported || !this.recognition) {
      this.callbacks.onError(
        'Live Web Speech API is unavailable in this browser — type any command in the chat bar instead.',
      );
      return false;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.listeningDesired = true;
    try {
      this.recognition.start();
      this.setStatus('listening');
      return true;
    } catch {
      // Recognition may already be starting/running
      this.setStatus('listening');
      return true;
    }
  }

  public stopListening(): void {
    this.listeningDesired = false;
    try {
      this.recognition?.stop();
    } catch {
      /* ignore stop errors */
    }
    if (this.status === 'listening') {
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

  /** Speaks a concise reply aloud via Web Speech Synthesis without echoing into the mic. */
  public speak(text: string): void {
    if (!this.speakEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const clean = text.replace(/[*`#]/g, '').trim();
    if (!clean) return;

    const wasListening = this.listeningDesired;
    if (wasListening) {
      try {
        this.recognition?.stop();
      } catch {
        /* ignore */
      }
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 260));
    utter.rate = 1.06;
    utter.pitch = 1.0;

    utter.onstart = () => {
      this.setStatus('speaking');
    };
    utter.onend = () => {
      if (wasListening && this.listeningDesired && this.recognition) {
        try {
          this.recognition.start();
          this.setStatus('listening');
          return;
        } catch {
          /* fall through */
        }
      }
      this.setStatus('idle');
    };
    utter.onerror = () => {
      this.setStatus('idle');
    };

    window.speechSynthesis.speak(utter);
  }

  public dispose(): void {
    this.listeningDesired = false;
    try {
      this.recognition?.abort();
    } catch {
      /* ignore */
    }
    this.recognition = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}
