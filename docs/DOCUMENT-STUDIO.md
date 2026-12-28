# Document Studio
Generate (validated by re-reading bytes): DOCX (docx pkg, zip-magic check), XLSX (exceljs, row/col readback), PPTX (pptxgenjs, size+structure), PDF (pdf-lib, page-count reload), MD/TXT/CSV (hash recorded). Download gated by owner token in token mode.
Extract: txt/md/csv/json direct (+CSV row/col/header meta, JSON keys), docx/xlsx/pptx via OOXML text, PDF extraction unavailable in this build (reported, not fabricated — use Gemini vision for images when configured). Uploads scanned for prompt injection; flagged content treated as untrusted data. Max 8 MB.
