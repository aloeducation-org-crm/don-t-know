# ALO AI Assistant (ALO BRAHMA) — Pass 3 Production Acceptance Report

## Environment Scope & Honesty Disclosure
- **Workspace audited:** local container workspace (`/app/applet`)
- **Git / PR references:** **Not present locally.** There is no `.git` directory in this workspace (`git status` reports not a git repository), so branch `arena/aad00408-don-t-know`, reported HEAD `859abba`, lockfile commit `06b63c0`, and PR #3 could not be inspected or verified here.
- **Unmodified restrictions honored:** Did not merge any PR, deploy, touch Server A/B, change DNS/firewall/SSH, rotate secrets, delete existing data, alter `bun.lock`, or modify auth on the 3 owner-decision public GET routes (`GET /api/brahma/agent-card`, `GET /api/brahma/host/executor/ops`, `GET /api/brahma/evolution/metrics`).

---

## Pass 3 Acceptance Matrix (Priorities 1–10)

| Priority | Area | Repo Status | Host / Live Status | Evidence |
|---|---|---|---|---|
| 1 | Durable State Reliability | **COMPLETE** | **PARTIAL** (container tested; Ubuntu host pending) | Cross-process `wx` file locks (`withFileLock`), fsync + atomic rename, orphan temp cleanup, persisted approvals (`store.approvals`), fail-closed corruption handling (archives corrupt JSON, recovers from `brahma-store.last-good.json`, throws `FATAL` in `NODE_ENV=production` without backup), serialized `audit.jsonl` with exact byte-offset tracking. Proven via 2 back-to-back runs of `test:brahma:pass3` (6 racing processes consume 1 token; 6 concurrent approval writers = 0 lost updates; 5×4 concurrent audit appends = 20 unique monotonic seqs & intact hash chain). |
| 2 | Execution Recovery (`service.restart`) | **COMPLETE** | **BLOCKED** (no `systemd` / Server A here) | Split `service.status` / `service.restart`; pre/post `systemctl is-active` checks, bounded timeout (5s–120s), failure classification (`none | timeout | unavailable | exited-nonzero | post-restart-unhealthy`), optional allowlisted `healthUrl` check, `rollbackEligible: false`, `autoRollbackPerformed: false`, `requiresOwnerApprovalForRecovery`, structured `recoveryActions`, and full audit evidence. Tested honestly in container without `systemd`. |
| 3 | Independent Security Review | **COMPLETE** | **PARTIAL** (lockfile advisories pending owner approval) | Hardened router baseline rate limiting (240/min global, 30/min approval decide & customer chat, 60/min capability verify); gated 14 owner-private GET routes with `denyGuestInTokenMode`; expanded `redactSecrets()` to catch hyphenated/underscored `sk-*` keys (`sk-proj-*`, `sk-ant-*`), `github_pat_*`, and Slack `xox*` tokens; added approval SHA-256 payload integrity check & capability token `expectedPayloadHash` binding. The 3 public GET routes remain `200`. Lockfile has 4 transitive advisories reported below (not auto-changed). |
| 4 | Dashboard Acceptance | **PARTIAL** (builds & serves cleanly) | **BLOCKED** (no browser/Playwright/Chromium) | `vite build` + `tsc --noEmit` succeed and port 3000 responds (`curl` verified). Real browser rendering, clicks, layout, and console verification could **not** be run because neither Playwright nor Chromium is installed in this container. |
| 5 | Backup & Recovery | **COMPLETE** | **BLOCKED** (no Restic binary or off-site target) | Atomic `0600` snapshots with payload manifest + `auditHead`, optional AES-256-GCM encryption (`BACKUP_ENCRYPTION_KEY`), real SHA-256 checksum comparison in `verifySnapshotRestore()`, retention pruning (`BACKUP_RETENTION_COUNT`, default 30), and tamper/wrong-key/missing-key rejection verified in `test:brahma:pass3`. Off-site Restic backup/restore drill remains **BLOCKED** (no `restic` binary, `RESTIC_REPOSITORY`, or off-site host configured). |
| 6 | AI Provider Verification | **COMPLETE** | **PARTIAL** (no live Ollama/cloud keys in container) | `ALO_ALLOW_CLOUD_EGRESS` defaults off (`personal`, `project`, `secret` blocked from cloud egress); local-first routing preserved; upstream HTTP errors now redact secrets before logging/returning (verified against stubbed 401 server echoing an `sk-proj-*` key). Live Ollama, OpenAI, Anthropic, and Gemini calls remain **BLOCKED** until credentials/local runtime are provided on Server A. |
| 7 | External Components | **COMPLETE** | **NOT IMPLEMENTED** (by owner rule) | Atlas not integrated (awaiting owner repository URL). Plannotator stays feedback-only. RSCode remains rejected. |
| 8 | Legacy Migration | **COMPLETE** (audit & plan) | **PARTIAL** (migration deferred safely) | Callers inspected (see plan below). Active UI (`src/ui/BrahmaView.ts`) kept untouched; unused/test-only legacy files documented for safe staged removal. |
| 9 | Lockfile & CI | **PARTIAL** (reported honestly) | **BLOCKED** (no `.git`, no `.github/workflows/`) | Only `bun.lock` exists (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `.github/workflows/` absent). `bun install --frozen-lockfile --dry-run` exits `0` (`8.00ms`). `bun audit` found 4 transitive vulnerabilities (see below). Zero lockfile edits made pending owner approval. |
| 10 | Final Acceptance | **COMPLETE** (code & tests) | **PARTIAL** (host/browser/external items blocked) | All 10 automated suites run; 354 passed, 5 failed (all 5 pre-existing OCR tessdata failures in `test:brahma:extensions`). |

