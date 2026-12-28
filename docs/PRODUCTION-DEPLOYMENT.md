# Production Deployment (Server A) — OWNER-APPROVAL GATED, not yet deployed
Pre-flight (owner): fresh server audit (services, nginx, TLS, ports, storage, DBs, PM2/systemd), verified backup, rollback plan review.
Deploy: dedicated user `alo`, /opt/alo-brahma, .env 0600 (BRAHMA_OWNER_TOKEN mandatory, GEMINI/GITHUB/etc), hardened unit ubuntu/systemd/alo-brahma.service, nginx reverse proxy + HTTPS (do not blind-replace existing nginx), health=/api/brahma/ready, version=/api/brahma/version, log rotation, resource limits in unit.
Rollback: systemctl stop alo-brahma; restore previous release dir; restic/snapshot restore into staging first; verify /ready + audit chain; only then cut traffic. Existing ALO projects untouched by this deployment (separate unit/port).
Status: BLOCKED on owner approval + Server A access/audit.
