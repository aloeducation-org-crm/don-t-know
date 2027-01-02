import express, { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createZaraCapabilitiesRouter, getMemoryContextSummary } from './server/zaraCapabilities.ts';
import { createBrahmaRouter } from './server/brahma/router.ts';
import { createV1GatewayRouter } from './server/ecosystem/v1Gateway.ts';
import { createEcosystemAdminRouter } from './server/ecosystem/adminRouter.ts';
import { apiErrorHandler } from './server/apiError.ts';
import { authMode, isKillSwitchActive, productionAuthGuard, redactSecrets, resolveIdentity, scanPromptInjection, tokenSecretStatus } from './server/brahma/securityGateway.ts';
import { audit } from './server/brahma/audit.ts';
import { DATA_DIR } from './server/brahma/store.ts';
import { listMcpServers } from './server/brahma/mcpPlatform.ts';
import {
  DEFAULT_CONVERSATION_ID,
  buildConversationContextBlock,
  extractDurableFact,
  mcpAppendConversationTurn,
  mcpDeleteLongTermMemory,
  mcpGetRecentHistory,
  mcpListMemories,
  mcpRecallLongTermContext,
  mcpSaveLongTermMemory,
  mcpUpdateLongTermMemory,
} from './server/brahma/memoryVaultMcp.ts';
import { agentCard } from './server/brahma/evolution.ts';
import { migrateLegacyFile, readJsonFile, atomicWriteFileSync, quarantineCorruptFile, restrictFilePermissions, stateFilePath } from './server/brahma/paths.ts';
import { buildUbuntuTaskArgv, formatUbuntuTaskCommand, isValidProjectId, isValidToolName } from './server/shellQuote.ts';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Production must never run dev-open: refuse to start without BRAHMA_OWNER_TOKEN.
const prodGuard = productionAuthGuard();
if (!prodGuard.ok) {
  console.error(`[ALO AI Server] FATAL: ${prodGuard.error}`);
  process.exit(1);
}
for (const w of prodGuard.warnings ?? []) console.warn(`[ALO AI Server] WARNING: ${w}`);
{
  // Logs the secret *status* only — never the secret or any token.
  const ts = tokenSecretStatus();
  console.log(`[ALO AI Server] capability tokens: ${ts.enabled ? `enabled (${ts.mode})` : `disabled (${ts.mode})`}`);
}

// ---------- Gemini API Clients (Server-Side Only) ----------
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Dedicated v1beta client for TTS & transcription (SDK 3.0+ defaults to v1)
const audioAi =
  process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY.trim(),
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

// ---------- Live Virtual MCP Namespace Gateway (ToolHive / MetaMCP Pattern) ----------
interface McpVariantRecord {
  variantId: string;
  projectId: string;
  branch: string;
  worktreePath: string;
  tool: string;
  instruction: string;
  createdAt: string;
  verdict: 'STAGED' | 'VERIFIED' | 'LOCKED';
}

interface McpAuditEntry {
  ts: number;
  iso: string;
  event: string;
  projectId: string;
  tool?: string;
  variantId?: string;
  detail: string;
}

interface McpProjectNamespace {
  id: string;
  name: string;
  repoPath: string;
  mcpPort: number;
  namespacePath: string;
  cpuQuota: string;
  memoryMax: string;
  aliases: string[];
  allowedTools: string[];
  sandboxMode: 'bwrap-slice' | 'rootless-podman' | 'gvisor-runsc';
  envFile: string;
  activeVariants: McpVariantRecord[];
  auditLog: McpAuditEntry[];
}

const LEGACY_REGISTRY_FILE = '/tmp/alo-mcp-gateway-registry.json';
const REGISTRY_FILE = process.env.ALO_MCP_REGISTRY_FILE?.trim() || stateFilePath('mcp-registry.json');
let registryStatus: { file: string; source: 'file' | 'defaults' | 'legacy-migrated'; quarantinedTo?: string; lastPersistError?: string } = { file: REGISTRY_FILE, source: 'defaults' };

/** Control characters (incl. CR/LF/NUL/ESC) are refused in generated commands: a pasted newline would execute the next line. */
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const VARIANT_ID_RE = /^var-[a-f0-9]{6}$/;

function sha256Short(s: string): string {
  return createHash('sha256').update(s).digest('hex').slice(0, 16);
}

