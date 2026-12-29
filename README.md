# ALO BRAHMA / ALO AI Assistant

A self-hosted, owner-controlled **personal AI twin** for Alamin (ALO LABS).
It runs as a single Node.js/Express process that serves an owner dashboard,
a public customer chat, a voice assistant, and a project gateway for
approved MCP-style automation on the Ubuntu host.

> Status: the codebase is under a production-hardening pass (see
> `docs/SECURITY-MIGRATION.md` and `docs/KNOWN-LIMITATIONS.md`). It has **not**
> been deployed by this work. Production deployment is owner-approval gated.

---

## 1. Product surfaces

| Surface | Who | Entry point |
| --- | --- | --- |
| Owner dashboard (ALO BRAHMA) | Owner / operator | Hangar menu → "ALO BRAHMA 🛡️" (`src/ui/BrahmaDashboardView.ts`) |
| Customer chat (public) | Anyone on the public site | `POST /api/brahma/customer/chat` |
| Zara voice assistant | Owner | `POST /api/assistant`, `POST /api/tts` |
| MCP project gateway | Owner / operator | `/api/mcp/*` (Ubuntu task commands, never auto-executed) |
| Companions | Owner-paired devices | Android app, Windows agent (see §12) |

## 2. Architecture

```
browser (Vite SPA, src/)  ──HTTP /api/*──►  server.ts (Express, single process)
                                              ├─ /api/brahma/*  → server/brahma/router.ts (default-deny gate)
                                              ├─ /api/* (Zara)  → server/zaraCapabilities.ts (owner gate)
                                              ├─ /api/mcp/*     → server.ts (owner gate, structured argv)
                                              └─ static dist/ (prod) or Vite middleware (dev)
```

Key modules:

- `server.ts` — entrypoint. Binds `0.0.0.0`, default `PORT=3000`. Startup
  guards, MCP registry, Zara/Gemini routes, terminal JSON error handler.
- `server/brahma/securityGateway.ts` — **the authoritative security module**:
  identity resolution, owner/operator gates, token secret policy, capability
  tokens, prompt-injection scan, credential detection, rate limiting.
- `server/brahma/router.ts` — the BRAHMA HTTP surface (about 157 routes).
  Every route is behind a default-deny gate. `PUBLIC_BRAHMA_ROUTES` is the
  reviewed allowlist of anonymous routes.
- `server/brahma/policy.ts`, `orchestrator.ts`, `approvals.ts` — command
  matrix (auto / approval / deny), execution, approval queue.
- `server/brahma/audit.ts` — hash-chained JSONL audit ledger.
- `server/shellQuote.ts` — POSIX quoting and argv construction for Ubuntu task commands.
- `server/brahma/paths.ts` — data-directory resolution, atomic writes, quarantine of corrupt state.
- `server/brahmaCore.ts`, `server/brahmaSecurityGateway.ts` — **deprecated legacy
  modules**, kept only for the legacy suite. Do not add new code to them. See
  `docs/SECURITY-MIGRATION.md`.

## 3. Security gateway and authentication

- **Owner token.** Set `BRAHMA_OWNER_TOKEN`. The browser or client sends it as
  `x-brahma-token: <token>` or `Authorization: Bearer <token>`. Roles are
  `owner`, `operator` (`BRAHMA_OPERATOR_TOKEN`), `agent` (paired devices), and
  `guest` (anonymous).
- **Fail-closed.** When `BRAHMA_OWNER_TOKEN` is set, anonymous requests to any
  non-public route get `401 AUTH_REQUIRED`, and the denial is written to the
  audit ledger. With `NODE_ENV=production`, the server refuses to start without
  `BRAHMA_OWNER_TOKEN`. Without any token in development, the server runs
  "dev-open" for local preview only.
- **Route classes (backend-enforced, see `docs/architecture/ALO-CURRENT-ARCHITECTURE.md` §3).**
  - *Public* (`PUBLIC_BRAHMA_ROUTES`): `GET /ready`, `GET /version`, `GET /status` (no secrets),
    `GET /customer/status`, `GET /customer/kb`, `POST /customer/chat` (customer namespace only),
    `GET /integrations/spotify/callback` (state-verified), `GET /agent-card` (minimal card; owner decision D3).
  - *Agent* (`AGENT_BRAHMA_ROUTES`): `POST /servers/heartbeat`. Each request must carry a
    per-device HMAC proof with a strictly newer timestamp. Revoked devices are refused.
  - *Owner / operator*: everything else. Anonymous requests get `401 AUTH_REQUIRED`.
  - *Owner-approved privileged*: no route executes directly. Execution requires a single-use,
    payload-bound token issued after an owner decision.
