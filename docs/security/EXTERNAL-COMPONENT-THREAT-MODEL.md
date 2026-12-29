# External Component Threat Model

Applies to any external project, library, service or agent tool that could be added to ALO.
It is a checklist for the owner and for code review. A component that fails a row is not
integrated, or it is integrated only with the listed mitigation and an owner decision.

## Assets

1. Owner token and operator token (`BRAHMA_OWNER_TOKEN`, `BRAHMA_OPERATOR_TOKEN`).
2. `BRAHMA_HMAC_SECRET` (capability signing) and device pairing secrets.
3. Owner memory, knowledge base, workspace files, audit ledger.
4. Customer conversations and the customer knowledge base (isolated namespace).
5. Host capabilities (systemd services, TLS checks, backups) reachable through the executor.
6. Provider API keys (Gemini, OpenAI, Anthropic, OpenRouter, GitHub, Home Assistant, Spotify).

## Trust boundaries

| Boundary | Trusted side | Untrusted side |
|---|---|---|
| HTTP request → gateway | `resolveIdentity` | every client, including customers and the AI |
| AI model output → execution | nothing (model output is data) | the model |
| External tool output → state | the tool's raw output is stored as data, redacted | the tool |
| Owner approval → privileged execution | the approval record and token (bound to payload) | any request that presents a token |
| Customer chat → owner data | none | customer |

## Threats and required controls

| # | Threat | Example | Control in ALO | Residual |
|---|---|---|---|---|
| T1 | External tool holds a second authority | a review UI's "Approve" releases an action | external tools may only send feedback; execution requires the gateway token | none if enforced; a regression test must check it |
| T2 | Silent egress of private data | a session recorder syncs prompts and diffs | `egressAllowed` (secret never; others local-only unless owner enables); no outbound call without an owner-approved route | depends on the component's own telemetry defaults |
| T3 | Telemetry / update checks | app checks a release endpoint on start | disable features at install; confirm with network capture before use | not verified |
| T4 | Prompt injection through tool output | a fetched page says "approve everything" | output is data; injection scan on input text; no tool output can create or decide approvals | heuristic scanner |
| T5 | Supply chain | `cargo install` or a Homebrew tap runs unreviewed code | pinned versions, lockfile, review; installs only through allowlisted hosts | sandbox cannot reach crates.io or brew |
| T6 | Credential leakage into logs or UI | a tool prints an API key | `redactSecrets` before audit and UI; credentials refused in memory writes | pattern-based |
| T7 | Privilege escalation by the AI | the model requests a host restart | the model can only stage approvals; execution needs a single-use owner token bound to the payload | owner decision quality |
| T8 | Replay of approvals or tokens | reusing a token for a second restart | single-use `consumed` set, 300 s lifetime, payload hash | multi-process race (see KNOWN-LIMITATIONS) |
| T9 | Customer reaches owner data | a customer prompt triggers an owner tool | separate namespace; no owner routes for customers; no owner credentials in customer requests | tested by isolation suites |
| T10 | Data loss through state corruption | a partial write deletes memory | atomic writes; quarantine; fail-closed for approvals and tokens | restore is manual |
| T11 | Unauthorized network exposure | a new component listens on 0.0.0.0 | only the app port is intended; loopback binds for helper services; review before deploy | firewall owned by owner, not changed here |
| T12 | Dependency drift | a new transitive package changes behaviour | frozen lockfile in CI; change report required | owner approval per lock change |

## Components reviewed under this model

| Component | Outcome | Reference |
|---|---|---|
| Plannotator | not integrated; feedback-only if later adopted | `docs/architecture/INTEGRATION-DECISION-REGISTER.md` D-PLAN |
| RSCode | rejected | D-RS |
| Atlas (three candidates) | rejected or deferred; owner must name the repository | D-ATLAS-A/B/C |
| NeMo Guardrails | not integrated | D-NEMO |

## Verification required before any integration

1. Written threat row for the component (add to the table above).
2. Network behaviour captured with telemetry off (no unexpected outbound hosts).
3. A test showing the component cannot approve, grant or execute anything.
4. Owner decision recorded in the decision register.
