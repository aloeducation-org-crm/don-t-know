/** ALO BRAHMA — Master catalog: 25 modules, 20 security layers, 8 agents, roadmap. */
import type { BrahmaAgent } from './types.ts';

export const AGENTS: BrahmaAgent[] = [
  { id: 'orchestrator', name: 'Brahma Master Orchestrator', role: 'Central planning & task coordination', tools: ['plan', 'delegate'], memoryScope: 'operational', cpuLimitPct: 30, ramLimitMb: 350, timeoutMs: 60000 },
  { id: 'developer', name: 'Developer AI', role: 'Code generation in sandbox only', tools: ['generate-code', 'run-sandbox-tests'], memoryScope: 'project', cpuLimitPct: 100, ramLimitMb: 512, timeoutMs: 120000 },
  { id: 'security', name: 'Security AI', role: 'Self-audit, policy verification (read-only policy)', tools: ['security-audit', 'verify-chain'], memoryScope: 'operational', cpuLimitPct: 30, ramLimitMb: 256, timeoutMs: 60000 },
  { id: 'infrastructure', name: 'Infrastructure AI', role: 'Server A/B health, services (approval-gated changes)', tools: ['check-health', 'read-logs'], memoryScope: 'operational', cpuLimitPct: 30, ramLimitMb: 256, timeoutMs: 60000 },
  { id: 'research', name: 'Research AI', role: 'Verified web/GitHub research with citations', tools: ['search-web', 'inspect-repo'], memoryScope: 'knowledge', cpuLimitPct: 50, ramLimitMb: 384, timeoutMs: 90000 },
  { id: 'document', name: 'Document AI', role: 'DOCX/XLSX/PPTX/PDF generation', tools: ['generate-document'], memoryScope: 'project', cpuLimitPct: 50, ramLimitMb: 512, timeoutMs: 120000 },
  { id: 'automation', name: 'Automation AI', role: 'Workflow composer, MCP dispatch', tools: ['dispatch-mcp', 'schedule-task'], memoryScope: 'operational', cpuLimitPct: 50, ramLimitMb: 384, timeoutMs: 90000 },
  { id: 'data', name: 'Data AI', role: 'Authorized DB queries, least-privilege', tools: ['query-authorized-db'], memoryScope: 'knowledge', cpuLimitPct: 50, ramLimitMb: 384, timeoutMs: 60000 },
  { id: 'monitoring', name: 'Monitoring AI', role: 'Health, alerts, auto-heal supervision', tools: ['check-health', 'propose-patch'], memoryScope: 'operational', cpuLimitPct: 30, ramLimitMb: 256, timeoutMs: 60000 },
];

export const MODULES = [
  { n: 1, id: 'hardware-assembler', name: 'Holographic Hardware Assembler', phase: 3, status: 'core-live', note: 'Verified component DB, voltage/pin-conflict checks, firmware via existing /api/hardware/workflow.' },
  { n: 2, id: 'ultron-skill-factory', name: 'Project Ultron 2.0 — Dynamic Skill Factory', phase: 2, status: 'core-live', note: 'Crucible scan, manifest/hash/SBOM, staged→owner-promoted, rollback.' },
  { n: 3, id: 'auto-heal', name: 'Proactive Auto-Heal Engine', phase: 4, status: 'core-live', note: 'Diagnosis + fix plan staged; production apply needs approval, auto-rollback on failed health.' },
  { n: 4, id: 'voice-holographic', name: 'Real-Time Voice & Holographic Core', phase: 3, status: 'core-live', note: '7-state voice machine (gold/cyan/purple/green/orange/red/grey); CPU stack Silero VAD + whisper.cpp + Piper + openWakeWord documented.' },
  { n: 5, id: 'execution-tracker', name: 'Visual Execution Tracker', phase: 1, status: 'live', note: 'Timed steps, permission, evidence — decision summaries only, never hidden reasoning.' },
  { n: 6, id: 'hologlobe', name: 'HoloGlobe & Geospatial Radar', phase: 5, status: 'planned', note: 'MapLibre + Three.js + OSM/OSRM; GPS only with explicit permission.' },
  { n: 7, id: 'mcp-ecosystem', name: 'MCP Connector Ecosystem', phase: 2, status: 'core-live', note: 'Existing per-project namespaces; each server verified (source/version/permissions/network).' },
  { n: 8, id: 'api-security-hub', name: 'Centralized API & Security Hub', phase: 1, status: 'core-live', note: 'Connection registry with scopes/expiry/rotation status; secrets never in frontend/logs.' },
  { n: 9, id: 'device-orchestrator', name: 'Desktop & Device Orchestrator', phase: 5, status: 'planned', note: 'Ubuntu server control live via gateway; Windows/macOS need separate ALO Companion Agent.' },
  { n: 10, id: 'document-intelligence', name: 'Document Intelligence', phase: 4, status: 'planned', note: 'python-docx/openpyxl/python-pptx/pypdf + OCRmyPDF/Tesseract on Ubuntu worker.' },
  { n: 11, id: 'mobile-companion', name: 'Mobile Companion', phase: 5, status: 'core-live', note: 'Android bridge queue exists; call proxy stays opt-in with disclosure/consent.' },
  { n: 12, id: 'smart-home', name: 'Smart Home Intelligence', phase: 5, status: 'planned', note: 'Home Assistant/MQTT/ESPHome via MCP; verify device state after command.' },
  { n: 13, id: 'memory-identity', name: 'Personal Memory & Identity', phase: 1, status: 'core-live', note: '4 memory scopes, dedup, expiry, source attribution, deletion, export. Digital Twin never auto-transacts.' },
  { n: 14, id: 'browser-research', name: 'Browser & Research Intelligence', phase: 4, status: 'core-live', note: 'SSRF-safe inspector exists; clean-room/interoperability only for external code.' },
  { n: 15, id: 'multi-agent', name: 'Multi-Agent Intelligence', phase: 2, status: 'core-live', note: '9 specialist agents, separate tools/memory/limits; no permission inheritance.' },
  { n: 16, id: 'self-audit', name: 'Self-Audit AI', phase: 2, status: 'live', note: 'GET /security-audit: chain verify, auth mode, matrix, injection test.' },
  { n: 17, id: 'digital-twin', name: 'Digital Twin Profile', phase: 5, status: 'planned', note: 'Preferences/priorities learned, never financial/legal auto-commitments.' },
  { n: 18, id: 'project-intelligence', name: 'Project Intelligence', phase: 4, status: 'partial', note: 'MCP namespaces known; full dependency graph is Phase 4.' },
  { n: 19, id: 'infrastructure-brain', name: 'Infrastructure Brain', phase: 6, status: 'partial', note: 'Server A primary; Server B standby/heartbeat design in docs.' },
  { n: 20, id: 'ai-scheduler', name: 'AI Scheduler', phase: 4, status: 'planned', note: 'Resource-aware scheduling across Eco/Standard/Intensive modes.' },
  { n: 21, id: 'autonomous-backup', name: 'Autonomous Backup', phase: 6, status: 'core-live', note: 'Restic scripts in ubuntu/backup; restore test required before production claim.' },
  { n: 22, id: 'api-intelligence', name: 'API Intelligence', phase: 2, status: 'partial', note: 'Model router exists; failure fallback policy documented.' },
  { n: 23, id: 'knowledge-research', name: 'Knowledge Research', phase: 2, status: 'core-live', note: 'Grounded search with citations via existing assistant.' },
  { n: 24, id: 'workflow-composer', name: 'Workflow Composer', phase: 4, status: 'partial', note: 'Automation planner exists; NL→workflow hardening in Phase 4.' },
  { n: 25, id: 'emergency-recovery', name: 'Emergency Recovery', phase: 6, status: 'planned', note: 'Runbook + snapshot/rollback flow; drill required.' },
];