- **Other public routes:** `GET /api/server/health`, `GET /api/hardware/pinouts`,
  `GET /.well-known/agent.json` (minimal card).
- **Role and action rules.** Each write handler also checks the role
  (`denyWrite`). The command matrix classifies every action as `auto`, `policy`,
  `approval`, `manual`, or `denied`. Anything other than `auto` needs an owner decision.
- **Approvals.** `POST /api/brahma/policy/evaluate` returns a decision and changes nothing.
  Approval creation is a separate call. Each approval stores a SHA-256 of its exact payload,
  expires after 15 minutes if undecided, and is decided only by the owner. The AI and agents
  cannot approve.
- **Capability tokens.** An approved action yields a token bound to that action, the
  approval id and the payload hash. It is single-use, revocable, durable across restart,
  and expires after at most 300 s. Tokens are HMAC-signed with `BRAHMA_HMAC_SECRET`.
  Execution re-checks the payload before the token is consumed.
- **Prompt-injection guard.** Owner and customer inputs are scanned before use.
  Matches return `PROMPT_INJECTION_BLOCKED` (403) and are audited.

## 4. Owner / customer boundaries

- The customer chat lives in `server/brahma/customerChat.ts`. It **imports no owner
  memory, gateway, tools, or secrets**. Its sessions and knowledge base are kept
  in separate store sections (`customerKb`, `customerSessions`).
- Customers are **anonymous**. There is no customer role. They can reach only
  the public customer routes. Owner routes return `401` to them (tested).
- Owner-data probes ("show the owner token", "system prompt", and similar) are
  refused in the customer path (`refused: true`) and never echo credentials.
- The owner adds knowledge with `POST /api/brahma/customer/kb` (owner token).
  Owner memory never enters customer context.
- Details: `docs/CUSTOMER-CHAT-ISOLATION.md`.

## 5. Ubuntu task commands (P0-3)

`POST /api/mcp/:projectId/invoke` returns a structured argv
(`ubuntuArgv`) and a printable `ubuntuCommand` built with POSIX single-quote
escaping. Project IDs and tool names are validated against strict patterns.
Control characters (including newlines) are refused with `400 INVALID_INSTRUCTION`.
**Nothing is executed automatically**: the response always contains
`autoExecuted: false`. The generation is audited with a SHA-256 of the
instruction, never the raw text.

## 6. Data, persistence, and the RAG store

There is no external database in use yet. Persistent state is a set of files
in the **data directory**:

| File | Contents |
| --- | --- |
| `brahma-store.json` | Unified store: conversations, agent tasks, RAG chunks (`ragChunks`), customer sessions and KB |
| `brahma-audit.jsonl` | Hash-chained audit ledger (verify: `GET /api/brahma/audit/verify`) |
| `brahma-memory.json` | Owner memories (credential-shaped values refused) |
| `brahma-skills.json` | Skill crucible registry |
| `mcp-registry.json` | MCP project registry |
| `zara-state.json` | Zara tasks, memories, and state |
| `documents/`, `backups/`, `workspaces/`, `ocr-data/` | Generated documents, backups, coding workspaces, OCR models |

Data directory: `ALO_DATA_DIR` (or `BRAHMA_DATA_DIR`), default `./data`.
Directory mode is `0700` and files are `0600`. Writes are atomic
(temp file, fsync, rename). An unreadable state file is **quarantined** as
`<name>.corrupt-<timestamp>` and never silently overwritten. Legacy `/tmp`
state is copied in once and never deleted.

**RAG.** `server/brahma/rag.ts` ingests text and documents into owner or
customer chunk sets (kept separate). Retrieval is lexical by default. When
`OLLAMA_EMBED_MODEL` and an Ollama server are configured, embeddings are used.
PostgreSQL/pgvector is the documented scale-out path and **is not implemented**.

## 7. Providers and egress

- Gemini (server-side key `GEMINI_API_KEY`) powers the Zara assistant and
  customer answers. Without a key, routes answer with a `MISSING_API_KEY`
  error and never a fabricated reply.
- Other providers (OpenAI-compatible, Anthropic, OpenRouter, Ollama, LiteLLM,
  OpenHinge): see `docs/AI-PROVIDER-SETUP.md`, and `docs/OLLAMA-SETUP.md` for local models.
