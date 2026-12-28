# Master Project Audit — ALO BRAHMA / ALO AI Assistant

Date: 2026-12-28 · Starting commit: `1b2492f` · Audit + remediation pass on top of it (see FINAL-PROJECT-ACCEPTANCE-REPORT.md for the closing commit)

Status vocabulary (exactly one per feature): **VERIFIED** real implementation + successful acceptance test · **IMPLEMENTED** code exists, integration/acceptance incomplete · **PARTIAL** some functionality exists · **BLOCKED** external dependency/infrastructure/authorization required · **MISSING** no implementation · **FAILED** acceptance test failed. A route/component existing is never sufficient for VERIFIED.

## Baseline evidence (re-run this session, before changes)

| Check | Result |
|---|---|
| `test:brahma` (security) | 21 PASS |
| `test:brahma:integration` | 16 PASS |
| `test:brahma:gaps` | 36 PASS |
| `test:brahma:production` | 63 PASS |
| `test:brahma:extensions` | 40 PASS |
| `test:brahma:evolution` | 62 PASS |
| **Total** | **238 PASS, 0 failed** (matches reported baseline) |
| `tsc --noEmit` (src, default tsconfig) | clean |
| `tsc -p tsconfig.server.json` (server/brahma + tests) | **29 errors** — see §TS below |
| `npm run build` | PASS |
| `npm audit` | 5 vulnerabilities (1 moderate uuid via exceljs; 4 high: unzipper via exceljs, image-size via pptxgenjs, pptxgenjs) — all breaking-major fixes, deferred plan in SECURITY-TEST-REPORT.md. (pdfjs-dist CVE was fixed in `a92e966`.) |
| HEAD | `1b2492f` on `arena/0314df27-don-t-know`, tree clean |

## The 29 server TypeScript errors — individual disposition (all fixed, 29 → 0)

No strictness was lowered and no broad suppressions added. Each error was investigated and fixed at its root:

| # | Site | Error | Root cause | Fix |
|---|---|---|---|---|
| 1–2 | `agentTasks.ts:85,96` | TS2367 impossible comparison | TS narrowing ignored cross-function mutation (`cancelAgentTask` flips shared record status) | Widened read at queue check; capture `wasRunning` before mutation in cancel |
| 3 | `documents.ts:158` | TS2339 `.str` on union | pdfjs TextMarkedContent has no `str` | `'str' in it` type guard |
| 4 | `github.ts:102` | TS2339 `.login` on `{}` | Untyped API object | Typed via existing `GhObj` cast |
| 5 | `ocr.ts:43` | TS2352 unsafe cast | tesseract.js namespace shape | Cast through `unknown` (narrow, site-specific) |
| 6 | `orchestrator.ts:49` | TS2339 `.rationale` | **Real runtime bug**: approvals created with `undefined` rationale | `auth.rule.rationale` |
| 7–26 | `router.ts` ×20 | TS2783 duplicate `ok` | `{ok:…, ...spread}` overlap warnings; spread wins at runtime | Runtime-identical refactors: `{...out}`, `{ok:true,...(x as Record<string,unknown>)}` at call sites |
| 27 | `tests/brahma-extensions.test.ts:12` | TS7016 pngjs untyped | Package ships no types | Narrow ambient `tests/pngjs.d.ts` matching actual usage |
| 28–29 | `tests/brahma-gaps.test.ts:35-36` | TS2339 `.id` | **Test bug**: `addMemory` returns `{item,deduped}`; test read `.id` (undefined, masked by fallback) | Read `okAdd.item.id` directly — test now stricter |

Result: `tsc -p tsconfig.server.json` = **0 errors**; `tsc` (src) clean; 238 baseline checks still PASS after fixes.

