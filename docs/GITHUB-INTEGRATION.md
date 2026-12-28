# GitHub Integration
Real REST (github.ts): token from GITHUB_TOKEN/GH_TOKEN server env only. Endpoints: status (GET /user), repos list, analyze (tree scan: framework/build/tests/license/languages + env VAR NAMES from .env.example only — values never fetched/displayed).
Live evidence (sandbox, org token present in env): authenticated as aloeducation-org-crm; analyze don-t-know → Node+Vite, TS 666KB. On Server A use a restricted fine-grained token or GitHub App (repo read + contents read; PR write only when owner approves workflow).
Code-change workflow (Stage 5): isolated branch/worktree → plan → edit → tests/lint/tsc/build → diff report → owner approval → merge/deploy. Never edit live prod files; never push protected branches without approval.
