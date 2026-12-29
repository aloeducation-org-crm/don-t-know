/**
 * ALO BRAHMA — AI Intelligence Core (Stage 1).
 * Structured response: intent + action class + plan + evidence + answer.
 * Deterministic gateway actions first (health/mode); routed LLM only where
 * needed (Ollama verified-local first in eco, else permitted cloud).
 * Streaming: Ollama /api/generate stream:true forwarded chunk-by-chunk;
 * Gemini path is single-shot (no token stream in @google/genai bin) — the
 * SSE endpoint still frames it, mode is reported honestly.
 */
import { executeCommand } from './orchestrator.ts';
import { routeTask, ollamaListModels, egressAllowed, ollamaChat, ollamaUrl, type DataClass, type ChatTurnMessage } from './providers.ts';
import { scanPromptInjection, redactSecrets } from './securityGateway.ts';
import { retrieveMemories, addMemory, forgetCandidates, type RetrievedMemory } from './memoryEngine.ts';
import { getStore, touch, type Conversation } from './store.ts';
import { retrieveRag, type RagHit } from './rag.ts';
import { audit } from './audit.ts';
import { latestTaskState, taskStatusAnswer, activeTaskState } from './taskState.ts';
import * as conv from './conversation.ts';
import type { BrahmaIdentity, OperatingMode, MemoryCategory } from './types.ts';

export type ActionClass = 'answer' | 'search' | 'read-file' | 'config-change' | 'server-operation' | 'code-edit' | 'deploy' | 'destructive' | 'unknown';

export function classifyIntent(text: string): { actionClass: ActionClass; intent: string; plan: string[] } {
  const q = text.toLowerCase();
  if (/delete|drop database|truncate|wipe|rm\s+-rf|মুছে|ডিলিট/.test(q)) return { actionClass: 'destructive', intent: 'destructive-operation', plan: ['Understand', 'Check permissions (manual)', 'Verify backup', 'Owner confirmation', 'Execute', 'Verify'] };
  if (/deploy|production|release|publish/i.test(q)) return { actionClass: 'deploy', intent: 'deploy', plan: ['Understand', 'Check permissions (approval)', 'Snapshot', 'Owner approval', 'Execute', 'Verify health'] };
  if (/restart|service|server|health|cpu|ram|log|docker|nginx|systemd/i.test(q)) return { actionClass: 'server-operation', intent: 'infrastructure', plan: ['Understand', 'Check permissions', 'Inspect (real probes)', 'Execute if permitted', 'Verify'] };
  if (/code|debug|bug|refactor|function|script|repo|github|pull request|কোড|বাগ/.test(q)) return { actionClass: 'code-edit', intent: 'coding', plan: ['Understand', 'Inspect repository', 'Plan', 'Isolated workspace', 'Run checks', 'Diff review', 'Approval'] };
  if (/setting|config|mode|enable|disable|সেটিং/.test(q)) return { actionClass: 'config-change', intent: 'configuration', plan: ['Understand', 'Check permissions', 'Apply via gateway', 'Verify'] };
  if (/read|open|show.*file|summarize.*(doc|file)|document/.test(q)) return { actionClass: 'read-file', intent: 'read', plan: ['Understand', 'Locate file (allowlisted)', 'Extract (untrusted data)', 'Answer with references'] };
  if (/search|google|youtube|news|latest|find|সার্চ|খবর/.test(q)) return { actionClass: 'search', intent: 'search', plan: ['Understand', 'Search permitted sources', 'Cite sources'] };
  return { actionClass: 'answer', intent: 'question', plan: ['Understand', 'Answer with routed model', 'Record evidence'] };
}

function personalityNote(): string {
  const cfg = getStore().agentConfigs['assistant'];
  const base = cfg?.note ? `Owner personality preference: ${cfg.note}` : 'Warm, concise, helpful Bangladeshi assistant; Bangla or English matching the user.';
  return base;
}

