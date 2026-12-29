# Security Module Consolidation and Migration (P1-6 / P1-7)

## 1. Authoritative module

| Concern | Authoritative location | Used by |
| --- | --- | --- |
| Identity, owner/operator gates, role checks | `server/brahma/securityGateway.ts` | `server.ts`, `server/brahma/*`, `server/zaraCapabilities.ts` |
| Token secret policy (fail-closed in production) | `server/brahma/securityGateway.ts` → `resolveTokenSecret()` | all token issuance/verification, including the legacy module |
| Capability tokens (issue / verify / revoke) | `server/brahma/securityGateway.ts` | orchestrator, approvals, router |
| Prompt-injection scan, credential detection, redaction | `server/brahma/securityGateway.ts` | router, memory, RAG, knowledge, evolution |
| Command matrix (auto / approval / deny) | `server/brahma/policy.ts` | orchestrator, router |
| Audit ledger (hash-chained JSONL) | `server/brahma/audit.ts` | every gate |
| Data directory, atomic writes, quarantine | `server/brahma/paths.ts` | every persistent module |
| Ubuntu task argv and POSIX quoting | `server/shellQuote.ts` | `server.ts` MCP invoke |

Rule: new security code goes into the authoritative modules only. The legacy
modules below are not imported by any server route.

## 2. Legacy modules (retained, not authoritative)

- `server/brahmaSecurityGateway.ts` — imported only by the legacy suite
  `tests/brahma.test.ts`.
- `server/brahmaCore.ts` — imported only by the legacy suite. It imports the
  legacy gateway for its helpers.

Both files are **kept on purpose** so the legacy suite (9 tests) keeps running. Their
state now uses the same data directory and the same token secret policy as the
authoritative code, and corrupt state is quarantined. Neither is deleted.

## 3. Migration map

| Legacy item | Problem found | Disposition |
| --- | --- | --- |
| `brahmaSecurityGateway.ts` `HMAC_SECRET` (env, else random) | Separate secret policy | Now `hmacSecret()` → `resolveTokenSecret()` (one policy, fail-closed in production) |
| `brahmaSecurityGateway.ts` `SECURITY_FILE = /tmp/alo-brahma-security.json` | World-writable `/tmp`, silent catches | `stateFilePath('brahma-security.json')`; corrupt state quarantined; atomic writes |
| `brahmaCore.ts` `CORE_STATE_FILE = /tmp/alo-brahma-core.json` | Same | `stateFilePath('brahma-core.json')`; quarantine; atomic writes |
| `brahmaCore.ts` `DOCS_DIR = /tmp/alo-brahma-docs` | Same | `DOCS_DIR` = `<data>/documents` (same folder as `server/brahma/documents.ts`) |
| `brahmaSecurityGateway.ts` `looksLikeCredential` / `redactSecrets` / `scanPromptInjection` / `evaluateCommand` / `COMMAND_MATRIX` / `appendAudit` / `verifyAuditChain` | Duplicate implementations | Not used by the server. The authoritative versions in §1 apply |
| `memoryEngine.ts` `looksLikeSecret` (narrower regex) | Duplicate and weaker than `looksLikeCredential` | Removed. Every caller uses `looksLikeCredential` (stricter: also PEM keys and `github_pat_`) |
| `brahmaSecurityGateway.ts` scrypt first-run owner claim (`claimOwnerPassword`, `verifyOwnerCredential`) | An unauthenticated "claim the owner password" path would let anyone who reaches the server become owner | **Not migrated.** Owner access is `BRAHMA_OWNER_TOKEN`. The dashboard's `claimOwnerAuth` reports the claim as unavailable |
| `brahmaSecurityGateway.ts` `hashPassword` / `verifyPassword` | Only needed for the claim path | Kept for the legacy suite only |
| `/tmp/alo-brahma-audit.jsonl`, `/tmp/alo-brahma-memory.json`, `/tmp/alo-brahma-skills.json`, `/tmp/alo-zara-state.json`, `/tmp/alo-mcp-gateway-registry.json` | Persistent state in `/tmp` | Copied once into the data directory on first start (`migrateLegacyFile`). The originals are **kept**, never deleted. Migration does not overwrite an existing destination |

### Why the legacy claim path was not migrated

The first-run claim lets whoever calls it first set the owner credential. On a
public host this is a takeover path. The authoritative owner credential is the
environment variable `BRAHMA_OWNER_TOKEN`, which the operator sets before start.
Re-enabling a claim flow is an owner decision and is not part of this change.

## 4. Behavior changes for operators

1. **Production refuses to start** when `NODE_ENV=production` and
   `BRAHMA_OWNER_TOKEN` is unset (`exit 1`, nothing echoed).
2. **Default-deny BRAHMA gate.** Anonymous callers receive `401 AUTH_REQUIRED` on
   every BRAHMA route not in `PUBLIC_BRAHMA_ROUTES`. Denials are audited.
3. **Capability tokens require `BRAHMA_HMAC_SECRET`** (≥ 32 chars) in production.
   Without it, approving a request returns `503 TOKEN_SECRET_MISSING` and records
   nothing. Allowed auto-level actions still run, but no token is issued.
