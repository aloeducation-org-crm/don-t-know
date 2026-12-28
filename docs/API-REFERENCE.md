# API Reference (BRAHMA, base /api/brahma)
Auth: header x-brahma-token or Authorization: Bearer <BRAHMA_OWNER_TOKEN>. Guest write → 401.
- GET /status /health /ready /version /catalog /agents
- POST /execute {command,agentId?,dryRun?} · GET /executions
- GET/POST /approvals · POST /approvals/:id/decide (owner) → capabilityToken · POST /capability/verify
- GET /audit?limit= · GET /audit/verify · GET /security-audit (owner/operator) · POST /security/scan
- GET/POST/DELETE /memory (types personal|project|operational|knowledge)
- GET /conversations · POST /conversations · POST /conversations/:id/messages
- GET /providers · POST /providers/test · POST /providers/route
- GET/POST /agent-tasks · POST /agent-tasks/:id/cancel|rollback
- GET /servers/telemetry · GET /servers/devices · POST /servers/pair (owner, secretOnce) · POST /servers/heartbeat {deviceId,ts,proof} · POST /servers/revoke
- GET /github/status|repos · POST /github/analyze {repo}
- GET /skills · POST /skills/stage|/:id/promote|/:id/rollback|/:id/test-run
- GET /documents · POST /documents/generate {format} · GET /documents/download/:name · POST /documents/extract {fileName,base64}
- POST /hardware/check · GET /hardware/components
- POST /geospatial/geocode|route · GET /geospatial/info
- GET /integrations · /integrations/home-assistant|spotify|voice-services
- GET /backup/status · POST /backup/snapshot · POST /backup/verify-restore
- Customer (no owner token): GET /customer/status|kb · POST /customer/chat · POST /customer/kb (owner)
Legacy preserved: /api/assistant /api/tts /api/mcp/* /api/memory|tasks|skills/forge|vision/analyze|hardware/*|models (zaraCapabilities).

## Production RAG (2026-12-28)
- `GET /rag/stats` — chunk counts by namespace, embedded count/models, job counts (guest 401 in token mode).
- `POST /rag/search` `{query, limit?, tags?, source?, docId?}` — BM25 (+real embeddings when configured; `mode` honest), citations, rewritten query + expansions. Rate-limited 30/min.
- `POST /rag/answer` `{question, mode?, dataClass?, limit?, tags?}` — grounded answer with `[n]` citations; insufficient evidence → 400 honest refusal. Rate-limited 20/min.
- `POST /rag/ingest` `{title, text, source?, tags?}` — enqueue async text ingestion job (persisted, survives restart).
- `POST /rag/ingest-document` `{title, fileName, base64, source?, tags?}` — async document ingestion (≤~3MB encoded; larger via `/knowledge/ingest-document`).
- `GET /rag/jobs` — job list + worker status. `POST /rag/jobs/:jid/retry` — retry (dead-letter jobs refused honestly).
- `POST /rag/reindex` — compute embeddings for lexical-only chunks when a provider is available.
- `POST /rag/evaluate` `{cases:[{query, expectedDocIds?, expectedAny?}]}` — live precision@k/recall@k/latency.
- `DELETE /rag/documents/:docId` — owner only; purges chunks.
All writes owner/operator-token gated. Customer namespace is never client-selectable.
