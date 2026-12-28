#!/usr/bin/env bash
# ALO BRAHMA — Server A read-only audit. NO changes are made.
# Run on Server A (or Server B with --target B) by the owner. Output is the
# evidence base for runtimeReadiness + production deployment decisions.
set -uo pipefail

echo "=== ALO BRAHMA host audit $(date -Is) host=$(hostname) ==="
echo "--- OS / kernel ---"
cat /etc/os-release 2>/dev/null | grep -E '^(PRETTY_NAME|VERSION)='
uname -a

echo "--- CPU ---"
lscpu 2>/dev/null | grep -E '^(Model name|CPU\(s\)|Architecture)' || grep -m1 'model name' /proc/cpuinfo

echo "--- Memory / swap ---"
free -h

echo "--- Disk ---"
df -h / /home 2>/dev/null

echo "--- Listening ports ---"
ss -ltnp 2>/dev/null || ss -ltn

echo "--- systemd services of interest ---"
for s in nginx docker podman postgresql mysql mariadb redis-server redis ollama ssh alo-brahma alo-whisper alo-piper; do
  printf '%-16s %s\n' "$s" "$(systemctl is-active "$s" 2>/dev/null || echo 'not-found')"
done

echo "--- Containers (docker/podman, read-only list) ---"
command -v docker >/dev/null && docker ps --format '{{.Names}} {{.Status}}' 2>/dev/null || echo "docker: absent"
command -v podman >/dev/null && podman ps --format '{{.Names}} {{.Status}}' 2>/dev/null || echo "podman: absent"

echo "--- Runtime dependencies ---"
for b in ollama restic podman docker git node python3; do
  if command -v "$b" >/dev/null; then printf '%-10s %s\n' "$b" "$($b --version 2>&1 | head -1)"; else printf '%-10s MISSING\n' "$b"; fi
done

echo "--- Ollama models (if present) ---"
curl -s --max-time 3 http://127.0.0.1:11434/api/tags 2>/dev/null | head -c 2000 || echo "ollama API unreachable"

echo ""
echo "--- Existing ALO projects (top-level dirs under /home and /srv) ---"
ls -1 /home 2>/dev/null; ls -1 /srv 2>/dev/null

echo "--- Backup configuration present? ---"
ls -la /etc/alo-brahma 2>/dev/null || echo "/etc/alo-brahma: absent"
systemctl list-timers 2>/dev/null | grep -i -E 'backup|restic|alo' || echo "no alo backup timers listed"

echo "=== audit complete (read-only; nothing changed) ==="