function requireOwnerOrOperator(req: Request, res: Response, next: () => void): void {
  const identity = resolveIdentity(req);
  if (identity.role === 'guest') {
    audit(identity.id, identity.role, `${req.method} ${req.path}`, 'denied', 'Unauthenticated request blocked.');
    res.status(401).json({
      error: 'Owner/operator token required. Set BRAHMA_OWNER_TOKEN on the server.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  next();
}

function defaultNamespaces(): McpProjectNamespace[] {
  return [
    {
      id: 'alo-core',
      name: 'ALO AI Core Daemon',
      repoPath: '/opt/alo-evo/app',
      mcpPort: 9201,
      namespacePath: '/api/mcp/alo-core/invoke',
      cpuQuota: '120%',
      memoryMax: '1536M',
      aliases: ['alo core', 'core daemon', 'daemon', 'সার্ভার কোর'],
      allowedTools: ['read_logs', 'check_health', 'propose_skill', 'worktree_edit'],
      sandboxMode: 'bwrap-slice',
      envFile: '/opt/alo-evo/projects/alo-core/.env',
      activeVariants: [],
      auditLog: [],
    },
    {
      id: 'web-portal',
      name: 'Web Portal Frontend',
      repoPath: '/srv/projects/web-portal',
      mcpPort: 9202,
      namespacePath: '/api/mcp/web-portal/invoke',
      cpuQuota: '100%',
      memoryMax: '1024M',
      aliases: ['web portal', 'website', 'frontend', 'ওয়েব', 'ওয়েব', 'পোর্টাল', 'সাইট'],
      allowedTools: ['worktree_edit', 'build_preview', 'run_tests'],
      sandboxMode: 'rootless-podman',
      envFile: '/opt/alo-evo/projects/web-portal/.env',
      activeVariants: [],
      auditLog: [],
    },
    {
      id: 'marketing-bot',
      name: 'Marketing & Video Bot',
      repoPath: '/srv/projects/marketing-bot',
      mcpPort: 9203,
      namespacePath: '/api/mcp/marketing-bot/invoke',
      cpuQuota: '80%',
      memoryMax: '1024M',
      aliases: ['marketing', 'youtube bot', 'video bot', 'মার্কেটিং', 'ইউটিউব বট'],
      allowedTools: ['draft_campaign', 'schedule_post', 'read_analytics', 'worktree_edit'],
      sandboxMode: 'rootless-podman',
      envFile: '/opt/alo-evo/projects/marketing-bot/.env',
      activeVariants: [],
      auditLog: [],
    },
    {
      id: 'api-backend',
      name: 'API & Database Service',
      repoPath: '/srv/projects/api-backend',
      mcpPort: 9204,
      namespacePath: '/api/mcp/api-backend/invoke',
      cpuQuota: '150%',
      memoryMax: '2048M',
      aliases: ['api backend', 'api', 'backend', 'database', 'এপিআই', 'ব্যাকএন্ড', 'ডাটাবেজ'],
      allowedTools: ['worktree_edit', 'run_pytest', 'schema_diff'],
      sandboxMode: 'gvisor-runsc',
      envFile: '/opt/alo-evo/projects/api-backend/.env',
      activeVariants: [],
      auditLog: [],
    },
  ];
}

function loadNamespaces(): McpProjectNamespace[] {
  // One-time migration of the legacy /tmp registry (copied, never deleted).
  if (!process.env.ALO_MCP_REGISTRY_FILE?.trim() && !fs.existsSync(REGISTRY_FILE) && fs.existsSync(LEGACY_REGISTRY_FILE)) {
    const m = migrateLegacyFile(LEGACY_REGISTRY_FILE, REGISTRY_FILE);
    if (m.migrated) {
      registryStatus.source = 'legacy-migrated';
      console.log(`[ALO AI Server] Migrated MCP registry ${LEGACY_REGISTRY_FILE} -> ${REGISTRY_FILE} (${m.bytes} bytes; legacy copy kept).`);
    } else if (m.reason) {
      console.error(`[ALO AI Server] MCP registry migration failed: ${m.reason}`);
    }
  }
  if (!fs.existsSync(REGISTRY_FILE)) return defaultNamespaces();
  restrictFilePermissions(REGISTRY_FILE);
  const read = readJsonFile<unknown>(REGISTRY_FILE);
  if (!read.ok) {
    // Corrupt registry: preserve the bytes aside for recovery, then start
    // from defaults. Never silently overwrite unreadable state.
    const q = quarantineCorruptFile(REGISTRY_FILE);
    console.error(`[ALO AI Server] MCP registry corrupt (${read.error}). ${q.ok ? `Preserved as ${q.quarantinedTo}.` : `Quarantine failed: ${q.error}.`}`);
    registryStatus = { file: REGISTRY_FILE, source: 'defaults', quarantinedTo: q.quarantinedTo };
    return defaultNamespaces();
  }
  if (Array.isArray(read.value) && read.value.length > 0) {
    registryStatus = { ...registryStatus, source: registryStatus.source === 'legacy-migrated' ? 'legacy-migrated' : 'file' };
    return read.value as McpProjectNamespace[];
  }
  return defaultNamespaces();
}

let namespaces: McpProjectNamespace[] = loadNamespaces();

/** Atomic persist. Returns false (and records the error) instead of failing silently. */
function persistNamespaces(): boolean {
  try {
    atomicWriteFileSync(REGISTRY_FILE, JSON.stringify(namespaces, null, 2));
    registryStatus.lastPersistError = undefined;
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    registryStatus.lastPersistError = msg;
    console.error(`[ALO AI Server] MCP registry persist FAILED (${REGISTRY_FILE}): ${msg}`);
    return false;
  }
}

function sanitizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function nextMcpPort(): number {
  const used = new Set(namespaces.map((n) => n.mcpPort));
  for (let p = 9201; p <= 9299; p++) {
    if (!used.has(p)) return p;
  }
  return 9299;
}

// ---------- Helper: Extract URL Citations from Interactions API ----------
interface GroundedSource {
  title: string;
  url: string;
}

function extractSources(steps: unknown): GroundedSource[] {
  const seen = new Set<string>();
  const out: GroundedSource[] = [];
  if (!Array.isArray(steps)) return out;
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;
    for (const block of s.content) {
      if (block.type !== 'text' || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations) {
        if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
          seen.add(ann.url);
          out.push({
            title: ann.title?.trim() || ann.url.replace(/^https?:\/\//, '').slice(0, 64),
            url: ann.url,
          });
        }
      }
    }
  }
  return out;
}

// ---------- Classify Intent Cleanly ----------
type AssistantIntent = 'youtube' | 'news' | 'search' | 'coding' | 'general';

function detectIntent(prompt: string): AssistantIntent {
  const q = prompt.toLowerCase();
  if (/youtube|ইউটিউব|ভিডিও সার্চ|video search|watch video/.test(q)) return 'youtube';
  if (/news|headline|খবর|নিউজ|আজকের খবর|breaking/.test(q)) return 'news';
  if (/code|coding|script|function|bug|debug|typescript|python|bash|html|css|sql|কোড|কোডিং|স্ক্রিপ্ট|বাগ/.test(q)) return 'coding';
  if (/search|google|find|look up|latest|today|price|weather|who won|সার্চ|খুঁজে|গুগল|তথ্য|আজকে|দাম|আবহাওয়া/.test(q)) return 'search';
  return 'general';
}

// ---------- Express App ----------
const app = express();
// Reverse-proxy trust must be declared by the operator (TRUST_PROXY=<hops>, e.g. 1 behind nginx).
// Otherwise req.ip is the socket address and X-Forwarded-For is ignored.
const trustProxyRaw = (process.env.TRUST_PROXY || '').trim();
if (/^\d+$/.test(trustProxyRaw)) app.set('trust proxy', Number(trustProxyRaw));

app.use(express.json({ limit: '1mb' }));

// Health endpoint for the live server
app.get('/api/server/health', (_req: Request, res: Response) => {
  res.json({
    status: 'online',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    mcpNamespaces: namespaces.length,
    approvedMcpServers: listMcpServers().filter((s) => s.status === 'approved').length,
    killSwitchActive: isKillSwitchActive(),
    uptimeSec: Math.round(process.uptime()),
  });
});

// Helper: fail closed for unauthenticated guests whenever token auth mode is enabled
function ensureOwnerOrOperator(req: Request, res: Response, label: string): boolean {
  const identity = resolveIdentity(req);
  if (identity.role === 'guest' && authMode() === 'token') {
    audit(identity.id, identity.role, `auth:${label}`, 'denied', 'Guest blocked in token mode');
    res.status(401).json({ ok: false, error: `Owner/operator token required for ${label}.`, code: 'AUTH_REQUIRED' });
    return false;
  }
  return true;
}

// Real AI Assistant (Gemini Helium + Live Google Search Grounding + Safe MCP Long-Term Memory)
app.post('/api/assistant', async (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/assistant')) return;
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
  const lockedProjectId = typeof req.body?.lockedProjectId === 'string' ? req.body.lockedProjectId.trim() : '';
  const conversationId =
    typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
      ? req.body.conversationId.trim()
      : DEFAULT_CONVERSATION_ID;
  const isFirstTurn = Boolean(req.body?.isFirstTurn);

  if (isKillSwitchActive()) {
    audit('assistant-route', 'owner', 'assistant:killswitch', 'blocked', 'Emergency kill switch active');
    res.status(503).json({
      error:
        lang === 'bn-BD'
          ? 'ইমার্জেন্সি কিল-সুইচ চালু থাকায় জারা সাময়িকভাবে থেমে আছে। পুনরায় চালু করতে অনুমোদন লাগবে।'
          : 'Emergency kill switch is active — Zara is paused until the owner resumes operations.',
      code: 'KILL_SWITCH_ACTIVE',
    });
    return;
  }

  if (!rawPrompt) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }
  if (rawPrompt.length > 4000) {
    res.status(400).json({ error: 'Prompt exceeds 4000 characters.' });
    return;
  }

  // Zero-Trust Prompt Injection Defense (canonical Security Gateway)
  const piScan = scanPromptInjection(rawPrompt);
  if (piScan.blocked) {
    const reason = piScan.findings.join('; ');
    audit('assistant-route', 'owner', 'assistant:prompt-guard', 'blocked', reason);
    res.status(403).json({
      error:
        lang === 'bn-BD'
          ? `নিরাপত্তা গার্ড এই কমান্ডটি ব্লক করেছে (${reason})।`
          : `Blocked by Brahma Prompt Injection Guard (${reason}).`,
      code: 'PROMPT_INJECTION_BLOCKED',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        lang === 'bn-BD'
          ? 'সার্ভারে GEMINI_API_KEY সেট করা নেই। Settings > Secrets প্যানেলে API কী যুক্ত করলে লাইভ সার্চ, কোডিং, ইউটিউব ও নিউজ সার্চ কাজ করবে।'
          : 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to enable live AI, Google Search, YouTube, news, and coding.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  const intent = detectIntent(rawPrompt);
  const wantBangla = /[\u0980-\u09FF]/.test(rawPrompt) || lang === 'bn-BD';
  const activeProj = lockedProjectId
    ? namespaces.find((n) => n.id === lockedProjectId)
    : undefined;

  // Recall recent conversation + long-term memory safely via the approved `memory-vault` MCP server
  const historyRes = mcpGetRecentHistory(conversationId, 30);
  if (!historyRes.authorized && historyRes.reason?.includes('Cross-tenant')) {
    res.status(403).json({ ok: false, error: historyRes.reason, code: 'CROSS_TENANT_DENIED' });
    return;
  }
  const recentTurns = historyRes.ok && historyRes.data ? historyRes.data : [];
  const recallRes = await mcpRecallLongTermContext(rawPrompt, 8);
  const vaultMemoryText = recallRes.ok && recallRes.data ? recallRes.data.summaryText : '';
  const localMemoryCtx = recallRes.authorized ? redactSecrets(getMemoryContextSummary()) : '';

  // Save incoming owner turn + auto-extract any durable preference/fact through memory-vault MCP
  const userTurnSaved = mcpAppendConversationTurn(conversationId, 'owner', rawPrompt, lang);
  const extractedFact = extractDurableFact(rawPrompt);
  const savedFactRes = extractedFact
    ? mcpSaveLongTermMemory({
        type: extractedFact.type,
        key: extractedFact.key,
        value: extractedFact.value,
        source: 'zara-voice-chat',
      })
    : null;

  const historyBlock = buildConversationContextBlock(recentTurns, 10, 4200);

  let enrichedInput = rawPrompt;
  if (intent === 'youtube') {
    enrichedInput = historyBlock
      ? `Recent conversation for context (do NOT repeat old messages verbatim):\n${historyBlock}\n\nSearch YouTube and find real, working YouTube video results with titles and direct youtube.com links for: ${rawPrompt}`
      : `Search YouTube and find real, working YouTube video results with titles and direct youtube.com links for: ${rawPrompt}`;
  } else if (intent === 'news') {
    enrichedInput = historyBlock
      ? `Recent conversation for context (do NOT repeat old messages verbatim):\n${historyBlock}\n\nFind the latest verified news headlines and summaries with real source URLs for: ${rawPrompt}`
      : `Find the latest verified news headlines and summaries with real source URLs for: ${rawPrompt}`;
  } else if (historyBlock) {
    enrichedInput = `Recent conversation for context (do NOT repeat old messages verbatim):\n${historyBlock}\n\nAlamin's new message: ${rawPrompt}`;
  }

  const systemInstruction = [
    'You are Zara (জারা), Alamin’s warm, intelligent, human-like South Asian Bangladeshi young woman AI assistant.',
    wantBangla
      ? 'Speak in completely natural, conversational, everyday Bangladeshi Bangla — like a smart, caring friend and capable engineer talking directly to Alamin (keep code blocks and technical terms in English). NEVER sound robotic or overly formal.'
      : 'Speak in warm, natural, conversational English — like a smart, caring human assistant talking directly to Alamin. NEVER sound robotic.',
    'ANTI-REPETITION RULES (CRITICAL):',
    '1. NEVER repeat, echo, or paraphrase Alamin’s question back to him before answering. Jump straight into a helpful, natural reply.',
    isFirstTurn && recentTurns.length === 0
      ? '2. You may briefly greet as "আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি" once, then answer directly.'
      : '2. Do NOT repeat your self-introduction ("আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি") — continue the conversation naturally.',
    '3. Keep the first sentence crisp, warm, and natural for spoken voice playback (under 170 chars), followed by helpful details, clear progress updates, or runnable code below when needed.',
    '4. Use the remembered context below naturally when relevant — remember Alamin’s name, preferences, projects, and previous conversation without announcing "according to my database".',
    'STRICT HONESTY & TASK UPDATE RULES:',
    '5. When something IS actually done (like searching Google, saving a fact to long-term memory, or writing code), confirm naturally in one line what you did.',
    '6. If you cannot directly reach an external private system (private Gmail inbox, physical phone, Spotify playback, or offline Ubuntu SSH), honestly explain WHY in a calm human tone and offer the single next step.',
    savedFactRes?.ok
      ? `NOTE: You just safely saved Alamin's note to long-term memory-vault MCP ("${savedFactRes.data?.value}"). You can casually acknowledge remembering it.`
      : '',
    activeProj
      ? `Active isolated MCP project namespace: "${activeProj.id}" (port ${activeProj.mcpPort}, tools: ${activeProj.allowedTools.join(', ')}, sandbox: ${activeProj.sandboxMode}).`
      : '',
    vaultMemoryText ? `\n${vaultMemoryText}` : '',
    localMemoryCtx ? `\n${localMemoryCtx}` : '',
  ].filter(Boolean).join('\n');

  const needsSearch = intent === 'search' || intent === 'news' || intent === 'youtube';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: enrichedInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      ...(needsSearch ? { tools: [{ type: 'google_search' }] } : {}),
      store: false,
    });

    const fullText = redactSecrets((interaction.output_text ?? '').trim());
    const sources = extractSources(interaction.steps);
    const firstParagraph = fullText.split(/\n+/).find((line: string) => line.trim().length > 0) ?? fullText;
    const spokenSummary = firstParagraph
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);

    const finalAnswer = fullText || (wantBangla ? 'দুঃখিত, এই মুহূর্তে উত্তরটা তৈরি করতে পারিনি — আরেকবার বলবে?' : 'Sorry, I could not generate a reply right now — could you try asking again?');

    // Persist Zara's reply through the approved `memory-vault` MCP server
    const assistantTurnSaved = mcpAppendConversationTurn(conversationId, 'assistant', finalAnswer, lang);

    // Real clickable fallback search links when intent is YouTube/News so user always gets direct access
    const directSearchUrl =
      intent === 'youtube'
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(rawPrompt.replace(/youtube|ইউটিউব|সার্চ|search|ভিডিও/gi, '').trim() || rawPrompt)}`
        : intent === 'news'
          ? `https://news.google.com/search?q=${encodeURIComponent(rawPrompt)}`
          : undefined;

    res.json({
      ok: true,
      intent,
      model: 'gemini-helium',
      answer: finalAnswer,
      spokenSummary: spokenSummary || finalAnswer.slice(0, 180),
      sources,
      directSearchUrl,
      conversationId,
      memorySaved: {
        mcpServer: 'memory-vault',
        mcpAuthorized: userTurnSaved.authorized && assistantTurnSaved.authorized,
        totalTurns: assistantTurnSaved.data?.totalTurns ?? recentTurns.length,
        savedFact: savedFactRes?.ok ? savedFactRes.data?.value : undefined,
      },
    });
  } catch (err: unknown) {
    const msg = redactSecrets(err instanceof Error ? err.message : String(err));
    const statusMatch = msg.match(/\b(400|401|403|404|429|500|503)\b/);
    const httpStatus = statusMatch ? Number(statusMatch[1]) : 502;
    console.error('[api/assistant] Gemini error:', msg);
    res.status(httpStatus).json({
      error: msg.includes('API_KEY_INVALID') || httpStatus === 403
        ? 'Gemini API key was rejected — check Settings > Secrets.'
        : msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 'Gemini rate limit or quota reached — try again shortly or upgrade key in Settings > Secrets.'
          : 'Assistant provider error. The incident was logged on the server.',
      code: 'GEMINI_ERROR',
    });
  }
});

