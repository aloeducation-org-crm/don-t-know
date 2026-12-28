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
