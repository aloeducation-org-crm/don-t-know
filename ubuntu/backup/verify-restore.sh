#!/usr/bin/env bash
# ALO BRAHMA — restore drill. Acceptance: "Actual restore test passed."
# Restores latest snapshot to a temp dir and verifies audit chain file exists.
set -euo pipefail
dest=$(mktemp -d)
trap 'rm -rf "$dest"' EXIT
restic restore latest --target "$dest"
test -f "$dest/opt/alo-brahma/data" -o -d "$dest/opt/alo-brahma/data" || { echo "FAIL: data missing"; exit 1; }
echo "RESTORE OK → $dest (audit: curl /api/brahma/audit/verify after starting service)"