## Feature status (20 product capabilities)

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | Personal AI assistant | PARTIAL | Chat routing/streaming real (`/chat`, SSE); answers depend on configured provider — none reachable in sandbox, honest failures shown |
| 2 | AI orchestration | IMPLEMENTED | Gateway-first orchestrator + agent queue + supervisor verify; acceptance tied to provider availability |
| 3 | Self-evolution & controlled code improvement | **VERIFIED** | 62 evolution checks + propose→stage→approve→apply→rollback cycle tested with byte-identical restore; banned security files enforced |
| 4 | AI agent management | IMPLEMENTED | Registry/config/lifecycle/queue/priorities/cancel; restart recovery added this pass; dashboard card wired |
| 5 | Long-term memory | PARTIAL | 4 categories, dedup/expiry/provenance/secret-refusal/import/export verified; semantic retrieval needs Ollama model (lexical honestly labeled) |
| 6 | Coding / software factory | PARTIAL | Clone→edit→check→diff→approval-gated push verified live earlier; PR *creation* API not implemented (branch push + GitHub pulls listing exist) |
| 7 | GitHub integration | **VERIFIED** | Live branches/commits/pulls/issues, analyze, workspace clone/push-gate (evidence in GITHUB-INTEGRATION.md, suites) |
| 8 | Hosting & deployment | PARTIAL | Deployment plan/rollback/health gates documented; broker deploy = honest no-executor here; real staging deploy BLOCKED (Server A) |
| 9 | Ubuntu server management | PARTIAL | Enrollment/heartbeat/telemetry protocol verified; real Server A/B values BLOCKED (owner audit pending) |
| 10 | Security & access management | **VERIFIED** | Matrix/RBAC/ABAC/capability-token/lifecycle batteries (21+63 checks), prod auth guard, injection/redaction suites |
| 11 | Monitoring & auto-heal | PARTIAL | Incident detect/dedup/journal evidence/verified remediation tested; live Server A telemetry pending |
| 12 | Voice interaction | PARTIAL | faster-whisper/Piper service code + honest proxies; model downloads BLOCKED (sandbox egress); no audio I/O claim |
| 13 | Image & document understanding | **VERIFIED** | PDF text layer, DOCX/XLSX/PPTX/CSV/TXT extraction, local OCR eng (ben model loads; handwriting quality unproven — see KNOWN-LIMITATIONS) |
| 14 | Knowledge & research | PARTIAL | Knowledge Center implemented this pass (ingest/dedup/search/export, lexical); semantic indexing pending Ollama; external research fetch honest-fails are surfaced, never fabricated |
| 15 | Hardware & IoT | PARTIAL | Verified component registry + ESP32/5V-HC-SR04 safety rules tested; MQTT listener + physical devices BLOCKED/not implemented |
| 16 | Smart-home (HA) + Spotify | PARTIAL | HA verified calls + Spotify OAuth/playback code-verified vs stubs with real error surfacing; real accounts BLOCKED (owner credentials) |
| 17 | Windows & Android | PARTIAL | Source complete; Windows protocol live-verified in sandbox; Windows-PC install + Android build/device BLOCKED (no SDK/device) |
| 18 | Backup & disaster recovery | PARTIAL | Snapshot + isolated restore drill VERIFIED repeatedly; restic encrypted drill BLOCKED (binary egress); Server B drill BLOCKED (approval/hardware) |
| 19 | Unified owner dashboard | PARTIAL | 19 functional cards wired to real APIs (incl. 8k evolution, 8l knowledge/executor); literal 29-section IA restructure not performed (see mapping below) |
| 20 | Customer chat isolation | **VERIFIED** | Adversarial batteries (injection, session-forge, traversal, credential, history, Bengali) refused + shared-audit; namespace isolation tested |

## Dashboard §21 section mapping (29 required sections)