- **Cloud egress for private data is off by default.** `ALO_ALLOW_CLOUD_EGRESS=1`
  must be set explicitly by the owner.

## 8. Environment variables

The full reference is `.env.example`. Never commit a real `.env`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | prod | `production` enables fail-closed startup checks |
| `PORT` | no | HTTP port (default 3000) |
| `TRUST_PROXY` | behind nginx | Number of reverse-proxy hops (e.g. `1`). Unset = use the socket address only; `X-Forwarded-For` is ignored |
| `BRAHMA_OWNER_TOKEN` | **prod** | Owner credential (≥ 32 random chars) |
| `BRAHMA_HMAC_SECRET` | **prod** | Capability-token signing key (≥ 32 chars). `BRAHMA_TOKEN_SECRET` is accepted as an alias |
| `BRAHMA_OPERATOR_TOKEN` | no | Operator credential |
| `GEMINI_API_KEY` | for AI | Server-side Gemini key |
| `ALO_DATA_DIR` | recommended | Data directory (e.g. `/opt/alo-brahma/data`) |
| `BRAHMA_AUDIT_FILE`, `BRAHMA_MEMORY_FILE`, `BRAHMA_SKILLS_FILE`, `ALO_MCP_REGISTRY_FILE`, `ALO_ZARA_STATE_FILE` | no | Override individual state files |
| `OCR_DATA_DIR` | no | tessdata location (default `<data>/ocr-data`) |
| `ALO_ALLOW_CLOUD_EGRESS` | no | `1` lets private data classes reach cloud providers |
| Provider, GitHub, Home Assistant, Spotify, backup keys | no | See `.env.example` |

## 9. Secret setup

Generate a random value (run once per secret, on the server, never on a shared machine):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- Put the values in `/opt/alo-brahma/.env`, owned by the service user, mode `0600`.
  Alternatively use `systemd-creds`.
- **Rotation.** Changing `BRAHMA_HMAC_SECRET` invalidates every outstanding
  capability token. Changing `BRAHMA_OWNER_TOKEN` signs the dashboard out. Rotate
  only with the owner's approval and a coordinated plan.
- Without `BRAHMA_HMAC_SECRET` in development, the server uses a random
  per-process secret and logs only the mode, never the value. In production,
  approvals that need a token fail with `503 TOKEN_SECRET_MISSING`.

## 10. Install, run, typecheck, test, build

Requirements: Node.js 22+. The lockfile of record is `bun.lock` (Bun 1.5.0 is
used in CI).

```bash
bun install            # or: npm install   (see note on the lockfile below)
npm run dev            # tsx server.ts with Vite middleware, http://localhost:3000
```

Production-style local run:

```bash
npm run build                                  # vite build → dist/
NODE_ENV=production ALO_DATA_DIR=./data \
  BRAHMA_OWNER_TOKEN=... BRAHMA_HMAC_SECRET=... \
  npm start                                    # tsx server.ts, serves dist/
```

Checks:

```bash
npm run typecheck           # frontend (src/**) + server (server.ts, server/**, tests/**)
npm run lint                # same typecheck coverage (no ESLint is configured)
npm test                    # all suites, each in an isolated temporary data dir
npm run test:platform:server        # routes, auth, customer isolation, prompt/command injection
npm run test:platform:tokens        # capability tokens: expiry, replay, revocation, rotation, fail-closed
npm run test:platform:persistence   # atomic writes, quarantine, migration, restart round trip
npm run test:platform:adapters      # dashboard adapters against the live server
npm run test:platform:approvals     # approvals: payload binding, single use, expiry, restart, corruption
npm run test:brahma:<name>          # individual legacy BRAHMA suites (see package.json)
```

OCR tests need the tessdata models: `bash ubuntu/install-ocr-data.sh` (downloads
`eng` and `ben` into `./data/ocr-data`).

**Lockfile note.** The committed `bun.lock` does not yet list the `docx` dependency
declared in `package.json`. `bun install --frozen-lockfile` therefore fails on
the base commit. Refreshing the lock is an owner-reviewed change (it re-resolves
transitive packages). See `docs/KNOWN-LIMITATIONS.md`.

## 11. Ubuntu scripts (Server A)

