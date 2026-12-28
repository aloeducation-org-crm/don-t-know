# Production RAG Audit — Master Prompt 2026-12-28 (roadmap 01–17)

Baseline verified this pass (not assumed): branch `arena/0314df27-don-t-know`,
starting HEAD `224001b`, 292 checks PASS, TS 0/0, working tree clean.
All pre-existing modules were inspected and PRESERVED (no replacements, no
deletions); the RAG layer was built additively on top of Knowledge Center,
Documents, Memory, Providers, Security Gateway and Customer Chat.

Classification key: COMPLETE = real backend + persistence + API + permission +
honest errors + tested. PARTIAL = real implementation, one or more external
dependencies still owner/infra-gated. BLOCKED = cannot be verified without
owner approval / hardware / credentials / installs.

| # | Capability | Class | Evidence |
|---|---|---|---|
| 01 | Basic RAG (chatbot + retrieval + citations + history) | **PARTIAL** | `ragAnswer` + `/rag/answer` + chat integration live-verified (citations, `[n]`, extractive labeled degrade). LLM-generated answers need a configured model on Server A (Ollama/Gemini) — without one the extractive path is used and labeled as such. Conversation history already persisted (`conversations`). |
| 02 | Document ingestion (PDF/DOCX/TXT/MD/HTML/CSV/XLSX/images+OCR) | **COMPLETE**¹ | `documents.ts` extraction (pdfjs legacy, OOXML, OCR, NEW HTML) + sync `/knowledge/ingest-document` + async `/rag/ingest-document` jobs; validation, dedup by content hash, status/progress, delete purges chunks, reindex endpoint. ¹Scanned-PDF OCR depends on provisioned tessdata/ASR — see 10. |
| 03 | Vector storage | **PARTIAL** | Persistent chunk index `ragChunks` in unified store (additive, backed up with store), real Ollama embeddings stored per chunk when provider responds; metadata/tags/source/doc filters; namespace separation. PostgreSQL/pgvector NOT installed: existing infra inspected — production store is the unified JSON file; pgvector stays the documented scale-out (DATABASE-ARCHITECTURE.md). Installing a duplicate DB without a workload reason was deliberately avoided. |
| 04 | Advanced retrieval | **COMPLETE**² | BM25 lexical + optional real-embedding cosine (hybrid mode flag only when embeddings actually answered — stub-contract tested), metadata filtering, heuristic reranker (coverage-weighted, documented), deterministic query rewriting with reported expansions, context selection capped at 8000 chars, per-hit relevance scores + breakdown. ²No cross-encoder reranker model (none configured; heuristic rerank is labeled as such). |
| 05 | Generation | **PARTIAL** | Grounded prompt (sources untrusted-wrapped), citations required for `grounded=true`, context limits, routed model selection + fallback (Ollama→Gemini-if-egress-permitted→labeled extractive), streaming path grounded with citations in meta, provider usage logging. True LLM generation verified only when a model is configured (owner-run install). |
| 06 | API | **COMPLETE** | `/rag/search`, `/rag/answer`, `/rag/stats`, `/rag/ingest(-document)`, `/rag/jobs(+retry)`, `/rag/reindex`, `/rag/evaluate`, `DELETE /rag/documents/:id`; token-gated writes, guest 401 in token mode, rate limits (30/min search, 20/min answer), structured `{ok,error}` responses. Existing chat/memory/agent/integration/admin APIs unchanged. |
| 07 | Chat UI | **PARTIAL** | Dashboard card 8m "Production RAG · Grounded Answers" wired to real APIs (Retrieve / Answer grounded / Enqueue / Jobs / Retry / Stats). Full conversational UI with streaming already exists in the chat card + SSE endpoint; citations display there via `citations` field. Rich document-reference rendering is incremental UI work, not fabricated. |
| 08 | Memory | **COMPLETE**³ | Categories personal/project/operational/knowledge (+conversation store), semantic-when-Ollama / lexical-honest search, update (PATCH), delete, export/import, secret refusal, TTL, source tracking, customer isolation. ³Semantic mode requires an embedding model on Server A (owner install) — until then labeled lexical. |
| 09 | Agentic RAG | **COMPLETE** | Retrieval-before-generation in `brahmaChat` + streaming (bounded: top-6 hits, 8k context cap), agent queue with recovery, permission checks, approval for critical ops, action audit. Agents cannot bypass gateway (unchanged architecture). |
| 10 | Multimodal RAG | **PARTIAL / BLOCKED** | Text/tables (CSV/XLSX extracted as text)/images-OCR/PDF-text/audio-transcription-proxy EXIST. Video: metadata-only honesty — `.mp4` ingestion returns explicit BLOCKED error (no ASR configured, no fabricated transcript). PDF figures: no figure/vision pipeline configured (PARTIAL). |
| 11 | Multi-tenant | **COMPLETE** | `namespace` hard boundary (owner/customer) enforced server-side in `rag.ts`; tenant ids `owner-main`/`customer-public`; customer retrieval can only see customer chunks (tested both directions + customer-chat leak probe). Customer sessions/KB remain separate. |
| 12 | Evaluation | **COMPLETE** | `POST /rag/evaluate` computes precision@k/recall@k/hit-rate/avg-latency LIVE against the current index from caller-supplied cases; zero cases → honest zero. Hallucination/grounding quality is enforced structurally (citation requirement + insufficient-evidence refusal), not scored with invented numbers. |
| 13 | Production verification | **PARTIAL** | Ingestion, persistence, retrieval, API, streaming, memory, isolation, authorization, backup/restore all verified in-sandbox + live smoke (see IMPLEMENTATION-STATUS addendum). Real LLM/model/DB-server verification BLOCKED until Server A installs (owner-gated). |
| 14 | Guardrails | **COMPLETE** | Existing gateway: prompt-injection scan (input + retrieved-context wrapping), secret redaction on outputs, secret refusal at ingest, RBAC/capability tokens, approvals, rate limits, audit chain, fail-closed defaults. RAG adds: retrieved text explicitly untrusted in prompts; citation-grounding check. |
| 14B | NVIDIA NeMo Guardrails | **EVALUATED — NOT INTEGRATED** | See `docs/NEMO-GUARDRAILS-EVALUATION.md`. Heavy Python runtime duplicating existing gateway rails; incompatible with single-process Node host constraints. Equivalent rails already implemented natively. |
| 15 | Performance | **PARTIAL** | CPU-aware routing (eco=local first), embed-model probe caching (30s), bounded candidate pools, background ingestion, provider timeouts. No capacity numbers claimed (sandbox load-probe evidence only, prior pass). |
| 16 | Observability | **COMPLETE** | Structured request log ring, audit chain, `/rag/stats` + worker status, provider usage log, evolution metrics; no secrets/conversation bodies in logs. Request-id: audit seq + job/chunk ids serve as correlation ids. |
| 17 | Ingestion workers | **COMPLETE** | Persistent job queue in store (`ingestionJobs`): queued→running→completed/failed/dead, attempts + maxAttempts, dead-letter after exhaustion (retry refused), progress %, duplicate-content dedup at index time, boot recovery requeues interrupted jobs (`recoverIngestionJobs` + tested restart simulation), worker status endpoint. Jobs survive restarts because payloads persist (text ≤120k chars / document ≤~3MB encoded). |

