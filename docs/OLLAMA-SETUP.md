# Ollama Setup (Server A, CPU-first)
1) Install Ollama on Server A, `ollama pull qwen2.5:7b` (or owner's existing models — BRAHMA detects via GET /api/tags, never assumes).
2) Bind loopback or tailnet only: OLLAMA_HOST=127.0.0.1:11434 ollama serve (do NOT expose publicly).
3) Set OLLAMA_URL=http://127.0.0.1:11434 in server env. 4) BRAHMA → Providers → Test (real /api/tags). Generate/embeddings via providers.ts (POST /api/generate, /api/embed) when a model is verified present.
Sandbox note: Ollama not installed in preview → test honestly reports unreachable.
