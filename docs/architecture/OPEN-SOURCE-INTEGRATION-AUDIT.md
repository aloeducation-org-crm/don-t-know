# Open-Source Integration Audit (P1 / external components)

Scope: (1) the third-party packages the product depends on today, (2) the external
projects named in the directive (Atlas, Plannotator, RSCode), and (3) the lockfile change
that makes CI deterministic. Decisions are in `INTEGRATION-DECISION-REGISTER.md`.

## 1. Declared dependencies (`package.json`)

Runtime (28): `express` (HTTP server), `@google/genai` and `openai` (provider SDKs; the Gemini
path is not verified live here), `tesseract.js` (local OCR, eng + ben tessdata provisioned by
`ubuntu/install-ocr-data.sh`), `docx`, `exceljs`, `pdf-lib`, `pdfjs-dist`, `pptxgenjs`,
`jszip`, `pngjs` (document studio), `react`, `react-dom`, `lit`, `recharts`, `three`,
`three-mesh-bvh`, `three-pathfinding`, `@pmndrs/uikit`, `@preact/signals-core`,
`@sparkjsdev/spark`, `@dimforge/rapier3d-simd-compat`, `@mediapipe/tasks-audio`,
`@mediapipe/tasks-vision`, `xrblocks` (XR example), `tsx` (TypeScript loader used by
`npm start`), `tslib`, `@types/express`, `@types/react`, `@types/react-dom`.

Dev (6): `typescript` (7.x), `vite` (8.x), `@types/node`, `@types/three`, `@types/webxr`,
`@types/dom-speech-recognition`.

Audit notes:
- `tsx` is in `dependencies`, which is required because `npm start` runs `tsx server.ts` in production.
- Runtime code that is not on the Brahma security path (XR, three.js, mediapipe, spark, rapier)
  comes from the existing frontend. It is a larger attack surface than the assistant needs,
  and removing it is not in scope of this pass. Recorded as a limitation.
- No `npm audit` / advisory scan was run in this pass (no network route to the advisory API
  from the sandbox other than the npm registry). Owner action: run an advisory scan on the
  locked tree before deployment (see `docs/PRODUCTION-ACCEPTANCE-GATES.md`).

## 2. Lockfile (`bun.lock`, CI `frozen_lockfile`)

Commit `06b63c0` refreshed `bun.lock` because the committed lock (281 packages) did not
satisfy the declared dependencies (`docx`, `exceljs`, `pdf-lib`, `pptxgenjs`, `tesseract.js`,
`jszip`, `pdfjs-dist`, `pngjs` and their closure), so `bun install --frozen-lockfile` failed on
the base commit.

Change set (reported in the commit message):
- Added 203 packages, removed 0.
- Hoisted top-level version changes: `nanoid` 3.3.20 → 6.0.2, `node-fetch` 3.3.2 → 2.7.0,
  `safe-buffer` 5.2.1 → 5.1.2. Older copies remain nested where required.
- No advisory-driven pin was made. The change set is **awaiting owner approval** (decision D-LOCK).

CI does **not** set `frozen_lockfile=false` as the default. The strict run
(`workflow_dispatch` default, `frozen_lockfile=true`) passed on `06b63c0` (run `52499272363`).

## 3. External projects named in the directive

| Project | What it is (checked sources) | Licence | Relevance |
|---|---|---|---|
| Plannotator (`plannotator/plannotator-tui`, `backnotprop/plannotator`) | Local review UI for agent plans, Markdown and diffs. Returns annotations to the agent. Has an `--gate` option that adds an Approve button. | MIT (TUI); dual MIT / Apache-2.0 (OSS) | Optional review feedback only. Its approval button would be a second authority if wired to execution, which is forbidden. |
| RSCode (`rokartur/rscode`) | A Rust/GPUI port of VS Code 1.151.0. Builds against an upstream VS Code checkout and runs extensions on Bun. | Apache-2.0 | Unrelated to the assistant runtime. A large developer tool with its own toolchain. |
| "Atlas" (ambiguous, three candidates) | (a) `QuintusJoyal/atlas`: a bundle of 24 AI IDE agent files (prompts and roles). (b) `mitre-atlas/atlas-knowledge-base-agent`: a Langflow agent over the MITRE ATLAS threat knowledge base. (c) `tryatlas.cc` Atlas: a desktop/CLI session recorder that syncs prompts, diffs and files to a team timeline. | (a) MIT per its page; (b) not confirmed in the retrieved text (owner to verify before any use); (c) Apache-2.0 per its public page | The directive does not give a URL. The owner must say which one is meant (decision D-ATLAS). |

Source of the candidate descriptions: public project pages and READMEs retrieved on
2026-12-29. Details are summarised here, not copied.

## 4. Not in this pass

- No external code was copied into the repository.
- No external service was connected.
- `NVIDIA NeMo Guardrails` was evaluated earlier and not integrated (`docs/NEMO-GUARDRAILS-EVALUATION.md`).
