/**
 * ALO BRAHMA — Local OCR via tesseract.js (WASM) with owner-provisioned
 * tessdata (eng + ben). No cloud OCR, no image leaves the host.
 * Data files live in DATA_DIR/ocr-data (OCR_DATA_DIR override) as
 * `<lang>.traineddata.gz` — provisioned by ubuntu/install-ocr-data.sh
 * (Server A) or present in this dev sandbox. Missing data → honest BLOCKED
 * error naming the exact files/commands; OCR text is never fabricated.
 * OCR output is UNTRUSTED DATA (callers run the injection scan).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.ts';

export const OCR_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_LANGS = ['eng', 'ben'] as const;
export type OcrLang = (typeof ALLOWED_LANGS)[number];

export function ocrDataDir(): string {
  return process.env.OCR_DATA_DIR || path.join(DATA_DIR, 'ocr-data');
}

export function ocrAvailability(langs: string[] = ['eng']): { available: boolean; dir: string; missing: string[]; present: string[] } {
  const dir = ocrDataDir();
  const missing: string[] = [];
  const present: string[] = [];
  for (const l of langs) {
    if (fs.existsSync(path.join(dir, `${l}.traineddata.gz`))) present.push(l);
    else missing.push(l);
  }
  return { available: missing.length === 0, dir, missing, present };
}

export interface OcrResult { ok: boolean; text: string; confidence?: number; langs: string[]; engine: 'tesseract.js'; error?: string }

// Cached worker per language-combo (tesseract workers are expensive to spawn).
let workerCache: { key: string; worker: { recognize: (img: Buffer) => Promise<{ data: { text: string; confidence: number } }>; terminate: () => Promise<unknown> } } | null = null;

async function getWorker(langs: string[]): Promise<unknown> {
  const key = langs.join('+');
  if (workerCache && workerCache.key === key) return workerCache.worker;
  if (workerCache) { try { await workerCache.worker.terminate(); } catch { /* ignore */ } workerCache = null; }
  const mod = await import('tesseract.js');
  const Tesseract = (mod as unknown as { default?: typeof mod }).default || mod;
  const worker = await Tesseract.createWorker(langs.join('+'), 1, {
    langPath: ocrDataDir(),
    cacheMethod: 'none',
    logger: () => { /* quiet */ },
  });
  workerCache = { key, worker: worker as never };
  return worker;
}

export async function ocrImage(buffer: Buffer, opts: { langs?: string[] } = {}): Promise<OcrResult> {
  const langs = (opts.langs || ['eng']).filter((l) => (ALLOWED_LANGS as readonly string[]).includes(l));
  if (!langs.length) return { ok: false, text: '', langs: [], engine: 'tesseract.js', error: `Unsupported OCR language(s). Allowed: ${ALLOWED_LANGS.join(', ')} (provisioned tessdata only).` };
  if (!buffer.length || buffer.length > OCR_MAX_BYTES) return { ok: false, text: '', langs, engine: 'tesseract.js', error: `Image buffer empty or exceeds ${OCR_MAX_BYTES / 1024 / 1024} MB cap.` };
  const avail = ocrAvailability(langs);
  if (!avail.available) {
    return { ok: false, text: '', langs, engine: 'tesseract.js', error: `OCR tessdata missing for: ${avail.missing.join(', ')} (looked in ${avail.dir}). Provision on Server A: bash ubuntu/install-ocr-data.sh (downloads <lang>.traineddata.gz from tesseract-ocr/tessdata via api.github.com). No OCR result fabricated.` };
  }
  try {
    const worker = await getWorker(langs) as { recognize: (img: Buffer) => Promise<{ data: { text: string; confidence: number } }> };
    const { data } = await worker.recognize(buffer);
    const text = String(data.text || '').trim();
    return { ok: text.length > 0, text, confidence: Math.round(data.confidence), langs, engine: 'tesseract.js', error: text ? undefined : 'OCR completed but found no text (blank/low-quality image?).' };
  } catch (e) {
    return { ok: false, text: '', langs, engine: 'tesseract.js', error: `OCR failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