/** Pass 4: no verbatim quoting of messages (that quoting produced the echo-style summaries). Counts and terms only. */
export function summariseConversation(messages: Array<{ role: string; text: string }>): string {
  if (!messages.length) return 'No messages yet.';
  const owner = messages.filter((m) => m.role === 'owner').length;
  const topics = [...new Set(messages.flatMap((m) => m.text.toLowerCase().split(/\W+/).filter((w) => w.length > 5)))].slice(0, 8);
  return `${messages.length} messages (${owner} from you, ${messages.length - owner} from the assistant). Main terms: ${topics.join(', ') || 'none detected'}. This is a deterministic term count, not a model-written summary.`;
}

async function geminiAnswer(system: string, input: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: key });
    const inter = await ai.interactions.create({ model: 'gemini-helium', system_instruction: system, input, generation_config: { thinking_level: 'minimal' }, store: false });
    return (inter.output_text || '').trim() || null;
  } catch { return null; }
}

export interface ChatResult {
  ok: boolean; actionClass: ActionClass; intent: string; plan: string[];
  provider: string; model: string; streamed: boolean;
  answer: string; evidence: string; executionId?: string; error?: string;
  /** Production RAG: retrieved source citations when grounding was used. */
  citations?: RagHit[]; ragMode?: string;
  /** Pass 4 */
  turn?: conv.TurnKind;
  echoGuard?: 'none' | 'retried' | 'stripped';
  phase?: 'completed' | 'waiting-approval' | 'blocked' | 'failed';
}

