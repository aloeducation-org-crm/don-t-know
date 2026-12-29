# Implementation Status (living checklist — update per stage)
Last updated: 2026-12-28 · Branch arena/0314df27-don-t-know · Base 822335a

| # | Area | Status | Evidence |
|---|---|---|---|
|0|Audit+map|PASS|tests 21/21 before changes; this doc set|
|1|AI core/conversations/providers|PARTIAL|conversations persisted live ✔; provider tests real (Ollama unreachable here = honest); Gemini path existing|
|2|Voice/vision/docs|PARTIAL|browser voice live; extract live; faster-whisper/Piper BLOCKED on env URLs|
|3|Multi-agent|PASS (core)|agent task live completed via supervisor; deploy-by-agent denied|
|4|Server A agent|PARTIAL|pair+heartbeat HMAC live ✔; telemetry real ✔; Ubuntu enrollment = owner step|
|5|GitHub/coding|PARTIAL|status/repos/analyze LIVE vs real API ✔; isolated edit flow = documented workflow (no auto-push)|
|6|Skills/Auto-Heal|PARTIAL|scan+test-run+promote+rollback ✔; auto-apply intentionally approval-gated|
|7|Hardware/Docs|PASS (core)|safety regression ✔; XLSX/PDF/MD generated+validated live ✔|
|8|Geo/HA/Spotify|BLOCKED|code real; geo egress blocked in sandbox, HA/Spotify need owner config|
|9|Companions|BLOCKED|protocol live; apps need SDK+devices|
|10|Smart home|BLOCKED|HA adapter real; needs HOMEASSISTANT_URL/TOKEN|
|11|Customer chat|PASS (core)|isolation tests + live refusals ✔; KB seeding = owner|
|12|Server B/DR|PARTIAL|pairing/backup/restore-drill ✔; failover drill NOT done (by rule)|
|13|Production|BLOCKED|needs owner approval + Server A audit; never dev-open in prod|

Rule: PARTIAL/BLOCKED never reported as PASS. Details: FINAL-ACCEPTANCE-REPORT.md.

## Gap-closure pass (2026-12-28, on top of d75d1b9)

Implemented and live-verified in sandbox (token mode):
- **Routed chat core** (`chatCore.ts`): intent classes (answer/search/read-file/config/server-op/code-edit/deploy/destructive, incl. Bengali keywords), gateway-first for ops, routed Ollama/Gemini with egress policy, injection pre-block, structured evidence. Honest failure when no verified provider (sandbox: Ollama unreachable + egress denied → `ok:false` with exact reason, never fabricated answer).
- **Streaming**: `POST /chat/stream` SSE — real Ollama `stream:true` forwarding when Ollama answers; otherwise frames the single-shot result with `streamed:false` meta (honest).
- **Semantic memory search** (`semanticMemory.ts`): Ollama embeddings when reachable (cached), else deterministic lexical scoring labeled `mode:"lexical"` with "NOT semantic" note. Sandbox verified lexical.
- **Secret guard in memory**: credential-like values refused on add/correct/import (counted in import result). Export is safe by construction.
- **Async agent queue**: bounded concurrency-2 worker, 202 + queue stats, cancel while queued, agent enable/disable config (owner-only PATCH). Supervisor health verify retained.
- **Coding workspace** (`codingWorkspace.ts`): org allowlist (`ALO_GITHUB_ALLOWED_ORGS`), real `git clone` into `data/workspaces/`, path-traversal + `.env` guards, allowlisted npm checks (test/lint/build/typecheck/check) with scrubbed env, real `git diff`, push only to new `alo/brahma/<id>` branch with owner capability token + approval creation, protected branches refused even with approval. Live-verified: clone don-t-know → write → lint PASS → diff → push 403 needsApproval.
- **Voice proxies**: transcribe/synthesize forward to owner faster-whisper/Piper services; unconfigured → 503 honest (verified live).
- **Spotify real calls**: server-side code exchange (token never returned to browser), `/v1/me`, devices, player reads. No token in sandbox → honest error.
- **Home Assistant calls**: service-call endpoint; disruptive domains (lock/climate/cover/fan/alarm) gated behind owner approval before any call (verified live: lock → 403 needsApproval).
- **POI**: real Overpass amenity search with distances (sandbox egress fails honestly; retest on Server A).
- **Hardware power**: current estimates with verified/unverified labels, budget headroom, external-supply guidance for servos/relays.
- **Auto-heal incidents**: failed/inactive services → deduped incidents with staged-only fix proposals; fixed `systemctl is-active` state parsing (inactive/failed preserved, not masked as unavailable).
- **Security Center**: `/security/events` (audit-derived denied/blocked/failed + chain state, owner-only in token mode), `/observability/requests` ring buffer, `/ready/deep`.

