# ALO AI — Autonomous Resource & Intelligence Ecosystem
## Architecture, Staging Deployment, Rollback & Honesty Matrix

## 1. Architecture Overview

The ecosystem layer extends the existing **ALO BRAHMA** server brain without replacing or weakening any existing `/api/*` route, the Security Gateway, or the hash-chained audit log.

- **Canonical Unified API:** `https://api.alolabs.net/v1` (mounted at `/v1` in `server.ts`)
- **Internal Admin API:** `/api/ecosystem/*` (owner-gated in `token` mode)
- **Internal Admin UI:** `src/ui/EcosystemView.ts` embedded inside the One Control Dashboard (`src/ui/BrahmaView.ts`), covering Sections `A`–`U`.
- **State Store:** Atomic, cross-process locked JSON file (`ALO_ECOSYSTEM_FILE` or `alo-ecosystem.json` inside `ALO_DATA_DIR`), reusing `withFileLock`, `atomicWriteFileSync`, `quarantineCorruptFile`, and `restrictFilePermissions`.
- **Secret Storage:** AES-256-GCM server-side encrypted vault (`server/ecosystem/vault.ts`). Plaintext and ciphertext are never returned over HTTP.

## 2. Implemented Backend Modules (`server/ecosystem/`)

| Module | Purpose |
| :--- | :--- |
| `types.ts` | Normalized types for 26 sectors (`A`–`Z`), catalog, vault, accounts, quotas, rotation, `/v1` keys, SMS/email, 2,000 employees, benchmarks. |
| `featureFlags.ts` | Env-controlled kill/rollout switches for every ecosystem subsystem. |
| `store.ts` | Atomic cross-process locked store with schema migration and 8 scheduled job definitions. |
| `vault.ts` | AES-256-GCM vault (`ALO_VAULT_KEY`, ephemeral dev fallback, fails closed in production). |
| `sourceCatalog.ts` | 26-sector catalog, URL normalization/dedup with `sourceRefs[]`, dynamic scan of `public/assets/aistudio/`, 12 discovery agents, license verification gate. |
| `quotaLedger.ts` | Daily/weekly/monthly/rolling-window/per-minute/per-hour/lifetime/credit buckets with atomic non-overspend reservations and reconciliation. |
| `rotationEngine.ts` | 12 routing modes, circuit breakers, `401/403` → `auth-error` (not quota exhaustion), `429` `Retry-After` cooldown, `5xx` backoff, idempotency cache. |
| `comms.ts` | SMS (GSM-7 & Bangla UCS-2 segment math, consent, opt-out) & Email (RFC validation, suppression, SPF/DKIM/DMARC status tracking). |
| `virtualOffice.ts` | 16 departments, 2,000 employees (`EMP-0001`–`EMP-2000`), approval-gated tasks via `createApproval`, concurrency-capped priority scheduler. |
| `learningAndSecurity.ts` | Phases `A`–`F` model-independence roadmap (honest RAG vs fine-tuning note) & 14-domain Upwind-inspired Security Command Center. |
| `v1Gateway.ts` | Scoped SHA-256 ALO API keys (`alo_live_...`), all 16 `/v1` capability routes, strict stripping of upstream provider/account/key metadata. |
| `adminRouter.ts` | Owner-gated `/api/ecosystem/*` routes serving dashboard sections `A`–`U`. |

## 3. Feature Flags (Safe Rollout & Instant Rollback)

All flags default to enabled in dev and can be turned off immediately via environment variables without removing code:

- `ALO_ECOSYSTEM_ENABLED=false` — disables ecosystem admin wiring flags
- `ALO_V1_GATEWAY_ENABLED=false` — returns `503 GATEWAY_DISABLED` on `/v1/*`
- `ALO_ROTATION_ENABLED=false`
- `ALO_DISCOVERY_ENABLED=false`
- `ALO_COMMS_ENABLED=false`
- `ALO_VIRTUAL_OFFICE_ENABLED=false`
- `ALO_SECURITY_CENTER_ENABLED=false`

