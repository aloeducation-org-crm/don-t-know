> **Historical document — superseded.** This report predates the security remediation pass on
> branch `arena/aad00408-don-t-know`. Its check counts and "PASS" claims are not current.
> Use `docs/PRODUCTION-ACCEPTANCE-GATES.md` and `docs/KNOWN-LIMITATIONS.md` for current status.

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

## Addendum — Post-b44c052 Production Gap Closure (2026-12-28)

Starting commit `b44c052` → this commit (see git log). Baseline re-verified first: 73 checks PASS, tsc clean, build PASS, tree clean. Final verification: **136 checks PASS** (21 security + 16 integration + 36 gaps + 63 production), tsc clean, build PASS, lint = tsc (PASS).

Moved to PASS (implemented + tested):
- Capability-token hardening: jti, single-use consumption, owner revocation, replay/expiry/tamper/scope regression (unit). Production auth guard refuses dev-open in production (live FATAL-exit proof).
- Spotify OAuth flow (state/CSRF, server-side 0600 token store, refresh, revoke, no token leakage in any API response) — verified end-to-end against stub accounts; real consent pending owner.
- Home Assistant verified actions (pre/post state proof, unverified-target refusal, disruptive approval + single-use execution) — verified against stub HA; real instance pending credentials.
- Customer-chat adversarial battery (7/7 hostile refused incl. Bengali, session-id forgery/traversal rejected, cross-session isolation, refusals in shared audit chain — unit + live HTTP).
- Coding-workspace symlink-escape guard, failed-clone cleanup, owner workspace delete (unit + live guest-401).
- Auto-heal verified remediation (resolves only on active service) + journal evidence (unit + live endpoint).
- Ollama client contract incl. SSE streaming + embeddings parsing (stub). Restic API incl. isolated-restore integrity logic (config-honesty unit; drill gated). Podman sandbox spec + fail-closed mode (unit).

PARTIAL (implementation complete; acceptance needs Server A binaries/credentials):
- Ollama real model generation/embeddings; restic drill (sandbox egress blocks binary fetch — exact commands recorded); Podman real container run; faster-whisper model transcription (engine 1.2.1 import verified via PyPI; HF model download blocked by sandbox egress); Piper synthesis (binary host blocked); Spotify real connection; HA real instance; npm audit 5 vulns (breaking-fix deferral with plan).

BLOCKED (unchanged, by design/infrastructure):
- Server A audit values + production deployment (owner approval required; plan + rollback documented; NOT deployed).
- Server B audit/failover drill (owner approval + hardware access required; NOT claimed).
- Windows/Android companions (no source tree/SDK/device in repo or sandbox; backend pairing APIs exist — native acceptance BLOCKED, not faked).

Honesty notes: stub servers were used ONLY for client-contract verification and are labeled as such; no stub result is presented as a real model/account/device result. Lexical memory fallback remains labeled non-semantic. No production push/deploy/failover was performed.

## Addendum — Master-prompt extension pass (2026-12-28, on top of 8a2ec28)

§37 checklist movement this pass (evidence in tests/brahma-extensions.test.ts, 28 checks):
- "Image and document analysis work with configured services" → **PASS (strengthened)**: PDF text extraction now real via pdfjs-dist (round-trip unit + live API); image OCR real via local tesseract.js eng (+ben model load proven; bn quality on real-world images unproven → stated). Previously PDF extraction was unavailable-by-design.
- "Repository listing/analysis" family → GitHub branches/commits/pulls/issues **PASS (live real data)**.
- "Spotify features respect API restrictions" → playback writes implemented with verification + verbatim Spotify errors; real playback still **BLOCKED** (owner Premium token).
- Server B / deployment / companions / restic-drill / models: **BLOCKED unchanged** (owner/infra gates; exact commands recorded).
- Dashboard §24 (31 named sections): **PARTIAL** — functional cards exist for all areas; a literal 31-section IA restructure was not performed (risk > value this pass; no dead buttons introduced — new card 8j fully wired).