Tests: `test:brahma` 21 + `test:brahma:integration` 16 + `test:brahma:gaps` 36 (new) — all pass; tsc clean; build pass.

Still PARTIAL/BLOCKED (unchanged blockers): Ollama model on Server A (semantic embeddings + streaming), faster-whisper/Piper binaries, Spotify OAuth completion (needs owner browser consent), HA config, restic/podman binaries, Server B drill, Windows/Android builds, production deployment.

## Production gap closure (2026-12-28, on top of b44c052)

Baseline re-verified before changes: 21 + 16 + 36 checks PASS, tsc clean, build PASS, tree clean at b44c052. No working code removed; Security Gateway matrix preserved.

New/changed implementation (all live- or test-verified as noted):
- **Capability tokens hardened** (`securityGateway.ts`): unique jti, single-use consumption at execution points (preview verify does not consume), owner revocation list + `POST /security/revoke-capability`, expiry/scope/tamper still fail-closed. Regression: expiry (−60s ttl), tamper, wrong scope, replay-after-consume, revoked, forged revoke — PASS.
- **Production auth guard**: `productionAuthGuard()` + `server.ts` startup exit — `NODE_ENV=production` without `BRAHMA_OWNER_TOKEN` refuses to start (live-verified: FATAL before listen). Dev-open remains preview-only.
- **Spotify OAuth completion** (`spotifyOAuth.ts`): random single-use state (CSRF, 10-min), callback validation, server-side code exchange, tokens stored in `DATA_DIR/spotify-tokens.json` mode 0600, silent refresh, status endpoint leaks no token values, owner revoke deletes store. Verified against local stub accounts server (exchange → status → forced-expiry refresh → revoke). Real account connection: BLOCKED (needs owner browser consent + SPOTIFY_CLIENT_ID/SECRET/REDIRECT_URI).
- **Home Assistant completion**: service discovery (`/api/services`), single-entity verified reads, `call-verified` (pre-read → call → post-read; refuses unverified targets; expected-state comparison), disruptive domains (lock/alarm/climate/cover/fan/valve) approval-gated with single-use capability-token execution. Verified against local stub HA. Real instance: BLOCKED (credentials absent).
- **Restic API complete** (`backup.ts`): `resticInit/resticBackup/resticSnapshots/resticRestore/resticCheck` + router endpoints; restore targets locked to isolated `DATA_DIR/restores/*` with integrity parse of restored store. Sandbox drill BLOCKED by egress (release-assets.githubusercontent.com + apt archives not allowlisted; no Go toolchain) — exact Server A commands in docs/BACKUP-RESTORE.md. Config-honesty checks PASS; drill test gate `BRAHMA_RUN_RESTIC_DRILL=1` ready.
- **Podman sandbox backend** (`sandboxRunner.ts`): deterministic spec (read-only, network none, cap-drop ALL, no-new-privileges, 256MB/1CPU/64pids, payload ro bind, no host socket) + `SANDBOX_MODE=podman` fail-closed when binary missing (tested). Real container run BLOCKED in sandbox (no podman/kernel support); Server A install via `ubuntu/install-runtime.sh podman`.
- **Coding workspace hardening**: realpath symlink-escape guard (in-workspace symlink → outside refused for read+write, tested), failed-clone cleanup, owner `DELETE /coding/:wsid` (dir must be under managed root). Existing org allowlist/branch/push-approval behavior preserved.
- **Auto-heal completion**: journal evidence endpoint (allowlisted journalctl, validated service name), `verifyIncidentRemediation` — incident resolves ONLY when fresh telemetry shows service `active` (tested both directions). No auto-fix; SSH/firewall/auth/DB never touched.
- **Customer chat security**: session-id format validation (forged owner-conversation/traversal ids never adopted), Bengali + history-extraction guard patterns, per-session message cap, refusals now recorded in the SHARED audit chain (`customer:refused/blocked`, live-verified seq in /security/events). Adversarial battery (7 hostile incl. Bengali, injection, credential, history) all refused; cross-session isolation verified.
- **Runtime readiness** (`runtimeReadiness.ts` + `GET /runtime/readiness`): per-dependency installed/missing/version/service/config/resources/install/verify/rollback for ollama, faster-whisper, piper, restic, podman. Reports CURRENT host; Server A truth via enrolled agent (tooling in `ubuntu/audit-server-a.sh`).
- **Server A scripts**: `ubuntu/audit-server-a.sh` (read-only audit), `ubuntu/install-runtime.sh` (dry-run default, idempotent, `--apply` owner-run), `ubuntu/voice/whisper-service.py` + `piper-service.py` (loopback contracts matching BRAHMA proxies), systemd units. Voice services contract-tested in sandbox: whisper engine import OK (faster-whisper 1.2.1 via PyPI), model download BLOCKED by egress (HF host not allowlisted) — honest 503 paths verified; piper honest-missing verified.
- **Ollama**: client contract verified against local stub (tags/generate/embed/SSE stream chunks). Real model generation/embeddings on Server A: BLOCKED until daemon+model installed (install command recorded); lexical fallback retained and labeled.