---

## Real Defects Caught & Fixed During Pass 3 Verification
1. **Approval store was in-memory only** (`approvals.ts`): migrated to locked persistent `store.approvals` with SHA-256 canonical payload integrity hash and capability-token payload hash binding.
2. **Silent store wipe on JSON corruption** (`store.ts`): replaced silent reset with fail-closed corruption archiving (`brahma-store.corrupt-<ts>.json`), validated `brahma-store.last-good.json` recovery, and `FATAL` exit in `NODE_ENV=production` when no valid backup exists.
3. **Audit chain initialization race** (`audit.ts`): real 5-process race test caught a `19 !== 20` duplicate `seq` caused by separate `readFileSync` and `statSync` calls at module load. Fixed with exact byte-length offset tracking and strict serialization on lock contention (re-verified 20/20 unique, intact chain).
4. **Backup checksum check was a no-op** (`backup.ts`): previously only checked digest length > 0; now verifies recorded SHA-256 against the actual payload, supports optional AES-256-GCM encryption, and enforces snapshot retention.
5. **Secret redaction missed hyphenated API keys** (`securityGateway.ts`): Pass 3 provider error test caught `sk-proj-*` leaking past `sk-[0-9A-Za-z]{16,}`. Expanded pattern to cover hyphenated/underscored `sk-*`, `github_pat_*`, and Slack `xox*` keys.
6. **Owner-private GET routes readable in token mode** (`router.ts`): gated 14 owner-private GET routes behind `denyGuestInTokenMode` while preserving the 3 owner-decision public GET routes.
7. **Baseline rate limiting missing on router** (`router.ts`): added 240 req/min global limiter plus tighter limits on approval decisions (30/min), capability verification (60/min), and customer chat (30/min).

---

## Legacy Caller Audit & Migration Plan (Priority 8)
| Module | Current Callers | Status | Recommended Next Step |
|---|---|---|---|
| `src/ui/BrahmaView.ts` (53 KB) | `src/ui/HudOverlay.ts:65,1058` | **ACTIVE** | Do **not** delete. Keep as active Control Center UI. |
| `server/brahma/index.ts` (450 B) | 0 callers across `src/`, `server/`, `tests/`, `server.ts` | Unused barrel | Safe to remove in a dedicated cleanup PR after owner approval. |
| `server/brahmaCore.ts` (44 KB) | `tests/brahma.test.ts:22` (unmounted from `server.ts`) | Legacy test-only | Port `tests/brahma.test.ts` assertions to canonical `server/brahma/*` modules, run regressions, then remove. |
| `server/brahmaSecurityGateway.ts` (23 KB) | `server/brahmaCore.ts:25`, `tests/brahma.test.ts:16` | Legacy test-only | Remove together with `server/brahmaCore.ts` once `tests/brahma.test.ts` is migrated. |