4. **No hardcoded token secret.** Development uses a random per-process secret
   (mode logged as `ephemeral-dev`, value never logged). Tokens do not survive a restart.
5. **Secret rotation.** Changing `BRAHMA_HMAC_SECRET` invalidates all outstanding
   tokens. Nothing needs migrating. Owner approval is required for rotation.
6. **MCP registry.** `GET /api/mcp/projects` and `GET /api/mcp/:id/audit` now require
   the owner or operator. The registry lives in `<data>/mcp-registry.json` (0600).
   A corrupt registry is quarantined as `mcp-registry.json.corrupt-<ts>` and the server
   starts from defaults.
7. **Ubuntu task commands.** `ubuntuCommand` is POSIX-quoted. The response also contains
   `ubuntuArgv` and always `autoExecuted: false`. Control characters
   (including newlines) are refused with `400 INVALID_INSTRUCTION`.
8. **Assistant and TTS errors** are generic JSON. Details are logged server-side with
   secrets redacted.
9. **Memory.** Credential-shaped values are refused with `400 CREDENTIAL_REFUSED`
   (previously an unhandled error).
10. **Errors.** Unexpected exceptions on `/api/*` return a generic JSON 500
    (`INTERNAL_ERROR`). No stack traces or HTML.
11. **Dashboard client.** The owner token is attached centrally to every
    `/api/brahma/*` call, except the public customer chat.

## 5. Operator migration steps

1. Set `ALO_DATA_DIR` (for example `/opt/alo-brahma/data`) and make sure the service
   user owns it. The directory is created `0700`.
2. Set `BRAHMA_OWNER_TOKEN` and `BRAHMA_HMAC_SECRET` in `.env` (mode `0600`).
3. Start the service. Watch the log for `Migrated ... (legacy copy kept)` lines and for
   any `quarantined` / `Preserved as` lines. A quarantined file must be reviewed, not
   discarded.
4. Verify: `GET /api/server/health` → 200, `GET /api/brahma/ready` → 200,
   anonymous `GET /api/brahma/audit` → 401, owner `GET /api/brahma/audit/verify` → chain ok.
5. After verification, the owner may archive or delete the legacy `/tmp` copies.
   The application never deletes them.

## 6. Verification

- `npm run test:platform:server` — route inventory (every parsed route probed
  anonymously), customer isolation, prompt and command injection, error handling.
- `npm run test:platform:tokens` — expiry, scope, tamper, replay, revocation,
  rotation, fail-closed production, dev ephemeral isolation.
- `npm run test:platform:persistence` — atomic writes, interrupted-write safety,
  quarantine, non-overwriting migration, restart round trip, corrupt-state startup.
- `npm run test:brahma:legacy` (`tests/brahma.test.ts`) — legacy suite, now isolated
  to a temporary data directory.

## 7. Remediation pass 2 — durable tokens, approvals, route classes

Branch `arena/aad00408-don-t-know`. Behaviour changes an operator or client will see:

| Area | Before | Now | Client action |
|---|---|---|---|
| `GET /api/brahma/host/executor/ops` | anonymous 200 | owner/operator token required (401 without it) | send the owner token |
| `GET /api/brahma/evolution/metrics` | anonymous 200 | owner/operator token required | send the owner token |
| `GET /api/brahma/agent-card`, `/.well-known/agent.json` | full card (tools, skills, host, policy detail) | minimal card only | none for owners; the full detail is not served anonymously |
| `POST /api/brahma/servers/heartbeat` | denied by the default-deny gate in token mode, so paired devices could not heartbeat | agent class: device HMAC proof, replay refused (timestamp must increase per device) | devices must send a strictly newer timestamp each time |
| `POST /api/brahma/policy/evaluate` | (did not exist) | side-effect-free decision | use it for "what would happen" checks |
| `POST /api/brahma/approvals` | client could supply `level` | level comes from server policy; payload is hashed | do not rely on a client-supplied level |
| `POST /api/brahma/approvals/:id/decide` | token issued by the route | token bound to the approved payload; approval reports 409 when not pending, 404 when unknown | re-request approval if an old token is refused |
| Capability tokens | 5-minute token issued at the auto level too | no token for auto-level actions; tokens bound to payload hash and single use; durable revocation and replay state | retry the approved action with the newly issued token |
| Dashboard "policy check" | could queue an approval as a side effect | evaluation only; approval requested by an explicit button | none |
| Chat text that matches an Ubuntu-task pattern | queued an approval automatically | shows "approval required"; the owner must request it | request approval from the dashboard |

New state files under `ALO_DATA_DIR` (or the environment overrides):
- `brahma-approvals.json` (`BRAHMA_APPROVALS_FILE`). Created on first use.
- `brahma-capability-state.json` (`BRAHMA_CAPABILITY_FILE`). Created on first use.

Both use the fail-closed store: if one is corrupt the feature refuses until the owner restores
or moves it aside. Nothing is reset automatically. Tokens issued before this change are
refused at execution after the upgrade: their approvals were held in memory and are not in the
new store, so `authorizeApprovedExecution` finds no approval record. Re-request approval.

Operators who relied on an anonymous `host/executor/ops` or `evolution/metrics` probe
should use an owner token. There is no compatibility flag, and none is planned.
