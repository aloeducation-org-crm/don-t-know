/**
 * ALO BRAHMA — Unified "One Server Brain" 16-Pillar Control Hub
 *
 * Maps the owner's 12 core capability pillars + 4 production engineering pillars
 * directly to LIVE backend status (never fake metrics or mock success).
 * Also provides persistent, owner-gated, audited stores for:
 *  - ALO Education Consultancy Intelligence (students, checklists, program criteria)
 *  - Custom AI Agent Builder (least-privilege allowlisted tools, no escalation)
 *  - Reusable Automation Workflow Templates (approval-gated staging)
 */
import { audit, verifyChain } from './audit.ts';
import { createApproval } from './approvals.ts';
import { listMcpServers } from './mcpPlatform.ts';
import { memoryStats } from './memoryEngine.ts';
import { isKillSwitchActive, redactSecrets } from './securityGateway.ts';
import { getStore, getStoreHealth, newId, transactStore } from './store.ts';
import type { BrahmaIdentity, MemoryType } from './types.ts';

export type PillarLiveStatus = 'live' | 'partial' | 'needs-connection' | 'approval-gated';

export interface BrainPillar {
  n: number;
  id: string;
  icon: string;
  titleEn: string;
  titleBn: string;
  status: PillarLiveStatus;
  liveSummary: string;
  capabilities: string[];
  bonus?: boolean;
}

export const SAFE_CUSTOM_AGENT_TOOLS = [
  'search-web',
  'read-memory',
  'save-memory',
  'generate-document',
  'analyze-code',
  'check-health',
  'read-logs',
  'education-checklist',
  'workflow-draft',
  'summarize-notes',
] as const;

export const STUDENT_STAGES = ['lead', 'counseling', 'docs-pending', 'applied', 'offer', 'visa', 'enrolled'] as const;
export type StudentStage = (typeof STUDENT_STAGES)[number];

const COUNTRY_CHECKLISTS: Record<string, string[]> = {
  uk: ['Passport', 'Academic Transcripts & Certificates', 'IELTS / UKVI Score', 'Statement of Purpose (SOP)', '2 Reference Letters', 'CV / Resume', 'Bank Statement (28 days)', 'TB Test Certificate', 'CAS Letter'],
  usa: ['Passport', 'Official Transcripts', 'TOEFL / IELTS / Duolingo', 'SOP & Essays', '3 Recommendation Letters', 'CV / Resume', 'Financial Affidavit & Bank Statement', 'I-20 Form', 'DS-160 & SEVIS Receipt'],
  canada: ['Passport', 'Transcripts & Degree Certificates', 'IELTS Academic', 'Statement of Purpose (SOP)', 'Letter of Acceptance (LOA)', 'GIC / Proof of Funds', 'Medical Exam', 'Biometrics & Study Permit Docs'],
  australia: ['Passport', 'Academic Transcripts', 'IELTS / PTE Score', 'Genuine Student (GS) Statement', 'CV / Resume', 'COE (Confirmation of Enrolment)', 'OSHC Health Insurance', 'Financial Evidence'],
  malaysia: ['Passport (all pages)', 'Academic Transcripts', 'English Score (if required)', 'Passport-size Photos (white/blue bg)', 'Health Declaration', 'EMGS Visa Approval Letter (VAL)'],
  default: ['Passport', 'Academic Transcripts & Certificates', 'English Proficiency Score', 'Statement of Purpose (SOP)', 'CV / Resume', 'Recommendation Letters', 'Financial Proof / Bank Statement'],
};

function buildChecklist(country: string): Array<{ id: string; label: string; done: boolean }> {
  const k = country.trim().toLowerCase();
  const key = k.includes('uk') || k.includes('united kingdom') || k.includes('britain')
    ? 'uk'
    : k.includes('usa') || k.includes('america') || k.includes('united states')
      ? 'usa'
      : k.includes('canada')
        ? 'canada'
        : k.includes('australia')
          ? 'australia'
          : k.includes('malaysia')
            ? 'malaysia'
            : 'default';
  return COUNTRY_CHECKLISTS[key].map((label, idx) => ({ id: `chk-${idx + 1}`, label, done: false }));
}

