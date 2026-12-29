# ALO BRAHMA — Current Architecture (as implemented)

Status: describes the code on branch `arena/aad00408-don-t-know` after the remediation
pass. Where this document and older design documents disagree, this document and the
code win. Older design material lives in `docs/ALO-AI-ASSISTANT-MASTER-ARCHITECTURE.md`
and `docs/BRAHMA_MASTER_SPEC.md` and is historical.

## 1. Processes and mounts

One Node process, `server.ts` (Express), started with `npm start` (`tsx server.ts`).

| Mount | Module | Access |
|---|---|---|
| `/api/*` (zara, 25 routes) | `server/zaraCapabilities.ts` | owner/operator token; `GET /api/hardware/pinouts` is the only open route |
| `/api/brahma/*` (≈158 routes) | `server/brahma/router.ts` | default-deny gate; see §3 |
| `/api/assistant`, `/api/tts`, `/api/mcp/*`, `/api/memory`, `/api/server/*` | `server.ts` | owner/operator (`requireOwnerOrOperator`); `/api/server/health` is the only exception |
| `/.well-known/agent.json` | `server.ts` | anonymous, minimal card |
| static frontend | `dist/` (Vite build) | public assets |

Ports: `PORT` (default in `server.ts`). Set `TRUST_PROXY` only when a reverse proxy is
in front of the process, so client IPs come from `X-Forwarded-For` for the declared hop count.

## 2. Security gateway (single authority)

Authoritative module: `server/brahma/securityGateway.ts`.

- **Identity** (`resolveIdentity`): owner token (`BRAHMA_OWNER_TOKEN`) or operator token
  (`BRAHMA_OPERATOR_TOKEN`) from `Authorization: Bearer` or `x-brahma-token`; otherwise
  `guest`. Client IP is `req.ip`; a client header cannot choose identity or rate-limit bucket.
- **Capability tokens**: HMAC-SHA256 signed with `BRAHMA_HMAC_SECRET` (or `BRAHMA_TOKEN_SECRET`,
  ≥ 32 chars). Claims: `jti`, `action`, `approvalId`, `aud` (`alo-brahma-exec`), `iat`, `exp`,
  optional payload hash `ph`, optional subject `sub`. Lifetime capped at **300 s**.
  State (consumed and revoked `jti`, state epoch) is persisted in
  `brahma-capability-state.json` through `DurableJsonStore`, so replay and revocation survive a restart.
- **Prompt-injection scan** (`scanPromptInjection`), **credential refusal** (`looksLikeCredential`),
  **redaction** (`redactSecrets`), **rate limiting** (`rateLimited`).

## 3. Route classes (backend-enforced)

Defined in `server/brahma/router.ts`:

1. **Public** (`PUBLIC_BRAHMA_ROUTES`, 8 entries): `GET /ready`, `GET /version`, `GET /status`
   (no secrets), `GET /customer/status`, `GET /customer/kb`, `POST /customer/chat` (customer
   namespace only), `GET /integrations/spotify/callback` (state-verified), `GET /agent-card`
   (minimal, sanitized).
2. **Agent** (`AGENT_BRAHMA_ROUTES`, 1 entry): `POST /servers/heartbeat`. Not owner-gated;
   every request must carry a per-device HMAC proof with a strictly newer timestamp
   (replay guard `lastProofTs`), and revoked devices are refused.
3. **Owner / operator** (everything else): the gate returns `401 AUTH_REQUIRED` for an
   unauthenticated request in token mode. Handlers add role checks (for example
   `denyWrite`, owner-only approval decisions).
4. **Owner-approved privileged**: no route runs privileged work directly. The request is
   staged as an approval (§4); execution requires a single-use, payload-bound token.

The inventory test (`tests/platform-server.test.ts`) parses every route from source and
probes it anonymously. Every non-public route must return `401 AUTH_REQUIRED`.

## 4. Approvals and privileged execution

Module: `server/brahma/approvals.ts`. Store: `brahma-approvals.json` (`DurableJsonStore`,
fail-closed on corruption, file preserved, never overwritten).

- **Creation** is explicit: `POST /api/brahma/approvals` (level comes from server policy, not the request).
  Evaluation is separate and side-effect-free: `POST /api/brahma/policy/evaluate`
  returns a decision with no approval, token or write.
- **Binding**: each request stores `payloadHash` = SHA-256 of canonical JSON of `{action, payload}`.
- **Decision**: owner only (`decideApproval` refuses any other identity). Approval issues one
  capability token bound to the approval id and payload hash, valid for the 300 s execution window.
- **Execution gate** `authorizeApprovedExecution`: verifies signature, scope, expiry and audience;
  checks the approval is `approved` and inside its window; checks the presented payload hashes to
  the approved `payloadHash`; then consumes the token (single use) and marks the approval `executed`.
  A changed payload is refused before the token is consumed.
- **Pending TTL**: 15 minutes. Expired requests cannot be decided.

Executors that use this gate: privilege broker (`evolution.ts` `executePrivileged`, handlers
registered by name), self-edit apply, workspace push and GitHub PR creation, disruptive
smart-home actions.

