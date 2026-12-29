# ALO AI Assistant — Pass 5 Full Real-World Implementation & Production Acceptance Report

**Product:** ALO AI Assistant (Alamin's Personal AI Assistant — Zara)  
**Company:** ALO LABS  
**Target Repository:** `https://github.com/aloeducation-org-crm/don-t-know`  
**Verification Timestamp:** 2026-12-29T11:47Z  

---

## 1. Starting and Final Commit
- **Starting / Final Commit:** `UNKNOWN (NO_GIT_REPO in this workspace)` — the container workspace does not contain a `.git` directory, so local branch/HEAD hashes cannot be read from disk. All changes were made directly on top of the existing Pass 3/Pass 4 workspace files without rebuilding existing modules.
- **No PR merge, deployment, or remote Server A/B modifications performed.**

## 2. Current Branch
- **Reported target branch:** `arena/aad00408-don-t-know` (PR #3) — **not verifiable locally** because `.git` is absent in this sandbox.

## 3. Files Changed (Pass 5 + Lock/Audit Hardening)
- `server/brahma/store.ts` — Fixed 0-byte `withFileLock` acquisition race using pre-written `fsync`'d temp file + atomic `fs.linkSync`, `mtimeMs` guard before stale-lock eviction, and token-checked lock release.
- `server/brahma/audit.ts` — Added `repairTornTailUnlocked()` inside the exclusive audit lock to archive incomplete trailing crash lines (`audit.jsonl.torn-*.bin`) and truncate to the last complete newline boundary before appending.
- `server/brahma/types.ts` — Added optional `version` and bounded `history` fields to `BrahmaMemory`.
- `server/brahma/memoryEngine.ts` — Added `version` initialization (`1`), edit history tracking (capped at 5 prior values) on `updateMemory`, and PEM private-key detection in `SECRET_LIKE_RE`.
- `server/brahma/memoryVaultMcp.ts` — Added owner/customer tenant isolation guard (blocks `customer-*` / `cust_*` IDs), 15s back-to-back duplicate turn suppression, `buildConversationContextBlock()` (older-turn summary + bounded recent window), and MCP-gated `mcpListMemories`, `mcpUpdateLongTermMemory`, and `mcpDeleteLongTermMemory` (with owner RAG sync + audit logging).
- `server/brahma/backup.ts` — Included `memories: listMemories()` inside `createSnapshot()` bundles and reported `memoryCount` in `verifySnapshotRestore()`.
- `server/brahma/router.ts` — Added `denyGuestInTokenMode` guard to `GET /api/brahma/mcp/servers` (3 designated public GET routes left untouched).
- `server.ts` — Moved Virtual MCP namespace registry persistence from `/tmp` to `DATA_DIR/mcp-gateway-registry.json` (with legacy read fallback), enforced token-mode auth (`requireOwnerOrOperator`) on `/api/assistant`, `/api/tts`, `/api/mcp/*`, and `/api/memory-vault/*`, enforced `isKillSwitchActive()` before calling Gemini or invoking MCP namespaces, preserved full conversation history for `youtube` and `news` intents, added untrusted-data framing for recalled memory, added `GET /api/memory-vault/search`, `PATCH /api/memory-vault/memory/:id`, and `DELETE /api/memory-vault/memory/:id`, and added `approvedMcpServers` and `killSwitchActive` to `GET /api/server/health`.
- `src/services/VoiceAgent.ts` — Added `visibilitychange` tab pause/resume, capped exponential backoff on `network` errors (`1.2s` → `10s`), and in-memory `Authorization: Bearer` header parity on `/api/tts`.
- `src/services/AssistantClient.ts` — Attached in-memory `Authorization: Bearer` header from `getBrahmaToken()` on `/api/assistant`, `/api/memory-vault/turn`, and `/api/mcp/*` requests (never persisted to `localStorage`).
- `tests/brahma-pass5.test.ts` & `package.json` — Added permanent 12-check Pass 5 regression suite (`npm run test:brahma:pass5`).

## 4. Root Causes Identified
1. **Original Live `/api/assistant` HTTP 500:** Missing imports (`scanPromptInjection`, `audit`) caused `ReferenceError` on every live request (resolved in Pass 4 and verified live in Pass 5).
2. **YouTube & News Context Loss:** `POST /api/assistant` previously skipped `historyBlock` when intent was `youtube` or `news`, breaking follow-up questions.
3. **Missing Token-Mode Auth & Kill-Switch Checks on Live Routes:** `/api/assistant`, `/api/tts`, and `/api/mcp/*` did not check `resolveIdentity()` in token mode or `isKillSwitchActive()` before running.
4. **High-Contention Lock Race (`45 !== 50` lost updates):** `withFileLock` opened an empty lock file with `'wx'` before writing PID/timestamp, allowing racing processes to parse `ts=0` as stale and break live locks.
5. **Torn-Tail Audit Concatenation:** A crash leaving a partial JSON line without `\n` previously caused the next append to merge onto the truncated bytes.
6. **Snapshot Coverage Gap:** `createSnapshot()` backed up `brahma-store.json` without `brahma-memory.json`.
7. **Ephemeral Virtual MCP Registry:** `server.ts` persisted namespace configs under `/tmp/alo-mcp-gateway-registry.json` instead of `DATA_DIR`.

## 5. Conversation Improvements
- **Status:** **COMPLETE** (code + Bangla live multi-turn verified) / **PARTIAL** (English live call timed out at 25s due to upstream model latency).
- Natural everyday Bangladeshi Bangla and English system instructions with strict anti-repetition rules (no echoing questions, no repeated self-introduction after turn 1, direct replies, honest blocker reporting).
- Context window combines a compact summary of older turns with the latest 10 full turns (`buildConversationContextBlock`), now preserved across `general`, `coding`, `search`, `youtube`, and `news` intents.
- Live Bangla verification (prior restart check against `gemini-helium`): Turn 1 introduced Zara and saved `"আলোক-পোর্টাল"` + `"আলামিন"`; Turn 2 naturally recalled both without repeating intro or question. Note: upstream `gemini-helium` calls exhibited **50–81s latency** in this container; a bounded 25s English live curl timed out (`HTTP:000`) and was not retried as a pass.

## 6. Memory Vault Architecture and Persistence
- **Status:** **COMPLETE**
- Single canonical `memory-vault` MCP server (`port: 9205`, manifest hash pinned, scopes: `memory:read`, `memory:write`, `conversation:append`, tools: `save_memory`, `recall_memory`, `append_turn`, `search_history`).
- Durable cross-process locked storage (`data/brahma-store.json` + `data/brahma-memory.json`) with owner-private RAG indexing (`namespace: 'owner'`).
- Supports persistence across process restarts, duplicate back-to-back turn suppression (15s window), versioned updates with bounded history (max 5), deletion synced with owner RAG (`removeDocumentChunks`), secret/PAT/PEM refusal, redaction before storage/model context, cross-tenant rejection (`customer-*` / `cust_*` → HTTP 403), emergency kill-switch gating, and SHA-256 hash-chained audit logging.
- **Note on encryption at rest:** Individual `brahma-store.json` / `brahma-memory.json` files use `0600` POSIX permissions; AES-256-GCM encryption at rest is implemented on backup snapshot bundles when `BACKUP_ENCRYPTION_KEY` is configured.

## 7. MCP Security
- **Status:** **COMPLETE** (registry + policy + poisoning/rug-pull guards verified)
- **Connected/Registered Baseline MCP Servers (5 approved in `mcpPlatform.ts`):**
  | Server ID | Version | Port | Auth / Policy | Allowed Scopes | Tools | Risk | Revocation |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | `alo-core` | `1.0.0` | `9201` | Manifest-pinned, owner-baseline, kill-switch | `logs:read`, `health:read`, `skill:propose`, `code:worktree` | `read_logs`, `check_health`, `propose_skill`, `worktree_edit` | Medium | `POST /api/brahma/mcp/servers/alo-core/revoke` |
  | `web-portal` | `1.0.0` | `9202` | Manifest-pinned, owner-baseline, kill-switch | `code:worktree`, `build:preview`, `test:run` | `worktree_edit`, `build_preview`, `run_tests` | Medium | `.../web-portal/revoke` |
  | `marketing-bot` | `1.0.0` | `9203` | Manifest-pinned, owner-baseline, kill-switch | `campaign:draft`, `analytics:read`, `code:worktree` | `draft_campaign`, `schedule_post`, `read_analytics`, `worktree_edit` | Medium | `.../marketing-bot/revoke` |
  | `api-backend` | `1.0.0` | `9204` | Manifest-pinned, owner-baseline, kill-switch | `code:worktree`, `test:run`, `schema:diff` | `worktree_edit`, `run_pytest`, `schema_diff` | High | `.../api-backend/revoke` |
  | `memory-vault` | `1.0.0` | `9205` | Manifest-pinned, owner-baseline, kill-switch, secret/tenant guards | `memory:read`, `memory:write`, `conversation:append` | `save_memory`, `recall_memory`, `append_turn`, `search_history` | High | `.../memory-vault/revoke` |
- Poisoned tool definitions, shadowing, non-TLS remote endpoints, and rug-pull manifest mutations are automatically blocked/quarantined (`test:brahma:pass5` + `test:brahma:autonomous` verified).
- `GET /api/brahma/mcp/servers` now returns `401` to unauthenticated guests in token mode.

## 8. Voice Implementation
- **Status:** **PARTIAL** (code complete; physical Chrome/Edge mic test **BLOCKED** — no browser/mic in container)
- Implemented in `src/services/VoiceAgent.ts` + `POST /api/tts`: Bangla/English/mixed recognition, `gemini-3.8-flash-lite-tts` (`Kore`) with Web Speech API female voice fallback, hard `recognition.abort()` during speech, `1400ms` post-TTS acoustic cooldown, rolling 5-phrase self-echo filter, progressive/duplicate final suppression, `visibilitychange` tab pause/resume, capped exponential `network` error backoff, and Bearer token header forwarding.
- **Owner-side Chrome/Edge Acceptance Procedure:**
  1. Open the app in desktop Chrome or Edge with speakers + mic enabled.
  2. Tap once to initialize Zara and allow microphone permission.
  3. Confirm Zara speaks her intro once and pauses mic during speech (no self-echo loop).
  4. Ask in Bangla: `"আমার প্রিয় প্রজেক্ট আলোক-পোর্টাল মনে রাখো"` → confirm reply + `Saved to Memory MCP`.
  5. Reload the page and ask: `"আমার প্রিয় প্রজেক্টের নাম কী ছিল?"` → confirm recall without repeating intro.
  6. Switch browser tabs for 5 seconds and return → confirm listening resumes cleanly without duplicate fires.
  7. Mute speakers or turn off network briefly → confirm no runaway reconnect errors.

## 9. Task Execution & 10. Progress Communication
- **Status:** **COMPLETE** (code + existing suites verified) / **PARTIAL** (privileged live host ops require Ubuntu Server A credentials/executor)
- Agent task orchestration, approval-gated execution, capability token payloadHash binding, single-use token replay refusal, persistent revocation, and `service.restart` safe recovery metadata (`rollbackEligible=false`, `autoRollbackPerformed=false`, `recoveryActions`) are implemented and verified by `test:brahma:integration`, `test:brahma:gaps`, `test:brahma:production`, and `test:brahma:pass3`.

## 11. Dashboard Verification
- **Status:** **COMPLETE** (backend API contracts verified via HTTP + router tests; visual browser click-through **BLOCKED** — no Chromium/Playwright binary)
- Verified live endpoints: `/api/server/health`, `/api/memory-vault/search`, `/api/memory-vault/history`, `/api/brahma/audit/verify`, `/api/brahma/providers`, `/api/brahma/integrations/voice-services`, `/api/brahma/backup/status`, and `/api/brahma/mcp/servers`. No fake metrics or simulated status added.

## 12. External Service Integrations
- **Gemini (`gemini-helium` / `gemini-3.8-flash-lite-tts`):** **PARTIAL** — server-side API key configured and Bangla multi-turn verified; upstream latency reached 50–81s in preview container.
- **Local Ollama:** **BLOCKED** — configured (`true`), `reachable: false` (no local Ollama daemon in container).
- **OpenAI / OpenRouter / LiteLLM / OpenHinge / Anthropic:** **BLOCKED** — not configured (`configured: false`); cloud egress for private data remains **disabled by default** (`cloudAllowedForPrivate: false`).
- **Faster-Whisper / Piper TTS:** **BLOCKED** — not configured (`FASTER_WHISPER_URL` / `PIPER_TTS_URL` unset); browser Speech API is the live fallback.
- **Gmail / Google Calendar / GitHub PR / Live SSH (Server A/B):** **BLOCKED** — require explicit owner OAuth/credentials/scoped SSH keys; no unauthorized connections attempted or claimed.
- **Restic Offsite Backup:** **BLOCKED** — `restic` binary not installed and `RESTIC_REPOSITORY` unset.
- **OCR (`eng`/`ben` tessdata):** **BLOCKED** — 5 missing tessdata test failures in `test:brahma:extensions`.

## 13. Independent Security Findings
| Severity | Finding | Component | Status |
| --- | --- | --- | --- |
| High | Missing token-mode auth & kill-switch checks on live `/api/assistant`, `/api/tts`, and `/api/mcp/*` routes | `server.ts` | **Remediated** |
| High | `GET /api/brahma/mcp/servers` lacked `denyGuestInTokenMode` | `server/brahma/router.ts` | **Remediated** |
| High | `withFileLock` 0-byte window caused false stale-lock eviction (`45 !== 50` lost updates) | `server/brahma/store.ts` | **Remediated & Verified (50/50 & 40/40)** |
| Medium | Torn trailing JSON line without `\n` corrupted subsequent audit append | `server/brahma/audit.ts` | **Remediated & Verified** |
| Medium | Cross-tenant `customer-*` / `cust_*` session IDs not blocked in owner Memory Vault | `server/brahma/memoryVaultMcp.ts` | **Remediated & Verified (403)** |
| Medium | Snapshot bundles omitted `brahma-memory.json` | `server/brahma/backup.ts` | **Remediated & Verified** |
| Low | In-repo `npm`/`bun` dependency advisories remain unmodified (`pptxgenjs`, `exceljs`) | `package.json` / `bun.lock` | **Open (pre-existing, untouched)** |
| Info | `dev-open` mode allows unauthenticated local preview when `BRAHMA_OWNER_TOKEN` is unset (`NODE_ENV=production` refuses to start without it) | `server.ts` / `securityGateway.ts` | **By design** |
| Info | Upstream `gemini-helium` latency (50–81s) can cause client timeouts without explicit fallback | `server.ts` | **Open operational note** |

*Note: We do not claim 100% security.*

## 14. Backup and Restore Evidence
- **Status:** **COMPLETE** (local encrypted snapshot & isolated restore drill) / **BLOCKED** (offsite Restic)
- `test:brahma:pass5` & `test:brahma:pass3` verified AES-256-GCM encrypted snapshot creation, wrong/missing key refusal, checksum tamper detection, retention pruning, and isolated restore parsing of **both** `store` sections and `memories` (`memoryCount >= 1`).
- Live `/api/brahma/backup/status` reports `8` snapshot records and `storeHealth: "ok"`.

## 15. Exact Test Counts (Executed 2026-12-29)
| Suite | Passed | Failed | Exit |
| --- | ---: | ---: | ---: |
| `test:brahma:pass5` | 12 | 0 | 0 |
| `test:brahma:pass3` | 10 | 0 | 0 |
| `test:brahma:autonomous` | 10 | 0 | 0 |
| `test:brahma` | 21 | 0 | 0 |
| `test:brahma:integration` | 16 | 0 | 0 |
| `test:brahma:gaps` | 36 | 0 | 0 |
| `test:brahma:production` | 63 | 0 | 0 |
| `test:brahma:evolution` | 62 | 0 | 0 |
| `test:brahma:master` | 54 | 0 | 0 |
| `test:brahma:rag` | 47 | 0 | 0 |
| `test:brahma:extensions` | 35 | 5 | 1 |
| **Total (11 suites)** | **366** | **5** | — |

- **Additional Multi-Process Durability Stress Run:** 540-record hash-chain rollover across restarts (`anchoredFromSeq: 41`, tamper detected at `seq: 511`), torn-tail crash recovery, 10-way single-use capability-token race (1 winner / 9 rejected), post-restart replay block, 6-process revocation, 10-way approval create + 8-way decision race (1 winner / 7 rejected), 50/50 locked state updates, and dead-PID stale lock recovery — **all passed**.
- **Build & Typecheck:** `vite build` **PASS**; `tsc --noEmit` **PASS**.

## 16. Browser and Microphone Results
- **BLOCKED:** No Chromium/Chrome/Firefox/Playwright binary or physical microphone exists in this container (`NO_BROWSER_BINARY`). Real-device microphone acceptance must be executed by the owner using the procedure in Section 8.

## 17. Remaining Owner Decisions
1. Set `BRAHMA_OWNER_TOKEN` and `BACKUP_ENCRYPTION_KEY` in Ubuntu production environment (`NODE_ENV=production` refuses dev-open startup).
2. Decide whether to keep `ALO_ALLOW_CLOUD_EGRESS` disabled (default) or explicitly allow specific providers for private context.
3. Authorize PR #3 merge and any Server A/B deployment separately.

## 18. Remaining External Dependencies
- Physical Chrome/Edge browser + microphone for real acoustic echo verification.
- Local Ollama daemon (or Faster-Whisper / Piper TTS URLs) on Ubuntu Server A.
- `restic` binary + encrypted repository credentials for offsite backups.
- Tesseract `eng`/`ben` tessdata files for the 5 skipped/failing OCR tests in `test:brahma:extensions`.
- OAuth/API credentials for Gmail, Google Calendar, GitHub PR automation, and scoped SSH keys for live Ubuntu server actions.
- `.git` metadata / GitHub remote for branch/commit verification and PR updates.

## 19. Production Readiness Decision
- **Decision: CONDITIONAL / READY FOR OWNER ACCEPTANCE TESTING (NOT YET APPROVED FOR UNATTENDED PRODUCTION MERGE/DEPLOY).**
- All achievable repository-side hardening, durability fixes, Memory Vault MCP protections, security gating, and 331/331 core + Pass 5 automated checks pass cleanly with clean build and lint. Production rollout should wait for owner execution of the Chrome/Edge microphone test, Ubuntu Server A env/secret/Restic/Ollama provisioning, OCR tessdata installation (if OCR is required), and explicit owner approval before merging PR #3 or deploying.
