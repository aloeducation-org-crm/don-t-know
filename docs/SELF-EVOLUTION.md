# Self-Evolution Engine — design, boundaries, evidence

Date: 2026-12-28 · Module: `server/brahma/evolution.ts` · Tests: `tests/brahma-evolution.test.ts` (62 checks)

## The ask, and the enforced boundary

Ask: *"AI can rewrite its own code, evolve and even control super admin."*

Implemented to the maximum extent compatible with the standing security
constitution (no AI root, gateway never bypassed, owner approval for
mutations — enforced in code, not just in prose):

| Capability | Reality |
|---|---|
| AI rewrites its own code | **Propose → stage → verify → owner-approve → apply → re-verify → auto-rollback.** The AI never writes the live tree directly. |
| AI evolves | Skills grow via the Crucible (scan → stage → sandbox test; promotion owner-only). Lessons accumulate in the one memory system. Refine loops accept only verifier-proven improvements. |
| "Control super admin" | **Privilege broker (request-only).** AI requests elevation with justification → owner decides → time-boxed single-use capability token → registered gateway handler executes. The AI holds no admin credentials and cannot self-grant (decideApproval is owner-only; agent self-decide is refused + audited). Denied-by-default actions (private keys etc.) are refused outright — no approval can grant them. |

Hard bans (refused + audited): self-edit of `securityGateway.ts`,
`policy.ts`, `audit.ts`, `approvals.ts`, `types.ts`, `server.ts`,
`vite.config.ts`, `package.json`, any `.env*`, `data/`, `.git/`,
`node_modules/`, plus absolute paths and `../` traversal.

## Research patterns → implementation (owner-supplied references)

- **ReAct** (arXiv:2210.03629) — `runReAct`: bounded Thought→Action→Observation
  loop (max 8 steps) over an allowlisted read-only tool registry; every step
  authorized via the Command Matrix; injection in the goal refuses the run
  before any tool executes. Tool selection is **deterministic keyword
  routing** — no LLM tool-choice is claimed when no provider is configured.
- **LLMCompiler** (2312.04511) + **ReWOO** (2305.18323) — `compilePlan` /
  `executePlan`: DAG with cycle/unknown-dependency refusal, execution in
  dependency waves, bounded parallelism (≤3 per wave), approval-level steps
  are skipped (never executed) and their dependents blocked fail-closed.
- **Tree of Thoughts** (2305.10601) — `exploreCandidates`: ≤5 beams scored by
  deterministic policy/coverage/heuristic rules; denied actions score −999
  and can never win; the winner is returned for owner decision, not executed.
- **Self-Refine** (2303.17651) guarded by **"LLMs Cannot Self-Correct"**
  (2310.01798) — `selfRefineText` / `selfRefineCode`: a revision is accepted
  ONLY when the verifier score strictly improves (text checks, or Crucible
  scan + sandbox execution for code). Injection-bearing text is refused
  outright rather than "cleaned up" for an attacker.
- **Reflexion** (2303.11366) — `recordLesson` / `recallLessons`: episodic
  lessons in the single memory engine (`operational`, `lesson:` keys);
  secret-like lessons are refused on the RAW input before redaction.
- **MemGPT** (2310.08560) + **Lost in the Middle** (2307.03172) —
  `applyWorkingSet`: tiered working memory; first + last + explicitly pinned
  items survive eviction (position-bias mitigation), evicted items page out.
- **Voyager** (2305.16291) — `evolveSkill`: learned skills enter the existing
  Crucible pipeline (scan/sha256/SBOM/stage); sandbox-tested; **promotion
  remains owner-only** — the AI cannot promote its own skills.
- **CodeAct** (2402.01030) — code actions execute only in the sandbox runner
  or an isolated repo copy; never host shell.
- **Generative Agents** (2304.03442) — memory-stream + recall pattern is
  reflected in lessons + memory.search observations feeding the loop.
- **Cognition multi-agents** (owner-supplied reference; page fetch failed in
  sandbox — content not fabricated here) — design choice honoured: default
  single-threaded execution; parallelism exists only inside planner waves
  for provably independent steps.
- **Anthropic managed agents / A2A + MCP** (owner-supplied references) —
  `GET /.well-known/agent.json` and `GET /api/brahma/agent-card` publish an
  A2A-style discovery card (capabilities, gateway-mediated execution model,
  no secrets). Execution stays MCP/REST through the Security Gateway; the
  card itself grants nothing.

## Self-edit verification semantics (honest)

The default `tsconfig.json` includes only `src/**` (server code is gated at
runtime). `tsconfig.server.json` (added this pass) type-checks
`server/brahma/**` + `tests/**` and currently reports **29 pre-existing
error keys** across older modules — they are NOT hidden. The self-edit gate
therefore uses **baseline-diff**: run server tsc before and after; a change
passes iff it introduces **zero new error keys**. Broken syntax always
introduces new keys → caught (tested). Output wording is "no new type
errors vs baseline" — never "tsc clean".

