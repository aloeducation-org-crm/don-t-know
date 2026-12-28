#!/usr/bin/env bash
# ALO BRAHMA — encrypted off-site backup (Restic). Layer 19.
# Prereqs: restic repo initialized, RESTIC_REPOSITORY + RESTIC_PASSWORD_FILE (0600) set.
# A backup is only real after a tested restore — see verify-restore.sh.
set -euo pipefail
ts=$(date +%F-%H%M%S)
restic backup \
  --tag "alo-brahma-$ts" \
  /opt/alo-brahma/data \
  /opt/alo-brahma/.env \
  /var/log/alo-brahma
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
echo "Backup $ts complete. Run verify-restore.sh monthly (acceptance criterion)."