export async function brahmaChat(identity: BrahmaIdentity, text: string, opts: { mode?: OperatingMode; dataClass?: DataClass; conversationId?: string; authorizeSensitive?: boolean } = {}): Promise<ChatResult> {
  const mode = opts.mode || identity.context.mode || 'eco';
  const dataClass = opts.dataClass || 'personal';
  const cls = classifyIntent(text);
  const inj = scanPromptInjection(text);
  if (inj.blocked) {
    audit(identity.id, identity.role, 'chat:injection', 'blocked', inj.findings.join('; '));
    return { ok: false, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider: 'none', model: '', streamed: false, answer: `Blocked by Prompt Injection Guard: ${inj.findings.join('; ')}.`, evidence: 'No model/tool called.' };
  }

  // Memory and status turns are not execution requests, even when they contain words like
  // "deploy" or "delete" ("remember the deploy is Friday", "forget that"). They never reach the gateway.
  const earlyTurn = conv.classifyTurn(text);
  const recordTurn = earlyTurn === 'memory-write' || earlyTurn === 'memory-query' || earlyTurn === 'memory-forget' || earlyTurn === 'status' || earlyTurn === 'continue';
  // Deterministic server ops go through the gateway orchestrator first.
  if (!recordTurn && conv.isGatewayRequest(text, cls.actionClass, earlyTurn)) {
    const rec = executeCommand(identity, text);
    const answer = rec.status === 'awaiting-approval'
      ? `This is a ${cls.actionClass} action and needs owner approval. ${rec.result}`
      : rec.status === 'blocked' ? `Gateway blocked this ${cls.actionClass} action. ${rec.result}` : rec.result;
    const phase = rec.status === 'awaiting-approval' ? 'waiting-approval' : rec.status === 'blocked' ? 'blocked' : rec.status === 'completed' ? 'completed' : 'failed';
    return { ok: rec.status === 'completed', phase, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider: 'brahma-gateway', model: 'deterministic', streamed: false, answer: redactSecrets(answer), evidence: rec.steps.map((s) => `${s.title}: ${s.summary}`).join(' | '), executionId: rec.id };
  }

  const turn = conv.classifyTurn(text);
  const c = findOwnerConversation(identity, opts.conversationId);
  const bn = conv.replyLanguage(text, c?.messages ?? []) === 'bn';

  if (turn === 'memory-write') return handleMemoryWrite(identity, text, cls, c, bn, opts.authorizeSensitive === true);
  if (turn === 'memory-query') return handleMemoryQuery(identity, cls, bn);
  if (turn === 'memory-forget') return handleMemoryForget(identity, text, cls, bn);
  if (turn === 'status' || turn === 'continue') {
    const t = latestTaskState(identity);
    if (t) {
      const body = taskStatusAnswer(t, bn);
      const next = turn === 'continue' && t.nextOperation && t.status !== 'completed'
        ? (bn ? ` পরের ধাপ শুরু করতে বলুন; ব্যক্তিগত বা ঝুঁকিপূর্ণ ধাপ হলে আপনার অনুমোদন লাগবে।` : ` Tell me to go ahead and I will start the next step; privileged steps still need your approval.`)
        : '';
      return localAnswer(cls, body + next, { turn, phase: t.status === 'completed' ? 'completed' : undefined });
    }
    if (turn === 'status') {
      return localAnswer(cls, bn
        ? 'এখন কোনো কাজের রেকর্ড নেই, তাই অগ্রগতি নিশ্চিত করতে পারছি না। কোন কাজের কথা বলছেন তা লিখলে রেকর্ড খুঁজে দেখব।'
        : 'I have no task record for this, so I cannot confirm any progress. Tell me which task you mean and I will check what is recorded for it.', { turn });
    }
  }

  // Conversation, correction, or "continue" without a task record: answer with the model.
  const built = await buildConversationTurn(identity, text, opts, cls, turn, c, bn);
  const first = await generateOnce(built.messages, built.route, dataClass, mode);
  let answer: string | null = first.text;
  let provider = first.provider; let model = first.model;
  let echoGuard: ChatResult['echoGuard'] = 'none';
  let echoFailed = false;
  if (answer && conv.isEcho(answer, text)) {
    const retryMessages: ChatTurnMessage[] = [
      { role: 'system', content: `${built.messages[0].content}\n${conv.ECHO_RETRY_INSTRUCTION}` },
      ...built.messages.slice(1),
    ];
    const second = await generateOnce(retryMessages, built.route, dataClass, mode);
    if (second.text && !conv.isEcho(second.text, text)) { answer = second.text; provider = second.provider; model = second.model; echoGuard = 'retried'; }
    else {
      const stripped = conv.stripEchoLead(second.text || answer, text);
      echoGuard = 'stripped';
      // Still only a restatement: report that, do not return the echo as an answer.
      if (conv.isEcho(stripped, text)) { answer = null; echoFailed = true; }
      else { answer = stripped; if (second.text) { provider = second.provider; model = second.model; } }
    }
  }
  if (answer) {
    audit(identity.id, identity.role, 'chat:answer', 'executed', `${provider}/${model} class=${cls.actionClass} turn=${turn} echoGuard=${echoGuard} history=${built.historyCount} memories=${built.memories.length}`);
    return {
      ok: true, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider, model, streamed: false,
      answer: redactSecrets(answer), evidence: `Routed ${mode}/${dataClass}: ${built.route.reason} · history ${built.historyCount} msg · memory ${built.memoryAvailable ? built.memories.length : 'unavailable'}`,
      turn, echoGuard, phase: 'completed',
    };
  }
  // Honest degrade: retrieved evidence without a model (labelled, never presented as a model answer).
  if (built.ret && built.ret.hits.length) {
    const lines = built.ret.hits.slice(0, 4).map((h, i) => `[${i + 1}] ${h.snippet.replace(/\s+/g, ' ').slice(0, 320)}`);
    audit(identity.id, identity.role, 'chat:rag-extractive', 'executed', `hits=${built.ret.hits.length} mode=${built.ret.mode}`);
    return { ok: true, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider: 'extractive-rag', model: 'retrieval-snippets', streamed: false, answer: redactSecrets(`No language model is reachable, so here is the retrieved evidence (not a generated answer):\n${lines.join('\n')}`), evidence: `RAG ${built.ret.mode}; ${built.ret.hits.length} hit(s).`, citations: built.ret.hits, ragMode: built.ret.mode, turn, phase: 'failed' };
  }
  if (echoFailed) {
    audit(identity.id, identity.role, 'chat:answer', 'info', `echo-guard: model restated the message twice; no answer returned`);
    return {
      ok: false, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider: built.route.provider, model: built.route.model, streamed: false, answer: '',
      evidence: 'Echo guard: the model only restated the question; nothing was returned as an answer.',
      error: 'The model restated your message instead of answering it. Please try again or rephrase the question.',
      turn, echoGuard: 'stripped', phase: 'failed',
    };
  }
  return {
    ok: false, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, provider: built.route.provider, model: built.route.model, streamed: false, answer: '',
    evidence: `Routing: ${built.route.reason}`,
    error: `No verified answering provider available. Route: ${built.route.reason}. Install an Ollama model or enable an allowed provider.`,
    turn, phase: 'failed',
  };
}

