# Production Acceptance Gates — ALO BRAHMA

Rule: **no gate is PASS without attached evidence** (a command, a test name, or a recorded
host output). Source presence is not evidence. A gate that needs Server A, a device, a
provider account or an owner decision stays BLOCKED until that evidence exists.

Status values: PASS (evidence attached), PARTIAL (some evidence, some missing), BLOCKED
(needs something not available here), NOT RUN (not attempted), FAIL.

Evidence snapshot: branch `arena/aad00408-don-t-know`, commit `22963f9` (documentation on top of
`fd4b56b`). Full gate run in the sandbox: typecheck (frontend and server) exit 0,
lint exit 0, `npm test` 14/14 suites exit 0, `npm run build` exit 0.

## Gate 0 — Repository readiness: PASS (sandbox evidence)

- [x] `npm test`: 14/14 suites, exit 0. Check counts: brahma-security 21, legacy brahma (TAP) 9,
      integration 16, gaps 36, production 63, rag 47, evolution 62, master 54, extensions 42,
      platform-server 108, platform-tokens 24, platform-persistence 23, platform-approvals 24,
      platform-dashboard-adapters 19. Total 548 checks, 0 failed.
      (Earlier documents cite "272 checks" from before the remediation pass; that number is obsolete.)
- [x] Typecheck: `npm run typecheck` (frontend `src/**` and server `server/**`, `server.ts`, `tests/**`) exit 0.
- [x] Lint: `npm run lint` exit 0 (TypeScript checks; no style rule set).
- [x] Build: `npm run build` exit 0 (chunk-size warning only).
- [x] Route inventory: every parsed BRAHMA route (158), zara route (25) and `/api` route in `server.ts`
      is classified and probed anonymously (`platform-server`).
- [x] CI strict run (`frozen_lockfile=true`) passed on `06b63c0` (run 52499272363, all steps).
- [x] CI on `fd4b56b`: push run 52500827577 and PR run 52500834791, all steps success (frozen install,
      typecheck, lint, test, build).
- [x] CI on `22963f9`: push run 52501841504 and PR run 52501847401, all steps success.

## Gate 1 — Server A audit: BLOCKED (owner access and approval)

- [ ] `ubuntu/audit-server-a.sh` run read-only and reviewed by the owner.
- [ ] Capacity for local models and voice confirmed against the app budget.
- [ ] Existing services inventory confirmed; deployment confirmed additive.

## Gate 2 — Backups and recovery: PARTIAL

- [x] Local snapshot with `backup.create`, and an isolated restore-integrity drill with `backup.verify`
      (tested in `brahma-master`; live data untouched).
- [x] Corruption, quarantine, copy-only migration and no-overwrite behaviour for persistent stores
      (`platform-persistence` 23 checks; `platform-approvals` corruption checks).
- [ ] Restic repository initialised off-site; first backup, `restic check`, isolated restore on Server A.
      **BLOCKED**: `restic` is not installed in the verification environment.
- [ ] Backup contents verified with sha256 manifest on the target host.

## Gate 3 — Secrets and authentication: PARTIAL

- [x] Production refuses to start without `BRAHMA_OWNER_TOKEN` (FATAL exit before listen; checked live in sandbox).
- [x] HMAC secret ≥ 32 chars enforced; development uses an ephemeral secret; status never shows the value.
- [x] Secret values do not appear in refusal output (`platform-server`).
- [x] Rotation procedure written: `docs/security/SECRETS-ROTATION.md`.
- [ ] Owner-run rotation rehearsal on the target host. **BLOCKED** (owner access).
- [ ] `HOST_EXECUTOR_SERVICES` and `HOST_HEALTH_URLS` set deliberately on the target. **BLOCKED** (owner).

## Gate 4 — Authorization, capabilities and approvals: PASS (sandbox evidence)

- [x] Default-deny route gate; agent class limited to the device heartbeat with an HMAC proof and replay guard.
- [x] Capability tokens: 300 s maximum, single-use, durable revocation and replay state across restart,
      action/audience/payload/subject binding (`platform-tokens` 24, `platform-approvals` 24, `brahma-production`).