The AI cannot approve, grant itself permission, or modify policy. Agent identities are refused
by `decideApproval` and by the owner-only checks on policy and pairing routes.

## 5. Command execution

- `server/brahma/policy.ts`: `COMMAND_MATRIX` (rule list, first match wins). Unknown actions
  default to `approval`. Levels: `auto | policy | approval | manual | denied`.
- `server/brahma/orchestrator.ts` `executeCommand`: prompt-injection check, policy check, then
  approval (staged, not executed), or a deterministic in-process action at `auto` level.
  No token is minted for auto actions. Ubuntu task text is generated as structured argv
  (`server/shellQuote.ts`) and is never executed automatically (`autoExecuted: false`).
- `server/brahma/hostExecutor.ts`: allowlisted operations only (`HOST_OPS`, 7 entries):
  `service.status`, `service.restart` (token), `dns.verify`, `tls.verify`, `app.health`
  (env-allowlisted origins), `backup.create` (token), `backup.verify` (isolated drill).
  All host commands use `execFile` with argv arrays (never a shell string); per-op timeouts
  (status 10 s, restart 60 s, TLS 10 s, HTTP 8 s); output capped at 8000 characters and redacted.
  Service names must match `^[a-zA-Z0-9_.@-]{1,64}$` and be in `HOST_EXECUTOR_SERVICES`.
  There is no HTTP POST route for the executor; it is reached only through the privilege broker.

## 6. Local-first AI and egress

`server/brahma/providers.ts`: provider routing prefers local models (Ollama at `OLLAMA_URL`,
local OCR, local voice). `egressAllowed(dataClass)`:

- `secret` never leaves the machine.
- `public` may use configured cloud providers.
- other classes are local-only unless the owner sets `ALO_ALLOW_CLOUD_EGRESS=1`.

There is no silent external fallback: a missing local model returns an error or a degraded
label, not a cloud call. Live model behaviour (Ollama generate/embeddings) is not verified in
this environment (see `docs/KNOWN-LIMITATIONS.md`).

## 7. Customer and owner isolation

`server/brahma/customerChat.ts`: the public customer chat uses a separate customer namespace
(sessions, knowledge base, memory). It has no route into owner knowledge, owner memory, owner
files or owner tools. Owner credentials are never attached to customer requests
(`src/services/BrahmaClient.ts` attaches owner headers only to owner routes).

## 8. Persistence

All state is JSON under `ALO_DATA_DIR` (directory mode 0700; files 0600). Every state file
is written atomically (temp file, fsync, rename, then 0600). Corruption handling differs by store:

- `brahma-store.json`: an unreadable file is **quarantined** (renamed, preserved) and the
  server starts with an empty store. This is a visible, logged reset, not a silent one.
  If quarantine itself fails, saves are refused so the damaged file is never overwritten.
- `brahma-approvals.json` and `brahma-capability-state.json` (`DurableJsonStore`): an
  unreadable or schema-invalid file **fails closed**. Approvals and token verification are
  refused and the file is left untouched. Nothing is reset automatically.
- Copy-only migrations from legacy `/tmp` paths never delete or move the original.

| File (under `ALO_DATA_DIR`, or the env override) | Owner | Notes |
|---|---|---|
| `brahma-store.json` | `server/brahma/store.ts` | conversations, devices, workspaces, proposals, privilege records, RAG chunks |
| `brahma-audit.jsonl` (`BRAHMA_AUDIT_FILE`) | `audit.ts` | hash-chained ledger; `verifyChain()` |
| `brahma-approvals.json` (`BRAHMA_APPROVALS_FILE`) | `approvals.ts` | owner decisions, payload hashes |
| `brahma-capability-state.json` (`BRAHMA_CAPABILITY_FILE`) | `securityGateway.ts` | consumed and revoked jti |
| `brahma-memory.json` (`BRAHMA_MEMORY_FILE`), `brahma-skills.json`, `zara-state.json`, `mcp-registry.json` | respective modules | each has a file-path override and a one-time copy-only migration from `/tmp` |
| `brahma-core.json`, `brahma-security.json` | legacy (`brahmaCore.ts`, `brahmaSecurityGateway.ts`) | see `docs/architecture/LEGACY-DEPENDENCY-MAP.md` |

Backups: `executor backup.create` writes a hashed store snapshot; `backup.verify` runs an
isolated restore-integrity drill without touching live data. Restic is configured by
`ubuntu/backup/*.sh` but is not installed in the verification environment (BLOCKED).

## 9. Frontend

Vite + TypeScript. `src/services/BrahmaClient.ts` is the only client for `/api/brahma/*`;
`src/services/ownerAuth.ts` holds the owner token in the browser session for owner routes
only. Dashboard controls call real endpoints. Approval rows show the exact action, the level,
the payload hash, the expiry and the payload. Policy checks (`evaluateSecurityPolicy`) are
side-effect-free; approval creation is a separate, explicit button (`requestPolicyApproval`).

## 10. Testing

`npm test` runs `tests/run-all.ts`: each suite is a separate process with its own temporary
`ALO_DATA_DIR` and every state-file override set to a temp path. Suites are listed in
`tests/run-all.ts`. Counts are in `docs/PRODUCTION-ACCEPTANCE-GATES.md`.
