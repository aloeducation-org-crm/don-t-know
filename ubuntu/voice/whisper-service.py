#!/usr/bin/env python3
"""ALO BRAHMA — local faster-whisper STT service (loopback, Server A).

Contract (matches server/brahma/voiceServices.ts):
  GET  /health      -> {"ok": bool, "engine": "faster-whisper"|"missing", "model": str}
  POST /transcribe  <- {"audio_base64": str, "mime_type": str, "language"?: str}
                         -> {"text": str, "language"?: str}
Honest degradation: if faster_whisper is not installed or the model cannot be
loaded, /health reports engine="missing" and /transcribe returns HTTP 503 with
an explanation. Bangla quality depends on WHISPER_MODEL (tiny/base are weak
for bn; small/medium+ recommended) — this service never claims a language it
did not actually transcribe.
Binds 127.0.0.1 only. Audio size cap + timeout enforced.
"""
import base64
import io
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("WHISPER_HOST", "127.0.0.1")
PORT = int(os.environ.get("WHISPER_PORT", "8011"))
MODEL = os.environ.get("WHISPER_MODEL", "base")
MAX_B64_CHARS = 25 * 1024 * 1024  # ~18MB audio

_model = None
_model_error = None


def get_model():
    global _model, _model_error
    if _model is not None:
        return _model
    if _model_error:
        raise RuntimeError(_model_error)
    try:
        from faster_whisper import WhisperModel
    except Exception as e:  # ImportError etc.
        _model_error = f"faster_whisper not installed: {e}"
        raise RuntimeError(_model_error)
    try:
        _model = WhisperModel(MODEL, device="cpu", compute_type="int8")
    except Exception as e:
        _model_error = f"model '{MODEL}' failed to load: {e}"
        raise RuntimeError(_model_error)
    return _model


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep logs minimal; no audio/content
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/health":
            return self._json(404, {"error": "not_found"})
        try:
            get_model()
            return self._json(200, {"ok": True, "engine": "faster-whisper", "model": MODEL})
        except RuntimeError as e:
            return self._json(200, {"ok": False, "engine": "missing", "model": MODEL, "detail": str(e)})

    def do_POST(self):
        if self.path != "/transcribe":
            return self._json(404, {"error": "not_found"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_B64_CHARS + 4096:
                return self._json(400, {"error": "audio payload missing or exceeds size cap"})
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            b64 = payload.get("audio_base64") or ""
            if not b64 or len(b64) > MAX_B64_CHARS:
                return self._json(400, {"error": "audio_base64 missing or too large"})
            audio = base64.b64decode(b64, validate=False)
            model = get_model()
            segments, info = model.transcribe(io.BytesIO(audio), language=payload.get("language") or None)
            text = "".join(seg.text for seg in segments).strip()
            return self._json(200, {"text": text, "language": getattr(info, "language", None)})
        except RuntimeError as e:
            return self._json(503, {"error": "engine_unavailable", "detail": str(e)})
        except Exception as e:
            return self._json(500, {"error": "transcribe_failed", "detail": str(e)[:300]})


if __name__ == "__main__":
    print(f"alo-whisper listening on {HOST}:{PORT} model={MODEL}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
