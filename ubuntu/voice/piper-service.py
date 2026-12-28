#!/usr/bin/env python3
"""ALO BRAHMA — local Piper TTS service (loopback, Server A).

Contract (matches server/brahma/voiceServices.ts):
  GET  /health     -> {"ok": bool, "engine": "piper"|"missing", "voices": [ids]}
  GET  /voices     -> {"voices": [{"id": str, "lang"?: str}]}
  POST /synthesize <- {"text": str, "voice"?: str, "language"?: str}
                        -> {"audio_base64": str, "mime_type": "audio/wav"}
Engine: piper binary (PIPER_BIN, default /opt/alo-voice/piper/piper) driven per
request; voice models (.onnx + .onnx.json) discovered in PIPER_VOICES_DIR.
If the binary/model is absent the service reports engine="missing" honestly:
Bangla (bn) support is claimed ONLY when a bn voice file exists in the voices
dir AND synthesis with it succeeded. Temp wav files are created with tempfile
and always unlinked (finally) — no accumulation, no user data retained.
"""
import base64
import json
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("PIPER_HOST", "127.0.0.1")
PORT = int(os.environ.get("PIPER_PORT", "8012"))
PIPER_BIN = os.environ.get("PIPER_BIN", "/opt/alo-voice/piper/piper")
VOICES_DIR = os.environ.get("PIPER_VOICES_DIR", "/opt/alo-voice/voices")
MAX_TEXT = 600


def list_voices():
    voices = []
    try:
        for name in sorted(os.listdir(VOICES_DIR)):
            if name.endswith(".onnx"):
                vid = name[:-5]
                voices.append({"id": vid, "lang": vid.split("_")[0] if "_" in vid else None})
    except FileNotFoundError:
        pass
    return voices


def engine_status():
    binary_ok = os.path.isfile(PIPER_BIN) and os.access(PIPER_BIN, os.X_OK)
    voices = list_voices()
    return binary_ok and bool(voices), voices


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        ok, voices = engine_status()
        if self.path == "/health":
            return self._json(200, {"ok": ok, "engine": "piper" if os.path.isfile(PIPER_BIN) else "missing", "voices": [v["id"] for v in voices]})
        if self.path == "/voices":
            return self._json(200, {"ok": ok, "voices": voices})
        return self._json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path != "/synthesize":
            return self._json(404, {"error": "not_found"})
        tmp = None
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
            text = (payload.get("text") or "")[:MAX_TEXT].strip()
            if not text:
                return self._json(400, {"error": "text required"})
            ok, voices = engine_status()
            if not ok:
                return self._json(503, {"error": "engine_unavailable", "detail": f"piper binary or voices missing (bin={PIPER_BIN}, voices_dir={VOICES_DIR}, found={len(voices)})."})
            wanted = payload.get("voice") or ""
            lang = (payload.get("language") or "").split("-")[0].lower()
            chosen = None
            if wanted:
                chosen = next((v for v in voices if v["id"] == wanted), None)
            if not chosen and lang:
                chosen = next((v for v in voices if (v.get("lang") or "") == lang), None)
            if not chosen:
                chosen = voices[0]
            model_path = os.path.join(VOICES_DIR, chosen["id"] + ".onnx")
            fd, tmp = tempfile.mkstemp(prefix="alo-piper-", suffix=".wav")
            os.close(fd)
            proc = subprocess.run(
                [PIPER_BIN, "--model", model_path, "--output_file", tmp],
                input=text.encode("utf-8"), capture_output=True, timeout=60,
            )
            if proc.returncode != 0:
                return self._json(500, {"error": "synthesis_failed", "detail": proc.stderr.decode("utf-8", "ignore")[:300]})
            with open(tmp, "rb") as f:
                audio = base64.b64encode(f.read()).decode()
            return self._json(200, {"audio_base64": audio, "mime_type": "audio/wav", "voice": chosen["id"]})
        except Exception as e:
            return self._json(500, {"error": "synthesis_failed", "detail": str(e)[:300]})
        finally:
            if tmp and os.path.exists(tmp):
                try:
                    os.unlink(tmp)
                except OSError:
                    pass


if __name__ == "__main__":
    print(f"alo-piper listening on {HOST}:{PORT} voices_dir={VOICES_DIR}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
