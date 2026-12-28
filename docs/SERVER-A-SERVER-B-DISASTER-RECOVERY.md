# Server A / Server B & Disaster Recovery
A = primary (existing live projects; do not disrupt). B = standby/worker (Core 2 Duo: no heavy LLM/multi-browser). Stage 1: A telemetry+heartbeat LIVE protocol. Stage 2: B pairing supported (platform=server-b) after fresh owner audit — not assumed ready.
Failover: NOT enabled automatically. Required before any claim: replicated DB consistency, state replication test, routing/DNS plan, split-brain prevention (single-writer), controlled takeover drill, rollback. Until then: B failure does not affect A; A failure → manual owner-led recovery from Restic/snapshot + documented runbook. ABAC blocks manual destructive actions from B identity.

## Production gap closure — DR status (2026-12-28)

Server B failover: **NOT activated, NOT drilled.** No claim that Server B can take over Server A workloads.

What exists today:
- Server Agent protocol (pairing secret issued once, HMAC heartbeat with replay guard, telemetry reports) — usable for a SEPARATE Server B audit when the owner enrolls the B agent. Audit script: `ubuntu/audit-server-a.sh` (run on B with output reviewed; sandbox/dev hosts never substitute for B hardware facts).
- Backup paths: JSON snapshot bundle (works anywhere) + restic encrypted repo implementation (drill pending binary on Server A/B — see BACKUP-RESTORE.md).

DR design targets (NOT measured — must be validated by drill before any PASS):
- RPO target: ≤24h (daily restic snapshot off-host) once drill passes; current proven RPO: last manual snapshot only.
- RTO target: ≤4h manual rebuild on Server B (install deps → restore restic → start alo-brahma) — unproven until drilled.
- Replication: NONE live. Split-brain prevention: single-writer rule — Server B stays passive (no DB writes, no DNS) until owner-approved, rehearsed cutover; on cutover, Server A must be stopped/fenced first (or B promoted only after A confirmed down) so both never write the same store. DNS/routing change = owner manual step at drill time.
- Required B audit before any drill: CPU/RAM/storage (B is reported old — likely unsuitable for LLM models; B would serve gateway/memory/chat-fallback only), Ubuntu version, network/Tailscale reachability, restic repo access, dependency install via `ubuntu/install-runtime.sh`.

Drill gate: explicit owner approval + B audit + restic restore PASS on A first. Until then Server B readiness = BLOCKED (infrastructure/approval), by design.
