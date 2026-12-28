#!/usr/bin/env bash
# ALO BRAHMA — runtime dependency installer for Server A.
# SAFETY: dry-run by default (prints commands, changes nothing).
#   ./install-runtime.sh                 -> dry-run all
#   ./install-runtime.sh --apply         -> execute (owner runs on Server A)
#   ./install-runtime.sh --apply ollama  -> execute one component
# Idempotent: every step checks before installing. Never touches SSH,
# firewall, authentication, or existing app services.
set -uo pipefail

APPLY=0
TARGETS=()
for a in "$@"; do
  case "$a" in
    --apply) APPLY=1 ;;
    ollama|restic|podman|voice) TARGETS+=("$a") ;;
    *) echo "unknown arg: $a"; exit 2 ;;
  esac
done
[ ${#TARGETS[@]} -eq 0 ] && TARGETS=(ollama restic podman voice)

run() {
  echo "+ $*"
  if [ "$APPLY" = "1" ]; then "$@"; else echo "  (dry-run — pass --apply to execute)"; fi
}
have() { command -v "$1" >/dev/null 2>&1; }

install_ollama() {
  echo "=== ollama ==="
  if have ollama; then echo "present: $(ollama --version 2>&1 | head -1)"; return 0; fi
  run bash -c 'curl -fsSL https://ollama.com/install.sh | sh'
  echo "After install (owner): pull a RAM-sized model, e.g. 'ollama pull qwen2.5:3b' + 'ollama pull nomic-embed-text'; verify: curl http://127.0.0.1:11434/api/tags"
  echo "Rollback: sudo systemctl disable --now ollama; sudo rm -f /usr/local/bin/ollama; rm -rf ~/.ollama"
}

install_restic() {
  echo "=== restic ==="
  if have restic; then echo "present: $(restic version 2>&1 | head -1)"; return 0; fi
  run bash -c 'command -v apt-get >/dev/null && sudo apt-get update -qq && sudo apt-get install -y restic || echo "install restic binary manually from github.com/restic/restic/releases"'
  echo "After install (owner): create password file 0600, set RESTIC_REPOSITORY; BRAHMA endpoint POST /backup/restic/init"
  echo "Rollback: sudo apt-get remove -y restic (repository data untouched)"
}

install_podman() {
  echo "=== podman (rootless) ==="
  if have podman; then echo "present: $(podman --version 2>&1 | head -1)"; return 0; fi
  run bash -c 'sudo apt-get update -qq && sudo apt-get install -y podman uidmap'
  echo "Rootless setup (owner, per ubuntu/security/crucible-container.md): ensure /etc/subuid+/etc/subgid entries for service user; pull image once: podman pull python:3.12-alpine"
  echo "BRAHMA: set SANDBOX_MODE=podman. Rollback: sudo apt-get remove -y podman uidmap"
}

install_voice() {
  echo "=== voice (faster-whisper + piper services) ==="
  run bash -c 'sudo mkdir -p /opt/alo-voice && sudo python3 -m venv /opt/alo-voice/venv && sudo /opt/alo-voice/venv/bin/pip install faster-whisper'
  run bash -c 'sudo cp ubuntu/voice/whisper-service.py ubuntu/voice/piper-service.py /opt/alo-voice/'
  run bash -c 'sudo cp ubuntu/systemd/alo-whisper.service ubuntu/systemd/alo-piper.service /etc/systemd/system/ && sudo systemctl daemon-reload'
  echo "Services are NOT enabled by this script. Owner decides: sudo systemctl enable --now alo-whisper alo-piper"
  echo "Piper binary + voices: download pinned releases from github.com/rhasspy/piper; test Bangla voice quality before claiming bn support."
  echo "Rollback: sudo systemctl disable --now alo-whisper alo-piper; sudo rm -rf /opt/alo-voice /etc/systemd/system/alo-*.service"
}

for t in "${TARGETS[@]}"; do
  case "$t" in
    ollama) install_ollama ;;
    restic) install_restic ;;
    podman) install_podman ;;
    voice) install_voice ;;
  esac
done
echo "=== done (apply=$APPLY) ==="