Tests: `test:brahma` 21 + `test:brahma:integration` 16 + `test:brahma:gaps` 36 + `test:brahma:production` 63 = **136 PASS** (1 BLOCKED-not-counted: restic drill gate). tsc clean. Build PASS. `npm audit`: 5 vulnerabilities (1 moderate uuid, 4 high: unzipper via exceljs, image-size via pptxgenjs) — all fixes are breaking-major; NOT force-applied (would regress Document Studio). Remediation plan in docs/SECURITY-TEST-REPORT.md.

Production deployment: NOT performed (owner approval + Server A audit required). Server B failover: NOT activated/performed (drill needs owner approval + B audit). Windows/Android: no companion source/SDK/device in repo → BLOCKED (backend pairing APIs exist; native apps not built — not claimed).

## Master-prompt extensions (2026-12-28, on top of 8a2ec28)

Baseline re-verified: 136 checks PASS (21+16+36+63), tsc clean, build PASS at 8a2ec28. New work this pass:
- **PDF text extraction REAL** (pdfjs-dist legacy build): was the one deliberately-unavailable extraction; now extracts text layer with page meta + injection scan. Unit round-trip + live API verified; scanned PDFs honestly error.
- **Local OCR REAL** (tesseract.js v7 + provisioned eng/ben tessdata in DATA_DIR/ocr-data, gitignored; `ubuntu/install-ocr-data.sh` provisions on Server A): image extraction via `/documents/extract` with `ocrLangs` option; missing data → honest BLOCKED with exact command. Unit + live verified (eng pipeline + ben model load). Ben OCR *quality* on real Bengali handwriting/photos remains unproven — engine-level proof only, stated honestly.
- **GitHub intelligence expanded**: branches/commits/pulls/issues REST listings (validated inputs), live-verified real data for don-t-know; dashboard card 8j wired.
- **Spotify playback writes**: play (with player-state verification — never claims playing from 204 alone), pause, next, previous; Premium/active-device errors surfaced verbatim. Real playback BLOCKED pending owner-token + Premium account (code paths verified by guard/no-token tests + live honest errors).
- **Defect found & fixed**: `/ready` used removed `_vc` alias → ReferenceError 500 (missed by module-level suites; caught by live smoke). Fixed to `verifyChain()` and added HTTP-level router wiring regression checks (ready/version/spotify-play/unknown-route) to the extensions suite. Also restored a lost `getSpotifyAccessToken` import in integrations2.ts (parallel-edit race) that tsc unexpectedly did not flag — runtime tests now cover that path.

Tests: +28 extension checks → **164 total PASS** (21+16+36+63+28). tsc clean. Build PASS. Live (token mode): GitHub listings real, PDF extract real, OCR extract real, Spotify honest errors, /ready fixed.

Still BLOCKED (unchanged): Server A deployment + audit values, Server B drill, Windows/Android builds (no SDK/device/source), restic binary drill + Ollama/voice models (sandbox egress), Spotify/HA real connections (owner credentials/consent), npm audit 5 breaking-major vulns (deferred plan). Dashboard remains card-based (31-section nav from spec §24 is PARTIAL — cards cover the sections functionally; full IA restructure not done).

## Companion source + audit-chain hardening (2026-12-28, on top of 4cbbd9c)

Baseline re-verified: 164 checks PASS (21+16+36+63+28), tsc clean, build PASS at 4cbbd9c. This pass closes the §12 companion *source* gap and fixes two audit defects surfaced while testing:

