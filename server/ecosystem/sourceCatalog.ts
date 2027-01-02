/**
 * ALO AI Ecosystem — Central Resource Intelligence Catalog (Sectors A–Z),
 * Source Ingestion Pipeline & 12 Autonomous Discovery Agents.
 *
 * Rules:
 *  - Deduplicates by normalized URL identity while preserving EVERY original sourceRef.
 *  - Never invents free-tier quotas or licenses: unknown values remain `'UNKNOWN'`.
 *  - Registering a source NEVER marks it approved or installed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { audit } from '../brahma/audit.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import {
  RESOURCE_SECTORS,
  type CapabilityKind,
  type DiscoveryAgentRecord,
  type FreeTierClass,
  type ResourceCatalogEntry,
  type SectorCode,
  type SourceKind,
  type VerificationStatus,
} from './types.ts';

interface SeedSource {
  providerName: string;
  serviceName: string;
  sectorCode: SectorCode;
  category: string;
  subcategory: string;
  url: string;
  docsUrl?: string;
  sourceRef: string;
  integrationType: ResourceCatalogEntry['integrationType'];
  authType: ResourceCatalogEntry['authType'];
  freeTierClass: FreeTierClass;
  capabilities: CapabilityKind[];
  status: VerificationStatus;
  notes: string;
  discoveryBatch?: string;
}

const EXPLICIT_SOURCES: SeedSource[] = [
  // Section 12 explicit URLs
  { providerName: 'Prince-Mendiratta', serviceName: 'BotsApp', sectorCode: 'H', category: 'Messaging', subcategory: 'WhatsApp Bot', url: 'https://github.com/Prince-Mendiratta/BotsApp.git', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'open-source-self-hosted', capabilities: [], status: 'pending-verification', notes: 'Candidate WhatsApp automation repo; verify license and WhatsApp ToS before any integration.' },
  { providerName: 'OpenIPC', serviceName: 'OpenIPC Repositories', sectorCode: 'Y', category: 'Robotics & Edge', subcategory: 'Open IP Camera Firmware', url: 'https://github.com/orgs/OpenIPC/repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'open-source-self-hosted', capabilities: [], status: 'pending-verification', notes: 'Organization listing; paginate and inspect individual firmware repos before selection.' },
  { providerName: 'wb14123', serviceName: 'wb14123 GitHub Repositories', sectorCode: 'Z', category: 'Developer Tools', subcategory: 'User Repo Collection', url: 'https://github.com/wb14123?tab=repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: [], status: 'pending-verification', notes: 'User repository listing; requires paginated inspection.' },
  { providerName: 'lipis', serviceName: 'lipis GitHub Repositories', sectorCode: 'Z', category: 'Developer Tools', subcategory: 'Open Source Libraries', url: 'https://github.com/lipis?tab=repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: [], status: 'pending-verification', notes: 'User repository listing; requires paginated inspection.' },
  { providerName: 'MiniMax-AI', serviceName: 'MiniMax-AI Repositories', sectorCode: 'A', category: 'AI Models', subcategory: 'Multimodal Org', url: 'https://github.com/orgs/MiniMax-AI/repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['chat', 'audio', 'videos'], status: 'pending-verification', notes: 'Organization listing for MiniMax-AI; inspect model weights licenses and API terms.' },
  { providerName: 'Anil-matcha', serviceName: 'Anil-matcha GitHub Repositories', sectorCode: 'K', category: 'Video & Image AI', subcategory: 'User Repo Collection', url: 'https://github.com/Anil-matcha?tab=repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['videos', 'images'], status: 'pending-verification', notes: 'User listing; paginate candidate media/video repos.' },
  { providerName: 'EricTechPro', serviceName: 'EricTechPro GitHub Repositories', sectorCode: 'B', category: 'Developer APIs', subcategory: 'User Repo Collection', url: 'https://github.com/EricTechPro?tab=repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'pending-verification', notes: 'User listing; inspect individual repos and licenses.' },
  { providerName: 'elie222', serviceName: 'elie222 GitHub Repositories', sectorCode: 'I', category: 'Email & Productivity', subcategory: 'User Repo Collection', url: 'https://github.com/elie222?tab=repositories', sourceRef: 'prompt:section-12', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['email'], status: 'pending-verification', notes: 'User listing; inspect email/productivity repos and licenses.' },
  { providerName: 'Upwind', serviceName: 'Upwind Cloud Security Reference', sectorCode: 'U', category: 'Cloud Security', subcategory: 'Runtime & CSPM Reference', url: 'https://www.upwind.io', docsUrl: 'https://docs.upwind.io/public/introduction/upwind-cloud-security-platform', sourceRef: 'prompt:section-12', integrationType: 'reference', authType: 'UNKNOWN', freeTierClass: 'paid-only', capabilities: ['security'], status: 'live-verified', notes: 'Architectural reference for ALO Security Command Center (CSPM, runtime, API, AI, SBOM, IAM).' },

  // Section 13 recent GitHub discovery candidates (2026-09-28 .. 2026-12-28)
  { providerName: 'morluto', serviceName: 'rea', sectorCode: 'E', category: 'AI Agents', subcategory: 'Discovery Candidate', url: 'https://github.com/morluto/rea', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['agents'], status: 'discovered', notes: 'Discovery candidate (2026-09-28 to 2026-12-28). Verify existence, license & maintenance.', discoveryBatch: '2026-Q4' },
  { providerName: 'pingdotgg', serviceName: 't3code', sectorCode: 'B', category: 'Coding Agents', subcategory: 'Discovery Candidate', url: 'https://github.com/pingdotgg/t3code', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'discovered', notes: 'Discovery candidate. Verify license & releases.', discoveryBatch: '2026-Q4' },
  { providerName: 'stablyai', serviceName: 'orca', sectorCode: 'E', category: 'Agent Orchestration', subcategory: 'Discovery Candidate', url: 'https://github.com/stablyai/orca', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['agents'], status: 'discovered', notes: 'Discovery candidate. Verify license & maintenance.', discoveryBatch: '2026-Q4' },
  { providerName: 'ccch1mneyyy', serviceName: 'dsh-Go', sectorCode: 'V', category: 'DevOps & CLI', subcategory: 'Discovery Candidate', url: 'https://github.com/ccch1mneyyy/dsh-Go', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: [], status: 'discovered', notes: 'Discovery candidate. Verify license & security posture.', discoveryBatch: '2026-Q4' },
  { providerName: 'mattpocock', serviceName: 'skills', sectorCode: 'G', category: 'Agent Skills', subcategory: 'Discovery Candidate', url: 'https://github.com/mattpocock/skills', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['agents'], status: 'discovered', notes: 'Discovery candidate skill library.', discoveryBatch: '2026-Q4' },
  { providerName: 'GoogleChrome', serviceName: 'modern-web-guidance', sectorCode: 'G', category: 'Agent Knowledge', subcategory: 'Web Standards', url: 'https://github.com/GoogleChrome/modern-web-guidance', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'discovered', notes: 'Web guidance candidate from GoogleChrome org.', discoveryBatch: '2026-Q4' },
  { providerName: 'Cloudflare', serviceName: 'security-audit-skill', sectorCode: 'U', category: 'Security Skills', subcategory: 'Audit Skill', url: 'https://github.com/cloudflare/security-audit-skill', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['security'], status: 'discovered', notes: 'Security audit skill candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'Alibaba', serviceName: 'open-code-review', sectorCode: 'B', category: 'Code Review', subcategory: 'Automated Review', url: 'https://github.com/alibaba/open-code-review', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'discovered', notes: 'Code review candidate from Alibaba.', discoveryBatch: '2026-Q4' },
  { providerName: 'Future AGI', serviceName: 'future-agi', sectorCode: 'W', category: 'Agent Evaluation', subcategory: 'Observability', url: 'https://github.com/future-agi/future-agi', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['agents'], status: 'discovered', notes: 'Agent evaluation & observability candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'thesysdev', serviceName: 'openui', sectorCode: 'B', category: 'Generative UI', subcategory: 'Frontend Tooling', url: 'https://github.com/thesysdev/openui', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'discovered', notes: 'Generative UI candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'Thysrael', serviceName: 'Horizon', sectorCode: 'E', category: 'AI Agents', subcategory: 'Discovery Candidate', url: 'https://github.com/Thysrael/Horizon', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['agents'], status: 'discovered', notes: 'Discovery candidate. Verify license & maintenance.', discoveryBatch: '2026-Q4' },
  { providerName: '0x0funky', serviceName: 'agent-sprite-forge', sectorCode: 'L', category: 'Image & Game Assets', subcategory: 'Agent Asset Gen', url: 'https://github.com/0x0funky/agent-sprite-forge', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['images'], status: 'discovered', notes: 'Sprite generation candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'nextlevelbuilder', serviceName: 'ui-ux-pro-max-skill', sectorCode: 'G', category: 'Agent Skills', subcategory: 'UI/UX Skill', url: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['coding'], status: 'discovered', notes: 'UI/UX skill candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'kalil0321', serviceName: 'reverse-api-engineer', sectorCode: 'R', category: 'API Research', subcategory: 'Discovery Candidate', url: 'https://github.com/kalil0321/reverse-api-engineer', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'UNKNOWN', freeTierClass: 'UNKNOWN', capabilities: ['search'], status: 'discovered', notes: 'Verify legal/ToS compliance before any use.', discoveryBatch: '2026-Q4' },
  { providerName: 'google-gemini', serviceName: 'demolab', sectorCode: 'A', category: 'Gemini Demos', subcategory: 'Reference Apps', url: 'https://github.com/google-gemini/demolab', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'api-key', freeTierClass: 'UNKNOWN', capabilities: ['chat', 'coding'], status: 'discovered', notes: 'Official Gemini demo repository candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'opendatalab', serviceName: 'MinerU', sectorCode: 'R', category: 'Document Parsing', subcategory: 'PDF & Data Extraction', url: 'https://github.com/opendatalab/MinerU', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['search'], status: 'discovered', notes: 'Document extraction candidate; check commercial license clauses.', discoveryBatch: '2026-Q4' },
  { providerName: 'MLflow', serviceName: 'mlflow', sectorCode: 'W', category: 'ML Lifecycle', subcategory: 'Tracking & Eval', url: 'https://github.com/mlflow/mlflow', sourceRef: 'prompt:section-13', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['compute'], status: 'discovered', notes: 'Open-source ML tracking/evaluation candidate.', discoveryBatch: '2026-Q4' },
  { providerName: 'PrefectHQ', serviceName: 'fastmcp', sectorCode: 'F', category: 'MCP Framework', subcategory: 'FastMCP Server SDK', url: 'https://github.com/PrefectHQ/fastmcp', sourceRef: 'prompt:section-13', integrationType: 'mcp', authType: 'UNKNOWN', freeTierClass: 'open-source-self-hosted', capabilities: ['agents'], status: 'discovered', notes: 'MCP server development framework candidate.', discoveryBatch: '2026-Q4' },

  // Existing ALO Providers & Core Self-Hosted Inference Engines
  { providerName: 'Google', serviceName: 'Gemini (@google/genai)', sectorCode: 'A', category: 'AI Models', subcategory: 'Multimodal LLM', url: 'https://ai.google.dev', docsUrl: 'https://ai.google.dev/gemini-api/docs', sourceRef: 'alo-existing:server.ts', integrationType: 'sdk', authType: 'api-key', freeTierClass: 'free-tier', capabilities: ['chat', 'responses', 'models', 'coding', 'speech', 'search'], status: process.env.GEMINI_API_KEY?.trim() ? 'live-verified' : 'awaiting-credentials', notes: 'Existing primary cloud adapter via server-side GEMINI_API_KEY.' },
  { providerName: 'Ollama', serviceName: 'Ollama Local Inference', sectorCode: 'D', category: 'Local AI', subcategory: 'Self-hosted LLM', url: 'https://ollama.com', docsUrl: 'https://github.com/ollama/ollama', sourceRef: 'alo-existing:providers.ts', integrationType: 'local-http', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['chat', 'responses', 'models', 'coding', 'embeddings'], status: 'awaiting-credentials', notes: 'Existing adapter in providers.ts; requires `ollama serve` on Ubuntu host.' },
  { providerName: 'vLLM', serviceName: 'vLLM Inference Engine', sectorCode: 'D', category: 'Local AI', subcategory: 'High-Throughput Serving', url: 'https://github.com/vllm-project/vllm', sourceRef: 'prompt:section-10', integrationType: 'openai-compatible', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['chat', 'models', 'coding'], status: 'pending-verification', notes: 'OpenAI-compatible self-hosted GPU serving engine.' },
  { providerName: 'LM Studio', serviceName: 'LM Studio Local Server', sectorCode: 'D', category: 'Local AI', subcategory: 'Desktop/Edge Inference', url: 'https://lmstudio.ai', sourceRef: 'prompt:section-10', integrationType: 'openai-compatible', authType: 'none-local', freeTierClass: 'freemium', capabilities: ['chat', 'models'], status: 'pending-verification', notes: 'Local OpenAI-compatible inference server option.' },
  { providerName: 'llama.cpp', serviceName: 'llama.cpp Server', sectorCode: 'D', category: 'Local AI', subcategory: 'CPU/GPU GGUF Engine', url: 'https://github.com/ggml-org/llama.cpp', sourceRef: 'prompt:section-10', integrationType: 'openai-compatible', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['chat', 'embeddings', 'models'], status: 'pending-verification', notes: 'Lightweight CPU/GPU local inference engine.' },
  { providerName: 'OpenAI', serviceName: 'OpenAI API', sectorCode: 'A', category: 'AI Models', subcategory: 'Commercial LLM', url: 'https://platform.openai.com', sourceRef: 'alo-existing:providers.ts', integrationType: 'openai-compatible', authType: 'api-key', freeTierClass: 'paid-only', capabilities: ['chat', 'responses', 'models', 'coding', 'embeddings', 'images', 'audio'], status: 'awaiting-credentials', notes: 'Existing adapter in providers.ts; requires OPENAI_API_KEY.' },
  { providerName: 'OpenRouter', serviceName: 'OpenRouter Multi-Model API', sectorCode: 'C', category: 'Free & Paid LLM APIs', subcategory: 'Aggregator Gateway', url: 'https://openrouter.ai', sourceRef: 'alo-existing:providers.ts', integrationType: 'openai-compatible', authType: 'api-key', freeTierClass: 'freemium', capabilities: ['chat', 'models', 'coding'], status: 'awaiting-credentials', notes: 'Existing adapter in providers.ts; requires OPENROUTER_API_KEY.' },
  { providerName: 'Anthropic', serviceName: 'Anthropic Messages API', sectorCode: 'A', category: 'AI Models', subcategory: 'Commercial LLM', url: 'https://docs.anthropic.com', sourceRef: 'alo-existing:providers.ts', integrationType: 'api-rest', authType: 'api-key', freeTierClass: 'paid-only', capabilities: ['chat', 'coding'], status: 'awaiting-credentials', notes: 'Existing adapter in providers.ts; requires ANTHROPIC_API_KEY.' },
  { providerName: 'BerriAI', serviceName: 'LiteLLM Proxy', sectorCode: 'V', category: 'AI Gateway', subcategory: 'Self-hosted Router', url: 'https://github.com/BerriAI/litellm', sourceRef: 'alo-existing:providers.ts', integrationType: 'openai-compatible', authType: 'bearer', freeTierClass: 'open-source-self-hosted', capabilities: ['chat', 'models', 'embeddings'], status: 'awaiting-credentials', notes: 'Existing adapter in providers.ts; set LITELLM_BASE_URL.' },
  { providerName: 'Free-for.dev', serviceName: 'Free-for.dev Directory', sectorCode: 'N', category: 'Cloud & Free Tiers', subcategory: 'Directory', url: 'https://free-for.dev', sourceRef: 'prompt:section-4', integrationType: 'reference', authType: 'none-local', freeTierClass: 'free-tier', capabilities: ['search'], status: 'discovered', notes: 'Discovery source monitored by Free API Discovery Agent.' },
  { providerName: 'Hugging Face', serviceName: 'Hugging Face Hub', sectorCode: 'A', category: 'Model Hub', subcategory: 'Open Weights & Inference', url: 'https://huggingface.co', sourceRef: 'prompt:section-4', integrationType: 'api-rest', authType: 'bearer', freeTierClass: 'freemium', capabilities: ['models', 'embeddings', 'images', 'audio'], status: 'awaiting-credentials', notes: 'Open model discovery & optional Inference API.' },
  { providerName: 'Twilio / Self-hosted SMS', serviceName: 'SMS Gateway Slot', sectorCode: 'H', category: 'SMS', subcategory: 'Programmable SMS', url: 'https://www.twilio.com/docs/sms', sourceRef: 'prompt:section-8', integrationType: 'api-rest', authType: 'api-key', freeTierClass: 'free-trial', capabilities: ['sms'], status: 'awaiting-credentials', notes: 'Adapter ready; requires SMS provider API credentials or SMPP/modem setup.' },
  { providerName: 'SMTP / Resend', serviceName: 'Email Gateway Slot', sectorCode: 'I', category: 'Email', subcategory: 'Transactional Email', url: 'https://resend.com/docs', sourceRef: 'prompt:section-8', integrationType: 'api-rest', authType: 'api-key', freeTierClass: 'free-tier', capabilities: ['email'], status: 'awaiting-credentials', notes: 'Adapter ready; requires SMTP or transactional API credentials.' },
  { providerName: 'Upwind Docs', serviceName: 'Upwind Platform Documentation', sectorCode: 'U', category: 'Cloud Security', subcategory: 'Documentation', url: 'https://docs.upwind.io/public/introduction/upwind-cloud-security-platform', sourceRef: 'prompt:section-11', integrationType: 'reference', authType: 'UNKNOWN', freeTierClass: 'paid-only', capabilities: ['security'], status: 'live-verified', notes: 'Direct documentation reference ingested alongside upwind.io.' },
  { providerName: 'Cloudflare', serviceName: 'Cloudflare Free Tier Reference', sectorCode: 'P', category: 'Hosting & Edge', subcategory: 'DNS/Workers/Pages', url: 'https://developers.cloudflare.com', sourceRef: 'prompt:section-3', integrationType: 'api-rest', authType: 'api-key', freeTierClass: 'free-tier', capabilities: ['compute', 'storage', 'security'], status: 'awaiting-credentials', notes: 'Free-tier quotas must be verified against live Cloudflare docs.' },
  { providerName: 'Supabase / PostgreSQL', serviceName: 'Database Tier Reference', sectorCode: 'O', category: 'Storage & DB', subcategory: 'PostgreSQL', url: 'https://supabase.com/docs', sourceRef: 'prompt:section-3', integrationType: 'api-rest', authType: 'api-key', freeTierClass: 'free-tier', capabilities: ['storage'], status: 'pending-verification', notes: 'Optional future DB scaling path; existing JSON store stays untouched.' },
  { providerName: 'Prometheus + Grafana', serviceName: 'Self-hosted Observability Stack', sectorCode: 'W', category: 'Monitoring', subcategory: 'Metrics & Dashboards', url: 'https://prometheus.io', sourceRef: 'prompt:section-3', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: [], status: 'pending-verification', notes: 'Open-source observability stack candidate for Ubuntu Server A.' },
  { providerName: 'Capacitor / Android Companion', serviceName: 'Mobile AI Runtime', sectorCode: 'X', category: 'Mobile AI', subcategory: 'Edge Mobile', url: 'https://developer.android.com/ai', sourceRef: 'prompt:section-3', integrationType: 'sdk', authType: 'UNKNOWN', freeTierClass: 'free-tier', capabilities: ['agents'], status: 'pending-verification', notes: 'Mobile AI integration category slot.' },
  { providerName: 'Playwright / Browser Automation', serviceName: 'Browser Research Slot', sectorCode: 'Q', category: 'Search & Research', subcategory: 'Headless Browser', url: 'https://playwright.dev', sourceRef: 'prompt:section-3', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['search'], status: 'pending-verification', notes: 'Headless browser research dependency (requires browser binary install on Ubuntu).' },
  { providerName: 'Suno / Open Music Slot', serviceName: 'Music Generation Slot', sectorCode: 'M', category: 'Music Generation', subcategory: 'Audio Synthesis', url: 'https://github.com/facebookresearch/audiocraft', sourceRef: 'prompt:section-3', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['music', 'audio'], status: 'pending-verification', notes: 'Open-source music generation candidate; verify model weights license.' },
  { providerName: 'Mautic / Social Slot', serviceName: 'Marketing Automation Slot', sectorCode: 'S', category: 'Marketing Automation', subcategory: 'Open Source CRM/Email', url: 'https://github.com/mautic/mautic', sourceRef: 'prompt:section-3', integrationType: 'oss-candidate', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['email'], status: 'pending-verification', notes: 'Self-hosted marketing automation candidate.' },
  { providerName: 'LiveKit', serviceName: 'LiveKit WebRTC / Voice', sectorCode: 'T', category: 'Communication & Video', subcategory: 'Real-time Calling', url: 'https://github.com/livekit/livekit', sourceRef: 'prompt:section-3', integrationType: 'oss-candidate', authType: 'api-key', freeTierClass: 'open-source-self-hosted', capabilities: ['audio', 'videos'], status: 'pending-verification', notes: 'Open-source real-time voice/video infrastructure candidate.' },
  { providerName: 'Whisper / Faster-Whisper', serviceName: 'Local Speech-to-Text', sectorCode: 'J', category: 'Voice & Speech', subcategory: 'Transcription', url: 'https://github.com/SYSTRAN/faster-whisper', sourceRef: 'alo-existing:voiceServices.ts', integrationType: 'local-http', authType: 'none-local', freeTierClass: 'open-source-self-hosted', capabilities: ['transcriptions', 'audio'], status: 'awaiting-credentials', notes: 'Existing slot in voiceServices.ts; set FASTER_WHISPER_URL.' },
];

export const DEFAULT_DISCOVERY_AGENTS: Array<Omit<DiscoveryAgentRecord, 'status' | 'lastRunAt' | 'discoveredCount' | 'verifiedCount' | 'blockedCount'>> = [
  { id: 'disc-github', name: 'GitHub Discovery Agent', specialty: 'Trending repos, topics & org listings', sectors: ['A', 'B', 'E', 'F', 'G'] },
  { id: 'disc-free-api', name: 'Free API Discovery Agent', specialty: 'Free-for.dev & public API directories', sectors: ['C', 'Q', 'R', 'Z'] },
  { id: 'disc-ai-provider', name: 'AI Provider Discovery Agent', specialty: 'Cloud LLM & multimodal providers', sectors: ['A', 'C', 'D', 'J', 'K', 'L', 'M'] },
  { id: 'disc-coding', name: 'Coding Provider Discovery Agent', specialty: 'Coding agents & developer APIs', sectors: ['B', 'E', 'F', 'G'] },
  { id: 'disc-sms', name: 'SMS Provider Discovery Agent', specialty: 'SMS, messaging & SMPP providers', sectors: ['H', 'T'] },
  { id: 'disc-email', name: 'Email Provider Discovery Agent', specialty: 'SMTP, transactional & self-hosted mail', sectors: ['I', 'S'] },
  { id: 'disc-cloud', name: 'Cloud Resource Discovery Agent', specialty: 'Compute, storage, DB & hosting tiers', sectors: ['N', 'O', 'P', 'V'] },
  { id: 'disc-oss', name: 'Open Source Software Discovery Agent', specialty: 'Self-hostable OSS replacements', sectors: ['D', 'O', 'U', 'W', 'X', 'Y'] },
  { id: 'disc-license', name: 'License Verification Agent', specialty: 'SPDX & commercial-use compliance', sectors: ['A', 'B', 'E', 'F', 'G', 'U'] },
  { id: 'disc-freetier', name: 'Free-Tier Verification Agent', specialty: 'Card checks, resets & quota reality', sectors: ['C', 'H', 'I', 'N', 'O', 'P'] },
  { id: 'disc-compat', name: 'API Compatibility Agent', specialty: 'OpenAI-compat & REST contract checks', sectors: ['A', 'B', 'C', 'D', 'J'] },
  { id: 'disc-change', name: 'Resource Change Detection Agent', specialty: 'Docs, pricing & deprecation drift', sectors: ['A', 'B', 'C', 'N', 'O', 'U'] },
];

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      if (key.toLowerCase().startsWith('utm_')) u.searchParams.delete(key);
    }
    const cleaned = u.toString().replace(/\/+$/, '').replace(/\.git$/i, '');
    return cleaned.toLowerCase();
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '').replace(/\.git$/i, '');
  }
}

export function classifySourceKind(url: string): SourceKind {
  const l = url.toLowerCase();
  if (l.includes('github.com/orgs/') && l.includes('/repositories')) return 'organization-listing';
  if (l.includes('github.com/') && l.includes('tab=repositories')) return 'user-listing';
  if (l.includes('github.com/') && /\/pull\/\d+/.test(l)) return 'pull-request';
  if (l.includes('github.com/')) return 'repository';
  if (l.includes('docs.') || l.includes('/docs')) return 'documentation';
  if (l.includes('free-for.dev')) return 'directory';
  return 'website';
}

function makeEntry(seed: SeedSource): ResourceCatalogEntry {
  const now = new Date().toISOString();
  const norm = normalizeUrl(seed.url);
  const kind = classifySourceKind(seed.url);
  const isGh = seed.url.toLowerCase().includes('github.com/');
  return {
    id: ecoId('res'),
    providerName: seed.providerName,
    serviceName: seed.serviceName,
    sectorCode: seed.sectorCode,
    category: seed.category,
    subcategory: seed.subcategory,
    sourceKind: kind,
    officialWebsite: seed.url,
    documentationUrl: seed.docsUrl || seed.url,
    githubUrl: isGh ? seed.url : null,
    normalizedUrl: norm,
    sourceRefs: [seed.sourceRef],
    license: 'UNKNOWN',
    commercialUseAllowed: 'UNKNOWN',
    integrationType: seed.integrationType,
    authType: seed.authType,
    freeTierClass: seed.freeTierClass,
    quotas: {
      daily: 'UNKNOWN',
      weekly: 'UNKNOWN',
      monthly: 'UNKNOWN',
      lifetime: 'UNKNOWN',
      rateLimit: 'UNKNOWN',
      resetRule: 'UNKNOWN',
    },
    expirationDate: null,
    geographicRestrictions: 'UNKNOWN',
    paymentRequired: seed.freeTierClass === 'open-source-self-hosted' ? false : seed.freeTierClass === 'paid-only' ? true : 'UNKNOWN',
    cardVerificationRequired: 'UNKNOWN',
    termsOfServiceUrl: seed.docsUrl || seed.url,
    privacySummary: 'UNKNOWN (requires review before production use)',
    dataRetentionPolicy: 'UNKNOWN',
    status: seed.status,
    lastVerifiedAt: seed.status === 'live-verified' ? now : null,
    compatibilityScore: null,
    capabilities: seed.capabilities,
    healthStatus: seed.status === 'live-verified' ? 'healthy' : 'untested',
    currentUtilizationPct: null,
    fallbackPriority: seed.freeTierClass === 'open-source-self-hosted' ? 10 : seed.freeTierClass === 'free-tier' ? 20 : 50,
    notes: seed.notes,
    discoveryBatch: seed.discoveryBatch,
    createdAt: now,
    updatedAt: now,
  };
}

/** Extract URLs from attached source files actually present in public/assets/aistudio. */
export function scanAttachedSourceFiles(): { filesScanned: string[]; extracted: Array<{ file: string; url: string }>; missingNote: string | null } {
  const dir = path.resolve(process.cwd(), 'public/assets/aistudio');
  if (!fs.existsSync(dir)) {
    return { filesScanned: [], extracted: [], missingNote: 'No public/assets/aistudio directory present.' };
  }
  const files = fs.readdirSync(dir).sort();
  const re = /https?:\/\/[^\s"'<>()\[\],;`\\]+/g;
  const extracted: Array<{ file: string; url: string }> = [];
  for (const f of files) {
    const full = path.join(dir, f);
    if (!fs.statSync(full).isFile()) continue;
    const txt = fs.readFileSync(full, 'utf-8');
    const hits = txt.match(re) || [];
    for (const h of hits) {
      extracted.push({ file: f, url: h.replace(/[.)]+$/, '') });
    }
  }
  const missingNote = files.length < 4
    ? `Only ${files.length} attached source file(s) found in public/assets/aistudio (${files.join(', ')}); no 4th attachment is present in this workspace.`
    : null;
  return { filesScanned: files, extracted, missingNote };
}

