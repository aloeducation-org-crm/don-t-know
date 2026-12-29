# Known Limitations — ALO BRAHMA (honest inventory)

Date: 2026-12-28 · Companion to MASTER-PROJECT-AUDIT.md and FINAL-PROJECT-ACCEPTANCE-REPORT.md. Nothing here is hidden; each item states impact + unblock path.

## Verification limits (environment)

1. **No local LLM in sandbox.** Semantic memory, chat answers, and ToT/ReAct LLM-choice degrade honestly (lexical mode labeled; keyword tool routing disclosed). Unblock: Ollama + small model on Server A (`ubuntu/install-runtime.sh`, `OLLAMA_URL`).
2. **No voice models.** faster-whisper/Piper services exist with tested contracts; model downloads are egress-blocked here. Bangla Piper voice is NOT claimed. Unblock: Server A install scripts.
3. **No restic binary.** Encrypted-backup API complete; snapshot isolated-restore drill verified instead. Restic drill BLOCKED (release-assets/apt egress). Unblock: Server A install + `BRAHMA_RUN_RESTIC_DRILL=1`.
4. **No Android SDK/device, no Windows PC.** Android = complete source scaffold (build/device BLOCKED). Windows agent protocol live-verified against the real server in sandbox; OS packaging unclaimed.
5. **No real Spotify/HA accounts.** Flows code-verified against stubs + honest verbatim errors. Unblock: owner OAuth consent / HA token.
6. **Server A/B values unknown.** All host-specific acceptance (deploy, failover, systemd units, TLS/DNS) is BLOCKED on owner-approved audit. Nothing about production hosts is claimed.
7. **systemctl in sandbox ≠ production systemd.** Host Executor `service.*` ops execute real argv but the container has no booted systemd — results honestly report failure. Production acceptance requires Server A.
8. **Podman** spec + fail-closed mode tested; real container run pending Server A (kernel/podman).

## Implementation limits

9. **JSON store** (single-writer, gitignored `data/`). Scale-out path PostgreSQL is designed (DATABASE-ARCHITECTURE.md), not implemented. Concurrent multi-process writers share the audit JSONL safely (sync-on-append since `a92e966`) but the store itself assumes one server process.
10. **29-section dashboard IA** from the spec is covered functionally by 19 cards; a literal section-by-section navigation restructure was not performed (risk > value; no dead buttons were introduced).
11. **Coding workspace**: branch push exists (approval-gated, `alo/brahma/*`); Pull-Request *creation* API is not implemented (PRs can be listed; create via GitHub UI or follow-up).
12. **MQTT/IoT listener** not implemented; hardware registry + safety rules verified, physical actions remain approval-gated proposals.
13. **Ben OCR quality** on real handwriting/photos unproven (engine + model load proven; English pipeline proven with real OCR output).
14. **Voice**: no actual microphone/speaker acceptance test has been run anywhere yet; browser voice paths exist in the legacy Zara layer.
15. **Knowledge semantic indexing** pending embedding model; current search is lexical (labeled in every response).
16. **Provider cost tracking**: token/usage counts recorded in store for configured providers; monetary cost requires provider pricing data — not fabricated where unknown.

## Dependency limits

17. **5 npm audit vulnerabilities** (1 moderate, 4 high) whose fixes are breaking majors (exceljs 1.7/unzipper, pptxgenjs 4/image-size, uuid chain). Not force-applied (Document Studio regression risk). Remediation plan: SECURITY-TEST-REPORT.md.
18. **pdfjs-dist 4.4.168** (legacy ESM) — v6 requires newer runtime APIs (`Promise.try`) unavailable on Node 22; extraction verified on 4.4 with `isEvalSupported:false`. Revisit on Node upgrade.
19. **Sandbox egress allowlist** (GitHub/PyPI/npm only) blocks model/binary downloads, DNS-over-internet, and TLS verification targets from this environment — all such failures surface as honest errors, never success.

## Security-model limits (accepted, documented)

20. Bearer-token owner auth (server-side) until passkey/proxy MFA is introduced; tokens are scoped, expiring, single-use where capability-based.
21. Subprocess sandbox fallback lacks network namespaces (Podman mode is fail-closed when required); production should set `SANDBOX_MODE=podman`.
22. Audit chain `verifyChain` anchors at the in-memory window (500 events) with honest `fullChain` flag; full-history verification is via the JSONL file + anchor hashes.

## Remediation pass (security hardening, branch `arena/aad00408-don-t-know`)

Each item states what is true now, the impact, and what unblocks it. None of
this is claimed as deployed.

### Owner decisions required

23. **Anonymous discovery route (owner decision D3).** `/agent-card` and
    `/.well-known/agent.json` are public and return a minimal card (name, version,
    protocol, authentication note). `/host/executor/ops` and `/evolution/metrics` were
    made owner-only in this pass; the earlier anonymous `200` assertions now assert `401`.
    Unblock: owner ratifies the minimal public card, or removes it.
24. **Lockfile change committed before owner approval (owner decision D2).** Commit
    `06b63c0` refreshed `bun.lock` (203 packages added, 3 hoisted version changes). It is
    on the working branch, not merged. The frozen-lockfile CI run passed on it. Unblock:
    owner approves the change set, or asks for a smaller change (a new commit can revert it;
    history is not rewritten).
25. **Owner first-run credential claim not migrated** (see `docs/SECURITY-MIGRATION.md`).
    The dashboard reports it unavailable. Unblock: owner decision.