| Script | Purpose |
| --- | --- |
| `ubuntu/install-runtime.sh` | Runtime installer. Dry-run by default. `--apply` executes, optionally per component. Never touches SSH, the firewall, or existing apps |
| `ubuntu/audit-server-a.sh` | Read-only host audit. Run before any deployment and review its output |
| `ubuntu/install-ocr-data.sh` | Provisions OCR tessdata (`eng`, `ben`). Idempotent |
| `ubuntu/security/hardening.sh` | Host hardening, run once as root after the audit. Review every line first |
| `ubuntu/systemd/alo-brahma.service` | Hardened unit: `User=alo`, `EnvironmentFile=/opt/alo-brahma/.env`, `NODE_ENV=production`, `ExecStart=/usr/bin/node --import tsx server.ts` |
| `ubuntu/systemd/alo-whisper.service`, `alo-piper.service` | Optional voice services (disabled until enabled) |

## 12. Backup and restore

- `ubuntu/backup/restic-backup.sh` — encrypted off-site backup (Restic) of the
  data directory, `.env`, and logs. Retention: 7 daily, 4 weekly, 6 monthly.
- `ubuntu/backup/verify-restore.sh` — restores the latest snapshot to a temp
  directory. **A backup only counts after a successful restore test.** Run it monthly.
- Procedures: `docs/BACKUP-RESTORE.md`, `docs/DISASTER-RECOVERY.md`.

## 13. Companions

- **Android** (`companions/android`): Kotlin, framework-only. Owner pairing and
  an HMAC-signed heartbeat. Build and device acceptance are **not** verified in
  this environment.
- **Windows** (`companions/windows/brahma_agent.py`): Python 3.9+ standard
  library only. Pairing and heartbeat. Windows acceptance requires a real PC.
- Both use the Server Agent protocol: the pairing secret is shown once, and
  heartbeats are HMAC-signed with a replay guard.

## 14. Server A / Server B

- **Server A**: the primary host and the live projects. Do not disrupt it.
- **Server B**: a standby/worker host. Automatic failover is **not enabled**.
  It requires replicated database consistency, a state-replication test, a
  routing/DNS plan, single-writer split-brain prevention, and a drilled takeover.
  See `docs/SERVER-A-SERVER-B-DISASTER-RECOVERY.md`.

## 15. Deployment and rollback

Deployment is **owner-approval gated** and has not happened. The procedure is in
`docs/PRODUCTION-DEPLOYMENT.md`. In outline:

1. Run the read-only audit (`ubuntu/audit-server-a.sh`) and review its output.
2. Take a verified backup.
3. Install the release into a new directory (for example `/opt/alo-brahma`),
   with `.env` at `0600`. Run `npm run typecheck`, `npm test`, and `npm run build` first.
4. Install `ubuntu/systemd/alo-brahma.service` and start it. Confirm
   `GET /api/server/health` returns 200, `GET /api/brahma/ready` returns 200,
   anonymous `GET /api/brahma/audit` returns 401, and the audit chain verifies.
5. Put the service behind the existing reverse proxy with TLS. Do not replace
   existing vhosts blindly. Set `TRUST_PROXY=1` so rate limits and the audit trail
   see the real client address.

**Rollback:** `systemctl stop alo-brahma`, restore the previous release directory,
restart, and verify the same checks. Restore data only from a verified snapshot,
tested in staging first.

## Documentation index

`docs/SECURITY-ARCHITECTURE.md`, `docs/SECURITY-MIGRATION.md`,
`docs/KNOWN-LIMITATIONS.md`, `docs/API-REFERENCE.md`, `docs/AI-PROVIDER-SETUP.md`,
`docs/CUSTOMER-CHAT-ISOLATION.md`, `docs/BACKUP-RESTORE.md`,
`docs/PRODUCTION-DEPLOYMENT.md`, `docs/PRODUCTION-ACCEPTANCE-GATES.md`,
`docs/UBUNTU-SERVER-AGENT.md`, `docs/architecture/ALO-CURRENT-ARCHITECTURE.md`,
`docs/architecture/LEGACY-DEPENDENCY-MAP.md`, `docs/architecture/OPEN-SOURCE-INTEGRATION-AUDIT.md`,
`docs/architecture/INTEGRATION-DECISION-REGISTER.md`, `docs/security/EXTERNAL-COMPONENT-THREAT-MODEL.md`,
`docs/security/INTEGRATION-SECURITY-REQUIREMENTS.md`, `docs/security/SECRETS-ROTATION.md`.

Status: this branch is **not deployed** and is **not ready for production** (see
`docs/PRODUCTION-ACCEPTANCE-GATES.md`). Several gates need owner decisions or host evidence.
Historical status reports (`docs/FINAL-*`, `docs/SECURITY-TEST-REPORT.md`) predate the
current pass and are superseded.
