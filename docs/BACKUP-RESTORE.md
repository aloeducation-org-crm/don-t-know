# Backup & Restore
Snapshot: POST /backup/snapshot writes hashed JSON bundle (store) under data/backups + registry record (live-tested). Verify drill: POST /backup/verify-restore re-parses + hashes isolated copy, live data untouched (live PASS).
Restic (Server A production): ubuntu/backup/restic-backup.sh + verify-restore.sh; requires restic binary + RESTIC_REPOSITORY (encrypted off-site) + password file 0600 — status endpoint reports exact blocker. Retention daily7/weekly4/monthly6. Schedule via systemd timer on Server A; failed backup → check /backup/status + audit.

## Production gap closure — restic implementation status (2026-12-28)

Implemented in `server/brahma/backup.ts` + router:
- `POST /backup/restic/init` — encrypted repo init (idempotent; "already initialized" = ok).
- `POST /backup/restic/backup` — paths restricted to DATA_DIR (traversal outside refused); excludes workspaces/restores; records BackupRecord.
- `GET /backup/restic/snapshots` — count + latest.
- `POST /backup/restic/restore` — restores ONLY into isolated `DATA_DIR/restores/restic-<ts>` (path locked), then integrity-parses `brahma-store.json` (sections/bytes/sha256-prefix reported). Never overwrites live data.
- `POST /backup/restic/check` — repository structure check.
- Config: `RESTIC_BIN` (default `restic`), `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` or `RESTIC_PASSWORD_FILE` (0600). Missing config → honest error naming the variable (tested).

Sandbox drill result: **BLOCKED** — restic binary cannot be fetched here: GitHub release assets redirect to `release-assets.githubusercontent.com` and apt archives are outside sandbox egress allowlist; no Go toolchain to build from codeload source. This is an environment limit, not a code failure: config-honesty paths PASS, and the gated drill test (`BRAHMA_RUN_RESTIC_DRILL=1`) executes init→backup→snapshots→isolated-restore→check automatically when a binary exists.

Server A drill (owner-run, ~2 minutes):
```bash
sudo apt-get install -y restic
export RESTIC_REPOSITORY=/srv/brahma-backups/restic-repo   # off-app-disk preferred
printf '%s' "$RESTIC_PASSPHRASE" | sudo tee /etc/alo-brahma/restic.password >/dev/null && sudo chmod 600 /etc/alo-brahma/restic.password
export RESTIC_PASSWORD_FILE=/etc/alo-brahma/restic.password
BRAHMA_RUN_RESTIC_DRILL=1 npm run test:brahma:production   # includes restic-drill checks
# or via API: POST /backup/restic/init → /backup → /snapshots → /restore → /check
```

Retention policy (design): keep daily ×7, weekly ×4, monthly ×6 via `restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune` on a systemd timer (Server A). Snapshot-bundle drill (JSON snapshot + isolated re-read + sha256) remains PASS from earlier stages. A restic restore PASS on Server A is required before backup readiness is claimed as PASS — until then: PARTIAL (implementation complete, drill pending binary).
