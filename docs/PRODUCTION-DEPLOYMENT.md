# Production Deployment — ALO BRAHMA (Server A)

**Status: NOT DEPLOYED. Deployment is BLOCKED on explicit owner approval.**
No production change, server access, DNS change, firewall change, SSH change, secret rotation
or data deletion was made in this pass. Server B is not touched. Failover is not enabled.

This document describes what a deployment would do, what must be true before it, and how to
verify and roll back. It is written to match the code. Nothing here is a claim that a step
has been run on a host.

## 1. Owner decisions required before any deployment

| # | Decision | Default in this branch |
|---|---|---|
| D1 | Approve a deployment of this branch to Server A (stage: additive, new directory and new unit only) | not approved |
| D2 | Approve the lockfile change set (`06b63c0`, 203 added, 3 hoisted) | awaiting review |
| D3 | Ratify minimal anonymous `GET /agent-card` (or remove it) | public, minimal |
| D4 | Decide whether to keep `ALO_ALLOW_CLOUD_EGRESS` off (recommended) | off |
| D5 | Name the "Atlas" repository, if any integration is wanted | not named (see decision register) |

## 2. Preconditions (all must be recorded as evidence)

1. **Read-only audit of Server A** with `ubuntu/audit-server-a.sh`, reviewed by the owner.
   Record OS, CPU, RAM, disk, listening ports, systemd units, Nginx sites, PM2 apps, databases,
   TLS certificates and DNS. Existing ALO projects must be identified and left untouched.
2. **Verified backup** of any directory the deployment could touch, plus a sha256 manifest.
3. **Restic repository** initialised off-site. First backup, `restic check`, and an isolated
   restore drill recorded with duration. (`restic` is not installed in the verification
   environment: BLOCKED until run on Server A.)
4. **Secrets** placed in `/opt/alo-brahma/.env` (mode 0600, owner `alo`). Required:
   `BRAHMA_OWNER_TOKEN`, `BRAHMA_HMAC_SECRET` (≥ 32 chars), `NODE_ENV=production`,
   `BRAHMA_SERVER=A`. Optional by feature: provider and integration keys. See
   `docs/security/SECRETS-ROTATION.md`. No secret goes into git, chat or logs.
5. **Pre-deploy gates** green on the exact commit being deployed (see `PRODUCTION-ACCEPTANCE-GATES.md` Gate 0).
6. **Proxy decision**: if Nginx forwards to the app, set `TRUST_PROXY=<hop count>` (usually `1`).
   Without it, all clients share the proxy address for rate limits and audit IPs.

## 3. What a deployment would change (exact, additive)

- New checkout: `/opt/alo-brahma` (or `/srv/alo-brahma`). Nothing outside it is written except:
- Data directory `ALO_DATA_DIR` (default `<checkout>/data`), created with mode 0700. Files 0600.
- New systemd unit `alo-brahma.service` (template: `ubuntu/systemd/alo-brahma.service`,
  `ExecStart=/usr/bin/node --import tsx server.ts`, `User=alo`, `EnvironmentFile=/opt/alo-brahma/.env`).
  Installed but **not enabled or started** until D1 is approved.
- One new Nginx server block for the app port (loopback). Existing sites are not overwritten.
  `nginx -t` must pass before any reload.
- Services not touched: existing ALO projects, PM2 apps, databases, Redis, other Nginx sites.

## 4. Install steps (after D1 and preconditions)

```bash
# on Server A, as the alo user, from the verified commit
git -C /opt/alo-brahma fetch && git -C /opt/alo-brahma checkout <verified-sha>
cd /opt/alo-brahma
bun install --frozen-lockfile          # CI uses the same command; no unlocked install
npm run typecheck && npm run lint && npm test && npm run build
bash ubuntu/install-ocr-data.sh        # OCR tessdata (eng, ben)
```

Runtime dependencies of optional features (Ollama, restic, Podman, voice services) are
installed only by `ubuntu/install-runtime.sh`. Run its dry-run first and apply only with owner approval.

## 5. Startup verification (on the target, after the unit is started by the owner)

Run each check and record the output. A check that was not run is recorded as NOT RUN.

| Check | Expected |
|---|---|
| process refuses to start without `BRAHMA_OWNER_TOKEN` | FATAL exit, no listen |
| `GET /api/brahma/ready` | 200 |
| `GET /api/brahma/status` anonymous | 200, identity `guest`, `authMode: token` |
| `GET /api/brahma/audit` anonymous | 401 `AUTH_REQUIRED` |
| `GET /api/brahma/audit` with owner token | 200 |
| `POST /api/brahma/approvals/<id>/decide` with an operator token (not owner) | 403 `OWNER_REQUIRED`; anonymous is 401 |
| `POST /api/brahma/policy/evaluate` anonymous | 401 |
| data dir and state file modes | 0700 / 0600 |
| `POST /api/brahma/servers/heartbeat` with a valid device proof (paired device) | 200; a replayed proof 401 |
| audit chain | `GET /api/brahma/security-audit` reports `auditChainOk: true` |
| secret echo | the startup log and `/status` do not contain `BRAHMA_OWNER_TOKEN` or `BRAHMA_HMAC_SECRET` values |

These checks were run in the sandbox against the built server (see `KNOWN-LIMITATIONS.md`).
They were **not** run on Server A.

## 6. Rollback

1. `sudo systemctl stop alo-brahma` (other applications are not affected).
2. Remove the new Nginx vhost, then `sudo nginx -t && sudo systemctl reload nginx`.
3. Restore the previous release directory if one existed. Otherwise leave the checkout in place.
4. Keep `data/` unless the owner orders deletion. Backups stay as they are.
5. Verify `GET /api/brahma/ready` is gone and the other sites still answer.

Rollback has **not** been rehearsed on a host. Rehearse it in staging before the first production start.

## 7. Post-deploy record

After an approved deploy, record: commit SHA, unit status, the verification table above with
results, the backup id used, and the owner who approved each stage.

## 8. Not covered by this document

- High availability, failover, and Server B: not enabled. No failover claim is made.
- Android and Windows companions: BLOCKED (no devices or SDK here).
- PostgreSQL: not implemented. State is JSON files.
