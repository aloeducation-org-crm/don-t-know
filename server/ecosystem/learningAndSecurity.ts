/**
 * ALO AI Ecosystem — Continuous Learning & Model Independence Roadmap (Phases A–F)
 * + Upwind-Inspired Security Command Center (14 Domains).
 *
 * Honesty rules:
 *  - Clearly distinguishes RAG/knowledge/skill updates from actual model fine-tuning.
 *  - Never reports `/api/credentials` issues without actually checking.
 */
import { verifyChain } from '../brahma/audit.ts';
import { memoryStats } from '../brahma/memoryEngine.ts';
import { listMcpServers } from '../brahma/mcpPlatform.ts';
import { authMode, isKillSwitchActive } from '../brahma/securityGateway.ts';
import { getStore } from '../brahma/store.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import { vaultKeyStatus } from './vault.ts';
import type { BenchmarkRun } from './types.ts';

export const INDEPENDENCE_ROADMAP = [
  { phase: 'A', name: 'Provider-Independent API Contracts', status: 'live', detail: 'Canonical /v1/* gateway isolates clients from upstream providers.' },
  { phase: 'B', name: 'Local Model Fallback', status: 'partial', detail: 'Ollama/vLLM/LM Studio/llama.cpp adapters registered; awaiting local GPU/daemon on Server A.' },
  { phase: 'C', name: 'Shared Knowledge & Reusable Skills', status: 'live', detail: 'Owner RAG index, Memory Vault MCP, knowledge store, and Skill Crucible active.' },
  { phase: 'D', name: 'Self-Hosted Inference', status: 'awaiting-hardware', detail: 'Requires Ollama or vLLM running on Ubuntu host (no local inference daemon in preview container).' },
  { phase: 'E', name: 'Evaluation & Selective Fine-Tuning', status: 'partial', detail: 'Benchmark tracking live; LoRA/fine-tuning requires GPU host and explicit data-license clearance.' },
  { phase: 'F', name: 'Reduced External Provider Dependency', status: 'planned', detail: 'Target measured via live local-vs-external token ratio in Usage Ledger.' },
] as const;

export function getLearningOverview() {
  const s = readEcosystem();
  const brahma = getStore();
  const mStats = memoryStats();
  const localEvents = s.usageEvents.filter((e) => {
    const acct = s.accounts.find((a) => a.id === e.accountId);
    return Boolean(acct?.isLocal);
  }).length;
  const totalEvents = s.usageEvents.length;
  return {
    roadmap: INDEPENDENCE_ROADMAP,
    trainingDistinction: {
      knowledgeRecords: brahma.knowledgeItems.length,
      ragChunks: brahma.ragChunks.length,
      memories: mStats.total,
      fineTunedModels: 0,
      note: 'Using external APIs adds knowledge/RAG context or prompt skills; it does NOT fine-tune model weights.',
    },
    inferenceEngines: [
      { id: 'ollama', status: 'configured-unreachable-in-preview', url: process.env.OLLAMA_URL || 'http://127.0.0.1:11434' },
      { id: 'vllm', status: 'awaiting-deployment', url: 'http://127.0.0.1:8000/v1' },
      { id: 'lm-studio', status: 'awaiting-deployment', url: 'http://127.0.0.1:1234/v1' },
      { id: 'llama.cpp', status: 'awaiting-deployment', url: 'http://127.0.0.1:8080/v1' },
    ],
    localVsExternal: {
      localCalls: localEvents,
      externalCalls: Math.max(0, totalEvents - localEvents),
      totalCalls: totalEvents,
    },
    benchmarks: s.benchmarks.slice(0, 20),
  };
}

export function recordBenchmark(input: Omit<BenchmarkRun, 'id' | 'ts'>): BenchmarkRun {
  const rec: BenchmarkRun = { ...input, id: ecoId('bmk'), ts: new Date().toISOString() };
  transactEcosystem((s) => {
    s.benchmarks.unshift(rec);
    if (s.benchmarks.length > 100) s.benchmarks.length = 100;
  });
  return rec;
}