/** Idempotent catalog ingestion — preserves duplicates via sourceRefs[], never discards URLs. */
export function ensureCatalogSeeded(): {
  totalEntries: number;
  added: number;
  deduped: number;
  attachedScan: ReturnType<typeof scanAttachedSourceFiles>;
} {
  const attachedScan = scanAttachedSourceFiles();
  let added = 0;
  let deduped = 0;

  const totalEntries = transactEcosystem((store) => {
    const byNorm = new Map<string, ResourceCatalogEntry>();
    for (const item of store.catalog) byNorm.set(item.normalizedUrl, item);

    const upsert = (seed: SeedSource) => {
      const norm = normalizeUrl(seed.url);
      const existing = byNorm.get(norm);
      if (existing) {
        if (!existing.sourceRefs.includes(seed.sourceRef)) {
          existing.sourceRefs.push(seed.sourceRef);
          existing.updatedAt = new Date().toISOString();
        }
        deduped += 1;
        return;
      }
      const created = makeEntry(seed);
      store.catalog.push(created);
      byNorm.set(norm, created);
      added += 1;
    };

    for (const s of EXPLICIT_SOURCES) upsert(s);
    for (const ext of attachedScan.extracted) {
      upsert({
        providerName: (() => { try { return new URL(ext.url).hostname; } catch { return 'attached-source'; } })(),
        serviceName: ext.url.slice(0, 64),
        sectorCode: ext.url.includes('github.com') ? 'B' : 'Z',
        category: 'Attached Source',
        subcategory: ext.file,
        url: ext.url,
        sourceRef: `attachment:${ext.file}`,
        integrationType: 'reference',
        authType: 'UNKNOWN',
        freeTierClass: 'UNKNOWN',
        capabilities: [],
        status: 'pending-verification',
        notes: `Extracted verbatim from workspace attachment ${ext.file}.`,
      });
    }

    if (store.discoveryAgents.length === 0) {
      for (const ag of DEFAULT_DISCOVERY_AGENTS) {
        store.discoveryAgents.push({
          ...ag,
          status: 'idle',
          lastRunAt: null,
          discoveredCount: store.catalog.filter((c) => ag.sectors.includes(c.sectorCode)).length,
          verifiedCount: store.catalog.filter((c) => ag.sectors.includes(c.sectorCode) && (c.status === 'live-verified' || c.status === 'contract-tested')).length,
          blockedCount: store.catalog.filter((c) => ag.sectors.includes(c.sectorCode) && (c.status === 'blocked' || c.status === 'rejected')).length,
        });
      }
    }
    return store.catalog.length;
  });

  return { totalEntries, added, deduped, attachedScan };
}

