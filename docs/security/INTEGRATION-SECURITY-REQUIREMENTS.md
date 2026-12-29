# Integration Security Requirements

These requirements apply to every new integration, whether it is a library, an external tool,
a model provider or a companion device. Each one is checkable. "Verified" means a test or a
recorded command exists, not that the code is present.

## Identity and authorization

- **R-ID-1** Identity is resolved server-side from a token or the device proof. No header or
  body field chooses identity (`X-Forwarded-For` only through `TRUST_PROXY`).
- **R-ID-2** Every route is classified as public, agent, owner/operator or owner-approved
  privileged (`docs/architecture/ALO-CURRENT-ARCHITECTURE.md` §3). Unclassified routes are refused.
  Verified by the route inventory test.
- **R-ID-3** An AI or agent identity cannot decide an approval, grant a permission, edit
  policy, pairing or audit state. Verified by `tests/platform-approvals.test.ts` and `tests/platform-server.test.ts`.

## Capabilities and approvals

- **R-CAP-1** Privileged execution requires a capability token that is single-use, lasts at
  most 300 s, and is bound to the action, approval id, audience and payload hash.
- **R-CAP-2** A changed payload is refused before the token is consumed.
- **R-CAP-3** Token state (consumed, revoked) is durable across restart. Verified by the
  cross-process test in `tests/platform-approvals.test.ts`.
- **R-CAP-4** Policy evaluation has no side effects (no approval, token or write).
  Verified over HTTP in `tests/platform-server.test.ts`.

## Execution

- **R-EXE-1** Host commands use argv arrays, never a shell string. Service names and hosts are
  validated against a strict pattern and an allowlist.
- **R-EXE-2** Every operation has a timeout and capped, redacted output.
- **R-EXE-3** Every privileged operation writes an audit entry (allowed, denied, executed).
- **R-EXE-4** Rollback is defined for each mutating operation, or the operation is marked
  "no automatic rollback" in the operator documentation. (`service.restart` has no automatic
  rollback; see KNOWN-LIMITATIONS.)

## Data and egress

- **R-DATA-1** Data classes: `public`, `personal`, `project`, `operational`, `secret`.
  `secret` never leaves the machine. Other non-public classes stay local unless the owner enables egress.
- **R-DATA-2** No silent fallback to an external provider when a local model is unavailable.
- **R-DATA-3** Customer data stays in the customer namespace. No owner credential or owner
  record is attached to customer requests. Verified by the isolation suites.

## Secrets

- **R-SEC-1** Secrets are read from the environment or a 0600 file only. They are never
  returned by an API, written to logs, or put in the frontend bundle.
- **R-SEC-2** Production refuses to start without `BRAHMA_OWNER_TOKEN`
  (verified: FATAL exit before listen). A token shorter than 32 characters is refused for HMAC.
- **R-SEC-3** Rotation procedure: `docs/security/SECRETS-ROTATION.md`.

## Persistence and recovery

- **R-PER-1** State writes are atomic. Corrupt state is quarantined or refused with the file
  preserved, never silently overwritten.
- **R-PER-2** Restore is validated (hash and isolated drill) before live data is replaced.
  The isolated drill exists (`backup.verify`). Restic restore is BLOCKED (not installed here).

## Supply chain

- **R-SUP-1** New dependencies are reported (package, version, reason) and approved by the owner before a lockfile change is committed.
- **R-SUP-2** CI uses the frozen lockfile. `frozen_lockfile=false` is not a permanent setting.
- **R-SUP-3** External components follow `docs/security/EXTERNAL-COMPONENT-THREAT-MODEL.md`.