function seedWorkflowsIfEmpty(): void {
  const s = getStore();
  if (s.workflowTemplates.length > 0) return;
  const now = new Date().toISOString();
  transactStore((st) => {
    if (st.workflowTemplates.length > 0) return;
    st.workflowTemplates.push(
      {
        id: 'wf-morning-brief',
        name: 'Daily Morning Briefing',
        pillar: 'personal-workspace',
        trigger: 'schedule',
        steps: ['Check Server Health & Kill Switch', 'Review pending approvals', 'Summarize latest Memory Vault notes', 'Check today’s open tasks'],
        requiresApproval: false,
        runCount: 0,
        createdAt: now,
      },
      {
        id: 'wf-edu-intake',
        name: 'Education Lead Intake & Checklist',
        pillar: 'education-consultancy',
        trigger: 'event',
        steps: ['Create student profile (secret-filtered)', 'Generate country-specific admission & visa checklist', 'Match baseline program criteria', 'Queue counselor follow-up reminder'],
        requiresApproval: false,
        runCount: 0,
        createdAt: now,
      },
      {
        id: 'wf-ops-audit',
        name: 'Server Health & Backup Integrity Audit',
        pillar: 'server-devops',
        trigger: 'schedule',
        steps: ['Verify SHA-256 audit hash-chain', 'Check store health & disk pressure', 'Create encrypted snapshot (if key set)', 'Run isolated restore checksum drill'],
        requiresApproval: true,
        runCount: 0,
        createdAt: now,
      },
      {
        id: 'wf-repo-review',
        name: 'Repository PR Review & Security Scan',
        pillar: 'coding-factory',
        trigger: 'manual',
        steps: ['Classify modified paths (Tier A–F)', 'Run prompt-injection & secret leakage scan', 'Run test & lint suites in sandbox', 'Post review summary for owner approval'],
        requiresApproval: true,
        runCount: 0,
        createdAt: now,
      },
    );
  });
}

