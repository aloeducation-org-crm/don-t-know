# ALO AI Assistant — Master Architecture (Stage 0 map, verified 2026-12-28)
Branch `arena/0314df27-don-t-know`, base `822335a` (Phase 1).
## Layers
Owner UI (XR hangar + BRAHMA dashboard tab, src/ui/BrahmaView.ts) → Security Gateway (server/brahma/policy.ts, securityGateway.ts, approvals.ts, audit.ts) → Orchestrator (orchestrator.ts, deterministic-first) → services: providers.ts (Ollama/OpenAI-compat/Anthropic/Gemini-existing), memoryEngine.ts (Phase 1, canonical Brahma memory; Zara /api/memory is legacy compat — do not extend), skillCrucible.ts + sandboxRunner.ts, serverAgent.ts (HMAC pairing/heartbeat/telemetry), github.ts, documents.ts, geo.ts, integrations2.ts (HA/Spotify/voice), customerChat.ts (isolated), backup.ts, store.ts (v2 JSON document store; PG is scale-out target).
Existing Zara systems (server/zaraCapabilities.ts, /api/assistant, /api/tts, MCP namespaces in server.ts) preserved unchanged in behavior.
## Dependency rule
One auth (token→BrahmaIdentity), one policy matrix, one audit chain, one memory engine, one provider router. New modules import these; no parallel auth/memory/permission systems.
## Known duplicates (documented, not hidden)
- Zara memory/tasks/skills (legacy) vs BRAHMA memory/skills (canonical going forward). Migration: export Zara data into Brahma memory via owner action; legacy endpoints remain for the hangar voice flows.
- Two skill scans: Zara scanSkillSafety vs Brahma scanSkill (stricter, policy-tamper patterns). Canonical = Brahma.