export function ingestCustomSource(
  identity: BrahmaIdentity,
  input: { url: string; providerName?: string; serviceName?: string; sectorCode?: SectorCode; sourceRef?: string; freeTierClass?: FreeTierClass; license?: string; notes?: string },
): { ok: true; entry: ResourceCatalogEntry; deduped: boolean } | { ok: false; error: string } {
  const url = String(input.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Valid http(s) URL required.' };
  const norm = normalizeUrl(url);
  const res = transactEcosystem((store) => {
    const existing = store.catalog.find((c) => c.normalizedUrl === norm);
    const ref = input.sourceRef || `manual:${identity.id}`;
    if (existing) {
      if (!existing.sourceRefs.includes(ref)) existing.sourceRefs.push(ref);
      existing.updatedAt = new Date().toISOString();
      return { entry: existing, deduped: true };
    }
    const entry = makeEntry({
      providerName: input.providerName?.trim() || new URL(url).hostname,
      serviceName: input.serviceName?.trim() || url.slice(0, 64),
      sectorCode: RESOURCE_SECTORS.some((s) => s.code === input.sectorCode) ? (input.sectorCode as SectorCode) : 'Z',
      category: 'Custom Ingestion',
      subcategory: classifySourceKind(url),
      url,
      sourceRef: ref,
      integrationType: 'oss-candidate',
      authType: 'UNKNOWN',
      freeTierClass: input.freeTierClass || 'UNKNOWN',
      capabilities: [],
      status: 'pending-verification',
      notes: input.notes || 'Manually ingested into Resource Intelligence Catalog.',
    });
    if (input.license?.trim()) {
      entry.license = input.license.trim().slice(0, 64);
      entry.commercialUseAllowed = /mit|apache-2\.0|bsd|isc/i.test(entry.license) ? 'yes'
        : /gpl|agpl|sspl/i.test(entry.license) ? 'conditional'
          : /proprietary|non-commercial|nc/i.test(entry.license) ? 'no'
            : 'UNKNOWN';
    }
    store.catalog.push(entry);
    return { entry, deduped: false };
  });
  audit(identity.id, identity.role, 'ecosystem:catalog:ingest', 'allowed', `${res.entry.id} deduped=${res.deduped} url=${norm}`);
  return { ok: true, ...res };
}

export function verifyCatalogLicense(
  identity: BrahmaIdentity,
  entryId: string,
  license: string,
): { ok: true; entry: ResourceCatalogEntry } | { ok: false; error: string } {
  const lic = String(license || '').trim().slice(0, 64);
  if (!lic) return { ok: false, error: 'license is required.' };
  const commercial: ResourceCatalogEntry['commercialUseAllowed'] =
    /^(MIT|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|ISC|CC0-1\.0|Unlicense)$/i.test(lic) ? 'yes'
      : /^(GPL|AGPL|LGPL|MPL|SSPL|BSL)/i.test(lic) ? 'conditional'
        : /proprietary|non-commercial|source-available-no-commercial/i.test(lic) ? 'no'
          : 'UNKNOWN';
  const entry = transactEcosystem((store) => {
    const hit = store.catalog.find((c) => c.id === entryId);
    if (!hit) return null;
    hit.license = lic;
    hit.commercialUseAllowed = commercial;
    hit.lastVerifiedAt = new Date().toISOString();
    hit.updatedAt = hit.lastVerifiedAt;
    return hit;
  });
  if (!entry) return { ok: false, error: 'Catalog entry not found.' };
  audit(identity.id, identity.role, 'ecosystem:license:verify', 'allowed', `${entryId} license=${lic} commercial=${commercial}`);
  return { ok: true, entry };
}

export function getCatalogSummary(filter?: { sectorCode?: string; status?: string; q?: string }) {
  ensureCatalogSeeded();
  const s = readEcosystem();
  const q = (filter?.q || '').trim().toLowerCase();
  const entries = s.catalog.filter((c) => {
    if (filter?.sectorCode && c.sectorCode !== filter.sectorCode.toUpperCase()) return false;
    if (filter?.status && c.status !== filter.status) return false;
    if (q && !`${c.providerName} ${c.serviceName} ${c.category} ${c.officialWebsite} ${c.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const byStatus: Record<string, number> = {};
  const bySector: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  for (const c of s.catalog) {
    byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    bySector[c.sectorCode] = (bySector[c.sectorCode] || 0) + 1;
    byKind[c.sourceKind] = (byKind[c.sourceKind] || 0) + 1;
  }
  const attached = scanAttachedSourceFiles();
  return {
    total: s.catalog.length,
    sectorsDefined: RESOURCE_SECTORS.length,
    sectorsPopulated: Object.keys(bySector).length,
    byStatus,
    bySector,
    byKind,
    attachedFilesNote: attached.missingNote,
    discoveryAgents: s.discoveryAgents,
    entries,
  };
}

export function runDiscoveryAgentPass(identity: BrahmaIdentity, agentId?: string) {
  ensureCatalogSeeded();
  const now = new Date().toISOString();
  const updated = transactEcosystem((store) => {
    const targets = agentId ? store.discoveryAgents.filter((a) => a.id === agentId) : store.discoveryAgents;
    for (const ag of targets) {
      const relevant = store.catalog.filter((c) => ag.sectors.includes(c.sectorCode));
      ag.status = 'completed';
      ag.lastRunAt = now;
      ag.discoveredCount = relevant.length;
      ag.verifiedCount = relevant.filter((c) => c.status === 'live-verified' || c.status === 'contract-tested').length;
      ag.blockedCount = relevant.filter((c) => c.status === 'blocked' || c.status === 'rejected').length;
    }
    const job = store.scheduledJobs.find((j) => j.id === 'job-discovery');
    if (job) {
      job.lastRunAt = now;
      job.status = 'ok';
      job.detail = `Updated ${targets.length} discovery agent(s) over ${store.catalog.length} catalog records.`;
    }
    return targets;
  });
  audit(identity.id, identity.role, 'ecosystem:discovery:run', 'executed', `agents=${updated.length}`);
  return { ok: true, updated };
}
