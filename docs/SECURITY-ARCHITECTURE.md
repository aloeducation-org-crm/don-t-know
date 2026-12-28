# Security Architecture (ZERO-TRUST SHIELD, 20 layers)
Live: 01 token identity (timing-safe), 03 RBAC, 04 ABAC (server B manual-block, approval=owner), 05 HMAC capability tokens 5-min scoped, 06 command matrix fail-closed, 07 prompt-injection guard (web/doc/tool = untrusted data), 08 MCP allowlist namespaces, 09 Crucible scan+test-run, 12 secret redaction + env-only secrets, 15 hash-chained audit, 16 SBOM/hash manifests, 18 rate limit, egress allowlist by data class.
Ubuntu-side (scripts/docs ready, owner applies): 02 passkey/MFA at reverse proxy, 10 rootless Podman crucible, 11 egress firewall, 13 systemd hardening/AppArmor, 14 PG least-privilege roles, 17 Fail2ban/integrity, 19 Restic, 20 tests/CI (21+16 checks).
Production rule: BRAHMA_OWNER_TOKEN mandatory (dev-open only for local preview; dashboard warns). Threat model + acceptance in SECURITY-TEST-REPORT.md.

---

## Addendum — Host Executor + Knowledge isolation (2026-12-28)

**Host Executor** (`server/brahma/hostExecutor.ts`) is the Privilege Broker's restricted backend: AI → Gateway → Broker (owner approval, single-use token consumed) → Executor → audit. Executor invariants: fixed op registry (service.status/restart, dns.verify, tls.verify, app.health, backup.create/verify); `execFile` argv only (no shell strings ever); service allowlist via `HOST_EXECUTOR_SERVICES`, health-origin allowlist via `HOST_HEALTH_URLS` (SSRF guard); strict name/host validation before execution; per-op timeouts; output capped at 8000 chars and secret-redacted; every attempt audited; missing systemd/binaries/hosts fail honestly. Mutating ops require the broker token path (`requiresToken` in op descriptors); the executor itself holds no credentials and grants nothing.

**Knowledge Center** (`server/brahma/knowledge.ts`) is owner-namespace only: token-gated writes, guest 401 for reads in token mode, owner-only delete/export, secret-like ingestion refused (raw-input check), retrieval honestly labeled lexical. Customer chat (alamin.info namespace) has no route to this module; owner memory/knowledge are never mixed into customer sessions (adversarial batteries cover injection/session/traversal paths).

**Self-edit bans** (unchanged, now also covered by server-tsc-0 baseline): gateway/policy/audit/approvals/types/server.ts/vite.config/package.json/.env/data/.git/node_modules refused + audited; apply requires owner identity + owner-decided approval + single-use token + baseline-diff verification + rollback. The AI still cannot modify the Security Gateway, authorization policy, audit mechanisms, authentication core, or approval engine — enforced by code, tested in brahma-evolution + brahma-master suites.
