# ALO BRAHMA — Security & Verification Report

## Automated Test Suite

- **Command:** `npx tsx --test tests/brahma.test.ts`
- **Runner:** Node.js built-in test runner (`node:test` + `node:assert/strict`)
- **Result:** **9 / 9 passed, 0 failed**

### Test Coverage (`tests/brahma.test.ts`)

1. **Command Authorization Matrix:** Verifies automatic read-only actions, approval gating for production deploys, default-deny for private credentials, agent denial on destructive DB actions, and rejection of unknown commands.
2. **Prompt Injection Guard:** Blocks instruction overrides, host key access probes, pipe-to-shell commands, and customer-side owner data probes while allowing legitimate owner requests.
3. **Capability Tokens:** Issues HMAC-SHA256 short-lived tokens and verifies rejection of wrong scope, tampered signatures, and replay attempts.
4. **Tamper-Evident Audit Chain:** Appends audit entries and confirms `verifyAuditChain()` passes on intact ledgers and catches altered/broken chains.
5. **Credential Hashing & Redaction:** Confirms salted `scrypt` password hashing/verification, API key pattern detection, and log redaction.
6. **Hardware Safety Regression (ESP32 + 5V HC-SR04):** Blocks direct 3.3V ESP32 to 5V HC-SR04 wiring (`UNSAFE_VOLTAGE_MISMATCH`), allows wiring when a voltage divider is included (`SAFE_WITH_DIVIDER`), allows 5V Arduino Uno wiring (`SAFE`), and flags ESP32 strapping pin `GPIO 12`.
7. **Customer Chat Isolation (`alamin.info`):** Blocks owner memory probes and prompt overrides while answering public ALO LABS questions.
8. **Specialist Agent Least-Privilege Scopes:** Confirms agents can only invoke their own allowlisted tools (`research` cannot deploy; `monitoring` cannot generate code).
9. **Document Studio Safety:** Creates and validates real Markdown and HTML files inside `/tmp/alo-brahma-docs` and strips embedded `<script>` tags from generated HTML titles/content.

## 20-Layer Zero-Trust Shield Summary

Matches `ZERO_TRUST_LAYERS` in `server/brahmaSecurityGateway.ts`:

- **Active in this runtime (12):** Zero Trust Identity, RBAC, ABAC, Capability Tokens, Command Firewall, Prompt Injection Guard, MCP Gateway, Network Egress Control, Secret Vault, Filesystem Protection, Immutable Audit, Security Testing.
- **Partial — host hardening enhances these (4):** Skill Sandbox (static scan active; Podman/bwrap on Ubuntu), Supply Chain Security, Runtime Protection, Rate Limiting.
- **Pending Ubuntu host deployment (4):** MFA / Passkeys (reverse proxy), Container Isolation, Database Security (Postgres roles), Disaster Recovery (Restic drills on Server A/B).

## Client-Side Hygiene

- Owner bearer session tokens are held strictly in JavaScript memory inside `BrahmaDashboardView.ts` (never persisted to `localStorage`).
- Dashboard rendering uses safe DOM text nodes (`textContent`) and image data URIs for hardware wiring SVG previews rather than inserting untrusted HTML strings.
- API keys and secrets remain strictly server-side in environment variables (placeholders in `.env.example`).

## Remaining Host & External Items

- Ubuntu Server A/B fresh audit, Podman/AppArmor/auditd activation, nginx rate limiting, and Restic restore drills.
- External OAuth/device integrations: Spotify, Home Assistant, Windows Companion Agent, native Android companion app.
- Binary Office exporters (`.docx`, `.xlsx`, `.pptx`, `.pdf`) on the Ubuntu Python backend.