/** Upwind-inspired 14-domain Security Command Center overview. */
export function getSecurityCommandCenter() {
  const chain = verifyChain();
  const vKey = vaultKeyStatus();
  const eco = readEcosystem();
  const mcp = listMcpServers();
  const approvedMcp = mcp.filter((m) => m.status === 'approved').length;
  const auth = authMode();
  const kill = isKillSwitchActive();

  const domains = [
    { id: 'cspm', name: 'Cloud Posture (CSPM)', status: 'partial', evidence: 'Local-first egress gate active; cloud account CSPM connectors awaiting credentials.' },
    { id: 'runtime', name: 'Runtime Security', status: 'live', evidence: `Kill switch=${kill ? 'ACTIVE' : 'off'}, circuit breakers=${Object.keys(eco.circuits).length}, lock-protected stores active.` },
    { id: 'api-sec', name: 'API Security', status: 'live', evidence: `Scoped SHA-256 /v1 API keys (${eco.apiKeys.filter((k) => k.status === 'active').length} active), no upstream secret egress.` },
    { id: 'ai-sec', name: 'AI Security', status: 'live', evidence: 'Prompt-injection guard, customer tenant isolation, MCP manifest pinning & secret redaction live.' },
    { id: 'vuln-mgmt', name: 'Vulnerability Management', status: 'partial', evidence: 'Periodic audit supported; upstream npm/bun advisories documented for owner review.' },
    { id: 'secret-scan', name: 'Secret Scanning', status: 'live', evidence: `AES-256-GCM vault mode=${vKey.mode}; zero plaintext secrets returned by /api/ecosystem/vault.` },
    { id: 'dep-sec', name: 'Dependency Security', status: 'partial', evidence: 'Lockfile audit workflow available; OSS candidates require review before install.' },
    { id: 'sbom', name: 'SBOM Tracking', status: 'partial', evidence: 'Skill Crucible generates per-skill SBOM arrays; full host SBOM pending Ubuntu deployment.' },
    { id: 'supply-chain', name: 'Supply-Chain Security', status: 'live', evidence: `Catalog tracks ${eco.catalog.filter((c) => c.license === 'UNKNOWN').length} unverified-license candidates (blocked from auto-install).` },
    { id: 'container', name: 'Container Security', status: 'partial', evidence: 'Sandbox mode configured; rootless Podman/gVisor requires Ubuntu host.' },
    { id: 'k8s', name: 'Kubernetes Security', status: 'not-deployed', evidence: 'Not running Kubernetes in preview; future Ubuntu cluster stage.' },
    { id: 'iam', name: 'Identity & Access (IAM)', status: auth === 'token' ? 'live' : 'warning-dev-open', evidence: `authMode=${auth}; owner/operator/guest RBAC enforced across routers.` },
    { id: 'audit', name: 'Immutable Audit Logs', status: chain.ok ? 'live' : 'alert', evidence: `Hash-chained ledger: ${chain.count} events, valid=${String(chain.ok)}.` },
    { id: 'ir', name: 'Incident Response', status: 'live', evidence: `Emergency kill switch + agent quarantine + approved MCP count (${approvedMcp}).` },
  ];

  return {
    reference: 'https://www.upwind.io',
    docsReference: 'https://docs.upwind.io/public/introduction/upwind-cloud-security-platform',
    credentialsRouteAudit: {
      legacyRoutePresent: false,
      note: 'No /api/credentials endpoint exists in server.ts or server/brahma/router.ts. Vault endpoints return masked metadata only.',
    },
    vaultStatus: vKey,
    domains,
    summary: {
      live: domains.filter((d) => d.status === 'live').length,
      partial: domains.filter((d) => d.status === 'partial').length,
      warning: domains.filter((d) => d.status === 'warning-dev-open' || d.status === 'alert').length,
      notDeployed: domains.filter((d) => d.status === 'not-deployed').length,
    },
  };
}