### Security model (accepted for now)

26. **Token and approval state is a single-process store.** Capability and approval records
    are JSON files written with an atomic rename and a synchronous read-modify-write inside
    one Node process. Two server processes on the same data directory could race and lose an
    update. Run one instance per data directory. Multi-process locking is not implemented.
    Restart survival is tested (a child process issues an approval and token, the parent
    authorizes it).
27. **Token secret is per-process in development.** Without `BRAHMA_HMAC_SECRET` in
    development, tokens do not survive restart or cross processes (by design; tested).
28. **Policy evaluation is side-effect-free; approval creation is separate (resolved).**
    `POST /api/brahma/policy/evaluate` returns a decision only. The dashboard's
    `evaluateSecurityPolicy` no longer queues approvals. The "Request approval" button calls
    `requestPolicyApproval`, which creates one explicitly. Behaviour change: the chat path that
    detects Ubuntu-task text no longer queues an approval automatically. The owner must request it.
29. **`injectionEvents` in the security overview is a heuristic** over the last 30
    audit events, not a full count.
30. **Documents are written with `writeFileSync`** (generated outputs, not state). An
    interrupted write can leave a partial document. The state files are atomic.
31. **Legacy modules retained**: `server/brahmaCore.ts` and `server/brahmaSecurityGateway.ts`
    are used only by the legacy suite. `src/ui/BrahmaView.ts` has no importers now and
    is kept, not deleted.
32. **Duplicate `brahma` tab id** in `src/ui/HudOverlay.ts` ("Brahma Core (31)" and
    "ALO BRAHMA"). Both open the same dashboard. This predates this pass.
33. **No ESLint is configured.** `npm run lint` runs the same TypeScript checks as
    `npm run typecheck` (frontend and server). It does not apply style or lint rules.

### Verification gaps (not verified in this environment)

34. **Live Gemini success path** (assistant answer, TTS audio, customer answers):
    no API key in the sandbox. Error paths (`MISSING_API_KEY`, `PROMPT_INJECTION_BLOCKED`)
    are verified live.
35. **Dashboard runtime** is verified through the adapter suite (`npm run
    test:platform:adapters`) against the live server. Rendering and clicks in a real
    browser are not verified here.
36. **Production systemd unit** was not run on a host. The repo template now uses
    `node --import tsx server.ts`, and that loader was verified against the live server
    in production mode in this sandbox. Node's built-in `--experimental-strip-types`
    cannot run this codebase (type-only imports), so the old unit would crash on start.
37. **Restic backup and restore drill**: `restic` is not installed here. The drill is
    BLOCKED until it runs on Server A.
38. **Android build and Windows acceptance**: BLOCKED (no Android SDK, no Windows PC).
39. **Server A / Server B**: not accessed, not changed, not deployed by this pass.
    Failover is not enabled.
40. **Database**: state is JSON files in the data directory. PostgreSQL/pgvector is not
    implemented.
41. **Reverse-proxy trust** is opt-in (`TRUST_PROXY`). Without it, every request behind
    a proxy shares the proxy's address for rate limiting and the audit trail.

### Remediation pass 2 (durable tokens, approvals, route classes)

42. **No automatic rollback for `service.restart`.** The executor restarts an allowlisted
    unit under a broker token, with a 60 s timeout and audit. It does not restore the
    previous state. Unblock: a per-service rollback definition, reviewed by the owner.
43. **Agent heartbeat proof has no route binding.** The proof is an HMAC over
    `deviceId.timestamp` with a strictly increasing per-device timestamp. The agent class
    permits only this one route, so the lack of route binding is accepted for now.
44. **Multi-instance and high availability are not supported.** One process, one data
    directory. No replication, no failover (see decision register).
45. **`brahma-store.json` starts empty after quarantine.** A corrupt store is preserved
    as a `.corrupt-*` file, and the server starts with an empty store. The reset is logged
    but is still a reset. The approvals and token stores do not reset; they fail closed.
46. **Legacy suite count is unreconciled.** `tests/brahma.test.ts` (legacy, TAP output)
    reports `# pass 9`. An earlier baseline recorded a different number for the same suite.
    The earlier figure is not reproduced. The current run is recorded as-is.
47. **Legacy modules are retained.** `server/brahmaSecurityGateway.ts` and
    `server/brahmaCore.ts` have one caller each (the legacy suite). `server/brahma/index.ts`
    and `src/ui/BrahmaView.ts` have no importers. See `docs/architecture/LEGACY-DEPENDENCY-MAP.md`.
48. **Historical status reports overstate.** `docs/FINAL-ACCEPTANCE-REPORT.md`,
    `docs/FINAL-PROJECT-ACCEPTANCE-REPORT.md` and `docs/SECURITY-TEST-REPORT.md` predate
    this pass. They carry a banner. Use `docs/PRODUCTION-ACCEPTANCE-GATES.md` for current status.
49. **Policy level `policy` and `manual` are treated as approval-required.** The gate is
    fail-closed. Standing authorization (`policy`) is not implemented.
50. **External "Atlas" is unidentified.** The directive names no URL and three projects match.
    Nothing was integrated. Unblock: owner names the repository (decision register D-ATLAS).
51. **Plannotator is not integrated.** If adopted, it can only give feedback. Its approve
    action must never reach the gateway.
52. **Advisory scan of dependencies not run.** Owner action before deployment.
53. **Browser verification of the dashboard not run.** Adapter tests cover the server side.

