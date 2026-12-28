# ALO BRAHMA — Master Specification (Phase 1 implementation map)

**Your Personal AI Twin — Intelligence · Security · Autonomy · Control**

> Security is measured by a specific threat model, independent security
> testing, isolation, access control, audit and recovery — never by any
> single tool. The AI may not change production code without approval and
> security tests. No destructive operation happens without your instruction.

## Owner goals (all preserved)

1. Runs without GPU · 2. Low RAM/CPU · 3. Fully self-hosted on own Ubuntu
server · 4. Important local functions keep working offline · 5. AI can
create new capabilities · 6. AI cannot self-modify production · 7. Full
audit trail · 8. No destructive op without owner instruction.

## Architecture

```
YOU / OWNER (Voice · Text · Mobile · Desktop · Web)
        │
ALO BRAHMA INTERFACE (HUD · Chat · Voice · Visual Control)
        │
BRAHMA SECURITY GATEWAY (Identity · Policy · Permission · Approval · Audit)  ← server/brahma/policy.ts, securityGateway.ts, approvals.ts
        │
AI ORCHESTRATOR (server/brahma/orchestrator.ts — deterministic first, LLM where needed)
   SKILL ENGINE (skillCrucible.ts) · MEMORY ENGINE (memoryEngine.ts) · MONITOR ENGINE (health.ts)
        │
ISOLATED EXECUTION LAYER (existing MCP namespaces + Ubuntu rootless containers, ubuntu/security/)
SERVER A (primary control plane) · SERVER B (standby worker, limited CPU)
```

**Invariant:** Brain ≠ Gateway ≠ Execution. No model gets Ubuntu root.
No Python skill runs directly in production. Every action passes the gateway.

## What is LIVE in this repo (Phase 1 + existing Zara systems)

| Area | Implementation |
|---|---|
| Security Gateway (layers 01–08, 12, 15, 18) | `server/brahma/securityGateway.ts` (token identity, capability tokens HMAC 5-min scoped, prompt-injection guard, secret redaction, rate limit), `policy.ts` (matrix + RBAC + ABAC) |
| Command matrix (§4.1) | auto: health/logs/search/code-in-sandbox/skill-create · approval: install/deploy/firewall/SSH · manual: delete DB/files · denied: private credentials. Unknown ⇒ fail-closed approval |
| Immutable audit | `audit.ts` hash-chained JSONL, `GET /api/brahma/audit/verify` |
| Approvals | Owner-only decide, 15-min expiry, capability token on approve (`approvals.ts`) |
| Execution Tracker (Module 05) | Timed steps with permission + evidence; decision summaries only, never hidden reasoning |
| Multi-agent (Module 15) | 9 agents in `catalog.ts`, separate tools/memory/limits/timeouts |
| Memory (Module 13) | 4 scopes, dedup, TTL expiry, source attribution, delete/export path |
| Skill Crucible (Module 02) | Static scan (incl. policy-tamper patterns), manifest, SHA-256 hash, SBOM list, staged→owner-promote→rollback |
| Hardware Assembler core (Module 01) | Verified component DB, voltage-conflict + pin-conflict checks; dangerous wiring guidance refused. Firmware generation reuses existing `/api/hardware/workflow` |
| Monitor / modes (Module 03 core) | `health.ts`: Eco (default) / Standard / Intensive, 1.2–2.7 GB design budget (targets, not benchmarks) |
| Voice states (Module 04) | 7 states gold/cyan/purple/green/orange/red/grey in `types.ts`; CPU stack: Silero VAD, whisper.cpp, Piper, openWakeWord (Ubuntu services) |
| API & Security Hub (Module 08) | `GET /api/brahma/integrations` metadata registry; secrets only in server env/systemd-creds (0600), never frontend |
| MCP ecosystem (Module 07) | Existing per-project namespaces + allowlists; treat every MCP server as untrusted until version/permissions/network verified |

Full 25-module catalog with honest phase/status: `GET /api/brahma/catalog`.

## Threat model

Adversaries: malicious web/document/tool content (prompt injection),
compromised plugin/skill/MCP server, mistaken owner command, unauthorized
user, supply-chain package. Controls: gateway matrix, injection guard,
crucible sandbox (non-root, RO base FS, tmpfs write, CPU/RAM/time limits,
network off by default, seccomp/AppArmor on Ubuntu), least-privilege DB
roles, egress allowlist, encrypted secret store with rotation + emergency
revocation, hash-chained audit, snapshot-before-patch + auto-rollback,
Restic backups with **tested restore**.

Rule: web content, documents and tool output are **untrusted data** — never
instructions. Secrets are denied by default to every agent.

## Server A / Server B

- **A (laptop i5-10310U, 15 GB):** primary control plane, dashboard, gateway,
  DB, monitoring. Eco/Standard are the default modes.
- **B (Core 2 Duo E7500, 7.7 GB):** standby + limited sandbox/browser worker.
  No heavy LLM/multi-browser workloads. Manual destructive actions are
  ABAC-blocked from B.
- Failover (Phase 6, drill required): B detects heartbeat loss → verifies
  replicated DB/state → starts approved services → routing/DNS switch →
  controlled recovery when A returns. Same power/network ⇒ correlated
  outage risk: UPS + independent power + off-site encrypted backup required.
  Capacity must be benchmarked before claiming full takeover.

Fresh audit of both servers is required before deployment — specs above are
from the owner's earlier audits.

## Technology (GPU-free, lightweight)

Node/TypeScript core (this repo) + existing Gemini/Zara services; on Ubuntu:
PostgreSQL, Redis, Ollama/llama.cpp (CPU, optional), Docker/Podman rootless,
Nginx + TLS, systemd hardening, UFW, Fail2ban, AppArmor, unattended-upgrades,
SSH key-only (root login disabled), Tailscale private access, Restic,
Trivy/Semgrep. Deterministic Python/TS tools handle health/logs/files/APIs —
LLM is not used for everything. Each module is a separate service: Hardware
Assembler down ≠ Chat down. Existing Qwen/Ollama/Redis/Postgres/Nginx/
faster-whisper installs are reused, not duplicated (compatibility audit first).

## Roadmap

1. **Foundation** — Ubuntu deploy, branding, auth, gateway, core API, memory, audit *(this change)*
2. Intelligence — local LLM, agents, skill registry, Crucible containers, MCP
3. Voice & Visual — voice, FFT waveform, hardware assembler UI, screen recognition, holographic interface
4. Autonomous Engineering — auto-heal apply-flow, repo intelligence, documents, workflows
5. Digital Twin — memory profiles, mobile/desktop companions, smart home, maps/globe
6. Production & HA — Server B failover, DR drills, pen-test, benchmarks, acceptance

## Production acceptance (must pass before "production-ready")

Auth blocked for unauthorized · MFA/passkey verified · command matrix enforced ·
prompt-injection adversarial suite passes (`npm run test:brahma`) · sandbox
host-FS isolation verified on Ubuntu · no secrets in logs · API auth + rate
limits · memory boundaries · failed patch auto-rollback · **actual restore
test** · Server B takeover drill · CPU/RAM budgets measured · every privileged
action traceable in audit chain. Standards: OWASP ASVS + LLM Top 10;
MCP authorization with audience validation, short-lived tokens, least-privilege scopes.