- **Windows heartbeat agent** (`companions/windows/brahma_agent.py`, stdlib-only, no third-party deps): real pairing protocol (`POST /servers/pair` → `secretOnce`; heartbeat proof `HMAC-SHA256(key=UTF8(sha256_hex(secret)), "{deviceId}.{tsMs}")`, ±5 min window, device revoked → HTTP 401 → agent exits 3 permanently). Read-only by design: system info + HTTPS only, **no remote shell/desktop/control**, secret via env/file (never committed), non-HTTPS refused unless `--allow-http` (preview/dev only). **Live-verified against the real server in the sandbox**: pair → heartbeat HTTP 200 (`exit 0`) → owner revoke → heartbeat 401 → agent exit 3 with stop message; wrong secret also refused. Windows-PC installation itself remains BLOCKED (no Windows machine in sandbox) — the *protocol* is proven, the *OS packaging* is not claimed.
- **Android companion scaffold** (`companions/android/`): Gradle Kotlin DSL (`settings.gradle.kts`, root/app `build.gradle.kts`, AGP 8.2.0/Kotlin 1.9.22 pinned as examples), `AndroidManifest.xml` (INTERNET + ACCESS_NETWORK_STATE only, cleartext off, no location/contacts), framework-only `MainActivity.kt` (exact `computeProof` byte-matching the server formula, manual heartbeat button, REVOKED handling, pairing-secret input not persisted). Manifest validated as well-formed XML in sandbox. **Build BLOCKED** (no Android SDK/Gradle in sandbox) and **device acceptance BLOCKED** (no physical device/emulator) — source-complete only; README records the graduate-grade path (Keystore secret storage, WorkManager periodic heartbeat) as future work, NOT implemented.
- **Cross-language proof regression** (extensions suite, now 40 checks): pair → valid-proof heartbeat 200 → wrong-proof 401 → revoke → heartbeat 401 `revoked` (HTTP against real router), Windows agent `py_compile` clean, Android manifest XML parse, proof formula equivalence vs server `expectedProof`.
- **Audit-chain defect 1 — multi-process fork**: with a preview server AND test processes sharing `/tmp/alo-brahma-audit.jsonl`, each process kept its own `seq/lastHash` head, so appends forked the chain at seq 189 (two records with the same seq, different hashes). Production runs ONE server process, but the fork made `/ready` report a broken chain. Fix (`audit.ts`): `syncFromDisk()` before each append absorbs complete lines written by other processes (offset-tracked, dedup by seq, partial-line safe) so heads continue from the true file head. The forked historical file was rotated (evidence preserved as `/tmp/alo-brahma-audit.forked-seq189.jsonl.bak`, sandbox-only, outside repo) and tests now isolate their audit file via `BRAHMA_AUDIT_FILE`.
- **Audit-chain defect 2 — window-anchor false negative**: when the in-memory buffer (cap 500) rotates, `verifyChain()` re-verified from `GENESIS` and reported a false break. Fix: anchored verification — full-chain from GENESIS when the window starts at seq 1 (`fullChain:true`), otherwise anchored at the first buffered `prevHash` with the honest `fullChain:false` flag; real forks/tampers inside the window still fail with exact `brokenAt`.
- **§9 backup/restore drill (real, isolated)**: live snapshot create → `sha256 9b1223b0…` (70,740 bytes) → `POST /backup/verify-restore` drill parsed 12 store sections, integrity OK, live data untouched. Restic encrypted off-site drill remains BLOCKED in sandbox (binary fetch egress denied) — commands in BACKUP-RESTORE.md; snapshot drill itself is PASS.
- **pdfjs-dist CVE upgrade**: `npm audit` flagged pdfjs-dist 3.11 high (arbitrary JS execution from malicious PDFs — we process untrusted uploads). Upgraded to 4.4.168 (legacy ESM build works on Node 22; v6 needs newer `Promise.try`), extraction re-verified (unit round-trip + injection flag), and `isEvalSupported:false` set so PDF JavaScript can never execute during extraction. Remaining 5 audit vulns are breaking-major (exceljs 1.7/unzipper, pptxgenjs 4/image-size, uuid) — deferred per SECURITY-TEST-REPORT plan, not force-applied.

Tests: +12 companion/audit checks → **176 total PASS** (21+16+36+63+40). tsc clean. Build PASS. Live: Windows agent pair/heartbeat/revoke cycle real; snapshot drill real; `/ready` chain `ok:true` after fix.