Defect caught by live smoke: `/ready` ReferenceError (`_vc` alias removed in a prior import edit) — fixed; HTTP-level wiring regression checks added so module-only suites can't miss this class again. A previously lost import in integrations2.ts (parallel-edit race) was likewise restored and is now runtime-covered.

Totals: 164 checks PASS (21+16+36+63+28), tsc clean, build PASS. No production deployment, push, or failover performed. No PARTIAL/BLOCKED item marked PASS.

## Addendum — Companion source + audit hardening (2026-12-28, on top of 4cbbd9c)

Starting commit `4cbbd9c` → this commit (see git log). Baseline re-verified: 164 checks PASS, tsc clean, build PASS. Final: **176 checks PASS** (21+16+36+63+40), tsc clean, build PASS, lint = tsc PASS.

Companions §12 movement:
- **Windows heartbeat agent** (`companions/windows/brahma_agent.py`): stdlib-only, read-only telemetry heartbeat with the exact server pairing protocol (proof formula, ±5 min window, revoke → permanent stop exit 3), no remote shell/desktop by design, secret via env/file only. **Live-verified in sandbox against the real server**: pair → heartbeat 200 (exit 0) → owner revoke → 401 → agent stops (exit 3); wrong secret refused. Status: **PARTIAL** — protocol/source PASS; Windows-PC packaging/install acceptance still BLOCKED (no Windows machine available; nothing fabricated).
- **Android companion** (`companions/android/`): Gradle build scaffold + framework-only Kotlin app implementing the identical proof protocol, INTERNET-only manifest with cleartext off, manual heartbeat. Status: **PARTIAL (source)** — Gradle build BLOCKED (no SDK in sandbox), device acceptance BLOCKED (no device/emulator); manifest XML-validated; Keystore/WorkManager hardening documented as future work, not claimed.
- **Regression coverage**: +12 checks in extensions suite (HTTP pair/heartbeat/revoke against real router, proof-formula equivalence, `py_compile`, manifest parse + permission audit).

Audit integrity fixes (defects found by the new `/ready` wiring check):
- Multi-process append could fork the hash chain (sandbox tests + dev server sharing one JSONL) → `syncFromDisk()` head-continuation per append + test audit-file isolation; forked sandbox file rotated with evidence preserved outside the repo. Production single-process unaffected.
- Buffer-cap window previously re-verified from GENESIS (false break) → anchored verification with honest `fullChain` flag; in-window tamper/fork still detected with exact `brokenAt`.

Backup §9: real isolated snapshot restore drill PASS live (snapshot `9b1223b0…`, 70,740 bytes, 12 sections parsed, live data untouched). Restic encrypted drill still BLOCKED in sandbox (binary egress); Server A commands recorded.

Dependency security: pdfjs-dist 3.11.174 → 4.4.168 (fixes high arbitrary-JS-execution CVE on untrusted PDFs; `isEvalSupported:false` enforced). Remaining 5 `npm audit` vulns are breaking-major upgrades (exceljs/pptxgenjs/uuid chains) — deferred with plan, not force-applied.

BLOCKED unchanged: Server A production deployment + audit (owner approval), Server B failover drill (owner approval + hardware), Windows-PC install, Android build/device, restic/Ollama/voice-model installs (Server A), Spotify/HA real credentials. No prior PASS regressed; nothing marked PASS without evidence.

## Addendum — Self-Evolution Engine (2026-12-28, on top of a92e966)

Starting commit `a92e966` → this commit (see git log). Baseline re-verified: 176 checks PASS, tsc(src) clean, build PASS. Final: **238 checks PASS** (21+16+36+63+40+62), src tsc clean, build PASS, lint = tsc PASS. Full design + endpoint list: `docs/SELF-EVOLUTION.md`.