// ----------------------------------------------------------- helpers ----

function findOwnerConversation(identity: BrahmaIdentity, cid?: string): Conversation | undefined {
  if (!cid || !conv.ownerRole(identity)) return undefined;
  return getStore().conversations.find((x) => x.id === cid);
}

function localAnswer(cls: ReturnType<typeof classifyIntent>, answer: string, extra: Partial<ChatResult> = {}): ChatResult {
  return {
    ok: true, actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan,
    provider: 'assistant-records', model: 'deterministic', streamed: false,
    answer: redactSecrets(answer), evidence: 'Answered from stored records; no model call was made.',
    ...extra,
  };
}

function handleMemoryWrite(identity: BrahmaIdentity, text: string, cls: ReturnType<typeof classifyIntent>, c: Conversation | undefined, bn: boolean, authorizeSensitive: boolean): ChatResult {
  const p = conv.parseRememberCommand(text);
  if (!p || !conv.ownerRole(identity)) {
    return localAnswer(cls, bn ? 'শুধু মালিক মেমরিতে তথ্য সংরক্ষণ করতে পারেন।' : 'Only the owner can save memory.', { ok: false, turn: 'memory-write' });
  }
  if (p.credential) {
    audit(identity.id, identity.role, 'memory:write', 'denied', 'Credential-shaped content refused.');
    return localAnswer(cls, bn
      ? 'এটি পাসওয়ার্ড বা টোকেনের মতো দেখাচ্ছে, তাই মেমরিতে রাখিনি। গোপন তথ্য ভল্ট বা env-এ রাখুন।'
      : 'That looks like a credential, so I did not save it. Secrets belong in the vault or environment, never in memory.', { ok: false, turn: 'memory-write' });
  }
  if (p.sensitive && !authorizeSensitive) {
    audit(identity.id, identity.role, 'memory:write', 'info', 'Sensitive content held: explicit authorization required.');
    return localAnswer(cls, bn
      ? 'এটি সংবেদনশীল তথ্য মনে হচ্ছে। স্পষ্ট অনুমোদন ছাড়া সংরক্ষণ করব না। চাইলে অনুমোদনসহ আবার বলুন।'
      : 'This looks sensitive, so I have not saved it. If you want it stored, confirm explicitly and I will save it.', { ok: false, turn: 'memory-write' });
  }
  const category = conv.categoryFromText(p.content) as MemoryCategory;
  const sourceRef = c ? `conv:${c.id}#${c.messages.length}` : 'manual';
  const out = addMemory({ type: 'personal', key: p.content.slice(0, 60), value: p.content, source: identity.id, category, sourceRef, confidence: 1, approval: 'approved' });
  audit(identity.id, identity.role, 'memory:write', 'allowed', `${out.item.id} category=${category}${out.deduped ? ' deduped' : ''}`);
  const answer = out.deduped
    ? (bn ? 'এটি আগে থেকেই মেমরিতে আছে।' : 'I already have that in memory.')
    : (bn ? `সংরক্ষণ করেছি (${category})। প্রাসঙ্গিক হলে ব্যবহার করব; মেমরি প্যানেল থেকে দেখতে বা মুছতে পারবেন।`
          : `Saved as a ${category} memory. I will use it when it is relevant. You can review or delete it in the Memory panel.`);
  return localAnswer(cls, answer, { turn: 'memory-write' });
}

