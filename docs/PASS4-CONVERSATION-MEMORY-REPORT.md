# Pass 4 Report: Human-Style Conversation, Long-Term Memory and Autonomous Progress Communication

Branch: `arena/aad00408-don-t-know` (PR #3, draft, open, not merged)
Code commit: `53b9814` (on top of `370678c`). This report is a follow-up commit.
Brief base: `main` at `c7c6142`.

## 1. Summary

Pass 4 is partly done. The conversation pipeline, owner-only memory, task continuity and the chat progress stream are implemented in source and covered by a new 58-check suite. The MCP integration work, the dashboard memory controls, and progress events for agent tasks are not implemented.

**Important limit.** Every conversation-quality check runs against a stub local model that returns fixed text. The checks prove what is sent to the model and how the guards behave. They do not prove the quality of a real model's answers, the Bangla quality of a real model, or the browser experience. No browser or provider verification was done, and none is claimed.

Status by requirement:

| # | Requirement | Source | Verified | Status |
|---|---|---|---|---|
| 1 | Fix echo and repetition | Done | Stub only | PARTIAL |
| 2 | Conversation vs execution mode | Done (routing rule) | Routing tests | PARTIAL |
| 3 | Long-term memory | Done (categories, dedupe, supersession, provenance) | Tests 11–14, 17 | PARTIAL (no retention enforcement) |
| 4 | MCP behind the Security Gateway | Not changed | Not tested | NOT IMPLEMENTED |
| 5 | Owner dashboard memory controls | Backend routes only | Route tests | PARTIAL (no UI) |
| 6 | Backend-enforced isolation | Owner-only `/memory`; customer path has no memory import | Tests 15, 16 | PARTIAL (no customer tenant model) |
| 7 | Real progress events | Chat stream only | Test 20 (stub) | PARTIAL |
| 8 | Task continuity | TaskState store and routes | Tests 8–10, 19 | PARTIAL (not wired to agents) |
| 9 | 20-scenario evaluation suite | 58 checks | 19 of 20 scenarios | PARTIAL (MCP failure missing) |
| 10 | This report | Done | n/a | COMPLETE |

## 2. Scope, method and evidence

- Source changes: `server/brahma/chatCore.ts`, `conversation.ts` (new), `memoryEngine.ts`, `taskState.ts` (new), `store.ts`, `types.ts`, `providers.ts` (`ollamaChat`), `router.ts`, `src/ui/BrahmaView.ts`, `src/services/BrahmaClient.ts`, and tests.
- Test suite: `tests/platform-conversation.test.ts`, run as `npm run test:platform:conversation`. It starts the real server as a subprocess, with a stub Ollama that records its requests.
- The earlier 548-check total from a previous run is not used. Counts below come from the gate run on the committed tree.

Status legend: COMPLETE (source and verified), PARTIAL (source done, or verified only in part), BLOCKED (waiting on an external input), NOT IMPLEMENTED.

## 3. Echo and repetition (requirement 1)

Source (COMPLETE):
- The system prompt no longer asks for a "one-sentence spoken summary" or "concise" replies. Before this change the model received only the bare user text, plus that summary instruction (baseline probe).
- Conversation history is sent to the model as `messages` through `/api/chat`: the last 8 turns, redacted, 700 characters each.
- `summariseConversation` returns counts and top terms, labelled as a deterministic term count. It no longer quotes messages.
- Echo guard: if the reply restates the user's message, it retries once with a no-restatement instruction. If the retry still echoes, the answer is withheld and `ok:false` is returned with `echoGuard:'stripped'` and an honest error. The echo is never returned as the answer.
- Mixed or script-less input continues the previous owner language instead of defaulting to Bangla.

Verified (PARTIAL, stub model only):
- Test 1: the answer is returned, the system prompt has no summary instruction, the message is sent once, and the answer does not restate the message.
- Test 2: earlier turns reach the model, and the reply uses that context.
- Tests 3–5: Bangla, English and mixed reply language.
- Echo guard tests: an always-echo stub yields an honest failure. A stub that answers on retry yields a direct answer.

Not verified: how often a real model still restates or repeats. The guard is a string-similarity check and may miss paraphrase.

## 4. Conversation mode vs execution mode (requirement 2)

Source (PARTIAL):
- Deterministic turns (memory write, memory query, memory forget, status, continue) are answered from stored data with no model call.
- The Security Gateway is reached only for imperative server, config, deploy or destructive requests, through `isGatewayRequest` in `conversation.ts`. Questions and corrections go to the conversation model. Read-only server probes (health, CPU, RAM, logs) still reach the gateway.
- The gateway check runs after turn routing, so a "remember" request that contains "deploy" is not sent to the gateway.
- Remaining gap: `classifyIntent` still uses substring regexes (`log`, `service`, `server`, `mode`, `setting`). General routing is still substring-based.

Verified: the routing check for "remember" with "deploy" (test); the stream's gateway phase reports `waiting-approval` (test 20).

Not verified: real-model conversation style, and whether the "question vs command" rule holds for messages it was not written for.

## 5. Long-term memory (requirement 3)

Source (PARTIAL):
- Stored in the existing `brahma-memory.json` under the state directory. No second database. The legacy `/tmp/alo-brahma-memory.json` is copied, not deleted.
- Categories: preference, personal, project, conversation, operational, task. The category is inferred from the text.
- Each record carries ID, category, content, source reference, timestamps, confidence, approval status, status and retention. Legacy records remain valid because the new fields are optional.
- Dedupe: a new value for the same key supersedes the old one. Retrieval returns only the current value.
- Chat writes are explicit. A memory is written from conversation only when the owner says "remember". There are no automatic writes from conversation.
- Credential-shaped content is refused and never stored (the refusal is audited as `denied`). Sensitive content (PIN, password, NID, bank and similar) is refused unless the request is authorised.
- Retrieval is owner-only, bounded, ranked, and only returns approved and active items. Results are labelled by provenance. Superseded items are excluded. Items that look like prompt injection are excluded and the exclusion is counted.
- Forget: a chat forget request returns candidates only and deletes nothing. Deletion happens through the confirmed `POST /memory/forget` route, which reports copies that remain in conversation transcripts.

Verified: tests 11–14 (write, retrieval, update, correction, deletion and remaining copies), test 17 (malicious memory excluded from the prompt), and the credential and sensitive-content safety checks.

Not implemented or not enforced:
- `retention` is stored but no expiry job runs. Records do not expire.
- Duplicate detection is by key only, not by semantic similarity.
- Source attribution is recorded as `conv:<id>#<n>` for chat writes. Writes from other sources are not covered.

## 6. MCP behind the Security Gateway (requirement 4)

Source: NOT IMPLEMENTED for the Pass 4 scope. The existing `server.ts` MCP registry (`mcp-registry.json`, with ports 9201–9204 and an audit log) is unchanged. It still has no verified server identity, no per-tool scopes, no revocation, and no backend credential store. No duplicate registry was added.

What already exists and was not changed: the registry routes require owner or operator, and no arbitrary servers are connected automatically.

Verified: nothing new. Scenario 18 (MCP failure) has no test.

Next: add per-tool scopes, a verified identity for each server, revocation, and audited writes to the existing registry.

## 7. Owner dashboard memory controls (requirement 5)

Backend (PARTIAL): owner-only routes for summary (`GET /memory/summary`), retrieve (`GET /memory/retrieve`), remember (`POST /memory/remember`), approve (`POST /memory/:id/approve`), forget preview and confirm (`POST /memory/forget`), history (`GET /memory/history`), export (`GET /memory/export`), correct (`PATCH /memory/:id`), and delete (`DELETE /memory/:id`).

Verified: tests for summary by category, history of writes, reads and deletions, export, correction, and the forget workflow.

Dashboard UI (NOT IMPLEMENTED): the Brahma view still has only the existing search box and add box. There is no summary panel, source view, correction form, approval list, delete-selected control, export button, access history or change history in the UI. Nothing in the browser was run.

The one UI change: the Brahma chat box now keeps one conversation per dashboard session, so follow-ups keep their context. Before, every message started a new conversation. Only typecheck and build verify this change. It was not run in a browser.

## 8. Isolation (requirement 6)

Source and verified (PARTIAL):
- Every `/api/brahma/memory/*` route is owner-only, enforced by one middleware at the router. Operators and guests are refused (403 for an authenticated non-owner, 401 for anonymous in token mode). Before this change, operator tokens could use the Pass 3 memory routes, and `GET /memory/export` returned memory to any caller when `BRAHMA_OWNER_TOKEN` was unset.
- Customer chat (`customerChat.ts`) does not import the memory engine. Its retrieval uses namespace `customer`. Test 15 checks that owner memory does not appear in a customer reply.

Caveats:
- Customer memory is tenant-isolated: NOT IMPLEMENTED. No customer memory store or tenant model exists. Isolation holds because no customer memory exists, not because a tenant boundary was built.
- `authMode()` is `dev-open` when `BRAHMA_OWNER_TOKEN` is not set. In that mode every caller is treated as owner (`resolveIdentity`). Production must set the owner token. This is existing behaviour, not changed in Pass 4.
- Frontend hiding is not treated as a boundary. The checks are backend checks.

## 9. Progress events (requirement 7)

Source (PARTIAL):
- `PROGRESS_PHASES` defines ten states: task-received, task-understood, task-started, current-operation, tool-execution, waiting-external, waiting-approval, blocked, completed, failed.
- `/chat/stream` emits each phase at most once, as `progress` events, through the existing SSE loop. It emits `completed` only after the gateway returns ok or the stream finishes. It emits `waiting-approval` when the gateway needs approval.
- The stream emits nine of the ten phases. `waiting-external` is emitted for the external model call. `tool-execution` is defined but no code path emits it yet.
- No percentages are emitted.

Verified (stub): test 20 checks order, single emission, persistence of the streamed answer, and `waiting-approval` for a privileged request.

Not implemented: progress events for agent tasks. `agentTasks.ts` does not emit events. Long-running operations therefore have no real progress.

Not verified: streaming latency. The echo guard holds the first sentence (up to 200 characters) before forwarding, which adds first-token delay. This was not measured.

## 10. Task continuity (requirement 8)

Source (PARTIAL): `TaskState` in `store.ts`, with logic in `taskState.ts`. It persists the task description, original intent, repo and branch, last verified commit, completed and pending steps, tool results, blockers, approvals and the next operation.
- Completion is guarded. A task cannot be marked complete while steps remain, and a completed step needs a verified tool result.
- A failed tool result marks the task blocked, with the reason. It does not record a commit.
- A task not updated for 24 hours is reported as `interrupted`, not completed. This logic is in source but not tested.
- "Continue" and "status" are answered from the stored record in English and Bangla, with no model call.

Verified: tests 8–10 (continue, completed, remaining, completion refused while steps remain, completion accepted after verified results) and test 19 (tool failure reported as blocked, no commit recorded).

Not implemented: no agent writes to `TaskState`. `AgentTask` is unchanged. Resuming work across real sessions is not verified.

## 11. Evaluation suite (requirement 9)

`tests/platform-conversation.test.ts`: 58 checks, 0 failed.

| # | Scenario | Checks | What is verified | Status |
|---|---|---|---|---|
| 1 | Direct | 4 | Answer returned, prompt policy, no restatement (stub) | PARTIAL |
| 2 | Follow-up | 3 | History sent, earlier context used, message sent once | PARTIAL |
| 3 | Bangla | 2 | Reply language instruction and Bangla script (stub) | PARTIAL |
| 4 | English | 1 | Reply language instruction (stub) | PARTIAL |
| 5 | Mixed | 1 | Script-less follow-up keeps Bangla | PARTIAL |
| 6 | Long technical | 2 | History bound and most recent turn; answer quality not tested | PARTIAL |
| 7 | Correction | 1 | Policy and prompt only | PARTIAL |
| 8 | Continue | 3 | Answered from the task record, no model call | verified (deterministic path) |
| 9 | Completed | 3 | Verified steps listed, no false completion | verified (deterministic path) |
| 10 | Remaining | 1 | Pending steps listed | verified |
| 11 | Memory retrieval | 3 | Saved item listed with provenance, labelled in prompt | verified |
| 12 | Update | 2 | New value supersedes old one | verified |
| 13 | Correction (memory) | 2 | Owner correction shown on retrieval | verified |
| 14 | Deletion | 5 | Preview deletes nothing, confirm deletes, remaining copies reported | verified |
| 15 | Customer isolation | 3 | Owner memory absent from customer reply and refused to customer identity | verified; tenant isolation NOT IMPLEMENTED |
| 16 | Owner isolation | 6 | Anonymous 401, operator 403, owner allowed | verified |
| 17 | Malicious memory | 2 | Injection-like memory excluded from prompt, exclusion counted | verified |
| 18 | MCP failure | 0 | Not covered | NOT IMPLEMENTED |
| 19 | Tool failure | 2 | Failed tool result recorded as blocked, no commit (simulated result) | verified for task record only |
| 20 | Long-running progress | 4 | Event order, single emission, persisted answer, waiting-approval | PARTIAL (stub stream, no real long task) |

Scenario 18 is the only scenario with no check at all. The 58 checks also include provider-failure (honest error, no fabricated answer), echo-guard and memory-safety checks that are not in the scenario list.

## 12. Verification, changed behaviour, open items

Gate on the committed tree (`53b9814`), run in this session:
- `npm run typecheck:frontend`: exit 0
- `npm run typecheck:server`: exit 0
- `npm run lint`: exit 0
- `npm run build`: exit 0
- `npm test`: exit 0, 15/15 suites. Counts: brahma 21; brahma integration 16; brahma gaps 36/0; brahma production 63/0; brahma RAG 47/0; brahma evolution 62/0; brahma master 54/0; brahma extensions 42/0; platform-server 109/0; platform-tokens 24/0; platform-persistence 23/0; platform-approvals 27/0; platform-conversation 58/0; platform-dashboard-adapters 19/0.

Changed behaviour an owner should know about:
- Every `/api/brahma/memory/*` route is now owner-only. Operator tokens lose access to memory, including pre-existing routes.
- `GET /memory/export` is owner-only in all modes.
- Questions and corrections are answered by the conversation model, not the gateway.
- The chat summary text now says it is a deterministic term count.
- The streaming conversation path uses `/api/chat` (message history), not `/api/generate`.
- The Brahma dashboard chat keeps one conversation per session.
- Two existing test contracts were updated to match: `brahma-gaps` (summary label) and `brahma-production` (stub now serves `/api/chat`). Both still pass.

Open risks:
- Real model behaviour is unverified: echo, Bangla quality, and long technical answers.
- Dev-open mode treats every caller as owner when no owner token is set.
- Retention is not enforced. Deduplication is key-based only.
- Substring intent routing (`classifyIntent`) is still in use.
- No browser verification was done for the dashboard change.
- CI for `53b9814` was still running when this report was written.

Next steps, in order:
1. Dashboard memory UI: summary, search, source view, correction, approval, delete-selected, export, access and change history.
2. MCP: per-tool scopes, verified server identity, revocation and audited writes in the existing `server.ts` registry. Then add scenario 18.
3. Progress events and `TaskState` wiring for `agentTasks.ts`.
4. A real-model run, with an owner-approved local model, to check echo and Bangla.

Not done in this pass, and owner-only:
- Do not merge PR #3 or deploy without explicit owner approval.
- Owner decisions D1 (deploy approval), D2 (lockfile `06b63c0`), D3 (public `GET /agent-card`), D4 (keep `ALO_ALLOW_CLOUD_EGRESS` off) and D5 (Atlas repository name) stay open.
- Atlas: the owner must say which of the three candidate projects is meant before any Atlas work.
- Pass 3 items P1–P10 stay open. The Pass 3 "Errors & Dead Ends" document is not in `docs/`. The owner should say which file is meant.
