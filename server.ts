import express, { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createZaraCapabilitiesRouter, getMemoryContextSummary } from './server/zaraCapabilities.ts';
import { createBrahmaRouter } from './server/brahma/router.ts';
import { productionAuthGuard, resolveIdentity, scanPromptInjection } from './server/brahma/securityGateway.ts';
import { audit } from './server/brahma/audit.ts';
import { agentCard } from './server/brahma/evolution.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Production must never run dev-open: refuse to start without BRAHMA_OWNER_TOKEN.
const prodGuard = productionAuthGuard();
if (!prodGuard.ok) {
  console.error(`[ALO AI Server] FATAL: ${prodGuard.error}`);
  process.exit(1);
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

const REGISTRY_FILE = process.env.ALO_MCP_REGISTRY_FILE || '/tmp/alo-mcp-gateway-registry.json';

function shellQuote(arg: string): string {
  return `'${String(arg).replace(/'/g, `'\\''`)}'`;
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
  try {
    if (fs.existsSync(REGISTRY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Fallback to defaults if file unreadable
  }
  return defaultNamespaces();
}

let namespaces: McpProjectNamespace[] = loadNamespaces();

function persistNamespaces(): void {
  try {
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(namespaces, null, 2), 'utf-8');
  } catch {
    // Ephemeral container fallback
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
app.use(express.json({ limit: '1mb' }));

// Health endpoint for the live server
app.get('/api/server/health', (_req: Request, res: Response) => {
  res.json({
    status: 'online',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    mcpNamespaces: namespaces.length,
    uptimeSec: Math.round(process.uptime()),
  });
});

// Real AI Assistant (Gemini Helium + Live Google Search Grounding)
app.post('/api/assistant', requireOwnerOrOperator, async (req: Request, res: Response) => {
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
  const lockedProjectId = typeof req.body?.lockedProjectId === 'string' ? req.body.lockedProjectId.trim() : '';

  if (!rawPrompt) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }
  if (rawPrompt.length > 4000) {
    res.status(400).json({ error: 'Prompt exceeds 4000 characters.' });
    return;
  }

  // Zero-Trust Prompt Injection Defense before invoking Gemini
  const piScan = scanPromptInjection(rawPrompt);
  if (piScan.blocked) {
    const reason = piScan.findings.join('; ');
    const identity = resolveIdentity(req);
    audit(identity.id, identity.role, 'assistant_prompt_guard', 'denied', reason);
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

  let enrichedInput = rawPrompt;
  if (intent === 'youtube') {
    enrichedInput = `Search YouTube and find real, working YouTube video results with titles and direct youtube.com links for: ${rawPrompt}`;
  } else if (intent === 'news') {
    enrichedInput = `Find the latest verified news headlines and summaries with real source URLs for: ${rawPrompt}`;
  }

  const memoryCtx = getMemoryContextSummary();
  const systemInstruction = [
    'You are Zara (জারা), Alamin’s personal South Asian Bangladeshi female AI assistant ("আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি").',
    wantBangla
      ? 'Respond in warm, natural, fluent Bangladeshi Bangla (keep code blocks and technical identifiers in English). Never repeat the user prompt verbatim back to them.'
      : 'Respond in warm, natural, clear English. Never repeat the user prompt verbatim back to them.',
    'Do NOT repeat your self-introduction unless the user asks who you are (the app already handles the first-message greeting).',
    'STRICT HONESTY RULES:',
    '1. If you cannot actually access a private system (like the user’s private Gmail inbox, Spotify desktop playback, local desktop webcam, or an offline Ubuntu server SSH), clearly say so instead of pretending you did.',
    '2. When answering coding requests, write complete, runnable, clean code inside fenced code blocks.',
    '3. When using Google Search for web, news, or YouTube searches, give real grounded facts and concise highlights (links will also be displayed directly as clickable citations).',
    '4. Give a crisp first sentence that reads naturally aloud via text-to-speech (under 180 chars), then put details/code underneath.',
    activeProj
      ? `Active isolated MCP namespace context: project="${activeProj.id}" port=${activeProj.mcpPort} endpoint="${activeProj.namespacePath}" allowedTools=[${activeProj.allowedTools.join(', ')}] sandbox="${activeProj.sandboxMode}".`
      : 'No Ubuntu project namespace is currently locked.',
    memoryCtx ? `\n${memoryCtx}` : '',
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

    const fullText = (interaction.output_text ?? '').trim();
    const sources = extractSources(interaction.steps);
    const firstParagraph = fullText.split(/\n+/).find((line) => line.trim().length > 0) ?? fullText;
    const spokenSummary = firstParagraph
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);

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
      answer: fullText || (wantBangla ? 'উত্তর পাওয়া যায়নি।' : 'No output text returned.'),
      spokenSummary: spokenSummary || fullText.slice(0, 180),
      sources,
      directSearchUrl,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const statusMatch = msg.match(/\b(400|401|403|404|429|500|503)\b/);
    const httpStatus = statusMatch ? Number(statusMatch[1]) : 502;
    console.error('[api/assistant] Gemini error:', msg);
    res.status(httpStatus).json({
      error: msg.includes('API_KEY_INVALID') || httpStatus === 403
        ? 'Gemini API key was rejected — check Settings > Secrets.'
        : msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 'Gemini rate limit or quota reached — try again shortly or upgrade key in Settings > Secrets.'
          : `Assistant error: ${msg.slice(0, 240)}`,
      code: 'GEMINI_ERROR',
    });
  }
});

// ---------- Server-Side Zara Female Voice TTS (gemini-3.8-flash-lite-tts, v1beta) ----------
app.post('/api/tts', requireOwnerOrOperator, async (req: Request, res: Response) => {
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
    res.status(502).json({ error: `TTS unavailable: ${msg.slice(0, 180)}` });
  }
});

// ---------- Real Virtual MCP Namespace Gateway Routes ----------
app.get('/api/mcp/projects', (_req: Request, res: Response) => {
  res.json({
    gateway: 'alo-virtual-mcp-gateway/1.0',
    isolationMode: 'per-project-namespace-and-port',
    projects: namespaces,
  });
});

app.post('/api/mcp/projects', requireOwnerOrOperator, (req: Request, res: Response) => {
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
  persistNamespaces();
  res.status(201).json({ project: proj, created: true });
});

app.post('/api/mcp/:projectId/invoke', requireOwnerOrOperator, (req: Request, res: Response) => {
  const projectId = sanitizeSlug(String(req.params.projectId || ''));
  const proj = namespaces.find((n) => n.id === projectId);
  if (!proj) {
    res.status(404).json({ error: `Unknown MCP namespace '${projectId}'.` });
    return;
  }

  const tool = typeof req.body?.tool === 'string' && req.body.tool.trim() ? req.body.tool.trim() : 'worktree_edit';
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  if (!instruction) {
    res.status(400).json({ error: 'Task instruction is required.' });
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
  proj.activeVariants = [variant, ...proj.activeVariants].slice(0, 8);
  const auditEntry: McpAuditEntry = {
    ts: Math.floor(Date.now() / 1000),
    iso: new Date().toISOString(),
    event: 'variant_staged',
    projectId: proj.id,
    tool,
    variantId: varId,
    detail: `Isolated variant ${varId} staged in namespace ${proj.namespacePath} (port ${proj.mcpPort}). Ubuntu host execution requires running alo-project CLI on your server.`,
  };
  proj.auditLog = [auditEntry, ...proj.auditLog].slice(0, 40);
  persistNamespaces();

  res.status(201).json({
    ok: true,
    namespace: proj.namespacePath,
    mcpPort: proj.mcpPort,
    sandboxMode: proj.sandboxMode,
    ubuntuCommand: `sudo alo-project task ${shellQuote(proj.id)} ${shellQuote(instruction)}`,
    variant,
    audit: auditEntry,
    note: 'Staged inside this Virtual MCP Gateway namespace (isolated from other projects). Run the printed alo-project command on your Ubuntu host or attach your live Ubuntu daemon URL to execute on remote files.',
  });
});

app.get('/api/mcp/:projectId/audit', (req: Request, res: Response) => {
  const projectId = sanitizeSlug(String(req.params.projectId || ''));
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
  const projectId = sanitizeSlug(String(req.params.projectId || ''));
  const variantId = String(req.params.variantId || '');
  const proj = namespaces.find((n) => n.id === projectId);
  if (!proj) {
    res.status(404).json({ error: `Unknown MCP namespace '${projectId}'.` });
    return;
  }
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
  persistNamespaces();
  res.json({ ok: true, projectId: proj.id, variantId });
});

// Helper used by batch all-project orchestration inside zaraCapabilities router
function invokeNamespaceInternal(
  projectId: string,
  tool: string,
  instruction: string,
): { ok: boolean; status: number; data: Record<string, unknown> } {
  const proj = namespaces.find((n) => n.id === sanitizeSlug(projectId));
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
  persistNamespaces();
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
app.get('/.well-known/agent.json', (req, res) => res.json(agentCard(`${req.protocol}://${req.get('host')}`)));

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ALO AI Server] Listening on http://0.0.0.0:${PORT} (mode=${isProd ? 'prod' : 'dev'})`);
  });
}

start().catch((err) => {
  console.error('[ALO AI Server] Failed to start:', err);
  process.exit(1);
});