Still BLOCKED (unchanged): Windows-PC install acceptance, Android Gradle build + physical-device test, Server A deployment + audit values (owner approval), Server B drill (owner approval + hardware), restic encrypted drill (sandbox egress; binary install on Server A), Ollama real model + voice models (Server A), Spotify/HA real connections (owner credentials). No PARTIAL/BLOCKED item marked PASS; companions moved source-missing → **source-complete, protocol-verified (Windows) / scaffold (Android), build+device BLOCKED**.

## Self-Evolution Engine (2026-12-28, on top of a92e966)

Baseline re-verified: 176 checks PASS (21+16+36+63+40), tsc(src) clean, build PASS at a92e966. New work: AI self-rewrite + evolution + privilege broker — implemented inside the standing security constitution (no root, no self-grant, gateway-first). Full design: docs/SELF-EVOLUTION.md.

- **ReAct loop** (`runReAct`): bounded (≤8 steps) Thought→Action→Observation over allowlisted read-only tools; every step policy-authorized; injection goal refused pre-execution. Tool selection = deterministic keyword routing (honestly NOT claimed as LLM tool-choice).
- **Planner DAG** (LLMCompiler/ReWOO patterns): compile with cycle/unknown-dep refusal; wave execution, ≤3 parallel per wave; approval-level steps skipped, dependents blocked fail-closed.
- **Tree-of-Thoughts (bounded ≤5 beams)**: deterministic scoring; denied actions −999 (never win); winner returned, never auto-executed.
- **Self-Refine** (text + code): revision accepted ONLY on verifier-score improvement (Crucible scan + sandbox execution for code — per the self-correction-limits paper). Injection text refused outright.
- **Reflexion lessons**: episodic memory (`lesson:` operational keys in the ONE memory system); secret-like lessons refused on raw input.
- **Tiered working memory** (MemGPT + Lost-in-the-Middle): first/last/pinned survive eviction.
- **Voyager skill evolution**: `evolveSkill` → Crucible stage + sandbox test; promotion stays owner-only.
- **Self-edit pipeline**: propose → isolated repo copy → baseline-diff server type-check (`tsconfig.server.json`, new; 29 pre-existing error keys disclosed — gate = zero NEW errors) → owner approval + single-use token → live apply → re-verify → byte-exact rollback on failure. Banned: gateway/policy/audit/approvals/types/server.ts/vite.config/package.json/.env/data/.git/node_modules + traversal/absolute.
- **Privilege broker**: request (auto-level refused as unnecessary; denied-level refused outright) → owner-only decide → single-use token → registered handlers (`backup.snapshot`, `memory.export` real). Deploy/install/firewall actions → honest "no executor in this environment", token NOT consumed, nothing claimed. Agent self-grant impossible (owner-only decideApproval).
- **A2A discovery**: `GET /.well-known/agent.json` + `/api/brahma/agent-card` (no secrets; declares gateway-mediated model). Dashboard card 8k wires everything.
- New policy matrix rows: `evolution-auto` (auto), `self-edit-propose` (auto), `self-edit-apply` (approval), `privilege-request` (approval). Store sections: `selfEditProposals`, `privilegeRequests`, `evolutionRuns` (additive migrate, version stays 2).

Tests: +62 evolution checks → **238 total PASS** (21+16+36+63+40+62). src tsc clean; build PASS; server-tsc baseline 29 pre-existing keys (evolution.ts contributes 0). Live smoke: agent card, ReAct trace w/ real lessons, guest 401, privilege pending, banned-path 400, plan waves completed.

Still BLOCKED (unchanged): Server A deploy/audit (owner approval), Server B drill, Android build/device + Windows-PC install, restic/Ollama/voice models (Server A), Spotify/HA real creds, broker host executors for deploy/install (Server A procedures). "Control super admin" = broker only — never root, never self-granted.

## Master acceptance pass (2026-12-28, on top of 1b2492f)

Baseline re-verified: 238 checks PASS, src tsc clean, build PASS, HEAD 1b2492f. Full audit in docs/MASTER-PROJECT-AUDIT.md; acceptance accounting in docs/FINAL-PROJECT-ACCEPTANCE-REPORT.md (verified acceptance 3/15 groups = 20%; status PARTIALLY COMPLETE — not 100%, not production-ready).

