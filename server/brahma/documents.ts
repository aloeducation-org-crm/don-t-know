/**
 * ALO BRAHMA — Document Studio (Stage 7).
 * Real generation with docx/exceljs/pptxgenjs/pdf-lib + validation by
 * re-reading the produced bytes. Extraction: txt/md/csv/json directly;
 * docx/xlsx/pptx via OOXML zip text; PDF via pdfjs-dist text layer (real
 * reader — previously unavailable); images (png/jpg/webp/bmp) via local
 * tesseract.js OCR when tessdata is provisioned (ocr.ts), else honest
 * BLOCKED. Nothing is fabricated: no text layer / no tessdata = error.
 */
import fs from 'node:fs';
import path from 'node:path';

import { DATA_DIR, newId, sha256 } from './store.ts';
import { scanPromptInjection } from './securityGateway.ts';

const DOC_DIR = path.join(DATA_DIR, 'documents');
function ensureDir() { fs.mkdirSync(DOC_DIR, { recursive: true }); }

export interface DocxInput { title: string; paragraphs: string[] }
export async function generateDocx(input: DocxInput): Promise<{ ok: boolean; file?: string; bytes?: number; error?: string }> {
  try {
    const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import('docx');
    const doc = new Document({ sections: [{ children: [
      new Paragraph({ text: input.title.slice(0, 200), heading: HeadingLevel.HEADING_1 }),
      ...input.paragraphs.slice(0, 200).map((p) => new Paragraph({ children: [new TextRun(p.slice(0, 4000))] })),
    ] }] });
    const buf: Buffer = await Packer.toBuffer(doc);
    ensureDir();
    const file = `${newId('doc')}.docx`;
    fs.writeFileSync(path.join(DOC_DIR, file), buf);
    // validate: PK zip + non-trivial size
    const ok = buf.length > 1000 && buf[0] === 0x50 && buf[1] === 0x4b;
    return { ok, file, bytes: buf.length, error: ok ? undefined : 'DOCX validation failed (zip magic).' };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function generateXlsx(input: { sheetName: string; rows: Array<Array<string | number>> }): Promise<{ ok: boolean; file?: string; bytes?: number; error?: string; validated?: { rows: number; cols: number } }> {
  try {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet((input.sheetName || 'Sheet1').slice(0, 31));
    for (const row of input.rows.slice(0, 500)) ws.addRow(row.slice(0, 50));
    ensureDir();
    const file = `${newId('sheet')}.xlsx`;
    const out = path.join(DOC_DIR, file);
    await wb.xlsx.writeFile(out);
    // validate by re-reading
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.readFile(out);
    const ws2 = wb2.worksheets[0];
    const rows = ws2?.rowCount || 0; const cols = ws2?.columnCount || 0;
    const bytes = fs.statSync(out).size;
    return { ok: rows > 0, file, bytes, validated: { rows, cols }, error: rows > 0 ? undefined : 'XLSX validation: no rows read back.' };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function generatePptx(input: { title: string; slides: Array<{ heading: string; bullets: string[] }> }): Promise<{ ok: boolean; file?: string; bytes?: number; error?: string }> {
  try {
    const PptxGenJS = (await import('pptxgenjs')).default;
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: 'W16x9', width: 13.33, height: 7.5 }); pptx.layout = 'W16x9';
    pptx.addSlide().addText(input.title.slice(0, 160), { x: 0.6, y: 2.6, w: 12, h: 1.2, fontSize: 40, bold: true, color: '0EA5C9' });
    for (const s of input.slides.slice(0, 30)) {
      const slide = pptx.addSlide();
      slide.addText(s.heading.slice(0, 160), { x: 0.6, y: 0.4, w: 12, h: 0.9, fontSize: 30, bold: true });
      slide.addText(s.bullets.slice(0, 20).map((b) => ({ text: b.slice(0, 300), options: { bullet: true, fontSize: 18 } })), { x: 0.8, y: 1.6, w: 11.8, h: 5.2 });
    }
    ensureDir();
    const file = `${newId('deck')}.pptx`;
    await pptx.writeFile({ fileName: path.join(DOC_DIR, file) });
    const bytes = fs.statSync(path.join(DOC_DIR, file)).size;
    return { ok: bytes > 5000, file, bytes, error: bytes > 5000 ? undefined : 'PPTX validation failed (too small).' };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function generatePdf(input: { title: string; lines: string[] }): Promise<{ ok: boolean; file?: string; bytes?: number; pages?: number; error?: string }> {
  try {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const titleFont = await doc.embedFont(StandardFonts.HelveticaBold);
    let page = doc.addPage([595, 842]); let y = 800;
    page.drawText(input.title.slice(0, 90), { x: 50, y, size: 20, font: titleFont, color: rgb(0.05, 0.4, 0.6) }); y -= 36;
    for (const raw of input.lines.slice(0, 400)) {
      for (const line of raw.slice(0, 95).split('\n')) {
        if (y < 50) { page = doc.addPage([595, 842]); y = 800; }
        page.drawText(line.slice(0, 95), { x: 50, y, size: 11, font, color: rgb(0.1, 0.1, 0.1) }); y -= 16;
      }
    }
    const buf = Buffer.from(await doc.save());
    ensureDir();
    const file = `${newId('doc')}.pdf`;
    fs.writeFileSync(path.join(DOC_DIR, file), buf);
    const re = await PDFDocument.load(buf);
    return { ok: re.getPageCount() > 0, file, bytes: buf.length, pages: re.getPageCount() };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export function generateText(format: 'md' | 'txt' | 'csv', input: { title: string; body?: string; rows?: string[][] }): { ok: boolean; file?: string; bytes?: number; sha256?: string; error?: string } {
  ensureDir();
  let content = '';
  if (format === 'csv') {
    const rows = input.rows || [];
    content = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  } else if (format === 'md') content = `# ${input.title}\n\n${input.body || ''}`;
  else content = `${input.title}\n\n${input.body || ''}`;
  const file = `${newId('doc')}.${format}`;
  fs.writeFileSync(path.join(DOC_DIR, file), content, 'utf-8');
  return { ok: content.length > 0, file, bytes: Buffer.byteLength(content), sha256: sha256(content) };
}

export function readGeneratedFile(name: string): { ok: boolean; buffer?: Buffer; error?: string } {
  const safe = path.basename(name);
  const p = path.join(DOC_DIR, safe);
  if (!fs.existsSync(p)) return { ok: false, error: 'File not found.' };
  return { ok: true, buffer: fs.readFileSync(p) };
}
export function listDocuments(): Array<{ file: string; bytes: number; updatedAt: string }> {
  ensureDir();
  return fs.readdirSync(DOC_DIR).map((f) => { const s = fs.statSync(path.join(DOC_DIR, f)); return { file: f, bytes: s.size, updatedAt: s.mtime.toISOString() }; }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50);
}

export interface ExtractResult { ok: boolean; kind: string; text: string; meta: Record<string, unknown>; injectionBlocked: boolean; error?: string }
const stripXml = (xml: string) => xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export async function extractDocument(fileName: string, buffer: Buffer, opts: { ocrLangs?: string[] } = {}): Promise<ExtractResult> {
  const ext = path.extname(fileName).toLowerCase();
  const scan = (text: string) => scanPromptInjection(text).blocked;
  try {
    if (['.html', '.htm'].includes(ext)) {
      // Real HTML→text: drop script/style, strip tags, decode common entities.
      const raw = buffer.toString('utf-8').slice(0, 120000);
      const text = raw
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 60000);
      return { ok: text.length > 0, kind: 'html', text, meta: { bytes: buffer.length, chars: text.length, engine: 'html-strip' }, injectionBlocked: scan(text), error: text ? undefined : 'No text content found in HTML.' };
    }
    if (['.mp4', '.mov', '.webm', '.mkv'].includes(ext)) {
      // Video modality: metadata-only honesty. Transcription requires the
      // ASR service (FASTER_WHISPER_URL) — never fabricate a transcript.
      return { ok: false, kind: 'video', text: '', meta: { bytes: buffer.length, transcript: false }, injectionBlocked: false, error: 'Video transcript unavailable: no ASR service configured (set FASTER_WHISPER_URL on Server A) and no local media probe in this runtime. File NOT ingested as text.' };
    }
    if (['.txt', '.md', '.csv', '.json', '.log'].includes(ext)) {
      const text = buffer.toString('utf-8').slice(0, 60000);
      const meta: Record<string, unknown> = { bytes: buffer.length, chars: text.length };
      if (ext === '.csv') {
        const lines = text.split('\n').filter(Boolean);
        meta.rows = lines.length; meta.columns = lines[0] ? lines[0].split(',').length : 0; meta.header = lines[0] || '';
      }
      if (ext === '.json') { try { const j = JSON.parse(text); meta.keys = Object.keys(j).slice(0, 40); } catch { meta.note = 'Invalid JSON'; } }
      return { ok: true, kind: ext.slice(1), text, meta, injectionBlocked: scan(text) };
    }
    if (['.docx', '.xlsx', '.pptx'].includes(ext)) {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(buffer);
      const names = Object.keys(zip.files);
      let text = '';
      const targets = names.filter((n) => /word\/document\.xml$/.test(n) || /xl\/sharedStrings\.xml$/.test(n) || /ppt\/slides\/slide\d+\.xml$/.test(n) || /xl\/worksheets\/sheet\d+\.xml$/.test(n));
      for (const n of targets.slice(0, 30)) text += `${stripXml(await zip.files[n].async('string'))}\n`;
      return { ok: text.trim().length > 0, kind: ext.slice(1), text: text.slice(0, 60000), meta: { parts: targets.length, bytes: buffer.length }, injectionBlocked: scan(text), error: text.trim() ? undefined : 'No extractable text in OOXML parts.' };
    }
    if (ext === '.pdf') {
      // Real PDF text extraction via pdfjs-dist legacy ESM build (Node-safe).
      // isEvalSupported:false — PDF JavaScript must NEVER execute on untrusted uploads.
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0, isEvalSupported: false }).promise;
      let text = '';
      const maxPages = Math.min(pdf.numPages, 50);
      for (let i = 1; i <= maxPages; i++) {
        const tc = await (await pdf.getPage(i)).getTextContent();
        text += tc.items.map((it) => ('str' in it ? it.str : '') || '').join(' ') + '\n';
        if (text.length > 60000) break;
      }
      text = text.slice(0, 60000);
      const hasText = text.trim().length > 0;
      return { ok: hasText, kind: 'pdf', text, meta: { bytes: buffer.length, pages: pdf.numPages, pagesRead: maxPages, chars: text.length, engine: 'pdfjs-dist' }, injectionBlocked: scan(text), error: hasText ? undefined : 'No extractable text layer in this PDF (likely scanned images). OCR applies to image files via the image path, or Gemini vision with GEMINI_API_KEY. Not fabricated.' };
    }
    if (['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext)) {
      // Local OCR (tesseract.js). Missing tessdata → honest BLOCKED from ocr.ts.
      const { ocrImage } = await import('./ocr.ts');
      const out = await ocrImage(buffer, { langs: opts.ocrLangs && opts.ocrLangs.length ? opts.ocrLangs : ['eng'] });
      return { ok: out.ok, kind: 'image-ocr', text: out.text, meta: { bytes: buffer.length, engine: out.engine, langs: out.langs, confidence: out.confidence }, injectionBlocked: scan(out.text), error: out.error };
    }
    return { ok: false, kind: ext || 'unknown', text: '', meta: {}, injectionBlocked: false, error: `Unsupported format '${ext}'. Supported: txt, md, csv, json, html, docx, xlsx, pptx, pdf (text layer), png/jpg/webp/bmp (OCR when tessdata provisioned). Video: transcript BLOCKED until ASR configured.` };
  } catch (e) {
    return { ok: false, kind: ext, text: '', meta: {}, injectionBlocked: false, error: e instanceof Error ? e.message : String(e) };
  }
}
