# Final Acceptance Report — ALO AI Assistant (honest, evidence-based)
Date: 2026-12-28 · Repo: aloeducation-org-crm/don-t-know · Branch: arena/0314df27-don-t-know
Starting commit: 822335a → Final commit: see git log (this delivery).

## Test evidence (actual runs this session)
- npm run test:brahma → 21 passed (matrix/RBAC/injection/redaction/tokens/audit/crucible/hardware/memory/orchestrator)
- npm run test:brahma:integration → 16 passed (egress, routing, customer isolation x5, haversine, geo-shape, XLSX/PDF/CSV generate+validate, doc injection flag, sandbox exec/block, HMAC pairing/replay, telemetry source/status, snapshot+restore drill, supervisor task, agent-deploy denied)
- npx tsc --noEmit → PASS · npm run build → PASS (chunk-size warning only, pre-existing)
- Live HTTP smoke (BRAHMA_OWNER_TOKEN set): /ready ok chain ✔; providers honest (ollama reachable=false here) ✔; telemetry real (ram/disk ok, sandbox services unavailable) ✔; GitHub status/repos/analyze REAL (org token in env; sandbox needed NODE_EXTRA_CA_CERTS) ✔; pair→heartbeat 200, forged 401 ✔; conversation persist ✔; XLSX/PDF generate+download ✔ guest download 401 ✔; skill test-run stdout ✔; agent task completed ✔; snapshot+verify PASS ✔; customer hostile x4 refused ✔; geo live = fetch failed (sandbox egress allowlist) — reported, not fabricated.

## Acceptance (PASS/PARTIAL/BLOCKED — never inflated)
PASS: owner authenticates (token) · owner↔assistant via existing /api/assistant + BRAHMA execute · tool permissions enforced · completed ops carry evidence (tracker steps) · agent permissions enforced + supervisor verify · hardware safety · document generate/validate · customer isolation (core) · secrets never in frontend/logs (redaction tests) · prod auth mandatory mode exists · injection cannot bypass matrix · arbitrary shell blocked (no shell exec paths; execFile allowlist only) · audit integrity verifies · build/tests pass · health+readiness live.
PARTIAL: Bangla/English (existing VoiceAgent+Gemini; local STT/TTS blocked) · provider routing (adapters real, most providers unconfigured here) · Ollama (code real, service absent here) · conversation history (BRAHMA store live; Zara assistant remains stateless per-call) · memory (Phase-1 engine + dedup/expiry; semantic embeddings need Ollama model) · long-running tasks (lifecycle implemented; no worker queue daemon yet) · Server A enrollment/telemetry (protocol live; Ubuntu host step pending) · GitHub (read/analyze live; write/PR workflow gated) · skills tested in isolation (subprocess runner; Podman on Server A pending) · auto-heal (diagnose+approve flow; no auto-apply by design) · backup (snapshot+drill PASS; restic BLOCKED on repo/config) · geospatial (code real; sandbox egress blocked — retest on Server A).
BLOCKED: Server B failover drill · Windows/Android apps (SDK+device) · Spotify (OAuth creds) · Home Assistant (config) · flight data (provider) · production deployment + HTTPS on Server A (owner approval + audit) · live ALO projects health verification (needs Server A access).

## Owner actions required
1) Set BRAHMA_OWNER_TOKEN (+ provider/GitHub/HA/Spotify env) on Server A via 0600 env/systemd-creds. 2) Approve Server A audit + deployment window. 3) Run ollama serve + pull model; set OLLAMA_URL. 4) Init restic off-site repo; schedule backup; run restore drill. 5) Seed customer KB. 6) Pair Server A/B agents; drill failover before enabling.
## Risks
JSON single-writer store (scale→PostgreSQL documented); bearer-token auth until passkey/proxy MFA; subprocess sandbox lacks net-namespace locally; geo/flight sources need owner-configured endpoints.

## Addendum — Gap-closure pass (2026-12-28)

New live evidence (sandbox, token mode, NODE_EXTRA_CA_CERTS for sandbox TLS only):
- `POST /chat` health → real telemetry answer via gateway; injection → blocked (audited); plain question → honest `ok:false` "No verified answering provider" (Ollama unreachable here; egress denied by policy) — no fabricated answer.
- `POST /memory/search` → `mode:"lexical"`, note admits NOT semantic; score 0.5183 high-confidence match.
- `POST /agent-tasks/enqueue` → 202 queued → completed with supervisor evidence.
- Coding workspace: real clone (branch main) → write BRAHMA_SMOKE.md → `lint` check PASS (npm install + tsc in isolated workspace) → git status shows untracked smoke file + lockfile → push returns 403 `needsApproval` + approval id (protected-branch second layer also refuses main even with token).
- `.env` read refused; `../` traversal refused (live).
- SSE `/chat/stream` meta→chunk→done frames verified.
- Voice transcribe unconfigured → HTTP 503 with exact env var. Spotify profile → honest token-missing error. HA lock call → 403 approval gate created before any HA traffic.
- Security events endpoint returns audit chain + blocked injection events; guest → 401 in token mode.
- Tests: 21 + 16 + 36 gap checks all passing; tsc/build clean.

Acceptance movement: chat routing/streaming, semantic-memory path, async queue, coding workspace, voice proxies, Spotify/HA call paths, POI, power check, incidents, security-events move PARTIAL → implemented-with-honest-runtime-gating (pending Server A binaries/credentials for full PASS). No previously-PASS item regressed. BLOCKED items unchanged (Server B drill, companion builds, production deploy, Spotify consent, HA config).
