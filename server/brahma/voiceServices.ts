/**
 * ALO BRAHMA — Local voice service proxies (Stage 2).
 * Adapters call owner-configured faster-whisper / Piper HTTP services
 * (JSON contracts documented here). Unconfigured → honest 503-style
 * result with the exact env needed. Browser speech remains the fallback.
 */
const TIMEOUT = 60000;

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error?: string }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
    const text = await r.text();
    let data: Record<string, unknown> | null = null;
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* keep null */ }
    return { ok: r.ok, status: r.status, data, error: r.ok ? undefined : `HTTP ${r.status}: ${text.slice(0, 240)}` };
  } catch (e) { return { ok: false, status: 0, data: null, error: e instanceof Error ? e.message : String(e) }; }
}

/** Contract: POST {FASTER_WHISPER_URL}/transcribe {audio_base64, mime_type, language} -> {text, language?} */
export async function transcribeAudio(audioBase64: string, mimeType: string, language?: string): Promise<{ ok: boolean; text?: string; error?: string; detail: string }> {
  const base = (process.env.FASTER_WHISPER_URL || '').replace(/\/$/, '');
  if (!base) return { ok: false, detail: 'FASTER_WHISPER_URL not configured. Run faster-whisper service on Server A (see docs/VOICE-SETUP.md) or use browser speech recognition.' };
  if (!audioBase64) return { ok: false, detail: 'audio_base64 required.' };
  const r = await postJson(`${base}/transcribe`, { audio_base64: audioBase64, mime_type: mimeType, language });
  if (!r.ok) return { ok: false, detail: `faster-whisper service error: ${r.error}` };
  const text = typeof r.data?.text === 'string' ? r.data.text : '';
  return { ok: Boolean(text), text, detail: text ? 'Transcribed by faster-whisper service.' : 'Service returned empty text.' };
}

/** Contract: POST {PIPER_TTS_URL}/synthesize {text, voice?, language} -> {audio_base64, mime_type} */
export async function synthesizeSpeech(text: string, voice?: string, language?: string): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string; detail: string }> {
  const base = (process.env.PIPER_TTS_URL || '').replace(/\/$/, '');
  if (!base) return { ok: false, detail: 'PIPER_TTS_URL not configured. Run Piper TTS service on Server A or use Gemini/browser TTS (/api/tts).' };
  if (!text.trim()) return { ok: false, detail: 'text required.' };
  const r = await postJson(`${base}/synthesize`, { text: text.slice(0, 600), voice, language });
  if (!r.ok) return { ok: false, detail: `Piper service error: ${r.error}` };
  const audio = typeof r.data?.audio_base64 === 'string' ? r.data.audio_base64 : '';
  return { ok: Boolean(audio), audioBase64: audio, mimeType: typeof r.data?.mime_type === 'string' ? r.data.mime_type : 'audio/wav', detail: audio ? 'Synthesized by Piper service.' : 'Service returned no audio.' };
}
