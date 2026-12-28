# Skill Crucible — isolated execution on Ubuntu (Layer 09/10)

AI-generated skills run **only** here — never in the production process,
never as root, never with host secrets.

```bash
# Rootless Podman example (Server A). Adjust image + mounts per skill manifest.
podman run --rm --name alo-crucible \
  --user 10001:10001 \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --memory=256m --cpus=0.5 --pids-limit=64 \
  --network=none \
  --security-opt=no-new-privileges \
  --cap-drop=ALL \
  -v "$SKILL_DIR:/skill:ro" \
  alo-crucible-python:3.12 python /skill/main.py
```

Manifest rules (enforced in `server/brahma/skillCrucible.ts`):
non-root UID · read-only base FS · tmpfs writable only · CPU/RAM/time/pid
limits · network disabled unless manifest lists allowlisted hosts ·
dependency hash-pinning + SBOM (Trivy/Semgrep scan on the host) ·
promotion only by owner approval · previous version kept for rollback ·
skills may never modify security policy, approval rules, credentials or audit.
