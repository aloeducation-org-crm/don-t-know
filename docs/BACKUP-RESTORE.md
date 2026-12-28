# Backup & Restore
Snapshot: POST /backup/snapshot writes hashed JSON bundle (store) under data/backups + registry record (live-tested). Verify drill: POST /backup/verify-restore re-parses + hashes isolated copy, live data untouched (live PASS).
Restic (Server A production): ubuntu/backup/restic-backup.sh + verify-restore.sh; requires restic binary + RESTIC_REPOSITORY (encrypted off-site) + password file 0600 — status endpoint reports exact blocker. Retention daily7/weekly4/monthly6. Schedule via systemd timer on Server A; failed backup → check /backup/status + audit.
