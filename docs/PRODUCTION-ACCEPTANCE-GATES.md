# Production Acceptance Gates — ALO BRAHMA

Date: 2026-12-28 · Rule: **no gate may be marked PASS without evidence attached.** Deployment, failover, and production changes stay BLOCKED until the owner approves each stage.

## Gate 0 — Repository readiness (VERIFIED)
- [x] 272 automated checks PASS (7 suites) — evidence: FINAL-PROJECT-ACCEPTANCE-REPORT.md
- [x] TypeScript clean (src + server; 29 pre-existing errors individually fixed)
- [x] Production build PASS · lint PASS
- [x] Security constitution intact (matrix, tokens, audit, injection, isolation batteries)

## Gate 1 — Server A audit (BLOCKED: owner approval + access)
- [ ] `ubuntu/audit-server-a.sh` run read-only; results recorded (OS/CPU/RAM/disk/ports/services/TLS/DNS/firewall/backups)
- [ ] Storage + capacity confirmed for local models/voice within 1.2–2.7GB app budget targets
- [ ] Existing services inventory confirmed (no blind Nginx overwrite; additive deploy only)

## Gate 2 — Backups before any change (PARTIAL)
- [x] Snapshot + isolated restore drill verified (sandbox)
- [ ] Restic repo initialized off-site; first encrypted backup + `restic check` + isolated restore drill on Server A
- [ ] DB/app/config backup contents verified with sha256 + restore duration recorded

## Gate 3 — Secrets & auth (BLOCKED: owner action)
- [ ] `BRAHMA_OWNER_TOKEN` set via 0600 env/systemd-creds (production mode refuses dev-open — verified FATAL-exit)
- [ ] Provider/GitHub/HA/Spotify secrets server-side only; rotation path documented
- [ ] `HOST_EXECUTOR_SERVICES` + `HOST_HEALTH_URLS` allowlists configured deliberately

## Gate 4 — Staging acceptance (BLOCKED: Server A)
- [ ] Ollama real model: generate + embeddings + SSE streaming verified; lexical fallback re-test labeled
- [ ] Voice: faster-whisper transcribe (bn+en sample) + Piper synth verified with real audio files
- [ ] Podman sandbox real run (or documented subprocess acceptance with limits)
- [ ] Host Executor: one approved service.status/restart cycle on a named test unit, audited end-to-end

## Gate 5 — Production deployment (BLOCKED: explicit owner approval)
- [ ] Additive deploy plan reviewed (no existing config overwrite; rollback = previous snapshot + unit revert)
- [ ] TLS + DNS verified (executor tls.verify/dns.verify evidence)
- [ ] Health checks green post-deploy (`/ready`, `/ready/deep`, app routes) — success only after real responses
- [ ] Rollback tested once in staging before production

## Gate 6 — Server B drill (BLOCKED: owner approval + hardware)
- [ ] B enrolled; capacity/dependency/data-consistency checks recorded
- [ ] Drill: restore to B staging → health + traffic-routing verification (no prod traffic switch)
- [ ] Failover remains DISABLED until drill report is PASS; failback procedure rehearsed

## Gate 7 — Customer surface (PARTIAL → VERIFIED at isolation level)
- [x] Adversarial isolation batteries pass (injection/session-forge/traversal/credential/history/Bengali)
- [ ] alamin.info routing/TLS confirmed on Server A (owner DNS/Nginx window)

Current overall: **Gate 0 VERIFIED; Gates 1,3,4,5,6 BLOCKED; Gate 2 PARTIAL; Gate 7 PARTIAL.** Production status remains **PARTIALLY COMPLETE** until Gates 1–6 evidence exists.
