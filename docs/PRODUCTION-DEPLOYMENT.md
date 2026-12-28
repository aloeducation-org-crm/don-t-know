# Production Deployment (Server A) — OWNER-APPROVAL GATED, not yet deployed
Pre-flight (owner): fresh server audit (services, nginx, TLS, ports, storage, DBs, PM2/systemd), verified backup, rollback plan review.
Deploy: dedicated user `alo`, /opt/alo-brahma, .env 0600 (BRAHMA_OWNER_TOKEN mandatory, GEMINI/GITHUB/etc), hardened unit ubuntu/systemd/alo-brahma.service, nginx reverse proxy + HTTPS (do not blind-replace existing nginx), health=/api/brahma/ready, version=/api/brahma/version, log rotation, resource limits in unit.
Rollback: systemctl stop alo-brahma; restore previous release dir; restic/snapshot restore into staging first; verify /ready + audit chain; only then cut traffic. Existing ALO projects untouched by this deployment (separate unit/port).
Status: BLOCKED on owner approval + Server A access/audit.

## Production gap closure — deployment readiness (2026-12-28)

Status: **NOT DEPLOYED.** No production change was made in this pass. Deployment requires: (1) Server A read-only audit (`ubuntu/audit-server-a.sh` output reviewed by owner), (2) owner approval of this plan, (3) `BRAHMA_OWNER_TOKEN` set in protected server env.

What deployment WOULD affect (exact):
- Files: repo checkout on Server A (new directory, e.g. `/srv/alo-brahma`), `data/` dir (store/memory/backups/restores/workspaces, 0700), systemd unit `alo-brahma.service` (template in `ubuntu/systemd/`), optional `alo-whisper`/`alo-piper` units (disabled until owner enables), reverse-proxy vhost for BRAHMA hostname (ADDITIVE file only — existing Nginx config untouched, no overwrite).
- Services touched: new `alo-brahma` only. Existing ALO projects, Nginx sites, PM2 apps, databases, Redis: NOT stopped, NOT replaced, NOT modified. Ports: one new app port (loopback 3000) behind proxy; no existing port taken (verify in audit output before binding).
- Secrets: `BRAHMA_OWNER_TOKEN`, provider keys, `RESTIC_PASSWORD_FILE` (0600), Spotify/HA tokens — server env/secret store only, never git/frontend.

Production authentication (implemented + live-verified):
- `NODE_ENV=production` without `BRAHMA_OWNER_TOKEN` → process refuses to start (dev-open forbidden). Verified: FATAL exit before listen; with token → starts in token mode.

Rollback plan:
1. `sudo systemctl stop alo-brahma` (existing apps unaffected).
2. Remove proxy vhost + `nginx -t && systemctl reload nginx` (existing sites unchanged).
3. Delete `/srv/alo-brahma` checkout if owner decides; `data/` retained unless owner orders deletion (backups may still be wanted).
4. Restic repo/snapshots untouched by app rollback.

Post-deploy verification checklist (run after approved deploy, record results — none claimed yet):
HTTPS valid · owner token auth (guest write 401, guest approve 403) · `/api/brahma/ready` + audit chain OK · provider connectivity (`/providers`) · server agent heartbeat (paired Server A device) · customer isolation spot-check (hostile message refused + audited) · existing ALO project health unchanged (owner's pre/post checks).

Runtime dependencies on Server A: install only via `ubuntu/install-runtime.sh` (dry-run review first, `--apply` by owner): ollama, restic, podman (rootless), voice (venv + services). Model choice by audited RAM/disk (e.g. qwen2.5:3b + nomic-embed-text for ≤8GB RAM; do not run heavy models on Server B).
