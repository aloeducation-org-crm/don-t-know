# Integration Decision Register

Each row records a decision and its evidence. "Integrate" means code enters the repository
or a runtime dependency is added. Status values: DECIDED, OWNER-DECISION (needs the owner),
BLOCKED (needs evidence that cannot be produced here).

| ID | Item | Decision | Status | Evidence / reason | Conditions for any future integration |
|---|---|---|---|---|---|
| D-PLAN | Plannotator (review UI) | Do **not** integrate now. If later adopted: feedback-only channel. | DECIDED (defer) | Docs: returns annotations to the agent; `--gate` provides an Approve button and an `approval gate`. That is a second authority, which the directive forbids. Install paths (cargo, brew) are not on the sandbox allowlist. | Only as a review channel. Approve/reject must not reach the Security Gateway. Runs locally with telemetry and network features off. Pinned release, reviewed licence (MIT/Apache-2.0), threat model entry in `docs/security/EXTERNAL-COMPONENT-THREAT-MODEL.md`. |
| D-RS | RSCode (Rust VS Code port) | Reject for runtime. | DECIDED | Unrelated to the assistant. Its build pulls upstream VS Code source and a Bun + Zig toolchain. | None. Would only be reconsidered as a separate developer tool, outside the product. |
| D-ATLAS-A | `QuintusJoyal/atlas` (agent bundle) | Reject for runtime. Reference only. | DECIDED | Prompt and role files for external IDE agents. Its runtime-state model (`$ATLAS_DATA_DIR`) would compete with the gateway state. | None. Do not copy prompts into product code. |
| D-ATLAS-B | `mitre-atlas/atlas-knowledge-base-agent` | Defer. Possible bounded use: read-only reference data. | OWNER-DECISION | Built on Langflow and uses an external LLM API key. Any use would need local-only inference. | Local model only, no egress, ingestion of data files only, no code execution. |
| D-ATLAS-C | `tryatlas.cc` Atlas (session recorder) | Reject. | DECIDED | Its public page says prompts, diffs and files sync to a team timeline. That conflicts with the secret and egress policy (`egressAllowed`). | None while the secret and private data classes exist. |
| D-ATLAS | Which "Atlas" the directive means | Owner must confirm. | OWNER-DECISION | The directive names no URL. Three candidates were found (above). | Owner names the repository. The decision in D-ATLAS-A/B/C applies to that repository. |
| D-NEMO | NVIDIA NeMo Guardrails | Not integrated. | DECIDED | `docs/NEMO-GUARDRAILS-EVALUATION.md`: a Python service with its own process and model dependencies. | Only if ALO moves to a Python-side service. |
| D-LOCK | Refreshed `bun.lock` (203 added, 3 hoisted changes) | Committed on the branch (`06b63c0`). Owner approval pending. | OWNER-DECISION | Required for `frozen_lockfile` CI to pass. The change set is reported in the commit. | Owner approves the change set, or asks for a smaller one. Revert is possible by a new commit (history is not rewritten). |
| D-CLOUD | Cloud egress for private data | Off by default. | DECIDED | `ALO_ALLOW_CLOUD_EGRESS` must be set by the owner. `secret` is never allowed. | Owner decision per deployment. |
| D-DEPLOY | Production deployment to Server A | Not approved. | BLOCKED | Requires an owner-approved audit, verified backup and restore, and the rollback plan in `docs/PRODUCTION-DEPLOYMENT.md`. | Owner approval per stage. |
| D-PUBLIC | Anonymous `GET /agent-card` (minimal) | Keep as a minimal, sanitized discovery card. | OWNER-DECISION | Public discovery is useful but leaks nothing sensitive now. The other two previously public GETs are owner-only. | Owner ratifies, or removes the route. |