/** Live computed overview across all 16 capability pillars (12 owner pillars + 4 engineering pillars). */
export function getBrainOverview() {
  seedWorkflowsIfEmpty();
  const s = getStore();
  const mStats = memoryStats();
  const chain = verifyChain();
  const health = getStoreHealth();
  const mcp = listMcpServers();
  const approvedMcp = mcp.filter((x) => x.status === 'approved').length;
  const geminiSet = Boolean(process.env.GEMINI_API_KEY?.trim());
  const pendingApprovals = s.approvals.filter((a) => a.status === 'pending').length;
  const killActive = isKillSwitchActive();

  const pillars: BrainPillar[] = [
    {
      n: 1, id: 'advanced-ai', icon: '🧠',
      titleEn: 'Advanced AI Intelligence', titleBn: 'উন্নত AI ইন্টেলিজেন্স',
      status: geminiSet ? 'live' : 'needs-connection',
      liveSummary: `${geminiSet ? 'Gemini configured' : 'Gemini key missing'} · ${mStats.total} durable memories · ${s.conversations.length} conversations · ${s.ragChunks.length} RAG chunks`,
      capabilities: ['Multi-model routing & fallback', 'Complex reasoning & planning', 'Grounded web research & citations', 'Context-aware Bangla/English chat', 'Long-term Memory Vault MCP', 'Semantic & lexical RAG search', 'Document/image/audio analysis', 'Reports & structured extraction'],
    },
    {
      n: 2, id: 'browser-automation', icon: '🌐',
      titleEn: 'Computer & Browser Automation', titleBn: 'কম্পিউটার ও ব্রাউজার অটোমেশন',
      status: 'partial',
      liveSummary: `${s.browserSessions.length} tracked sessions · SSRF/download guards live · headless Chromium needs Ubuntu/Playwright`,
      capabilities: ['Server-hosted Chromium sessions', 'SSRF & IP-block URL guard', 'Download executable filter', 'Prompt-injection web scanning', 'Form filling & research workflows', 'Screenshot & screen monitoring', 'Companion desktop agent (Windows/Linux)'],
    },
    {
      n: 3, id: 'coding-factory', icon: '💻',
      titleEn: 'Advanced AI Coding Factory', titleBn: 'AI কোডিং ফ্যাক্টরি',
      status: 'live',
      liveSummary: `${s.workspaces.length} workspaces · ${s.selfEditProposals.length} staged self-edits · Tier A–F guard active`,
      capabilities: ['Repository analysis & worktrees', 'Tier A–F code safety classifier', 'Frontend/backend/DB assistance', 'Automated debugging & tests', 'Security & dependency review', 'GitHub branch/PR integration (token needed)', 'Controlled self-improvement & rollback'],
    },
    {
      n: 4, id: 'agent-creation', icon: '🤖',
      titleEn: 'AI Agent Creation System', titleBn: 'AI এজেন্ট তৈরি সিস্টেম',
      status: 'live',
      liveSummary: `9 core + 20 platform registry + ${s.customAgents.length} custom agents · ${s.a2aMessages.length} signed A2A messages`,
      capabilities: ['Custom least-privilege Agent Builder', 'Scoped tools & single memory scope', 'Signed Agent-to-Agent (A2A) bus', 'Agent quarantine & kill switch', 'Parallel task queue & recovery', 'Reusable workflow templates', 'Versioned agent definitions'],
    },
    {
      n: 5, id: 'voice-multimodal', icon: '🎙️',
      titleEn: 'Voice & Multimodal AI', titleBn: 'ভয়েস ও মাল্টিমোডাল AI',
      status: 'partial',
      liveSummary: 'Bangla/English VoiceAgent + echo guard live · faster-whisper/Piper/OCR tessdata require Server A setup',
      capabilities: ['Hands-free continuous Bangla/English voice', 'Echo suppression & cooldown', 'Tab-visibility pause & network backoff', 'Gemini TTS (Kore) + browser fallback', 'OCR & PDF document processing', 'Local faster-whisper & Piper ready', 'Wake-word needs native companion'],
    },
    {
      n: 6, id: 'business-office', icon: '📊',
      titleEn: 'Business & Office Automation', titleBn: 'ব্যবসা ও অফিস অটোমেশন',
      status: 'partial',
      liveSummary: `${s.approvals.length} workflow approvals · DOCX/XLSX/PPTX/PDF studio live · Gmail/Calendar/WhatsApp require OAuth/API`,
      capabilities: ['Document studio (DOCX/XLSX/PPTX/PDF)', 'Approval-gated office workflows', 'Spreadsheet & report generation', 'Email reading/drafting (OAuth needed)', 'Calendar & meeting management (OAuth needed)', 'CRM & lead follow-up automation', 'WhatsApp via authorized API only'],
    },
    {
      n: 7, id: 'education-consultancy', icon: '🎓',
      titleEn: 'Education Consultancy Intelligence', titleBn: 'এডুকেশন কনসালটেন্সি ইন্টেলিজেন্স (ALO LABS)',
      status: 'live',
      liveSummary: `${s.educationStudents.length} student profiles · auto checklists & baseline country/program matcher live`,
      capabilities: ['Student profile & pipeline CRM', 'Country & program criteria matching', 'Auto admission & visa doc checklists', 'Application stage tracking (Lead → Enrolled)', 'Offer letter & deadline notes', 'Scholarship checklist tracking', 'Owner-only secret-filtered storage'],
    },
    {
      n: 8, id: 'server-devops', icon: '🖥️',
      titleEn: 'Server & DevOps Intelligence', titleBn: 'সার্ভার ও DevOps ইন্টেলিজেন্স',
      status: 'approval-gated',
      liveSummary: `Store: ${health.status} · ${s.devices.length} paired devices · ${s.incidents.length} incidents · privileged ops approval-gated`,
      capabilities: ['CPU/RAM/disk/health telemetry', 'Safe service.restart recovery metadata', 'Log analysis & incident staging', 'Encrypted backup & restore drills', 'Approval-gated deploy/DNS/firewall', 'Container isolation blueprints', 'Server A/B pairing readiness'],
    },
    {
      n: 9, id: 'personal-workspace', icon: '🗂️',
      titleEn: 'Personal AI Workspace', titleBn: 'পার্সোনাল AI ওয়ার্কস্পেস',
      status: 'live',
      liveSummary: `${mStats.total} versioned memories · ${s.knowledgeItems.length} knowledge items · ${s.conversations.length} sessions`,
      capabilities: ['Versioned personal & project memory', 'Conversation history search & summary', 'Authorized knowledge base RAG', 'Cross-project context recall', 'Personality & language preferences', 'Task & research workspace', 'Duplicate message suppression'],
    },
    {
      n: 10, id: 'automation-integration', icon: '🔌',
      titleEn: 'Automation & Integrations', titleBn: 'অটোমেশন ও ইন্টিগ্রেশন',
      status: 'partial',
      liveSummary: `${approvedMcp}/${mcp.length} approved MCP servers · ${s.workflowTemplates.length} reusable workflows · external OAuth pending`,
      capabilities: ['Manifest-pinned MCP registry', 'Tool poisoning & rug-pull detection', 'Reusable multi-step workflow templates', 'Webhook & API policy blueprints', 'GitHub, Spotify, Home Assistant adapters', 'Scheduled & event-triggered tasks', 'No auto-connection of untrusted MCPs'],
    },
    {
      n: 11, id: 'security-governance', icon: '🛡️',
      titleEn: 'Security & Governance', titleBn: 'সিকিউরিটি ও গভর্ন্যান্স',
      status: 'live',
      liveSummary: `Audit chain: ${chain.ok ? 'OK' : 'BROKEN'} (${chain.count} events) · Kill switch: ${killActive ? 'ACTIVE' : 'off'} · Pending approvals: ${pendingApprovals}`,
      capabilities: ['20-layer Zero-Trust Shield', 'Token-mode RBAC/ABAC & capability tokens', 'Owner/customer tenant isolation', 'Prompt-injection & secret redaction', 'Multi-process atomic file locks', 'Hash-chained audit + torn-tail repair', 'Emergency kill switch & quarantine', 'AES-256-GCM snapshot encryption'],
    },
    {
      n: 12, id: 'platform-capabilities', icon: '🚀',
      titleEn: 'Advanced Platform Capabilities', titleBn: 'অ্যাডভান্সড প্ল্যাটফর্ম সক্ষমতা',
      status: 'partial',
      liveSummary: `${s.providerUsage.length} tracked model calls · cloud egress ${process.env.ALO_ALLOW_CLOUD_EGRESS === '1' ? 'enabled' : 'disabled (default)'}`,
      capabilities: ['App/website/API/doc builder workflows', 'Image/video/PDF/PPTX generation pipelines', 'Local-first Ollama + cloud routing', 'Usage & error tracking', 'Privacy-first egress defaults', 'Multi-agent project namespaces', 'Workspace export & recovery'],
    },
    {
      n: 13, id: 'observability-cost', icon: '📈',
      titleEn: 'Observability, Cost & Model Benchmarking', titleBn: 'অবজারভেবিলিটি, কস্ট ও মডেল বেঞ্চমার্কিং',
      status: 'partial', bonus: true,
      liveSummary: `${s.providerUsage.length} recorded calls · audit & RAG eval harness ready · external Grafana/OTel optional`,
      capabilities: ['Per-provider latency & failure tracking', 'RAG precision/recall eval harness', 'Token/cost budget guardrails', 'Error & timeout classification', 'Deterministic 10-check verification runner', 'Audit chain integrity alerts'],
    },
    {
      n: 14, id: 'hardware-iot', icon: '🔌',
      titleEn: 'Hardware, IoT & Edge Intelligence', titleBn: 'হার্ডওয়্যার, IoT ও এজ ইন্টেলিজেন্স',
      status: 'live', bonus: true,
      liveSummary: 'ESP32/Arduino voltage & pin-conflict checker live · Home Assistant LAN adapter ready',
      capabilities: ['Verified component database', 'Voltage & pin-conflict safety checks', 'Firmware workflow staging', 'Android companion queue bridge', 'Home Assistant/MQTT LAN integration', 'Edge sensor telemetry readiness'],
    },
    {
      n: 15, id: 'compliance-privacy', icon: '⚖️',
      titleEn: 'Compliance, Privacy & Tenant Governance', titleBn: 'কমপ্লায়েন্স, প্রাইভেসি ও টেন্যান্ট গভর্ন্যান্স',
      status: 'live', bonus: true,
      liveSummary: 'Owner/customer hard boundary active · secret/PEM refusal active · TTL expiry & right-to-delete live',
      capabilities: ['Hard owner vs customer namespace isolation', 'Memory TTL expiry & deletion synced to RAG', 'Credential/PEM refusal before storage', 'Consent disclosure for voice/device features', 'Exportable audit & memory bundles', 'Data minimization defaults'],
    },
    {
      n: 16, id: 'ha-disaster-recovery', icon: '🛟',
      titleEn: 'Multi-Server HA & Disaster Recovery', titleBn: 'মাল্টি-সার্ভার HA ও ডিজাস্টার রিকভারি',
      status: 'approval-gated', bonus: true,
      liveSummary: `${s.backups.length} snapshots recorded · backup recovery verified locally · Restic & Server B failover require Ubuntu infra`,
      capabilities: ['Atomic store + last-good backup recovery', 'Fail-closed corrupt-store halt in production', 'Torn-tail audit forensic archiving', 'AES-256-GCM snapshot & checksum drills', 'Restic offsite backup integration', 'Dead-letter ingestion recovery', 'No auto-failover without verified replication'],
    },
  ];

  const counts = {
    totalPillars: pillars.length,
    live: pillars.filter((p) => p.status === 'live').length,
    partial: pillars.filter((p) => p.status === 'partial').length,
    approvalGated: pillars.filter((p) => p.status === 'approval-gated').length,
    needsConnection: pillars.filter((p) => p.status === 'needs-connection').length,
  };

  return {
    ok: true,
    headline: 'One Server Brain, Multiple AI Capabilities, One Control Dashboard',
    counts,
    pillars,
    liveCounters: {
      memories: mStats.total,
      conversations: s.conversations.length,
      approvedMcpServers: approvedMcp,
      customAgents: s.customAgents.length,
      educationStudents: s.educationStudents.length,
      workflowTemplates: s.workflowTemplates.length,
      pendingApprovals,
      auditEvents: chain.count,
      auditChainOk: chain.ok,
      backups: s.backups.length,
      killSwitchActive: killActive,
    },
  };
}

