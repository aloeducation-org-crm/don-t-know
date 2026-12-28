# Disaster Recovery — current verified state

Date: 2026-12-28 · Detailed architecture: `docs/SERVER-A-SERVER-B-DISASTER-RECOVERY.md` (this file is the short current-state summary; the architecture doc remains authoritative for design).

## Verified in this environment (evidence)

- **Hashed snapshots** of the BRAHMA store with sha256 integrity (`POST /backup/snapshot`).
- **Isolated restore drill**: `POST /backup/verify-restore` parses the snapshot in isolation (12 store sections), verifies integrity, and **never touches live data**. Repeatedly PASS, including via Host Executor `backup.create`/`backup.verify` this pass.
- **Audit chain** survives drills (verifyChain checked after operations in suites).

## BLOCKED (not yet evidenced)

- **Restic encrypted off-site drill** — binary fetch is egress-blocked in the sandbox. Server A commands, repo-init, retention, and the gated drill test (`BRAHMA_RUN_RESTIC_DRILL=1`) are recorded in BACKUP-RESTORE.md. A backup command succeeding is explicitly NOT treated as recoverability proof.
- **Server B recovery drill** — requires owner approval + B hardware/audit. Failover is **disabled by design** until a real drill passes (no automatic replacement; A continues serving if B is offline).
- **PostgreSQL PITR** — backend not implemented (JSON store); design in DATABASE-ARCHITECTURE.md.

## Recovery order (when gates clear)

1. Server A audit + backup verification (restic check + isolated restore on A).
2. Server B enrollment + capacity/dependency check (no assumptions about B workload).
3. Owner-approved drill: restore to B staging → health checks → data-consistency verification → traffic-routing verification (no production traffic switch during drill).
4. Only then: enable approval-based failover; failback procedure documented in SERVER-A-SERVER-B-DISASTER-RECOVERY.md.
5. Record per drill: backup id, time, contents, integrity result, restore duration, restored-app health, pass/fail — in the drill report appendices of FINAL-ACCEPTANCE-REPORT.md.
