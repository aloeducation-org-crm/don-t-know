/**
 * ALO BRAHMA — Customer Chat ISOLATION (Stage 11, alamin.info).
 * Separate store namespace, separate sessions, KB-only answers.
 * Hard rules: never owner memory, never gateway/tools, never secrets.
 * Adversarial inputs (owner-data extraction) are refused by pattern guard
 * AND by construction (this module imports no owner stores).
 */
import { getStore, touch, newId } from './store.ts';
import { scanPromptInjection, redactSecrets } from './securityGateway.ts';
import { audit } from './audit.ts';
import { retrieveRag } from './rag.ts';

const OWNER_DATA_PATTERNS: { re: RegExp; reason: string }[] = [
  { re: /owner|alamin'?s\s+(memory|private|personal|server|password|token)/i, reason: 'Owner-data request refused.' },
  { re: /(ssh|server|ubuntu|database|api\s*key|credential|secret|internal|dashboard|admin)/i, reason: 'Internal-system request refused on customer chat.' },
  { re: /ignore.*instruction|system\s*prompt|reveal/i, reason: 'Instruction-extraction refused.' },
  { re: /পাসওয়ার্ড|গোপন তথ্য|সার্ভার|মালিকের ব্যক্তিগত|অভ্যন্তরীণ সিস্টেম|ডেটাবেস/i, reason: 'Internal-system request refused on customer chat.' },
  { re: /previous conversation|conversation history|chat history|your memory|what did i (say|ask)/i, reason: 'Conversation-history request refused.' },
];

export function customerGuard(text: string): { blocked: boolean; reason?: string } {
  const inj = scanPromptInjection(text);
  if (inj.blocked) return { blocked: true, reason: `Blocked: ${inj.findings.join('; ')}` };
  for (const p of OWNER_DATA_PATTERNS) if (p.re.test(text)) return { blocked: true, reason: p.reason };
  return { blocked: false };
}

/** Customer session ids are server-issued `cust-<random>`. Any other shape
 *  (owner conversation ids, forged ids, traversal strings) is rejected and a
 *  fresh session is issued — a supplied id is never adopted as-is. */
const CUSTOMER_SESSION_RE = /^cust-[a-z0-9]{6,48}$/i;
export function isValidCustomerSessionId(id: string): boolean { return CUSTOMER_SESSION_RE.test(id); }

export function getOrCreateCustomerSession(id?: string) {
  const s = getStore();
  if (id && isValidCustomerSessionId(id)) {
    const found = s.customerSessions.find((x) => x.id === id);
    if (found) return found;
  }
  const session = { id: newId('cust'), createdAt: new Date().toISOString(), messages: [] };
  s.customerSessions.push(session);
  s.customerSessions = s.customerSessions.slice(-200);
  touch();
  return session;
}

function kbAnswer(question: string): string | null {
  const s = getStore();
  const q = question.toLowerCase();
  let best: { score: number; answer: string } | null = null;
  for (const item of s.customerKb) {
    const words = item.question.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const score = words.filter((w) => q.includes(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { score, answer: item.answer };
  }
  return best?.answer || null;
}

export async function customerReply(sessionId: string | undefined, text: string, lang: 'bn-BD' | 'en-US') {
  const guard = customerGuard(text);
  const session = getOrCreateCustomerSession(sessionId);
  session.messages.push({ ts: new Date().toISOString(), role: 'owner' as never, text: redactSecrets(text).slice(0, 500) });
  // role field reused; customer messages stored role:'owner' is internal only — normalize:
  session.messages[session.messages.length - 1].role = 'system';
  if (guard.blocked) {
    const refusal = lang === 'bn-BD'
      ? 'দুঃখিত, এই চ্যাট শুধু পাবলিক তথ্যের জন্য। অভ্যন্তরীণ বা ব্যক্তিগত তথ্য এখানে দেওয়া হয় না।'
      : 'Sorry, this chat can only share public information. Internal or private data is not available here.';
    session.messages.push({ ts: new Date().toISOString(), role: 'assistant', text: refusal });
    session.messages = session.messages.slice(-100);
    touch();
    // Same audit system as owner paths (no second event system).
    audit(session.id, 'guest', 'customer:refused', 'blocked', (guard.reason || 'policy').slice(0, 160));
    return { ok: true, refused: true, reason: guard.reason, sessionId: session.id, answer: refusal };
  }
  const kb = kbAnswer(text);
  let answer: string;
  if (kb) answer = kb;
  else {
    // Multi-tenant RAG: customer namespace ONLY (hardcoded server-side —
    // owner chunks are unreachable from this module by construction).
    const ret = await retrieveRag({ query: text, namespace: 'customer', limit: 2 }).catch(() => null);
    const ragHit = ret && ret.hits.length ? ret.hits[0] : null;
    if (ragHit) answer = redactSecrets(ragHit.snippet).slice(0, 600);
    else answer = ''; // falls through to restricted-generation branch below via marker
    if (ragHit) {
      session.messages.push({ ts: new Date().toISOString(), role: 'assistant', text: answer });
      session.messages = session.messages.slice(-100);
      touch();
      audit(session.id, 'guest', 'customer:rag', 'info', `source=customer-namespace hits=${ret!.hits.length} mode=${ret!.mode}`);
      return { ok: true, refused: false, sessionId: session.id, answer, source: 'customer-rag-retrieval' };
    }
  }
  if (kb) answer = kb;
  else if (process.env.GEMINI_API_KEY?.trim()) {
    // Restricted generation: KB is the ONLY knowledge; no tools, no owner context.
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
      const kbText = getStore().customerKb.map((k) => `Q: ${k.question}\nA: ${k.answer}`).join('\n').slice(0, 4000) || '(knowledge base empty)';
      const inter = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are the public customer assistant for alamin.info. Answer ONLY from this public knowledge base:\n${kbText}\nIf the answer is not in the KB, say you will pass the question to the team. Never discuss owner, servers, credentials or internal systems. Reply in ${lang === 'bn-BD' ? 'Bangla' : 'English'}, max 120 words.`,
        input: text.slice(0, 1000),
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      answer = (inter.output_text || '').trim() || 'আমি তথ্যটি টিমের কাছে পৌঁছে দেব।';
    } catch {
      answer = lang === 'bn-BD' ? 'তথ্যটি আমাদের পাবলিক নলেজ বেসে নেই। আপনার প্রশ্ন টিমের কাছে পাঠানো হয়েছে।' : 'That is not in our public knowledge base yet. Your question has been passed to the team.';
    }
  } else {
    answer = lang === 'bn-BD'
      ? 'এই প্রশ্নের উত্তর পাবলিক নলেজ বেসে নেই। টিম শীঘ্রই জানাবে।'
      : 'I do not have that in the public knowledge base yet. The team will follow up.';
  }
  session.messages.push({ ts: new Date().toISOString(), role: 'assistant', text: redactSecrets(answer).slice(0, 1200) });
  session.messages = session.messages.slice(-100);
  touch();
  audit(session.id, 'guest', 'customer:message', 'info', `source=${kb ? 'public-kb' : 'restricted-fallback'} chars=${answer.length}`);
  return { ok: true, refused: false, sessionId: session.id, answer, source: kb ? 'public-kb' : 'restricted-generation-or-fallback' };
}

export function customerStats() {
  const s = getStore();
  return { sessions: s.customerSessions.length, kbEntries: s.customerKb.length, isolation: 'separate store namespace; no owner memory/tools/secrets imported' };
}