## Preserved existing capabilities (unchanged, regression-verified)
Security Gateway, Self-Evolution Engine, Privilege Broker, Host Executor,
Persistent Memory, Knowledge Center, Agent Queue, Coding Workspace, GitHub
(PR creation approval-gated), Document generation/extraction, PDF+OCR,
provider gateway incl. LiteLLM/OpenHinge, customer isolation, backup/restore,
dashboard, voice proxies, integrations, server monitoring.

## Verification totals (this pass)
- New suite `tests/brahma-rag.test.ts`: **47 checks PASS** (hybrid stub-contract,
  tenant isolation both directions, grounded/insufficient answers, worker
  lifecycle incl. dead-letter + recovery, live evaluation, HTML/video honesty).
- Full regression: **339 PASS, 0 failed** (21+16+36+63+40+62+54+47).
- TypeScript 0 errors both configs; production build PASS.
- Live smoke on preview server: stats backfill → ingest job completed →
  search (lexical) → grounded answer cited → evaluate precision/recall computed →
  chat with citations → guest 401 → customer chat NO_LEAK.

## Not claimed
100% production completion. Still BLOCKED on owner gates: Server A audit/deploy,
Ollama/LiteLLM/OpenHinge/voice/ASR installs, Server B drill, real OAuth
credentials, Android/Windows device verification. See
`docs/FINAL-PROJECT-ACCEPTANCE-REPORT.md` §12 addendum.