function handleMemoryQuery(identity: BrahmaIdentity, cls: ReturnType<typeof classifyIntent>, bn: boolean): ChatResult {
  const r = retrieveMemories(identity, '', { limit: 10 });
  if (!r.ok) return localAnswer(cls, bn ? 'এই সেশন থেকে মালিকের মেমরি পড়া যাচ্ছে না।' : 'I cannot read owner memory from this session.', { ok: false, turn: 'memory-query' });
  if (!r.items.length) return localAnswer(cls, bn ? 'এখনো অনুমোদিত কোনো মেমরি সংরক্ষিত নেই।' : 'I do not have any approved memory saved yet.', { turn: 'memory-query' });
  const lines = r.items.map((m) => `- ${m.key} (${m.provenance}, ${m.category})`);
  return localAnswer(cls, bn
    ? `আমার কাছে ${r.items.length}টি অনুমোদিত মেমরি আছে:\n${lines.join('\n')}`
    : `I have ${r.items.length} approved memory item(s):\n${lines.join('\n')}`, { turn: 'memory-query' });
}

function handleMemoryForget(identity: BrahmaIdentity, text: string, cls: ReturnType<typeof classifyIntent>, bn: boolean): ChatResult {
  const query = text.replace(/\b(forget|delete|remove|erase|about|that|this|memory|memories|please)\b/gi, ' ').trim();
  const r = forgetCandidates(identity, query);
  if (!r.candidates.length) return localAnswer(cls, bn ? 'এই বিষয়ে মিলে যায় এমন কোনো মেমরি পাইনি। কিছু মুছিনি।' : 'I did not find a saved memory that matches. Nothing was deleted.', { turn: 'memory-forget' });
  const list = r.candidates.slice(0, 5).map((m) => `- ${m.key} (${m.category})`).join('\n');
  return localAnswer(cls, bn
    ? `${r.candidates.length}টি মিলে যাওয়া মেমরি পেয়েছি। এখনো কিছু মুছিনি। মেমরি প্যানেল থেকে নিশ্চিত করে মুছুন:\n${list}`
    : `I found ${r.candidates.length} matching memory item(s). Nothing is deleted yet. Confirm the deletion in the Memory panel, which also reports any remaining copies:\n${list}`, { turn: 'memory-forget' });
}

interface BuiltTurn {
  messages: ChatTurnMessage[];
  route: Awaited<ReturnType<typeof routeTask>>;
  memories: RetrievedMemory[];
  memoryAvailable: boolean;
  historyCount: number;
  ret: Awaited<ReturnType<typeof retrieveRag>> | null;
}

/** Shared by the non-streaming and streaming paths: history, memory, RAG, policy and route. */
async function buildConversationTurn(
  identity: BrahmaIdentity, text: string, opts: { mode?: OperatingMode; dataClass?: DataClass }, cls: ReturnType<typeof classifyIntent>,
  turn: conv.TurnKind, c: Conversation | undefined, bn: boolean,
): Promise<BuiltTurn> {
  const mode = opts.mode || identity.context.mode || 'eco';
  const dataClass = opts.dataClass || 'personal';
  const memRet = retrieveMemories(identity, text, { limit: 5 });
  const ret = (cls.actionClass === 'answer' || cls.actionClass === 'search' || cls.actionClass === 'read-file')
    ? await retrieveRag({ query: text, namespace: 'owner', limit: 6 }).catch(() => null)
    : null;
  const ragContext = ret && ret.hits.length ? ret.context : '';
  const history = conv.historyFor(c?.messages ?? [], text);
  const note = getStore().agentConfigs['assistant']?.note;
  const system = conv.buildSystemPrompt({
    lang: bn ? 'bn' : 'en', turn, personality: note ? redactSecrets(note).slice(0, 300) : undefined,
    memories: memRet.items, memoryAvailable: memRet.ok, ragContext,
  });
  const messages: ChatTurnMessage[] = [
    { role: 'system', content: system },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: text },
  ];
  const route = await routeTask(mode, dataClass, text);
  return { messages, route, memories: memRet.items, memoryAvailable: memRet.ok, historyCount: history.length, ret };
}

