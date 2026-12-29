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

23. **Three BRAHMA GET routes are public** (`/agent-card`, `/host/executor/ops`,
    `/evolution/metrics`). They are in `PUBLIC_BRAHMA_ROUTES` because existing
    suites assert anonymous `200`. This conflicts with default-deny. The host-executor
    list discloses operation names and the allowlist shape. Unblock: owner decision; if
    they should be private, remove them from the allowlist and update those suites.
24. **Lockfile drift on the base commit.** `package.json` declares `docx`, which is
    missing from the committed `bun.lock`. `bun install --frozen-lockfile` fails on
    the base commit. A refresh with `bun install` (Bun 1.5.0) changes 495 lines of
    `bun.lock`, including re-resolved transitive pins (for example `nanoid`,
    `node-fetch`, `safe-buffer`). The refresh is not committed here. Unblock: owner
    review of the refreshed lock. CI is configured with `--frozen-lockfile`, so it stays
    red until the lock is refreshed.
25. **Owner first-run credential claim not migrated** (see `docs/SECURITY-MIGRATION.md`).
    The dashboard reports it unavailable. Unblock: owner decision.

### Security model (accepted for now)

26. **Replay and revocation state is in-memory per process.** A restart clears the
    consumed and revoked token sets. Tokens expire within 300 s, so the window is bounded
    but not zero. Unblock: persist the jti set (atomic store) if long-lived tokens are added.
27. **Token secret is per-process in development.** Without `BRAHMA_HMAC_SECRET` in
    development, tokens do not survive restart or cross processes (by design; tested).
28. **Dashboard policy check can queue an approval.** `evaluateSecurityPolicy` for an
    approval-level action POSTs an approval request. The action is queued, not executed,
    but the call has that side effect.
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