Movement (all inside the no-root / gateway-first constitution):
- **ReAct bounded loop** — PASS (module + HTTP trace; injection goal refused; keyword routing disclosed, no LLM tool-choice claimed).
- **Planner DAG (LLMCompiler/ReWOO patterns)** — PASS (waves, bounded parallelism, fail-closed dependents, approval steps never executed).
- **Bounded Tree-of-Thoughts** — PASS (denied candidates can never win; ≤5 beams).
- **Self-Refine (verifier-gated)** — PASS (text + code; acceptance only on sandbox/scan-verified improvement; injection input refused).
- **Reflexion lessons + tiered working memory** — PASS (secret-like lesson refused on raw input; first/last pinning vs lost-in-middle).
- **Voyager skill evolution** — PASS staged/tested; promotion remains owner-only by design (AI cannot promote own skills).
- **AI self-rewrite pipeline** — PASS with owner gate: propose → isolated-copy baseline-diff type-check → owner approval + single-use token → apply → live re-verify → auto-rollback. Banned security files refused+audited. Verified end-to-end in tests (geo.ts apply + byte-identical restore) and live smoke (banned path 400).
- **Privilege broker ("super-admin" ask, safe form)** — PARTIAL: request→owner-decide→single-use-token→execute fully real for registered handlers (`backup.snapshot`, `memory.export`); deploy/install/firewall host execution honestly refused as no-executor in this environment (token unconsumed) pending Server A procedures. AI self-grant impossible; denied-by-default actions refused outright.
- **A2A agent card** — PASS (discovery only; declares gateway mediation; zero secrets).

Honesty notes: server type-check uses baseline-diff because 29 pre-existing server type-error keys exist (default tsconfig covers src/ only) — disclosed in docs/SELF-EVOLUTION.md, zero contributed by this pass, never described as "clean". Cognition/Anthropic/A2A reference pages were owner-supplied; sandbox fetch of the Cognition page failed and no content is fabricated from it — only the bounded-parallelism design choice is honoured. No root access granted, no deploy/failover performed, no prior PASS regressed.

## Addendum — Autonomous AI Engineering Platform Controls (2026-12-29)

Honest workspace disclosure: no `.git` repository exists in this workspace (not linked to `aloeducation-org-crm/don-t-know`, branch `arena/aad00408-don-t-know`, commit `25c2d49`, or PR #3). `bun install --frozen-lockfile --dry-run` passes cleanly (`docx: ^9.21.0` matches `bun.lock`). No live Server A/B deployment, merge, or secret commit was performed.

Implemented & live-verified:
- Persistent capability-token replay/revocation state (`data/brahma-store.json`), Emergency Kill Switch, and per-agent Quarantine.
- Secure MCP Platform Registry (`mcpPlatform.ts`), 20-Agent Signed A2A Bus (`a2aBus.ts`), Isolated Browser Policy Manager (`browserSessions.ts`), and Code Tier Classifier `A`–`F` + 10 deterministic Independent Verification checks (`engineeringControls.ts`), all locked in `evolution.ts` `BANNED_EXACT`.
- Removed stale `src/ui/BrahmaDashboardView.ts`, migrated `src/index.ts` voice handlers to canonical `BrahmaClient.ts` (dry-run policy checks + canonical `brahmaHealth`/`brahmaAudit` + kill-switch/verify shortcuts), kept owner token in JS memory only, and wired 6 new Owner Control Center cards into `src/ui/BrahmaView.ts`.
- Three public GET routes left auth-unchanged awaiting owner decision: `GET /api/brahma/agent-card`, `GET /api/brahma/host/executor/ops`, `GET /api/brahma/evolution/metrics`.

Exact verification: `npm run lint` (`tsc --noEmit`) PASS (0 errors); Vite production build PASS; **344 passed, 5 failed** across all 9 Brahma suites (`autonomous` 10/10, `security` 21/21, `integration` 16/16, `gaps` 36/36, `production` 63/63, `evolution` 62/62, `master` 54/54, `rag` 47/47, `extensions` 35/40 — 5 OCR tessdata failures). Live `POST /api/brahma/verify/independent` returned 10/10 PASS.

Remaining external blockers: OCR tessdata (`eng`/`ben`), Restic drill env vars, Playwright/Chromium binary, live Server A/B access & deployment approval, Windows/Android SDK+device builds, Ollama/voice models, Spotify/Home Assistant credentials, and owner decision on the 3 public GET routes.

