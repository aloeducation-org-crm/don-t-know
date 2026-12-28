# NVIDIA NeMo Guardrails — Evaluation (Master Prompt §14B)

**Decision: EVALUATED, NOT integrated.** Revisit only if ALO moves to a
Python-side service architecture. Rationale below is based on the existing
BRAHMA architecture inspected this pass, not on assumptions.

## What NeMo Guardrails provides
Conversation-policy rails (Colang flows), input rails, output rails, and
tool-use restrictions in front of an LLM, typically as a Python service
(`nemoguardrails` package, model/embedding dependencies, its own config
format and server process).

## Why it is not technically suitable here
1. **Duplicate controls.** BRAHMA already enforces equivalent rails natively
   in the Security Gateway (single canonical system, per project constitution):
   - Input rails: `scanPromptInjection` on every chat/RAG/customer path.
   - Output rails: `redactSecrets` on every answer path + citation-grounding check.
   - Tool-use restrictions: policy matrix + capability tokens + approval
     workflow + Host Executor allowlists (stricter than dialog rails).
   - Conversation policy: customer-chat guard patterns + role/ABAC checks.
   Adding NeMo would create a second, divergent policy system — explicitly
   against "one security system" and "do not duplicate existing controls".
2. **Runtime mismatch.** NeMo Guardrails is a Python service with heavy
   dependencies (LLM client stacks, embedding providers). BRAHMA runs as a
   single Node process on a low-resource Ubuntu laptop (Server A); a second
   always-on Python service plus Colang runtime consumes RAM/CPU reserved
   for local models and adds a new failure/supervision surface.
3. **Integration seam mismatch.** BRAHMA's enforcement points are HTTP-route
   and module-level (identity resolution, capability verification, executor
   allowlists), not a single LLM-call choke point NeMo could wrap. Wrapping
   only the LLM call would leave tool/approval enforcement — the critical
   rails — outside NeMo anyway.

## Equivalent coverage already implemented & tested
| NeMo rail | BRAHMA equivalent | Evidence |
|---|---|---|
| Input rails | `scanPromptInjection` (chat, RAG answer, customer, document extract flag) | security suite + RAG suite |
| Output rails | `redactSecrets` + grounded-citation requirement + insufficient-evidence refusal | RAG suite checks |
| Tool restrictions | policy matrix, capability tokens (single-use), approval workflow, Host Executor allowlist, no-shell argv exec | production/master suites, live probes |
| Conversation policy | customer guard patterns, RBAC/ABAC roles, namespace isolation | customer battery 7/7, tenant tests |
| Audit | hash-chained audit log on every rail decision | verifyChain checks |

## Revisit triggers
- ALO adopts a Python microservice tier (then NeMo could guard that tier only).
- A compliance requirement explicitly names NeMo/Colang.
- Dialog-policy needs outgrow pattern+policy enforcement (measured, not assumed).

Until then: **status = evaluated/not-integrated (honest), coverage via native gateway.**