Apply flow: owner identity + owner-decided approval + single-use capability
token (verified+consumed) → stale check (base hash must still match;
stale refusals do NOT consume the token) → write → baseline-diff re-verify
on the LIVE tree → any new error ⇒ byte-exact rollback + `rolled-back`
status + audit + Reflexion failure lesson.

## Privilege broker executor reality

Registered handlers today: `backup.snapshot` (real snapshot) and
`memory.export` (real count). For deploy/install/firewall/service actions,
`executePrivileged` returns an honest **"no executor registered in this
environment"** refusal **without consuming the token** and claims nothing —
host-level execution requires Server A tooling under owner-approved
procedures (unchanged BLOCKED item).

## Endpoints (all writes owner/operator-token gated; guest → 401)

`POST /evolution/react` · `POST /evolution/plan` · `POST /evolution/tot` ·
`POST /evolution/refine` · `POST /evolution/refine-code` ·
`POST /evolution/skill` · `GET /evolution/lessons` ·
`POST /evolution/self-edit/propose` · `GET /evolution/self-edit/proposals` ·
`POST /evolution/self-edit/:id/apply` · `POST /evolution/self-edit/:id/reject` ·
`POST /privilege/request` · `GET /privilege/requests` ·
`POST /privilege/execute` · `GET /agent-card` · `GET /.well-known/agent.json`

Dashboard card **8k** wires all of the above (ReAct, plan, propose/apply/
reject with token field, privilege request/execute, lessons, agent card).

## Evidence

- `npm run test:brahma:evolution` → **62 passed, 0 failed** (includes a full
  propose→approve→apply→verify cycle on `server/brahma/geo.ts` with
  byte-identical restore, stale/token-replay refusals, banned-path battery,
  broker self-grant refusal, and child-process HTTP checks in real token mode).
- Live smoke (token mode): well-known card 200 · owner ReAct trace with real
  lesson recall · guest 401 · privilege request pending · banned security
  file refused `400 BANNED` · plan waves [[h],[m]] completed.
- Totals this pass: **238 checks PASS** (21+16+36+63+40+62), src tsc clean,
  build PASS. Server tsc baseline: 29 pre-existing error keys (documented,
  not regressed — evolution.ts contributes 0).

## External model gateways (added 2026-12-28): LiteLLM + OpenHinge; Moyai evaluated

Owner-supplied references evaluated by fetching the actual repositories this pass:

- **LiteLLM (BerriAI/litellm)** — INTEGRATED as optional provider `litellm`. BRAHMA speaks to it over its OpenAI-compatible `/v1` API (`LITELLM_BASE_URL`, optional `LITELLM_API_KEY`/`LITELLM_MODEL`): `/v1/models` probe for status, `/v1/chat/completions` for tests. Routing: eco/standard prefer a *verified reachable* gateway over cloud — with an egress guard (only loopback/private-LAN gateway bases, or egress-permitted data classes, may be preferred; a remote gateway never bypasses the secret-class egress ban). Contract-verified against a local stub in the master suite; a real LiteLLM install on Server A (`pip install litellm`, proxy on :4000) is owner-run (install commands in .env.example notes).
- **OpenHinge (openhinge/openhinge)** — INTEGRATED as optional provider `openhinge` the same way (`OPENHINGE_BASE_URL`, optional `OPENHINGE_API_KEY`/`OPENHINGE_MODEL`). OpenHinge unifies Claude/OpenAI/Gemini/Ollama + subscription OAuth behind one OpenAI-compatible endpoint with souls/fallback/budgets — BRAHMA consumes it as one upstream; OpenHinge's own "souls" endpoints (`/v1/souls/{slug}/chat/completions`) can additionally be targeted by setting the model name appropriately upstream-side. Single-binary, SQLite, zero external deps — fits Server A low-resource constraints.
- **Moyai (BerriAI/moyai)** — EVALUATED, NOT adopted as a dependency. Moyai is a self-hosted *coding-agent platform* running harnesses (Claude Code/Codex/OpenCode/…) in OpenSandbox sandboxes on **Kubernetes** with Temporal + PostgreSQL + LiteLLM. BRAHMA targets one Ubuntu host (Server A) with its own gateway/crucible/workspace/queue; adopting Moyai would mean replacing that core with a K8s stack — an architecture mismatch, and duplicate-system creation the master prompt forbids. Pattern alignment noted (durable sessions, sandbox isolation, per-turn identity — BRAHMA equivalents exist; Moyai itself uses LiteLLM as its gateway, independently confirming the LiteLLM adapter choice). Revisit only if ALO moves to K8s.

**Live self-edit demo (2026-12-28, real API on the preview server):** propose → staged type-check PASS → apply refused without approval (approval created) → owner approve → single-use token → `applied-verified` → marker present in file → full revert cycle → file byte-identical to original. Evidence IDs: proposals `edit-657c1d3a`/`edit-9ce87228`, approvals `apr-5236527a`/`apr-a55a5d05`.
