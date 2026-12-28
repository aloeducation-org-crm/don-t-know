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