## 4. Staging Deployment Steps (Ubuntu Server — Not Executed Automatically)

1. Generate and configure strong secrets in the Ubuntu server `.env` (never commit):
   - `BRAHMA_OWNER_TOKEN` (enables fail-closed `token` auth mode)
   - `ALO_VAULT_KEY` (32+ random characters for persistent AES-256-GCM vault encryption)
   - `GEMINI_API_KEY` (server-side only)
2. Set `ALO_DATA_DIR=/var/lib/alo-ai` (mode `0700`, owned by service user).
3. Run verification gates before restarting staging:
   - `npm run lint`
   - `npm run build`
   - `npm run test:ecosystem`
4. Restart the staging service and verify:
   - `GET /api/server/health` → `200`
   - `GET /v1` → `200` (gateway identity)
   - `GET /api/ecosystem/overview` with `x-brahma-token` → `200` (without token → `401`)
5. Bind reverse proxy (Caddy/Nginx) for `https://api.alolabs.net/v1` → `http://127.0.0.1:3000/v1` after TLS and firewall review.

## 5. Rollback Plan

1. Set `ALO_V1_GATEWAY_ENABLED=false` (and/or `ALO_ECOSYSTEM_ENABLED=false`) and restart — instantly returns `503` on new `/v1` traffic while leaving all pre-existing `/api/*` and `/api/brahma/*` routes running.
2. Restore previous release artifact or backup snapshot of `alo-ecosystem.json` if state rollback is required.
3. Revoke any minted test ALO API keys via `DELETE /api/ecosystem/api-keys/:id`.

## 6. Pending External Credentials & Infrastructure

- **SMS Providers:** `TWILIO_AUTH_TOKEN` / local Bangladesh SMS gateway credentials
- **Email Providers:** `RESEND_API_KEY` or `SMTP_PASSWORD` + DNS SPF/DKIM/DMARC records
- **Local Self-Hosted Inference:** Ollama (`127.0.0.1:11434`), vLLM (`8000`), LM Studio (`1234`), or llama.cpp (`8080`)
- **Voice/Media/Search:** Faster-Whisper, Piper TTS, Playwright Chromium, and optional external search/image/video keys
- **Production Vault Key:** `ALO_VAULT_KEY` (currently ephemeral in dev preview; fails closed if missing in `NODE_ENV=production`)

## 7. Verification Honesty Matrix

| Capability | Status in Preview |
| :--- | :--- |
| 26-Sector Catalog, Dedup & 12 Discovery Agents | Implemented & automated-tested |
| AES-256-GCM Encrypted Vault | Implemented & automated-tested (ephemeral dev key in preview) |
| Atomic Quota Ledger & Non-Overspend | Implemented & automated-tested (parallel `Promise.all`) |
| Smart Rotation Engine (12 modes, breakers, 401/429/5xx) | Contract-tested via deterministic test adapters |
| Unified `/v1` API Gateway & Scoped SHA-256 Keys | Implemented & HTTP-tested (`chat/models/usage/sms/email/agents/resources`) |
| `/v1/embeddings`, `/v1/audio`, `/v1/images`, `/v1/videos`, `/v1/transcriptions`, `/v1/speech`, `/v1/search` | Honest HTTP `501` until dedicated live provider is bound |
| SMS & Email Queuing, Segments, Opt-Out, Suppression | Implemented & tested (`queued-awaiting-credentials` without real provider creds) |
| 2,000 AI Employees Virtual Office & Scheduler | Implemented & tested |
| Continuous Learning Roadmap & 14-Domain Security Center | Implemented & verified live |
| Legacy `/api/credentials` route | Audited: **not present** in `server.ts` or `server/brahma/router.ts` |
| Attachments scanned in `public/assets/aistudio/` | **3 files found** (no 4th attachment present in workspace) |
| Git repository metadata | **No `.git` directory** in workspace |
