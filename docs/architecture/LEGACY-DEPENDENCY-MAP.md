# Legacy Consolidation — Dependency Map (P1-6)

Purpose: show every security-relevant or overlapping module, who imports it, and what must
happen before it can be removed. Rule from the directive: **do not delete a legacy module
while it still has callers.** Deletion is a later, owner-approved step after callers are migrated.

Generated from the import graph of `server/`, `server.ts`, `src/` and `tests/` (grep of
`import ... from`), on commit `859abba` plus the working changes in this pass.

## 1. Authoritative modules (keep)

| Module | Role | Imported by |
|---|---|---|
| `server/brahma/securityGateway.ts` | identity, capability tokens (durable), injection scan, redaction, rate limit, `resolveTokenSecret` | `server.ts`, `server/apiError.ts`, `server/zaraCapabilities.ts`, `server/brahmaSecurityGateway.ts` (uses `resolveTokenSecret`), `server/brahma/approvals.ts`, `chatCore.ts`, `codingWorkspace.ts`, `customerChat.ts`, `documents.ts`, `evolution.ts`, `hostExecutor.ts`, `index.ts`, `knowledge.ts`, `memoryEngine.ts`, `orchestrator.ts`, `rag.ts`, `router.ts`, `tests/helpers/tokenProbe.ts` |
| `server/brahma/approvals.ts` | approval lifecycle, payload-hash binding, execution gate | `router.ts`, `evolution.ts`, `orchestrator.ts`, `index.ts` |
| `server/brahma/durableState.ts` | fail-closed JSON store with atomic mutate | `approvals.ts`, `securityGateway.ts` (via `paths.ts` for state paths) |
| `server/brahma/store.ts` | main JSON store (`brahma-store.json`): fail-closed load, quarantine on corruption, atomic save | `agentTasks.ts`, `backup.ts`, `chatCore.ts`, `codingWorkspace.ts`, `customerChat.ts`, `documents.ts`, `evolution.ts`, `knowledge.ts`, `ocr.ts`, `providers.ts`, `rag.ts`, `router.ts`, `serverAgent.ts`, `spotifyOAuth.ts` |
| `server/brahma/policy.ts` | command matrix (pure classification) | `orchestrator.ts`, `router.ts`, `evolution.ts`, `index.ts` |
| `server/brahma/paths.ts` | state paths, atomic writes, quarantine, copy-only migration | `server.ts`, `server/zaraCapabilities.ts`, `server/brahma/approvals.ts`, `audit.ts`, `durableState.ts`, `memoryEngine.ts`, `securityGateway.ts`, `skillCrucible.ts`, `store.ts`, `server/brahmaCore.ts`, `server/brahmaSecurityGateway.ts`, `tests/platform-persistence.test.ts` |
| `server/brahma/audit.ts` | hash-chained audit ledger | most server modules |
| `server/brahma/router.ts` | the `/api/brahma` surface (route classes, §3 of the architecture doc) | `server.ts` |
| `server/zaraCapabilities.ts` | `/api` zara router (25 routes, owner gate) | `server.ts` |

## 2. Legacy modules (retained: callers still exist)

| Module | Status | Live callers | Blocker to removal | Migration target |
|---|---|---|---|---|
| `server/brahmaSecurityGateway.ts` (DEPRECATED header) | legacy HMAC claim/verify, `/tmp` removed, atomic | `server/brahmaCore.ts`, `tests/brahma.test.ts` | the legacy suite exercises its own token format (`issueCapabilityToken({sub,role,scope,ttlSec})`) | `server/brahma/securityGateway.ts` tokens. The equivalent checks (scope, tamper, expiry, replay, revocation) already exist in `tests/platform-tokens.test.ts` and `tests/brahma-production.test.ts`. Migrating the legacy suite means rewriting its assertions, which is only done with owner review (not weakened). |
| `server/brahmaCore.ts` | legacy core state (`brahma-core.json`), `DOCS_DIR` export | `tests/brahma.test.ts` only (not the running server) | the legacy suite imports `DOCS_DIR` and the core state API | move the document store into `documents.ts`, then remove |
| `tests/brahma.test.ts` | legacy suite (TAP output) | `npm test` runner | owned by the test runner | keep as regression evidence until its checks are covered by the platform suites |

Both legacy server modules are **not** imported by `server.ts` or by the router, so they
cannot be reached at runtime. `brahmaSecurityGateway.ts` uses only `paths.ts` and the authoritative
`resolveTokenSecret()`; it does not issue or verify tokens for the running server. They still count as code that must be maintained, and they
carry a DEPRECATED header.

## 3. Dead or unused modules (candidates, not yet removed)

| Module | Evidence | Next step |
|---|---|---|
| `src/ui/BrahmaView.ts` | no importers in `src/` | owner review, then delete |
| `server/brahma/index.ts` (barrel) | no importers; re-exports most `server/brahma` modules | owner review, then delete or keep as an explicit public surface |

## 4. Overlapping names (watch list)

- `looksLikeCredential` (credential refusal): single implementation in `securityGateway.ts`.
  The former `looksLikeSecret` was removed; all callers use `looksLikeCredential`.
- `ownerHeaders` (frontend) and `withOwnerToken()` in `BrahmaClient.ts`: one owner-header
  path; customer chat is excluded explicitly.
- Two dashboards: `src/ui/BrahmaDashboardView.ts` (live) and `src/ui/BrahmaView.ts` (dead).

## 5. Verification

- `npx tsc -p tsconfig.server.json --noEmit` and `npm run typecheck:frontend` include every module above.
- `npm test` runs the suites that exercise the live modules.
- A module is removed only when this table shows zero live callers and the owner approves the deletion.
