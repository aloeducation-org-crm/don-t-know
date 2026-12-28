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