- **All 29 server TS errors fixed individually (29 → 0)**: agentTasks narrowing (capture-before-mutate), documents pdfjs type guard, github GhObj typing, ocr unknown-cast, orchestrator real bug (approval rationale was undefined → auth.rule.rationale), 20× router TS2783 runtime-identical refactors, gaps-test bug (`.item.id`), pngjs ambient test types. No strictness lowered.
- **Host Executor** (`hostExecutor.ts`): allowlisted ops only (service.status/restart argv-exec, dns.verify resolve4→lookup fallback, tls.verify cert inspection, app.health SSRF-guarded by HOST_HEALTH_URLS, backup.create/verify). Broker handlers now dispatch into it (single-use token consumed at broker; executor re-validates args, timeouts, output cap, redaction, audit). Arbitrary shell impossible by construction.
- **Knowledge Center** (`knowledge.ts`): owner-namespace ingest (text + document extraction), sha256 dedup, secret refusal, lexical search honestly labeled, owner delete/export; guest 401 in token mode. Card 8l.
- **Evolution hardening**: plan per-step timeouts + bounded retries (failed steps, attempts counted) + cancellation flag; `evolutionMetrics()` real derived counters; broker execution accepts structured args.
- **Agent-task restart recovery**: `recoverStaleTasks()` (boot mark-only; identity requeue when supplied).
- Customer isolation, security batteries: unchanged PASS. Docs set completed: MASTER-PROJECT-AUDIT, FINAL-PROJECT-ACCEPTANCE-REPORT, KNOWN-LIMITATIONS, PRODUCTION-ACCEPTANCE-GATES, DISASTER-RECOVERY.

Tests: +34 master checks → **272 total PASS** (21+16+36+63+40+62+34). tsc src clean, tsc server 0 errors, build PASS, npm audit 5 (breaking-major deferral unchanged).

Still BLOCKED: Server A audit/deploy (owner approval), Server B drill, Ollama/voice/restic installs (Server A), real Spotify/HA creds, Android build/device + Windows-PC, PR-create API, MQTT listener, PostgreSQL backend. No PARTIAL/BLOCKED item marked PASS.

## Master pass 2 (2026-12-28, on top of 2311e76) — PR creation, circuit breaker, load evidence

Baseline re-verified: 272 checks PASS at 2311e76, TS clean both configs, build PASS. New work closing audit gaps (nothing fabricated; live side-effects avoided where they'd touch the owner's real repo):