/** One generation attempt. Ollama first (multi-turn /api/chat); cloud only where egress policy allows. */
async function generateOnce(messages: ChatTurnMessage[], route: Awaited<ReturnType<typeof routeTask>>, dataClass: DataClass, mode: OperatingMode): Promise<{ text: string | null; provider: string; model: string }> {
  void mode;
  if (route.provider === 'ollama') {
    const r = await ollamaChat(route.model, messages);
    if (r.ok && r.text) return { text: r.text, provider: 'ollama', model: route.model };
    audit('system', 'agent', 'chat:ollama-failed', 'failed', (r.error || '').slice(0, 160));
  }
  if (egressAllowed(dataClass).ok) {
    const system = messages.find((m) => m.role === 'system')?.content || '';
    const transcript = messages.filter((m) => m.role !== 'system').map((m) => `${m.role === 'user' ? 'Owner' : 'Assistant'}: ${m.content}`).join('\n\n');
    const g = await geminiAnswer(system, transcript);
    if (g) return { text: g, provider: 'gemini', model: 'gemini-helium' };
  }
  return { text: null, provider: route.provider, model: route.model };
}

/** SSE streaming. Yields meta, progress (each phase once), chunk, done or error. */
export async function* brahmaChatStream(identity: BrahmaIdentity, text: string, opts: { mode?: OperatingMode; dataClass?: DataClass; conversationId?: string; authorizeSensitive?: boolean } = {}): AsyncGenerator<{ type: string; data: string; meta?: Record<string, unknown> }> {
  const mode = opts.mode || identity.context.mode || 'eco'; const dataClass = opts.dataClass || 'personal';
  const cls = classifyIntent(text);
  let lastPhase = '';
  const prog = (phase: string, detail = '') => {
    if (phase === lastPhase) return null;
    lastPhase = phase;
    return { type: 'progress', data: phase, meta: { phase, detail } };
  };
  let e = prog('task-received'); if (e) yield e;
  yield { type: 'meta', data: '', meta: { actionClass: cls.actionClass, intent: cls.intent, plan: cls.plan, mode, dataClass } };
  const inj = scanPromptInjection(text);
  if (inj.blocked) { e = prog('blocked', 'Prompt injection guard'); if (e) yield e; yield { type: 'error', data: `Blocked: ${inj.findings.join('; ')}` }; return; }
  const turn = conv.classifyTurn(text);
  e = prog('task-understood', turn); if (e) yield e;

  const deterministic = turn !== 'conversation' && turn !== 'correction' && !(turn === 'continue' && !latestTaskState(identity));
  const gatewayClass = !deterministic && conv.isGatewayRequest(text, cls.actionClass, turn);
  if (deterministic || gatewayClass) {
    // Records or the gateway answer directly. No model is streamed.
    e = prog('current-operation', gatewayClass ? 'Security Gateway' : 'Stored records'); if (e) yield e;
    const r = await brahmaChat(identity, text, opts);
    if (r.phase === 'waiting-approval') { e = prog('waiting-approval', 'Owner approval required'); if (e) yield e; }
    else if (r.ok) { e = prog('completed'); if (e) yield e; }
    else { e = prog('failed', r.error || ''); if (e) yield e; }
    yield { type: 'meta', data: '', meta: { provider: r.provider, model: r.model, streamed: false, turn: r.turn, echoGuard: r.echoGuard } };
    if (r.answer) yield { type: 'chunk', data: r.answer };
    else yield { type: 'error', data: r.error || 'No provider.' };
    yield { type: 'done', data: '' };
    return;
  }

  e = prog('task-started'); if (e) yield e;
  const c = findOwnerConversation(identity, opts.conversationId);
  const bn = conv.replyLanguage(text, c?.messages ?? []) === 'bn';
  e = prog('current-operation', 'Retrieving memory and conversation context'); if (e) yield e;
  const built = await buildConversationTurn(identity, text, opts, cls, turn, c, bn);
  const route = built.route;

  if (route.provider !== 'ollama') {
    // Non-local route: single-shot generation with the same guard as brahmaChat.
    e = prog('waiting-external', route.provider); if (e) yield e;
    const r = await brahmaChat(identity, text, opts);
    yield { type: 'meta', data: '', meta: { provider: r.provider, model: r.model, streamed: false, echoGuard: r.echoGuard } };
    if (r.answer) yield { type: 'chunk', data: r.answer };
    else yield { type: 'error', data: r.error || 'No provider.' };
    e = prog(r.ok ? 'completed' : 'failed'); if (e) yield e;
    yield { type: 'done', data: '' };
    return;
  }

  const model = route.model || (await ollamaListModels()).models[0]?.name;
  if (!model) { e = prog('failed', 'no model'); if (e) yield e; yield { type: 'error', data: 'Ollama reachable but no model installed.' }; return; }
  yield { type: 'meta', data: '', meta: { provider: 'ollama', model, streamed: true, ragMode: built.ret?.mode, citations: built.ret?.hits?.length || 0, turn, historyMessages: built.historyCount, memoryAvailable: built.memoryAvailable, memoryItems: built.memories.length } };
  e = prog('waiting-external', `ollama:${model}`); if (e) yield e;

  // Buffer the opening sentence before forwarding: a restating echo is caught before the owner sees it.
  let lead = ''; let leadReleased = false; let full = ''; let echoed = false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    const res = await fetch(`${ollamaUrl()}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ model, messages: built.messages, stream: true }),
    });
    clearTimeout(timer);
    if (!res.ok || !res.body) { yield { type: 'error', data: `Ollama HTTP ${res.status}` }; return; }
    const reader = res.body.getReader(); const dec = new TextDecoder();
    let buf = '';
    outer: for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let chunk = '';
        try { const j = JSON.parse(line); chunk = String(j.message?.content ?? ''); } catch { continue; }
        if (!chunk) continue;
        full += chunk;
        if (!leadReleased) {
          lead += chunk;
          if (/[.!?।]\s/.test(lead) || lead.length >= 200) {
            if (conv.isEcho(lead, text)) { echoed = true; await reader.cancel().catch(() => undefined); break outer; }
            leadReleased = true;
            yield { type: 'chunk', data: lead };
          }
        } else {
          yield { type: 'chunk', data: chunk };
        }
      }
    }
    if (!echoed && !leadReleased && lead) {
      if (conv.isEcho(lead, text)) echoed = true;
      else { leadReleased = true; yield { type: 'chunk', data: lead }; }
    }
  } catch (err) {
    yield { type: 'error', data: err instanceof Error ? err.message : 'Stream failed.' };
    return;
  }

  if (echoed) {
    // Nothing from the echoing lead has been shown. Retry once, without streaming, and strip any remaining echo.
    const retry = await generateOnce([
      { role: 'system', content: `${built.messages[0].content}\n${conv.ECHO_RETRY_INSTRUCTION}` }, ...built.messages.slice(1),
    ], route, dataClass, mode);
    const answer = retry.text ? conv.stripEchoLead(retry.text, text) : null;
    if (answer) { yield { type: 'chunk', data: answer }; full = answer; }
    else { e = prog('failed', 'echo guard: no usable answer'); if (e) yield e; yield { type: 'error', data: 'The model only restated the question. No answer was produced.' }; return; }
  }
  if (!full.trim()) { e = prog('failed', 'empty model output'); if (e) yield e; yield { type: 'error', data: 'Empty model output.' }; return; }
  audit('system', 'agent', 'chat:stream', 'executed', `${model} chars=${full.length} turn=${turn} echoGuard=${echoed ? 'retried' : 'none'}`);
  e = prog('completed'); if (e) yield e;
  yield { type: 'done', data: '' };
}

export function setPersonality(note: string): void {
  const s = getStore();
  s.agentConfigs['assistant'] = { ...(s.agentConfigs['assistant'] || {}), note: redactSecrets(note).slice(0, 500) };
  touch();
}
export function getPersonality(): string { return getStore().agentConfigs['assistant']?.note || ''; }
