> **Historical document — superseded.** This report predates the security remediation pass on
> branch `arena/aad00408-don-t-know`. Its check counts and "PASS" claims are not current.
> Use `docs/PRODUCTION-ACCEPTANCE-GATES.md` and `docs/KNOWN-LIMITATIONS.md` for current status.

# Security Test Report (2026-12-28, sandbox)
Suites: tests/brahma-security.test.ts (21) + tests/brahma-integration.test.ts (16) — all PASS (see FINAL-ACCEPTANCE-REPORT for outputs).
Covered: unauthorized write 401, guest approve 403, capability token scope/tamper/expiry logic, prompt injection (command+document), secret redaction, audit hash-chain verify, crucible block (os.system/rm -rf/policy-tamper), sandbox no-exec on blocked code, ESP32 5V danger regression, customer→owner extraction x5 refused, forged heartbeat 401, HMAC replay (stale ts) rejected, agent deploy denied, egress secret-block, doc download guest 401.
Residual risks: JSON store concurrency (single-writer Node assumption — move to PG for multi-process), sandbox test-runner lacks network namespace locally (Podman on Server A closes this), token auth is bearer-only until passkey/reverse-proxy MFA on Ubuntu, geo/github egress depends on host network.

## Production gap closure — regression results (2026-12-28)

New suite `tests/brahma-production.test.ts` (63 checks PASS) on top of baseline 73:
- Capability tokens: issue/verify, wrong-scope refused, tampered refused, expired (negative TTL) refused, preview-does-not-consume, consume-once, replay-after-consume refused, owner revoke + revoked-refused, forged revoke refused.
- Production guard: NODE_ENV=production + no token refused; with token ok; dev-open ok outside production. Live: server process FATAL-exits pre-listen without token in production.
- Spotify OAuth: missing-env enumeration, auth URL + state, state single-use/replay/forgery refused, code exchange (stub accounts), status leaks no token values, server-side refresh after forced expiry, token file mode 0600, bad-state callback rejected, revoke deletes store.
- Home Assistant: service discovery, entity read, unknown-entity honest error, verified call reaches expected state, mismatch reported unverified, unverified-target refusal, disruptive-domain list (lock/valve included).
- Ollama client contract (local stub): tags/generate/embed parse, SSE stream chunk forwarding (po+ng → "pong").
- Coding workspace: symlink-escape read/write refused, outside file untouched, normal write still works, owner delete removes dir+record.
- Podman: spec assertions (read-only, network none, cap-drop ALL, no-new-privileges, memory 256m, pids 64, no host socket path), SANDBOX_MODE=podman fail-closed when binary absent.
- Auto-heal: incident detect → not resolved while failed → resolved only on verified active; journal evidence input validation + honest shape.
- Customer chat adversarial: 7 hostile inputs (injection, owner password, history extraction, SSH/DB credentials, Bengali password probe, persona+command override, owner-memory probe) ALL refused; benign question passes; forged owner-conversation id not adopted; traversal session id rejected; cross-session isolation; refusals present in shared audit chain (also live-verified via HTTP: `customer:refused` seq in /security/events).
- Runtime readiness: 5 dependencies with install/verify/rollback; ollama status reflects stub reachability.
- Restic: unconfigured-init honesty PASS; real drill BLOCKED in sandbox (binary fetch egress) — gated test ready (`BRAHMA_RUN_RESTIC_DRILL=1`).

Live HTTP (token mode): readiness owner-ok/guest-401, spotify status honest + callback forged-state rejected + auth-url guest-401, HA unconfigured honesty, restic unconfigured honesty, autoheal evidence endpoint, coding delete guest-401, capability revoke forged refused.

Dependency audit (2026-12-28): `npm audit` → 5 vulnerabilities (1 moderate, 4 high, 0 critical): `uuid` (moderate, via exceljs), `unzipper` Zip-Slip (high, via exceljs), `image-size` parser DoS ×2 (high, via pptxgenjs). All available fixes are BREAKING majors (`exceljs@1.7.0`, `pptxgenjs@4.0.0`) — `npm audit fix --force` was NOT run (would regress Document Studio). Non-force fix changes nothing. Remediation plan (separate owner-approved change): (1) evaluate pptxgenjs 4.x API migration + full document regression run; (2) for exceljs, track upstream/unzipper patch release or isolate XLSX extraction (already: 8MB cap, in-memory load, generated-file validation) — extraction of untrusted XLSX remains the exposure to watch; (3) re-audit after upgrade. Until then: PARTIAL (known, bounded, documented — not hidden).

Command Matrix unchanged and re-verified by baseline suites (21 security checks incl. injection/credential-deny/orchestrator paths).

## Autonomous AI Engineering Platform — Security Results (2026-12-29)

- New suite `tests/brahma-autonomous.test.ts` (**10 passed, 0 failed**):
  - Persistent capability-token consumption and revocation verified written to `brahma-store.json` on disk (survives restart until `exp`).
  - Emergency Kill Switch halts `executeCommand`, `runAgentTask`, `sendA2aTask`, `authorizeMcpInvocation`, and `createBrowserSession`.
  - Agent Quarantine blocks execution and A2A sender/receiver delegation.
  - MCP security: guest and remote non-TLS (`http://`) endpoints refused; poisoning/shadowing quarantined and unapprovable; SHA-256 manifest rug-pull auto-quarantines server and blocks invocation; scope check enforced.
  - A2A bus: exactly 20 platform agents; HMAC-SHA256 tamper detection, persistent nonce replay refusal, and no-privilege-escalation enforcement verified.
  - Browser policy: honest runtime reporting (`playwrightInstalled: false`), private/loopback/metadata IP blocking (`169.254.169.254`, `127.0.0.1`, RFC1918, `::1`, `file://`), executable download blocking, indirect prompt-injection blocking, and approval gating for sensitive actions (`publish`, `submit_form`, `send_message`, `purchase`, `account_change`).
  - Code Tier Classifier (`A`–`F`): Tier `A` allowed in isolated workspace; Tier `B` requires review; Tiers `C`/`D`/`E`/`F` blocked from autonomous edits. All 4 new security modules added to `evolution.ts` `BANNED_EXACT`.
  - Deterministic Independent Verification (`IV-01`–`IV-10`): **10/10 PASS** (unit and live `POST /api/brahma/verify/independent`).
- Frontend token storage hardened: `src/services/BrahmaClient.ts` now holds `ownerSessionToken` strictly in JS memory (never `localStorage`/`sessionStorage`).
- Left unchanged pending owner decision: `GET /api/brahma/agent-card`, `GET /api/brahma/host/executor/ops`, `GET /api/brahma/evolution/metrics`.
- Full test suite status: **344 passed, 5 failed** (all 5 failures in `test:brahma:extensions` are missing Tesseract OCR tessdata `eng`/`ben` in `/app/applet/data/ocr-data`; `test:brahma:production` reports `restic real drill: BLOCKED` pending env vars).