// Safe MCP-gated long-term conversation memory endpoints (stores local action turns + history recall)
app.get('/api/memory-vault/history', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/memory-vault/history')) return;
  const conversationId = String(req.query.conversationId || DEFAULT_CONVERSATION_ID);
  const limit = Math.max(1, Math.min(80, Number(req.query.limit || 20)));
  const out = mcpGetRecentHistory(conversationId, limit);
  res.status(out.ok ? 200 : 403).json(out);
});

app.get('/api/memory-vault/search', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/memory-vault/search')) return;
  const rawType = String(req.query.type || '');
  const type = ['personal', 'project', 'operational', 'knowledge'].includes(rawType) ? (rawType as 'personal' | 'project' | 'operational' | 'knowledge') : undefined;
  const q = String(req.query.q || '');
  const out = mcpListMemories(type, q);
  res.status(out.ok ? 200 : 403).json(out);
});

app.patch('/api/memory-vault/memory/:id', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/memory-vault/memory')) return;
  const value = typeof req.body?.value === 'string' ? req.body.value : '';
  const out = mcpUpdateLongTermMemory(String(req.params.id), value);
  res.status(out.ok ? 200 : out.authorized ? 400 : 403).json(out);
});

app.delete('/api/memory-vault/memory/:id', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/memory-vault/memory')) return;
  const out = mcpDeleteLongTermMemory(String(req.params.id));
  res.status(out.ok ? 200 : out.authorized ? 404 : 403).json(out);
});