- [x] Approvals: payload SHA-256 binding, owner-only decision, 15-minute pending TTL,
      execution window, single use, AI self-approval refused, server-side level (`platform-approvals`).
- [x] Policy evaluation is side-effect-free, including over HTTP (`platform-server`).
- [x] Live production boot in the sandbox (`NODE_ENV=production`, `BRAHMA_SERVER=A`, `TRUST_PROXY=1`, temp data dir):
      `/api/brahma/ready` 200; anonymous `audit`, `host/executor/ops`, `evolution/metrics`, `policy/evaluate`,
      `/api/mcp/projects` 401; anonymous `/api/brahma/agent-card` keys `name,description,version,protocol,authentication`
      only; heartbeat without proof 401; data dir 700; audit file 600; secret values in the log 0 matches.
      (Run on the sandbox only, not on Server A.)
- [ ] Owner-approved end-to-end action on a real host (for example a named test service restart). **BLOCKED** (owner, Server A).

## Gate 5 — Staging and live provider acceptance: BLOCKED

- [ ] Gemini live success path (assistant answer, TTS). **BLOCKED**: no API key in the sandbox. Error paths verified.
- [ ] Ollama generate, embeddings and streaming with a real local model. **BLOCKED**: not provisioned here.
- [ ] Voice: faster-whisper and Piper with real audio. **BLOCKED**: services not running here.
- [ ] Podman sandbox real run (or documented limits). **BLOCKED**: not provisioned here.

## Gate 6 — Dashboard: PARTIAL

- [x] Dashboard controls call real endpoints; no fabricated metrics (adapters in `BrahmaClient.ts`; `platform-dashboard-adapters` 19 checks).
- [x] Approval rows show the exact action, level, payload hash, expiry and payload.
- [x] Policy evaluation and approval creation are separate actions.
- [ ] Rendering and clicks in a real browser. **NOT RUN** in this environment.

## Gate 7 — Production deployment: BLOCKED (owner approval)

- [ ] Owner approves each stage (D1 in `docs/PRODUCTION-DEPLOYMENT.md`).
- [ ] Additive deploy plan reviewed; rollback rehearsed in staging.
- [ ] Post-deploy checks in `docs/PRODUCTION-DEPLOYMENT.md` §5 recorded with results on the target.
- [ ] TLS and DNS verified on the target. **BLOCKED** (no DNS or TLS change made here).

## Gate 8 — Server B and high availability: BLOCKED

- [ ] Server B enrolled and drill performed. **BLOCKED** (owner approval, hardware).
- [ ] Failover is **disabled**. No high-availability or failover claim is made. It may be enabled only after
      replication, consistency, routing, recovery and failover tests all pass on real hosts.

## Gate 9 — Customer surface: PARTIAL

- [x] Adversarial isolation suites (injection, session forgery, traversal, credential, history, Bengali)
      pass in the sandbox (`brahma-production`, `brahma-gaps`, `brahma-security`).
- [ ] Public routing and TLS for the customer domain confirmed on Server A. **BLOCKED** (owner DNS and Nginx window).

## Gate 10 — Platform checks outside the Brahma server: NOT RUN / BLOCKED

- [ ] Android companion build and acceptance. **BLOCKED** (no Android SDK or device).
- [ ] Windows companion acceptance. **BLOCKED** (no Windows machine).
- [ ] Systemd unit started under systemd on a host. **NOT RUN** (the unit was verified only as the same command run directly).

## Gate 11 — Supply chain and CI: PARTIAL

- [x] Lockfile is refreshed and frozen in CI; `frozen_lockfile=false` is not the default.
- [x] Strict CI run passed on `06b63c0` (run 52499272363).
- [ ] Owner approval of the lockfile change set (D2). **OWNER-DECISION**.
- [ ] Advisory scan of the locked tree. **NOT RUN** (owner action before deployment).

## Overall

Gates 0, 4 are PASS on sandbox evidence. Gates 2, 3, 6, 9, 11 are PARTIAL. Gates 1, 5, 7, 8, 10 are
BLOCKED or NOT RUN. **Production readiness: NOT READY for deployment.** The repository is in a
reviewable state, and the remaining gates need owner decisions and host evidence.