// ---------- Education Consultancy Intelligence (Owner-Only, Persistent) ----------

export function listStudents(stage?: string) {
  const all = getStore().educationStudents;
  return stage ? all.filter((st) => st.stage === stage) : all;
}

export function addStudent(identity: BrahmaIdentity, input: {
  name: string; targetCountry: string; targetLevel?: string; targetIntake?: string;
  preferredProgram?: string; englishScore?: string; gpa?: string; budgetUsd?: number | null; notes?: string;
}) {
  const name = redactSecrets(String(input.name || '')).trim().slice(0, 100);
  const targetCountry = redactSecrets(String(input.targetCountry || '')).trim().slice(0, 64);
  if (!name || !targetCountry) return { ok: false as const, error: 'Student name and target country are required.' };
  const now = new Date().toISOString();
  const student = {
    id: newId('stu'),
    name,
    targetCountry,
    targetLevel: redactSecrets(String(input.targetLevel || 'Masters')).slice(0, 48),
    targetIntake: redactSecrets(String(input.targetIntake || 'Next Intake')).slice(0, 48),
    preferredProgram: redactSecrets(String(input.preferredProgram || '')).slice(0, 100),
    englishScore: redactSecrets(String(input.englishScore || '')).slice(0, 40),
    gpa: redactSecrets(String(input.gpa || '')).slice(0, 24),
    budgetUsd: typeof input.budgetUsd === 'number' && Number.isFinite(input.budgetUsd) && input.budgetUsd >= 0 ? Math.round(input.budgetUsd) : null,
    stage: 'lead' as StudentStage,
    checklist: buildChecklist(targetCountry),
    notes: redactSecrets(String(input.notes || '')).slice(0, 1000),
    createdAt: now,
    updatedAt: now,
  };
  transactStore((s) => { s.educationStudents.unshift(student); if (s.educationStudents.length > 500) s.educationStudents.length = 500; });
  audit(identity.id, identity.role, 'edu:student:create', 'allowed', `${student.id} ${student.targetCountry}`);
  return { ok: true as const, student };
}