Covered functionally by existing cards (name → card): AI Core (8h chat/providers), AI Chat (8h), Memory (card 5 + 8h search), Agents (card 11), Self-Evolution (8k), Coding Workspace (8h), GitHub (cards 10/8j), Hosting (deployment plan; execution BLOCKED — see PRODUCTION-DEPLOYMENT.md), Servers/Server A/Server B (card 9 telemetry + pair/heartbeat APIs), Security Center (cards 1/8i), Privilege Broker (8k + executor ops in 8l), Audit Center (card 4), Auto-Heal (8i incidents), Skills (card 6), Knowledge Center (8l, new), Voice (combined integrations card), Vision (document card OCR/extract), Documents (card 12), Hardware (card 7), Windows/Android (devices in card 9 + companions/), Smart Home (integrations card), Spotify (cards 8j/integrations), Backups (backup card + 8l executor), Disaster Recovery (docs + backup card), Integrations (cards 8j/8l), Settings (server env/secrets — owner-managed, documented). **Gap:** a literal 31/29-section navigation IA was not restructured; cards cover every section functionally with working backends and no dead buttons.

## Security constitution review

Preserved and extended: RBAC/ABAC + Command Matrix (new rows: evolution-auto, self-edit-propose/apply, privilege-request, host-executor via broker), short-lived single-use capability tokens with jti/replay/expiry, HMAC device pairing, rate limiting, hash-chained audit (multi-process fork + window-anchor fixes from `a92e966`), secret redaction + raw-input secret refusal in lessons/knowledge, injection scanning on every AI entry point, tool allowlists, sandbox-only code execution (subprocess labeled / Podman fail-closed spec), resource budgets. Denied requests always audit. The AI cannot approve its own actions (owner-only `decideApproval`), cannot edit security-critical files (enforced ban list), and holds no admin credentials.

## Database / store review

Single JSON store (v2) with idempotent additive migrations (sections added across passes: workspaces, selfEdits, privileges, evolutionRuns, knowledgeItems). No destructive migrations exist. Documented scale-out path: PostgreSQL (DATABASE-ARCHITECTURE.md) — not implemented, honestly PARTIAL. Backup consistency via hashed snapshots + isolated restore drills.

## Workers / scheduled jobs

In-process async agent queue (concurrency 2, cancel + restart recovery now implemented). No cron/daemon workers in repo; Server A scheduling (systemd timers) documented in BACKUP-RESTORE.md / ubuntu/ but not installed here (BLOCKED).

## Defects found & fixed this pass (beyond TS29)

1. `orchestrator.ts` approval rationale was `undefined` at runtime (TS2339) — fixed.
2. `backup.verify` executor path crashed on `undefined` file — now resolves latest snapshot or honest empty result.
3. `dns.verify` used only `resolve4` (fails for hosts-file names) — added `lookup` fallback.
4. Stale `running` agent tasks after restart were never recovered — `recoverStaleTasks()` added (boot mark-only + identity requeue).

## Unfinished / disconnected inventory (honest)

- PR creation from coding workspace (push exists; PR-create API missing) — PARTIAL.
- MQTT broker/listener for IoT — MISSING (device registry/safety exist).
- PostgreSQL store backend — documented, NOT IMPLEMENTED (JSON store is production within documented limits).
- Host Executor on real Server A systemd units (allowlist env + unit names) — BLOCKED on owner audit.
- Semantic memory on real Ollama model, voice models, restic binary — BLOCKED (sandbox egress; Server A install scripts ready).

## Post-audit addendum (2026-12-28, master pass 2 on 2311e76)

- **F / Coding factory:** PR-creation gap CLOSED at implementation level (`githubCreatePull`, approval-gated workspace endpoint, live 403/404 probes, bogus-repo honest error). Status remains PARTIAL solely because no owner-approved *live* PR has been created yet (deliberate — no writes to the owner's real repo without explicit go-ahead).
- **Auto-heal:** circuit breaker implemented (3 initiations/service/hour, then refuse+audit; `remediationLog` persisted). Status remains PARTIAL (live Server A telemetry pending).
- **Performance:** first measured load evidence recorded (`scripts/load-probe.mjs`: concurrency 20, 60 read-only requests, 0 errors, p50 12–36ms, sandbox host). Explicitly not a capacity claim.
- **Voice:** real-WAV honest-error re-verified (both directions, bn); remains PARTIAL/BLOCKED on models.
- Totals: **283 checks PASS**, TS 0/0 both configs, build PASS. Verified-acceptance accounting unchanged (3/15 = 20%, PARTIALLY COMPLETE).