---

## Lockfile & Dependency Advisories (Priority 9 — Unmodified)
- **Lockfile present:** `bun.lock` only (no `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, or `.github/workflows/`).
- **Dry-run status:** `bun install --frozen-lockfile --dry-run` exits `0`.
- **Reported advisories (`bun audit` — 4 total: 3 high, 1 moderate):**
  - `image-size@1.2.1` (via `pptxgenjs > image-size`) — HIGH `GHSA-5p2g-fcmc-qvqq`, HIGH `GHSA-w3rx-r6r6-pgpr` (DoS loops on malformed JXL/HEIF/ICNS images).
  - `unzipper@0.10.14` (via `exceljs > unzipper`) — HIGH `GHSA-2756-j7rr-9464` (Zip Slip sibling-prefix bypass).
  - `uuid@8.3.2` (via `exceljs > uuid`) — MODERATE `GHSA-w5hq-g745-h8pq` (missing buffer bounds check `<11.1.1`).
- **Owner decision required:** No lockfile or dependency upgrades were applied automatically. Approve either `bun` override/upgrade testing for `pptxgenjs`/`exceljs` transitive deps or replacing the affected generators.

---

## Off-Site Backup / Restic Procedure (Host Action Required)
1. Install Restic on Server A (`apt install restic`) and provision an encrypted off-site repository (`RESTIC_REPOSITORY` + `0600` password file `RESTIC_PASSWORD_FILE`).
2. Configure `BACKUP_ENCRYPTION_KEY` for local snapshots if storing bundles on shared disks, and optional `BACKUP_RETENTION_COUNT` (default `30`).
3. Run `POST /api/brahma/backup/restic/init`, `backup`, `check`, and isolated `restore` (`DATA_DIR/restores/` — never overwrites live data).
4. Record the off-site snapshot ID, checksum, and restored section count before marking disaster recovery complete.

---

## Test Suite Summary (Post-Pass-3 Verification)
- `test:brahma:pass3`: **10 passed, 0 failed** (verified 2× consecutively)
- `test:brahma:autonomous`: **10 passed, 0 failed**
- `test:brahma`: **21 passed, 0 failed**
- `test:brahma:integration`: **16 passed, 0 failed**
- `test:brahma:gaps`: **36 passed, 0 failed**
- `test:brahma:production`: **63 passed, 0 failed**
- `test:brahma:evolution`: **62 passed, 0 failed**
- `test:brahma:master`: **54 passed, 0 failed**
- `test:brahma:rag`: **47 passed, 0 failed**
- `test:brahma:extensions`: **35 passed, 5 failed** (5 pre-existing OCR `eng`/`ben` tessdata missing failures)
- **Totals:** **354 passed, 5 failed**
- **Build & Typecheck:** `vite build` PASS, `tsc --noEmit` PASS
- **Live Port 3000 Checks:** `/api/brahma/ready` `200` (`storeHealth.status: "ok"`, `auditChainOk: true`), `POST /api/brahma/verify/independent` `10/10 PASS`, `GET /api/brahma/backup/status` `200` (`backups: 6`, `resticInstalled: false`), 3 public GET routes `200`.

---

## Remaining Owner/Host Blockers
1. **Ubuntu Server A/B host verification:** `systemd` `service.restart` live test, firewall/TLS/SSH hardening, and real device pairing.
2. **Browser dashboard verification:** Run Playwright/Chromium against the live dashboard (unavailable in this container).
3. **Off-site Restic backup & restore drill:** Install `restic` and configure `RESTIC_REPOSITORY` + secret file.
4. **Live AI provider verification:** Start Ollama on Server A and/or supply API keys for live endpoint tests (`ALO_ALLOW_CLOUD_EGRESS` stays off by default).
5. **Lockfile advisory remediation & CI workflow:** Approve dependency updates and add `.github/workflows/` inside the actual GitHub repository.
6. **Git / PR #3 verification:** Re-run diff review on `arena/aad00408-don-t-know` (`859abba`, `06b63c0`, PR #3) where `.git` is present.
7. **OCR tessdata:** Install `eng`/`ben` traineddata files in `data/ocr-data` to clear the 5 `test:brahma:extensions` failures.
8. **Atlas external repo:** Share repository URL before any integration work.