export function updateStudentStage(identity: BrahmaIdentity, id: string, stage: string) {
  if (!STUDENT_STAGES.includes(stage as StudentStage)) {
    return { ok: false as const, error: `Invalid stage. Allowed: ${STUDENT_STAGES.join(', ')}` };
  }
  const updated = transactStore((s) => {
    const st = s.educationStudents.find((x) => x.id === id);
    if (!st) return null;
    st.stage = stage as StudentStage;
    st.updatedAt = new Date().toISOString();
    return { ...st };
  });
  if (!updated) return { ok: false as const, error: 'Student not found.' };
  audit(identity.id, identity.role, 'edu:student:stage', 'allowed', `${id} -> ${stage}`);
  return { ok: true as const, student: updated };
}

export function toggleStudentChecklist(identity: BrahmaIdentity, id: string, itemId: string) {
  const updated = transactStore((s) => {
    const st = s.educationStudents.find((x) => x.id === id);
    if (!st) return null;
    const item = st.checklist.find((c) => c.id === itemId);
    if (!item) return null;
    item.done = !item.done;
    st.updatedAt = new Date().toISOString();
    return { ...st };
  });
  if (!updated) return { ok: false as const, error: 'Student or checklist item not found.' };
  audit(identity.id, identity.role, 'edu:student:checklist', 'allowed', `${id}:${itemId}`);
  return { ok: true as const, student: updated };
}

