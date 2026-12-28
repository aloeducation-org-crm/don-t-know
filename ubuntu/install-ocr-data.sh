#!/usr/bin/env bash
# ALO BRAHMA — provision local OCR tessdata (eng + ben) for tesseract.js.
# Downloads from tesseract-ocr/tessdata via api.github.com raw media type
# (public repo; GITHUB_TOKEN used if set for rate limits). Idempotent:
# existing .gz files are kept unless --force. Target: $OCR_DATA_DIR or
# $ALO_DATA_DIR/ocr-data or ./data/ocr-data (matches server/brahma/ocr.ts).
set -euo pipefail

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1
DIR="${OCR_DATA_DIR:-${ALO_DATA_DIR:-./data}/ocr-data}"
mkdir -p "$DIR"

AUTH=()
if [ -n "${GITHUB_TOKEN:-}" ]; then AUTH=(-H "Authorization: Bearer $GITHUB_TOKEN"); fi

for lang in eng ben; do
  gz="$DIR/$lang.traineddata.gz"
  if [ -f "$gz" ] && [ "$FORCE" != "1" ]; then
    echo "present: $gz ($(stat -c%s "$gz") bytes) — use --force to re-download"
    continue
  fi
  echo "downloading $lang.traineddata ..."
  tmp="$(mktemp)"
  curl -fsSL --retry 3 "${AUTH[@]}" -H 'Accept: application/vnd.github.raw' \
    -o "$tmp" "https://api.github.com/repos/tesseract-ocr/tessdata/contents/$lang.traineddata"
  size=$(stat -c%s "$tmp")
  if [ "$size" -lt 500000 ]; then
    echo "ERROR: $lang download suspiciously small ($size bytes) — aborting" >&2
    rm -f "$tmp"; exit 1
  fi
  gzip -c "$tmp" > "$gz"
  rm -f "$tmp"
  echo "installed: $gz ($(stat -c%s "$gz") bytes gz)"
done
echo "OCR data ready in $DIR — BRAHMA picks it up automatically (eng default, ben via ocrLangs=['ben'])."
echo "Rollback: rm -rf \"$DIR\" (OCR then reports honest BLOCKED; Gemini vision remains the fallback)."
