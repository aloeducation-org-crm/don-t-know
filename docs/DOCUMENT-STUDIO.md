# Document Studio
Generate (validated by re-reading bytes): DOCX (docx pkg, zip-magic check), XLSX (exceljs, row/col readback), PPTX (pptxgenjs, size+structure), PDF (pdf-lib, page-count reload), MD/TXT/CSV (hash recorded). Download gated by owner token in token mode.
Extract: txt/md/csv/json direct (+CSV row/col/header meta, JSON keys), docx/xlsx/pptx via OOXML text, PDF extraction unavailable in this build (reported, not fabricated — use Gemini vision for images when configured). Uploads scanned for prompt injection; flagged content treated as untrusted data. Max 8 MB.

## Master-prompt extensions (2026-12-28): real PDF extraction + local OCR

- **PDF extraction is now real** (was unavailable): `extractDocument` uses pdfjs-dist (legacy Node build) text layer — pages, per-page text (capped 50 pages / 60k chars), injection scan retained. Scanned-image PDFs with no text layer return an honest error (no fabrication). Verified: pdf-lib-generated PDF round-trip (unit + live API), injection-bearing PDF flagged.
- **Local OCR is now real**: image uploads (png/jpg/webp/bmp) go through tesseract.js WASM with locally provisioned tessdata (`server/brahma/ocr.ts`, eng + ben). Missing tessdata → honest BLOCKED naming `ubuntu/install-ocr-data.sh`. Verified in sandbox: eng OCR of a rendered test PNG (confidence reported; crude bitmap font partially misread — pipeline proven, production quality depends on image quality), ben model loads/runs. No cloud OCR; images never leave the host.
- Known limits: OCR quality on photos/handwriting varies (confidence returned per result); HEIC/AVIF not supported; PDF OCR (rasterizing PDF pages) is NOT implemented — image path covers raster inputs, Gemini vision remains for PDF understanding with GEMINI_API_KEY.