export const SECURITY_LAYERS = [
  '01 Zero Trust Identity', '02 MFA/Passkeys (token now; passkey Phase 1 Ubuntu)', '03 RBAC', '04 ABAC',
  '05 Capability Tokens', '06 Command Firewall (authorization matrix)', '07 Prompt Injection Guard',
  '08 MCP Gateway (allowlist namespaces)', '09 Skill Sandbox/Crucible', '10 Container Isolation (Ubuntu)',
  '11 Network Egress Control (allowlist)', '12 Secret Vault (env/systemd-creds, redacted)', '13 Filesystem Protection',
  '14 Database Least-Privilege', '15 Immutable Audit (hash-chain)', '16 Supply-Chain Security (SBOM/hash)',
  '17 Runtime Protection (health/integrity)', '18 Rate Limiting', '19 Disaster Recovery (Restic)',
  '20 Continuous Security Testing (tests/)',
];

export const ROADMAP = [
  { phase: 1, name: 'BRAHMA FOUNDATION', items: 'Ubuntu deployment, branding, authentication, security gateway, core API, database/memory, audit logging' },
  { phase: 2, name: 'INTELLIGENCE ENGINE', items: 'Local LLM, agent orchestration, skill registry, Crucible sandbox, MCP integration' },
  { phase: 3, name: 'VOICE & VISUAL SYSTEM', items: 'Voice assistant, FFT waveform, hardware assembler, screen recognition, holographic interface' },
  { phase: 4, name: 'AUTONOMOUS ENGINEERING', items: 'Auto-healing, code generation, repository intelligence, documents, workflows' },
  { phase: 5, name: 'DIGITAL TWIN ECOSYSTEM', items: 'Personal memory, mobile, desktop orchestration, smart home, maps/globe' },
  { phase: 6, name: 'PRODUCTION & HA', items: 'Server B, failover, disaster recovery, pen-test, benchmarking, acceptance' },
];

export const INTEGRATIONS = [
  { id: 'github', name: 'GitHub', capability: 'Repo, issues, PRs', permission: 'repo-read scoped token' },
  { id: 'spotify', name: 'Spotify', capability: 'Search/playback', permission: 'user-read-playback' },
  { id: 'home-assistant', name: 'Home Assistant', capability: 'Smart home', permission: 'local token, LAN only' },
  { id: 'google-workspace', name: 'Google Workspace', capability: 'Docs/calendar', permission: 'gmail.readonly etc. (opt-in OAuth)' },
  { id: 'openrouter', name: 'OpenRouter', capability: 'External models', permission: 'inference only' },
  { id: 'ollama', name: 'Ollama', capability: 'Local CPU models', permission: 'loopback only' },
  { id: 'browser', name: 'Browser', capability: 'Research', permission: 'SSRF-safe, untrusted content' },
  { id: 'postgresql', name: 'PostgreSQL', capability: 'Authorized queries', permission: 'least-privilege role' },
  { id: 'docker', name: 'Docker/Podman', capability: 'Isolated workers', permission: 'rootless only' },
  { id: 'linux', name: 'Linux', capability: 'Restricted ops via gateway', permission: 'matrix-gated, no root for AI' },
];