app.post('/api/memory-vault/turn', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/memory-vault/turn')) return;
  const role = req.body?.role === 'assistant' ? 'assistant' : req.body?.role === 'system' ? 'system' : 'owner';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
  const conversationId = String(req.body?.conversationId || DEFAULT_CONVERSATION_ID);
  if (!text) {
    res.status(400).json({ ok: false, error: 'text is required.' });
    return;
  }
  const out = mcpAppendConversationTurn(conversationId, role, text, lang);
  let factSaved: string | undefined;
  if (out.ok && role === 'owner') {
    const fact = extractDurableFact(text);
    if (fact) {
      const f = mcpSaveLongTermMemory({ ...fact, source: 'zara-voice-local' });
      if (f.ok) factSaved = f.data?.value;
    }
  }
  res.status(out.ok ? 201 : 403).json({ ...out, factSaved });
});

// ---------- Server-Side Zara Female Voice TTS (gemini-3.8-flash-lite-tts, v1beta) ----------
app.post('/api/tts', async (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/tts')) return;
  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
  if (!rawText) {
    res.status(400).json({ error: 'Text is required.' });
    return;
  }
  const client =
    audioAi ??
    (process.env.GEMINI_API_KEY?.trim()
      ? new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY.trim(),
          apiVersion: 'v1beta',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        })
      : null);

  if (!client) {
    res.status(503).json({ error: 'GEMINI_API_KEY not configured for TTS.', code: 'MISSING_API_KEY' });
    return;
  }

  const isBn = /[\u0980-\u09FF]/.test(rawText) || lang === 'bn-BD';
  try {
    const interaction = await client.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: rawText.slice(0, 260),
          annotations: [
            {
              type: 'speech_metadata',
              style: isBn
                ? 'Warm, polite, natural Bangladeshi South Asian young woman assistant named Zara speaking clearly'
                : 'Warm, polite, natural young woman assistant named Zara speaking clearly',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: isBn ? 'bn-BD' : 'en-US',
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio returned by TTS model.' });
      return;
    }
    res.json({
      ok: true,
      mimeType: audio.mime_type || 'audio/wav',
      audioBase64: audio.data,
      voice: 'Kore',
      persona: 'Zara',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[api/tts] TTS error:', msg);
    res.status(502).json({ error: 'TTS provider unavailable. The incident was logged on the server.', code: 'TTS_ERROR' });
  }
});

// ---------- Real Virtual MCP Namespace Gateway Routes ----------
app.get('/api/mcp/projects', requireOwnerOrOperator, (_req: Request, res: Response) => {
  res.json({
    gateway: 'alo-virtual-mcp-gateway/1.0',
    isolationMode: 'per-project-namespace-and-port',
    projects: namespaces,
  });
});

app.post('/api/mcp/projects', (req: Request, res: Response) => {
  if (!ensureOwnerOrOperator(req, res, '/api/mcp/projects')) return;
  if (isKillSwitchActive()) {
    res.status(503).json({ error: 'Emergency kill switch is active.' });
    return;
  }
  const slug = sanitizeSlug(req.body?.id || req.body?.slug || '');
  if (!slug) {
    res.status(400).json({ error: 'Valid project slug required (lowercase letters, digits, - or _).' });
    return;
  }
  const existing = namespaces.find((n) => n.id === slug);
  if (existing) {
    res.status(200).json({ project: existing, created: false });
    return;
  }
  const port = nextMcpPort();
  const aliasesRaw = Array.isArray(req.body?.aliases)
    ? req.body.aliases
    : String(req.body?.aliases || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  const toolsRaw = Array.isArray(req.body?.allowedTools)
    ? req.body.allowedTools
    : ['worktree_edit', 'run_tests', 'build_preview'];
  const proj: McpProjectNamespace = {
    id: slug,
    name:
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : slug
            .split(/[-_]+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' '),
    repoPath:
      typeof req.body?.repoPath === 'string' && req.body.repoPath.trim()
        ? req.body.repoPath.trim()
        : `/srv/projects/${slug}`,
    mcpPort: port,
    namespacePath: `/api/mcp/${slug}/invoke`,
    cpuQuota: typeof req.body?.cpuQuota === 'string' ? req.body.cpuQuota : '100%',
    memoryMax: typeof req.body?.memoryMax === 'string' ? req.body.memoryMax : '1536M',
    aliases: aliasesRaw.length ? aliasesRaw : [slug.replace(/[-_]+/g, ' ')],
    allowedTools: toolsRaw,
    sandboxMode: req.body?.sandboxMode === 'gvisor-runsc' ? 'gvisor-runsc' : req.body?.sandboxMode === 'bwrap-slice' ? 'bwrap-slice' : 'rootless-podman',
    envFile: `/opt/alo-evo/projects/${slug}/.env`,
    activeVariants: [],
    auditLog: [
      {
        ts: Math.floor(Date.now() / 1000),
        iso: new Date().toISOString(),
        event: 'namespace_created',
        projectId: slug,
        detail: `Allocated isolated Virtual MCP namespace /api/mcp/${slug}/invoke on port ${port}`,
      },
    ],
  };
  namespaces.push(proj);
  if (!persistNamespaces()) {
    namespaces = namespaces.filter((n) => n.id !== proj.id);
    res.status(500).json({ error: 'Could not persist MCP registry; project not created.', code: 'PERSIST_FAILED' });
    return;
  }
  audit(resolveIdentity(req).id, resolveIdentity(req).role, 'mcp:namespace_created', 'allowed', `project=${proj.id} port=${proj.mcpPort}`);
  res.status(201).json({ project: proj, created: true });
});

app.post('/api/mcp/:projectId/invoke', requireOwnerOrOperator, (req: Request, res: Response) => {
  const rawProjectId = String(req.params.projectId || '');
  if (!isValidProjectId(rawProjectId)) {
    res.status(400).json({ error: 'Invalid project id (lowercase letters, digits, - or _; max 32).', code: 'INVALID_PROJECT_ID' });
    return;
  }
  const proj = namespaces.find((n) => n.id === rawProjectId);
  if (!proj) {
    res.status(404).json({ error: `Unknown MCP namespace '${rawProjectId}'.` });
    return;
  }

  const tool = typeof req.body?.tool === 'string' && req.body.tool.trim() ? req.body.tool.trim() : 'worktree_edit';
  if (!isValidToolName(tool)) {
    res.status(400).json({ error: 'Invalid tool name.', code: 'INVALID_TOOL' });
    return;
  }
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  if (!instruction) {
    res.status(400).json({ error: 'Task instruction is required.' });
    return;
  }
  if (instruction.length > 4000) {
    res.status(400).json({ error: 'Task instruction exceeds 4000 characters.', code: 'INSTRUCTION_TOO_LONG' });
    return;
  }
  if (CONTROL_CHARS_RE.test(instruction)) {
    // A pasted newline/CR/NUL would make the generated terminal command run
    // extra lines or be truncated. Refuse rather than silently rewrite.
    audit(resolveIdentity(req).id, resolveIdentity(req).role, 'mcp:invoke', 'denied', `project=${proj.id} control characters in instruction (sha256=${sha256Short(instruction)})`);
    res.status(400).json({ error: 'Instruction contains control characters (newline, carriage return, tab, NUL or escape). Use a single line of plain text.', code: 'INVALID_INSTRUCTION' });
    return;
  }

  // Strict Tool Allowlist Isolation (ToolHive / MetaMCP zero-leak guard)
  if (!proj.allowedTools.includes(tool)) {
    const blockedEntry: McpAuditEntry = {
      ts: Math.floor(Date.now() / 1000),
      iso: new Date().toISOString(),
      event: 'tool_blocked',
      projectId: proj.id,
      tool,
      detail: `Blocked tool '${tool}' — outside ${proj.id} allowlist [${proj.allowedTools.join(', ')}]`,
    };
    proj.auditLog = [blockedEntry, ...proj.auditLog].slice(0, 40);
    persistNamespaces();
    res.status(403).json({
      error: `Tool '${tool}' is not permitted inside namespace '${proj.id}'. Allowed: ${proj.allowedTools.join(', ')}`,
      audit: blockedEntry,
    });
    return;
  }

  const varId = `var-${crypto.randomBytes(3).toString('hex')}`;
  const variant: McpVariantRecord = {
    variantId: varId,
    projectId: proj.id,
    branch: `alo/${proj.id}/${varId}`,
    worktreePath: `/opt/alo-evo/worktrees/${proj.id}/${varId}`,
    tool,
    instruction: instruction.slice(0, 240),
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    verdict: 'STAGED',
  };
  const prevVariants = proj.activeVariants;
  const prevAudit = proj.auditLog;
  proj.activeVariants = [variant, ...proj.activeVariants].slice(0, 8);
  const auditEntry: McpAuditEntry = {
    ts: Math.floor(Date.now() / 1000),
    iso: new Date().toISOString(),
    event: 'variant_staged',
    projectId: proj.id,
    tool,
    variantId: varId,
    detail: `Isolated variant ${varId} staged in namespace ${proj.namespacePath} (port ${proj.mcpPort}). Command generated for manual execution only; nothing was run on the host.`,
  };
  proj.auditLog = [auditEntry, ...proj.auditLog].slice(0, 40);
  if (!persistNamespaces()) {
    proj.activeVariants = prevVariants;
    proj.auditLog = prevAudit;
    res.status(500).json({ error: 'Could not persist MCP registry; variant not staged.', code: 'PERSIST_FAILED' });
    return;
  }

  // Audit the command generation itself. The instruction is recorded only as
  // a hash so audit logs never hold free-form task text or secrets.
  const actor = resolveIdentity(req);
  audit(actor.id, actor.role, 'mcp:ubuntu_command_generated', 'allowed', `project=${proj.id} variant=${varId} tool=${tool} instructionSha256=${sha256Short(instruction)} autoExecuted=false`);

  res.status(201).json({
    ok: true,
    namespace: proj.namespacePath,
    mcpPort: proj.mcpPort,
    sandboxMode: proj.sandboxMode,
    // Printable POSIX command for MANUAL terminal use. Never auto-executed.
    ubuntuCommand: formatUbuntuTaskCommand(proj.id, instruction),
    ubuntuArgv: buildUbuntuTaskArgv(proj.id, instruction),
    autoExecuted: false,
    variant,
    audit: auditEntry,
    note: 'Staged inside this Virtual MCP Gateway namespace (isolated from other projects). Run the printed alo-project command on your Ubuntu host or attach your live Ubuntu daemon URL to execute on remote files.',
  });
});

app.get('/api/mcp/:projectId/audit', requireOwnerOrOperator, (req: Request, res: Response) => {
  if (!isValidProjectId(String(req.params.projectId || ''))) {
    res.status(400).json({ error: 'Invalid project id.', code: 'INVALID_PROJECT_ID' });
    return;
  }
  const projectId = String(req.params.projectId);
  const proj = namespaces.find((n) => n.id === projectId);
  if (!proj) {
    res.status(404).json({ error: `Unknown MCP namespace '${projectId}'.` });
    return;
  }
  res.json({
    projectId: proj.id,
    namespacePath: proj.namespacePath,
    mcpPort: proj.mcpPort,
    auditLog: proj.auditLog,
  });
});

app.post('/api/mcp/:projectId/variants/:variantId/cleanup', requireOwnerOrOperator, (req: Request, res: Response) => {
  const projectId = String(req.params.projectId || '');
  const variantId = String(req.params.variantId || '');
  if (!isValidProjectId(projectId)) {
    res.status(400).json({ error: 'Invalid project id.', code: 'INVALID_PROJECT_ID' });
    return;
  }
  if (!VARIANT_ID_RE.test(variantId)) {
    res.status(400).json({ error: 'Invalid variant id.', code: 'INVALID_VARIANT_ID' });
    return;
  }
  const proj = namespaces.find((n) => n.id === projectId);
  if (!proj) {
    res.status(404).json({ error: `Unknown MCP namespace '${projectId}'.` });
    return;
  }
  const prevVariants = proj.activeVariants;
  const prevAudit = proj.auditLog;
  proj.activeVariants = proj.activeVariants.filter((v) => v.variantId !== variantId);
  proj.auditLog = [
    {
      ts: Math.floor(Date.now() / 1000),
      iso: new Date().toISOString(),
      event: 'variant_cleaned',
      projectId: proj.id,
      variantId,
      detail: `Removed variant ${variantId} from ${proj.id}`,
    },
    ...proj.auditLog,
  ].slice(0, 40);
  if (!persistNamespaces()) {
    proj.activeVariants = prevVariants;
    proj.auditLog = prevAudit;
    res.status(500).json({ error: 'Could not persist MCP registry; cleanup not saved.', code: 'PERSIST_FAILED' });
    return;
  }
  const actor = resolveIdentity(req);
  audit(actor.id, actor.role, 'mcp:variant_cleaned', 'allowed', `project=${proj.id} variant=${variantId}`);
  res.json({ ok: true, projectId: proj.id, variantId });
});

// Helper used by batch all-project orchestration inside zaraCapabilities router
function invokeNamespaceInternal(
  projectId: string,
  tool: string,
  instruction: string,
): { ok: boolean; status: number; data: Record<string, unknown> } {
  if (!isValidProjectId(String(projectId || '')) || !isValidToolName(String(tool || ''))) {
    return { ok: false, status: 400, data: { error: 'Invalid project id or tool name.' } };
  }
  if (CONTROL_CHARS_RE.test(String(instruction || '')) || String(instruction || '').length > 4000) {
    return { ok: false, status: 400, data: { error: 'Instruction contains control characters or exceeds 4000 characters.' } };
  }
  const proj = namespaces.find((n) => n.id === projectId);
  if (!proj) return { ok: false, status: 404, data: { error: `Unknown namespace ${projectId}` } };
  if (!proj.allowedTools.includes(tool)) {
    return { ok: false, status: 403, data: { error: `Tool '${tool}' blocked for ${proj.id}` } };
  }
  const varId = `var-${crypto.randomBytes(3).toString('hex')}`;
  const variant: McpVariantRecord = {
    variantId: varId,
    projectId: proj.id,
    branch: `alo/${proj.id}/${varId}`,
    worktreePath: `/opt/alo-evo/worktrees/${proj.id}/${varId}`,
    tool,
    instruction: instruction.slice(0, 240),
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    verdict: 'STAGED',
  };
  proj.activeVariants = [variant, ...proj.activeVariants].slice(0, 8);
  proj.auditLog = [
    {
      ts: Math.floor(Date.now() / 1000),
      iso: new Date().toISOString(),
      event: 'batch_variant_staged',
      projectId: proj.id,
      tool,
      variantId: varId,
      detail: `All-project batch dispatched isolated variant ${varId} on port ${proj.mcpPort}`,
    },
    ...proj.auditLog,
  ].slice(0, 40);
  if (!persistNamespaces()) {
    proj.activeVariants = proj.activeVariants.filter((v) => v.variantId !== varId);
    return { ok: false, status: 500, data: { error: 'Could not persist MCP registry; variant not staged.', code: 'PERSIST_FAILED' } };
  }
  return { ok: true, status: 201, data: { variant, mcpPort: proj.mcpPort, namespace: proj.namespacePath } };
}

// Mount all 9 autonomous Zara capability endpoints under /api
app.use(
  '/api',
  createZaraCapabilitiesRouter({
    getGeminiClient,
    getNamespaces: () => namespaces,
    invokeNamespaceTask: invokeNamespaceInternal,
  }),
);

// ALO BRAHMA Phase 1 Foundation — Security Gateway, Audit, Orchestrator,
// Approvals, Memory Engine, Skill Crucible registry, Hardware core.
app.use('/api/brahma', createBrahmaRouter());
app.use('/v1', createV1GatewayRouter());
app.use('/api/ecosystem', createEcosystemAdminRouter());
app.get('/.well-known/agent.json', (_req, res) => res.json(agentCard()));

// ---------- Boot Vite Middleware (Dev) or Static dist/ (Prod) ----------
async function start() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
  // Terminal JSON error handler: unexpected errors never leak HTML or stack traces.
  app.use(apiErrorHandler);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ALO AI Server] Listening on http://0.0.0.0:${PORT} (mode=${isProd ? 'prod' : 'dev'})`);
  });
}

start().catch((err) => {
  console.error('[ALO AI Server] Failed to start:', err);
  process.exit(1);
});
