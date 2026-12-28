# Voice Setup
Live now: browser SpeechRecognition/TTS (VoiceAgent) + Gemini TTS (/api/tts) when key set; 7-state machine (standby gold/listening cyan/processing purple/executing green/approval orange/error red/muted grey) in types.ts; push-to-talk + interruption via VoiceAgent UI.
Local services (Server A): set FASTER_WHISPER_URL (health at /health) and PIPER_TTS_URL; BRAHMA voice-services card performs real health checks. Silero VAD/whisper.cpp/openWakeWord run on Ubuntu companion/host — browser wake-word is NOT claimed (OS/browser cannot guarantee background listening).
Permissions: mic shown in browser prompt; no recording without gesture permission.
