# Voice Setup
Live now: browser SpeechRecognition/TTS (VoiceAgent) + Gemini TTS (/api/tts) when key set; 7-state machine (standby gold/listening cyan/processing purple/executing green/approval orange/error red/muted grey) in types.ts; push-to-talk + interruption via VoiceAgent UI.
Local services (Server A): set FASTER_WHISPER_URL (health at /health) and PIPER_TTS_URL; BRAHMA voice-services card performs real health checks. Silero VAD/whisper.cpp/openWakeWord run on Ubuntu companion/host — browser wake-word is NOT claimed (OS/browser cannot guarantee background listening).
Permissions: mic shown in browser prompt; no recording without gesture permission.

## BRAHMA voice-service proxy contracts (implemented)

- `POST /api/brahma/voice/transcribe` → forwards to `{FASTER_WHISPER_URL}/transcribe`
  `{audio_base64, mime_type, language}` → expects `{text, language?}`.
- `POST /api/brahma/voice/synthesize` → forwards to `{PIPER_TTS_URL}/synthesize`
  `{text, voice?, language}` → expects `{audio_base64, mime_type}`.
- Unconfigured env → honest 503 with the exact variable to set. Browser speech
  (existing hangar VoiceAgent) remains the fallback and is labeled as such.