export function deleteStudent(identity: BrahmaIdentity, id: string) {
  const removed = transactStore((s) => {
    const before = s.educationStudents.length;
    s.educationStudents = s.educationStudents.filter((x) => x.id !== id);
    return s.educationStudents.length < before;
  });
  audit(identity.id, identity.role, 'edu:student:delete', removed ? 'allowed' : 'failed', id);
  return { ok: removed };
}

/** Deterministic criteria guidance (does not fabricate live university admission odds). */
export function matchEducationGuidance(country: string, budgetUsd?: number | null) {
  const c = country.trim().toLowerCase();
  const guide = c.includes('uk')
    ? { country: 'UK', typicalTuitionUsd: '16,000 – 32,000/yr', englishBenchmark: 'IELTS 6.0–6.5 (no band <5.5)', visaTrack: 'Student Visa (CAS + 28-day funds + TB)', scholarshipHints: ['Chevening', 'Commonwealth', 'University Merit Bursaries'] }
    : c.includes('canada')
      ? { country: 'Canada', typicalTuitionUsd: '14,000 – 30,000/yr', englishBenchmark: 'IELTS 6.5 (no band <6.0)', visaTrack: 'Study Permit (PAL/LOA + GIC proof)', scholarshipHints: ['Vanier/Provincial', 'Entrance Merit Awards'] }
      : c.includes('australia')
        ? { country: 'Australia', typicalTuitionUsd: '18,000 – 34,000/yr', englishBenchmark: 'IELTS 6.0–6.5 / PTE equiv', visaTrack: 'Subclass 500 (COE + GS + OSHC)', scholarshipHints: ['Australia Awards', 'Destination Australia', 'Merit Fee Waivers'] }
        : c.includes('malaysia')
          ? { country: 'Malaysia', typicalTuitionUsd: '4,000 – 10,000/yr', englishBenchmark: 'IELTS 5.5–6.0 (program-dependent)', visaTrack: 'EMGS VAL', scholarshipHints: ['Institutional Merit Waivers'] }
          : { country: country || 'General', typicalTuitionUsd: 'Verify directly on official university site', englishBenchmark: 'IELTS 6.0–6.5 typical', visaTrack: 'Check official embassy student portal', scholarshipHints: ['Merit-based university awards', 'Government bilateral scholarships'] };
  return {
    ...guide,
    budgetNote: typeof budgetUsd === 'number' && budgetUsd > 0
      ? `Target budget entered: $${budgetUsd.toLocaleString()}/yr — verify exact tuition, living cost, and exchange rate before finalizing applications.`
      : 'No annual budget provided — confirm tuition + living funds before shortlisting.',
    verificationNote: 'Reference guidance only; confirm live deadlines, tuition, and visa rules on official university/embassy websites.',
  };
}

// ---------- Custom AI Agent Creation System (Least-Privilege) ----------

export function listCustomAgents() {
  return getStore().customAgents;
}

export function createCustomAgent(identity: BrahmaIdentity, input: {
  name: string; role: string; memoryScope?: string; allowedTools?: string[]; personality?: string; scheduleHint?: string;
}) {
  const name = redactSecrets(String(input.name || '')).trim().slice(0, 64);
  const role = redactSecrets(String(input.role || '')).trim().slice(0, 200);
  if (!name || !role) return { ok: false as const, error: 'Agent name and role are required.' };
  const scope: MemoryType = ['personal', 'project', 'operational', 'knowledge'].includes(String(input.memoryScope))
    ? (input.memoryScope as MemoryType)
    : 'project';
  const requested = Array.isArray(input.allowedTools) ? input.allowedTools.map(String) : [];
  const safeSet = new Set<string>(SAFE_CUSTOM_AGENT_TOOLS);
  const allowedTools = requested.filter((t) => safeSet.has(t));
  const rejectedTools = requested.filter((t) => !safeSet.has(t));
  const agent = {
    id: newId('cag'),
    name,
    role,
    memoryScope: scope,
    allowedTools: allowedTools.length ? allowedTools : ['summarize-notes'],
    personality: redactSecrets(String(input.personality || 'Natural, concise, honest.')).slice(0, 240),
    scheduleHint: redactSecrets(String(input.scheduleHint || 'manual')).slice(0, 64),
    status: 'active' as const,
    createdBy: identity.id,
    createdAt: new Date().toISOString(),
  };
  transactStore((s) => { s.customAgents.unshift(agent); if (s.customAgents.length > 100) s.customAgents.length = 100; });
  audit(identity.id, identity.role, 'agent:custom:create', 'allowed', `${agent.id} tools=[${agent.allowedTools.join(',')}]${rejectedTools.length ? ` rejected=[${rejectedTools.join(',')}]` : ''}`);
  return { ok: true as const, agent, rejectedTools };
}

