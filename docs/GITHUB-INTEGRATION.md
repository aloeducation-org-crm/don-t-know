# GitHub Integration
Real REST (github.ts): token from GITHUB_TOKEN/GH_TOKEN server env only. Endpoints: status (GET /user), repos list, analyze (tree scan: framework/build/tests/license/languages + env VAR NAMES from .env.example only — values never fetched/displayed).
Live evidence (sandbox, org token present in env): authenticated as aloeducation-org-crm; analyze don-t-know → Node+Vite, TS 666KB. On Server A use a restricted fine-grained token or GitHub App (repo read + contents read; PR write only when owner approves workflow).
Code-change workflow (Stage 5): isolated branch/worktree → plan → edit → tests/lint/tsc/build → diff report → owner approval → merge/deploy. Never edit live prod files; never push protected branches without approval.

## Master-prompt extensions (2026-12-28): branches / commits / PRs / issues

New read endpoints (real GitHub REST, server-side token only):
- `GET /github/:owner/:repo/branches` — name, short sha, protected flag.
- `GET /github/:owner/:repo/commits?branch=` — sha, first-line message, author, date, url.
- `GET /github/:owner/:repo/pulls?state=open|closed|all` — number, title, head→base, user.
- `GET /github/:owner/:repo/issues` — number, title, state, user, labels, isPR flag.
Input validation (owner/repo/branch/state formats) refuses malformed values before any network call. Live-verified against aloeducation-org-crm/don-t-know (branches, commits with real messages, empty pulls/issues lists). Dashboard card 8j wires all four + Spotify playback controls. Write operations (merge/push) remain approval-gated via the coding workspace flow only.