- **GitHub PR creation** (`githubCreatePull` + `createWorkspacePullRequest` + `POST /coding/:wsid/pull-request`): real `POST /repos/:owner/:repo/pulls` via ghJson; pre-network validation (repo format, title, head≠base, branch charset); workspace path mirrors push approval discipline (preview verify → owner approval created 403 → single-use token consumed inside); head is always the pushed `alo/brahma/{wsid}` branch; merge is never performed by BRAHMA. **Live evidence:** unknown workspace 404; no-token → 403 `needsApproval` with real approval `apr-dcc3b0c5`; bogus-repo probe → honest GitHub 404/no-token error, nothing created. A real PR was deliberately NOT created on don-t-know (owner repo; needs owner's explicit go-ahead).
- **Auto-heal circuit breaker** (`serverAgent.ts`): per-service remediation initiations capped at 3/hour (`remediationLog`, additive store section); 4th `requestIncidentFix` refused with breaker-open error + denied audit. No restart loops possible through this path. Tested (allow×3 → open → refuse).
- **Voice evidence**: real generated WAV (PCM sine, base64) → transcribe returns honest `FASTER_WHISPER_URL not configured`; Bangla synthesize → honest `PIPER_TTS_URL not configured`. No transcript/Bangla-voice claim (models still BLOCKED on Server A).
- **Load probe** (`scripts/load-probe.mjs`, read-only endpoints): sandbox container, concurrency 20 × 20 req/endpoint × 3 endpoints = 60 requests, **0 errors**, wall 145ms; p50: /ready 36ms, /evolution/metrics 30ms, /agent-card 12ms (p95 ≤60ms). Sandbox-only numbers — explicitly NOT a production capacity claim and no 500-user claim is made.

Tests: +11 master checks → **283 total PASS** (21+16+36+63+40+62+45). TS src+server 0 errors. Build PASS. Acceptance accounting unchanged: still PARTIALLY COMPLETE, verified 3/15 groups (20%) — PR *live-creation* and live auto-heal remain owner/environment-gated, so F/Auto-Heal stay PARTIAL (stronger, not promoted).

Still BLOCKED: Server A audit/deploy, Server B drill, Ollama/voice/restic installs, real Spotify/HA creds, Android build/device + Windows-PC, MQTT listener, PostgreSQL backend, npm breaking-major upgrades.

## External gateways + live self-edit demo (2026-12-28, on top of b4b60c9)

Baseline: 283 checks PASS at b4b60c9. Owner-supplied repos fetched and evaluated (content quoted from the actual pages, not assumed):

- **LiteLLM + OpenHinge integrated** as first-class optional providers in `providers.ts` (`litellm`/`openhinge`): `/v1/models` status probe, `/v1/chat/completions` test path, eco/standard routing prefers a verified gateway — guarded so only loopback/private-LAN bases (or egress-permitted classes) qualify, secret-class egress policy intact. Env: `LITELLM_BASE_URL/API_KEY/MODEL`, `OPENHINGE_BASE_URL/API_KEY/MODEL` (.env.example documented). Stub-contract verified (9 master checks): unconfigured honesty, probe, both test calls, routing preference, secret-class loopback allowed, remote-gateway non-preference, /v1 normalization. Real gateway installs remain owner-run on Server A.
- **Moyai evaluated, not adopted**: K8s+Temporal+Postgres coding-agent platform — architecture mismatch with single-host Server A and would duplicate BRAHMA's gateway/workspace/queue. Pattern alignment documented in SELF-EVOLUTION.md.
- **Live self-edit demo via real API**: full propose→staged-check→approval→token→apply→verify→revert cycle on `docs/SELF-EVOLUTION.md`; file byte-identical afterwards (proposal/approval IDs in SELF-EVOLUTION.md). One real bug caught by server tsc during this work (`model` TDZ shadowing in testProvider) and fixed.

Tests: +9 master gateway checks → **292 total PASS**. TS clean both configs. Acceptance unchanged: PARTIALLY COMPLETE, verified 3/15 (20%). Still BLOCKED: real gateway/AI model installs, Server A/B gates, devices, real OAuth creds.

## Production RAG pass (2026-12-28, on top of 224001b)

Owner master prompt (Production-First RAG roadmap 01–17) executed additively — no existing module replaced or deleted; baseline re-verified (224001b, 292 PASS) before changes.

- **New `server/brahma/rag.ts`**: paragraph/sentence chunking with overlap; persistent chunk index in unified store (`ragChunks`, additive — existing files migrate with empties); BM25 lexical always + cosine over REAL Ollama embeddings only when a provider responds (mode honestly `lexical` otherwise — stub-contract tested hybrid); metadata/tag/source/doc filtering; heuristic reranker (documented); deterministic query rewriting (stopwords + bn/en synonyms, expansions reported); grounded generation with `[n]` citations, context cap, routed provider fallback, labeled extractive degrade when no LLM reachable; insufficient-evidence refusal (no fabrication).
- **Tenant isolation:** `namespace` (owner/customer) enforced inside retrieval; customer chat now retrieves only the customer namespace; knowledge delete/eviction purges chunks; customer KB posts index into customer namespace; boot backfill indexes pre-RAG content (live smoke found 2 pre-existing owner chunks).
- **Ingestion workers (§17):** persisted jobs (`ingestionJobs`) with progress, attempts, dead-letter after max attempts, honest retry refusal for dead jobs, boot recovery requeue (restart-simulated in tests), worker status endpoint. Text ≤120k chars, documents ≤~3MB encoded async (larger via sync knowledge route).
- **Evaluation (§12):** `POST /rag/evaluate` computes precision@k/recall@k/hit-rate/latency live; empty cases → honest zeros.
- **Documents:** NEW real HTML→text extraction (script/style stripped); video ingestion now returns explicit BLOCKED (no ASR configured — no fabricated transcripts).
- **API/UI:** 8 routes under `/rag/*` (token-gated writes, guest 401 token-mode, rate-limited search/answer); dashboard card 8m wired to real APIs; branding updated to **ALO AI Assistant · ALO LABS** (browser title/og, dashboard intro) with internal `ALO BRAHMA` identifiers retained.
- **NeMo Guardrails (§14B):** evaluated, NOT integrated — native gateway already provides input/output/tool/conversation rails; a second Python policy system would duplicate controls and mismatch the single-process Node host. Rationale + revisit triggers: `docs/NEMO-GUARDRAILS-EVALUATION.md`.

**Verification:** new `tests/brahma-rag.test.ts` **47 PASS**; full regression **339 PASS, 0 failed** (21+16+36+63+40+62+54+47); TS 0/0 both configs; build PASS. Live smoke: ingest job completed → lexical search hit → grounded extractive answer cited → eval precision/recall computed → /chat citations → guest 401 → customer chat NO_LEAK.

**Honest status:** capability map in `docs/PRODUCTION-RAG-AUDIT.md`. Overall acceptance unchanged — **PARTIALLY COMPLETE, verified 3/15 (20%)**. Real LLM/semantic/ASR/pgvector/Server-A-B items remain owner/install-gated BLOCKED aspects; nothing deployed to production.

## Autonomous AI Engineering Platform pass (2026-12-29)

- **Workspace & lockfile disclosure:** This workspace has **no `.git` repository** (not connected to `aloeducation-org-crm/don-t-know`, no branch `arena/aad00408-don-t-know`, no commit `25c2d49`, no PR #3). `bun install --frozen-lockfile --dry-run` exits `0` (`package.json` `docx: ^9.21.0` matches `bun.lock`).
- **Auth preserved (awaiting owner decision):** Three public GET routes remain auth-unchanged: `GET /api/brahma/agent-card`, `GET /api/brahma/host/executor/ops`, and `GET /api/brahma/evolution/metrics`. Legacy `server/brahmaCore.ts` remains unmounted.
- **Persistent token state & anti-rogue controls:** `consumedTokens` and `revokedTokens` now persist in `data/brahma-store.json` (atomic replace, pruned by `exp`). Added global Emergency Kill Switch and per-agent Quarantine enforced in `orchestrator.ts`, `agentTasks.ts`, `mcpPlatform.ts`, `a2aBus.ts`, and `browserSessions.ts`.
- **New canonical modules (registered in `router.ts` and `evolution.ts` `BANNED_EXACT`):**
  - `server/brahma/mcpPlatform.ts` — approved local namespace MCP registry (ports 9201–9204), remote TLS enforcement, poisoning/shadowing/injection scanning, SHA-256 rug-pull auto-quarantine, and scope authorization.
  - `server/brahma/a2aBus.ts` — 20-agent platform registry (`PLATFORM_AGENTS_20`), HMAC-SHA256 signed envelopes, persistent replay nonces, strict no-privilege-escalation checks, and cancellation.
  - `server/brahma/browserSessions.ts` — isolated session records, private/loopback/metadata IP URL blocking, executable download blocking, indirect prompt-injection scanning, sensitive-action approval gating, and honest Playwright status (`playwrightInstalled: false`).
  - `server/brahma/engineeringControls.ts` — Code Tier Classifier (`A`–`F`) and 10 deterministic non-LLM independent verification checks (`IV-01`–`IV-10`).
- **Frontend cleanup & wiring:** Deleted stale `src/ui/BrahmaDashboardView.ts`, removed duplicate `'brahma'` subfilter branch in `src/ui/HudOverlay.ts`, migrated `src/index.ts` voice handlers to canonical `BrahmaClient.ts` (dry-run policy checks, canonical `brahmaHealth`/`brahmaAudit`, kill-switch and verification voice shortcuts), kept owner session token strictly in JS memory (`src/services/BrahmaClient.ts`), and added 6 new Control Center cards to `src/ui/BrahmaView.ts`.
- **Verification results (exact runs):**
  - `npm run test:brahma:autonomous` → **10 passed, 0 failed**
  - `npm run test:brahma` → **21 passed**
  - `npm run test:brahma:integration` → **16 passed**
  - `npm run test:brahma:gaps` → **36 passed, 0 failed**
  - `npm run test:brahma:production` → **63 passed, 0 failed** (`restic real drill: BLOCKED` pending env vars)
  - `npm run test:brahma:evolution` → **62 passed, 0 failed**
  - `npm run test:brahma:master` → **54 passed, 0 failed**
  - `npm run test:brahma:rag` → **47 passed, 0 failed**
  - `npm run test:brahma:extensions` → **35 passed, 5 failed** (all 5 failures: missing `eng`/`ben` Tesseract OCR tessdata in `/app/applet/data/ocr-data` — install via `bash ubuntu/install-ocr-data.sh` on Server A).
- **Live HTTP verification on port 3000:** All new endpoints returned HTTP 200; `POST /api/brahma/browser/check-url` blocked `169.254.169.254`; `POST /api/brahma/coding/classify-tier` returned Tier `D` for `securityGateway.ts`; `POST /api/brahma/verify/independent` returned **10/10 PASS**.
- **Unresolved external blockers:** Server A/B live access & deployment, Restic encrypted drill env vars, Tesseract OCR tessdata (`eng`/`ben`), Playwright/Chromium runtime, Windows/Android device/SDK builds, Ollama/voice model provisioning, Spotify/Home Assistant real credentials, and owner decision on the 3 public GET routes.