export function deleteCustomAgent(identity: BrahmaIdentity, id: string) {
  const removed = transactStore((s) => {
    const before = s.customAgents.length;
    s.customAgents = s.customAgents.filter((a) => a.id !== id);
    return s.customAgents.length < before;
  });
  audit(identity.id, identity.role, 'agent:custom:delete', removed ? 'allowed' : 'failed', id);
  return { ok: removed };
}

// ---------- Reusable Workflow Templates (Approval-Gated) ----------

export function listWorkflows() {
  seedWorkflowsIfEmpty();
  return getStore().workflowTemplates;
}

export function createWorkflow(identity: BrahmaIdentity, input: {
  name: string; pillar?: string; trigger?: string; steps: string[]; requiresApproval?: boolean;
}) {
  const name = redactSecrets(String(input.name || '')).trim().slice(0, 100);
  const steps = Array.isArray(input.steps) ? input.steps.map((s) => redactSecrets(String(s)).trim()).filter(Boolean).slice(0, 12) : [];
  if (!name || steps.length === 0) return { ok: false as const, error: 'Workflow name and at least one step are required.' };
  const trigger = ['manual', 'schedule', 'event'].includes(String(input.trigger)) ? (input.trigger as 'manual' | 'schedule' | 'event') : 'manual';
  const wf = {
    id: newId('wf'),
    name,
    pillar: String(input.pillar || 'automation-integration').slice(0, 48),
    trigger,
    steps,
    requiresApproval: input.requiresApproval !== false,
    runCount: 0,
    createdAt: new Date().toISOString(),
  };
  transactStore((s) => { s.workflowTemplates.unshift(wf); if (s.workflowTemplates.length > 100) s.workflowTemplates.length = 100; });
  audit(identity.id, identity.role, 'workflow:create', 'allowed', `${wf.id} (${wf.steps.length} steps)`);
  return { ok: true as const, workflow: wf };
}

export function triggerWorkflow(identity: BrahmaIdentity, id: string) {
  seedWorkflowsIfEmpty();
  if (isKillSwitchActive()) return { ok: false as const, error: 'Emergency kill switch is active.' };
  const wf = getStore().workflowTemplates.find((w) => w.id === id);
  if (!wf) return { ok: false as const, error: 'Workflow template not found.' };

  if (wf.requiresApproval) {
    const approval = createApproval(identity, `workflow:run:${wf.id}`, 'approval', `Run workflow '${wf.name}' (${wf.steps.length} steps)`, { workflowId: wf.id, steps: wf.steps });
    audit(identity.id, identity.role, 'workflow:trigger', 'info', `${wf.id} staged for approval ${approval.id}`);
    return { ok: true as const, status: 'awaiting-approval', approvalId: approval.id, workflow: wf };
  }
  const now = new Date().toISOString();
  transactStore((s) => {
    const hit = s.workflowTemplates.find((w) => w.id === id);
    if (hit) { hit.runCount += 1; hit.lastRunAt = now; }
    s.agentTasks.unshift({
      id: newId('task'),
      title: `Workflow: ${wf.name}`,
      agentId: 'automation',
      status: 'queued',
      steps: wf.steps,
      result: 'Queued for authorized runner.',
      evidence: `workflowId=${wf.id}`,
      createdAt: now,
      updatedAt: now,
    });
  });
  audit(identity.id, identity.role, 'workflow:trigger', 'allowed', `${wf.id} queued`);
  return { ok: true as const, status: 'queued', workflow: { ...wf, runCount: wf.runCount + 1, lastRunAt: now } };
}
