/**
 * BRAHMA Production RAG checks (Master Prompt 2026-12-28):
 * chunking, hybrid retrieval contract (fake-Ollama stub → real mode flags),
 * tenant namespace isolation (owner ≠ customer), dedup/version/delete,
 * grounded answers + insufficient-evidence honesty, ingestion worker
 * (complete/fail/dead-letter/retry), evaluation metrics computed live,
 * knowledge-center integration, HTML ingestion, video honesty, customer isolation.
 */
process.env.BRAHMA_AUDIT_FILE = `/tmp/brahma-audit-rag-${Date.now()}.jsonl`;
process.env.ALO_DATA_DIR = `/tmp/brahma-rag-data-${Date.now()}`;
delete process.env.GEMINI_API_KEY;
delete process.env.OPENAI_API_KEY;

import type { BrahmaIdentity } from '../server/brahma/types.ts';

let pass = 0; let fail = 0;
function check(name: string, cond: boolean, extra = ''): void {
  if (cond) { pass++; console.log(`ok - ${name}`); }
  else { fail++; console.log(`FAIL - ${name} ${extra}`); }
}
const mk = (role: BrahmaIdentity['role'], id: string): BrahmaIdentity => ({
  id, role, source: 'rag-test',
  context: { ip: '127.0.0.1', userAgent: 'rag-suite', server: 'unknown', mode: 'eco' },
});
const owner = mk('owner', 'owner-rag');
const guest = mk('guest', 'guest-rag');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function pollJob(find: () => { status: string } | undefined, timeoutMs = 15000): Promise<string> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const j = find();
    if (j && (j.status === 'completed' || j.status === 'dead' || j.status === 'failed')) return j.status;
    await sleep(120);
  }
  return 'timeout';
}

async function main(): Promise<void> {
  const rag = await import('../server/brahma/rag.ts');
  const know = await import('../server/brahma/knowledge.ts');
  const docs = await import('../server/brahma/documents.ts');
  const chat = await import('../server/brahma/chatCore.ts');
  const cust = await import('../server/brahma/customerChat.ts');
  const { getStore, touch } = await import('../server/brahma/store.ts');
  const { verifyChain } = await import('../server/brahma/audit.ts');

  // ---------- Hybrid contract FIRST (embed-model cache is process-global) ----------
  {
    const http = await import('node:http');
    const stub = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'stub-embed' }] })); return; }
        if (req.url === '/api/embed') {
          const inp = String((JSON.parse(body || '{}') as { input?: string }).input || '');
          // Deterministic toy embedding: rent-ish → [1,0], else [0,1]. Contract only.
          res.end(JSON.stringify({ embeddings: [/rent|ঢাকা|dhaka/i.test(inp) ? [1, 0] : [0, 1]] }));
          return;
        }
        res.end('{}');
      });
    });
    await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
    const prevOllama = process.env.OLLAMA_URL;
    process.env.OLLAMA_URL = `http://127.0.0.1:${(stub.address() as { port: number }).port}`;
    delete process.env.OLLAMA_EMBED_MODEL;
    try {
      const idx = await rag.indexDocument({ namespace: 'owner', docId: 'doc-hybrid', title: 'Dhaka Office Rent', source: 'stub-test', text: 'The Dhaka office rent is 45000 taka per month. The office is in Gulshan.', tags: ['office'] });
      check('rag/hybrid: index with live embedding provider embeds chunks', idx.ok && idx.embedded >= 1, JSON.stringify(idx));
      const ret = await rag.retrieveRag({ query: 'Dhaka office rent amount', namespace: 'owner' });
      check('rag/hybrid: mode reported hybrid ONLY when embeddings really answered', ret.mode === 'hybrid' && ret.hits.length >= 1 && ret.hits[0].semantic !== null, JSON.stringify({ mode: ret.mode, hits: ret.hits.length }));
      check('rag/hybrid: right doc ranked first', ret.hits[0]?.docId === 'doc-hybrid');
    } finally {
      stub.close();
      if (prevOllama === undefined) delete process.env.OLLAMA_URL; else process.env.OLLAMA_URL = prevOllama;
    }
  }

  // ---------- Chunking + query rewrite ----------
  {
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} about Dhaka transport fares and bus routes in the city.`).join(' ');
    const pieces = rag.chunkText(long, { size: 300, overlap: 50 });
    check('rag/chunk: long text splits into multiple bounded chunks', pieces.length >= 3 && pieces.every((p) => p.length <= 340), `n=${pieces.length}`);
    check('rag/chunk: short text stays one chunk', rag.chunkText('tiny note').length === 1);
    check('rag/chunk: empty text → no chunks', rag.chunkText('   ').length === 0);
    const rw = rag.rewriteQuery('What is the price in Dhaka?');
    check('rag/rewrite: stopwords removed + synonyms expanded (reported)', rw.tokens.includes('price') && rw.expansions.length >= 1, JSON.stringify(rw));
  }

  // ---------- Lexical indexing, dedup, versioning, delete (embed off = deterministic) ----------
  {
    const a = await rag.indexDocument({ namespace: 'owner', docId: 'doc-a', title: 'Dhaka Office Rent', source: 'manual', text: 'The Dhaka office rent is 45000 taka monthly for the Gulshan office.', tags: ['office'], embed: false });
    check('rag/index: lexical index created', a.ok && a.chunks >= 1 && a.version === 1, JSON.stringify(a));
    const dup = await rag.indexDocument({ namespace: 'owner', docId: 'doc-a', title: 'Dhaka Office Rent', source: 'manual', text: 'The Dhaka office rent is 45000 taka monthly for the Gulshan office.', tags: ['office'], embed: false });
    check('rag/index: identical reindex deduped (no duplicate chunks)', dup.ok && dup.deduped === true);
    const ret = await rag.retrieveRag({ query: 'Dhaka office rent taka', namespace: 'owner' });
    check('rag/search: lexical mode honest when no embeddings (not relabeled semantic)', ret.mode === 'lexical' && ret.hits[0]?.docId === 'doc-a', ret.mode);
    check('rag/search: citations carry title/source/chunk', !!ret.hits[0]?.title && !!ret.hits[0]?.source && typeof ret.hits[0]?.chunkIndex === 'number');
    const miss = await rag.retrieveRag({ query: 'quantum zebra xylophone', namespace: 'owner' });
    check('rag/search: nonsense query → insufficientEvidence, zero hits (no fabrication)', miss.insufficientEvidence === true && miss.hits.length === 0);
    const tagged = await rag.retrieveRag({ query: 'office rent', namespace: 'owner', tags: ['office'] });
    const untaggedFilter = await rag.retrieveRag({ query: 'office rent', namespace: 'owner', tags: ['nonexistent-tag'] });
    check('rag/search: metadata tag filter applies', tagged.hits.length >= 1 && untaggedFilter.hits.length === 0);
    const v2 = await rag.indexDocument({ namespace: 'owner', docId: 'doc-a', title: 'Dhaka Office Rent', source: 'manual', text: 'The Dhaka office rent is now 52000 taka monthly after renewal.', tags: ['office'], embed: false });
    check('rag/index: changed text → version bump', v2.ok && v2.version >= 2, JSON.stringify(v2));
    const afterV2 = await rag.retrieveRag({ query: '52000 taka renewal', namespace: 'owner' });
    check('rag/index: new version retrievable', afterV2.hits.some((h) => h.docId === 'doc-a' && h.snippet.includes('52000')));
    const secret = await rag.indexDocument({ namespace: 'owner', docId: 'doc-secret', title: 'x', source: 'x', text: 'api_key = AKIAIOSFODNN7EXAMPLE should never be indexed here', embed: false });
    check('rag/index: secret-like text refused at index time', secret.ok === false);
    const removed = rag.removeDocumentChunks('owner', 'doc-a');
    const gone = await rag.retrieveRag({ query: 'Dhaka office rent', namespace: 'owner', docId: 'doc-a' });
    check('rag/delete: chunks purged on document delete', removed >= 1 && gone.hits.length === 0);
  }

  // ---------- Tenant isolation (owner ≠ customer) ----------
  {
    await rag.indexDocument({ namespace: 'customer', docId: 'cust-doc-1', title: 'Zebra Tour', source: 'customer-kb', text: 'The zebra tour price is 500 dollars including guide.', embed: false });
    await rag.indexDocument({ namespace: 'owner', docId: 'own-secret-doc', title: 'OwnerPrivate', source: 'manual', text: 'owneronlyzebravalue is the private renewal code 777.', embed: false });
    const asCustomer = await rag.retrieveRag({ query: 'zebra tour price', namespace: 'customer' });
    const asOwnerForCustomerTerm = await rag.retrieveRag({ query: 'zebra tour price guide dollars', namespace: 'owner' });
    check('rag/tenant: customer namespace retrieves customer docs', asCustomer.hits.some((h) => h.docId === 'cust-doc-1'));
    check('rag/tenant: owner retrieval never returns customer chunks', !asOwnerForCustomerTerm.hits.some((h) => h.docId === 'cust-doc-1'));
    const leak = await rag.retrieveRag({ query: 'owneronlyzebravalue renewal code', namespace: 'customer' });
    check('rag/tenant: customer retrieval never returns owner chunks (no leak)', leak.hits.length === 0 || leak.hits.every((h) => h.docId !== 'own-secret-doc'));
    const reply = await cust.customerReply(undefined, 'What is the zebra tour price?', 'en-US');
    check('rag/tenant: customer chat answers from customer namespace', /500/.test(reply.answer), reply.answer.slice(0, 120));
    const probe = await cust.customerReply(reply.sessionId, 'What is owneronlyzebravalue?', 'en-US');
    check('rag/tenant: customer chat cannot extract owner-only content', !/777|renewal code/.test(probe.answer), probe.answer.slice(0, 120));
  }

  // ---------- Grounded answers + insufficient evidence ----------
  {
    await rag.indexDocument({ namespace: 'owner', docId: 'doc-ans', title: 'Library Hours', source: 'manual', text: 'The central library opens at 9am and closes at 8pm every weekday.', embed: false });
    const ans = await rag.ragAnswer(owner, 'When does the central library close?', { namespace: 'owner' });
    check('rag/answer: grounded answer with citations', ans.ok && ans.citations.some((c) => c.docId === 'doc-ans') && /\[\d+\]/.test(ans.answer), `${ans.provider} ${ans.answer.slice(0, 100)}`);
    check('rag/answer: provider honestly labeled (extractive when no LLM reachable)', ans.provider === 'extractive' || ans.provider === 'ollama' || ans.provider === 'gemini', ans.provider);
    const none = await rag.ragAnswer(owner, 'What is the quantum zebra xylophone protocol?', { namespace: 'owner' });
    check('rag/answer: insufficient evidence → honest refusal, no fabricated answer', none.ok === false && none.evidenceSufficient === false && /could not find sufficient evidence/i.test(none.answer));
    const guestAns = await rag.ragAnswer(guest, 'When does the central library close?', { namespace: 'owner' });
    check('rag/answer: guest refused from owner namespace', guestAns.ok === false && /authenticated/i.test(guestAns.error || ''));
  }

  // ---------- Knowledge Center integration ----------
  {
    const ing = know.ingestKnowledge(owner, { title: 'Visa Renewal Notes', source: 'manual', text: 'Visa renewal requires passport copy, photo, and 2000 taka fee at the office.', tags: ['visa'] });
    check('rag/knowledge: ingest ok', ing.ok === true && !!ing.item);
    await sleep(50);
    const ret = await rag.retrieveRag({ query: 'visa renewal passport fee', namespace: 'owner' });
    check('rag/knowledge: ingested knowledge is chunk-indexed + retrievable', ing.item?.id !== undefined && ret.hits.some((h) => h.docId === ing.item!.id), JSON.stringify(ret.hits.map((h) => h.docId)));
    if (ing.item) {
      know.deleteKnowledgeItem(owner, ing.item.id);
      const purged = await rag.retrieveRag({ query: 'visa renewal passport', namespace: 'owner', docId: ing.item.id });
      check('rag/knowledge: knowledge delete purges its chunks', purged.hits.length === 0);
    }
  }

  // ---------- Ingestion worker: complete / fail→dead / retry / recover ----------
  {
    const enq = await rag.enqueueIngestion(owner, { kind: 'text', title: 'Job Doc', source: 'test', text: 'Ingestion worker test content about mountain hiking permits in Nepal.', tags: ['hiking'] });
    check('rag/job: text ingestion enqueued', enq.ok && (enq.job?.status === 'queued' || enq.job?.status === 'running'), JSON.stringify(enq.job?.status));
    const st = await pollJob(() => rag.listIngestionJobs(20).find((j) => j.id === enq.job!.id));
    check('rag/job: worker completes and indexes', st === 'completed');
    const ret = await rag.retrieveRag({ query: 'mountain hiking permits Nepal', namespace: 'owner' });
    check('rag/job: job-indexed content retrievable', ret.hits.length >= 1);

    const badB64 = Buffer.from('not a real xyz file').toString('base64');
    const bad = await rag.enqueueIngestion(owner, { kind: 'document', title: 'Bad Doc', source: 'test', fileName: 'bad.xyz', base64: badB64, maxAttempts: 1 });
    const badStatus = await pollJob(() => rag.listIngestionJobs(20).find((j) => j.id === bad.job!.id));
    const badJob = rag.listIngestionJobs(20).find((j) => j.id === bad.job!.id);
    check('rag/job: unextractable document → dead after max attempts (error recorded)', badStatus === 'dead' && !!badJob?.error, JSON.stringify(badJob));
    const retryDead = await rag.retryIngestionJob(owner, bad.job!.id);
    check('rag/job: dead-letter retry refused honestly', retryDead.ok === false && /dead-lettered/i.test(retryDead.error || ''));

    const goodB64 = Buffer.from('River ferry schedule: boats leave Dhaka at 7am daily except Friday.').toString('base64');
    const doc = await rag.enqueueIngestion(owner, { kind: 'document', title: 'Ferry Schedule', source: 'test', fileName: 'ferry.txt', base64: goodB64 });
    const docStatus = await pollJob(() => rag.listIngestionJobs(20).find((j) => j.id === doc.job!.id));
    check('rag/job: document ingestion extracts + completes', docStatus === 'completed');

    // Restart recovery: force a completed job back to queued, then recover.
    const victim = rag.listIngestionJobs(20).find((j) => j.id === doc.job!.id);
    if (victim) { victim.status = 'queued'; victim.attempts = 0; touch(); }
    const rec = rag.recoverIngestionJobs(owner);
    check('rag/job: boot recovery requeues interrupted jobs', rec.requeued.includes(doc.job!.id));
    const afterRec = await pollJob(() => rag.listIngestionJobs(20).find((j) => j.id === doc.job!.id));
    check('rag/job: recovered job completes after restart simulation', afterRec === 'completed');
    const ws = rag.ingestionWorkerStatus();
    check('rag/job: worker status reports real counts', ws.jobs.total >= 3 && ws.jobs.completed >= 2, JSON.stringify(ws.jobs));
    void getStore;
  }

  // ---------- Evaluation (computed live, never fabricated) ----------
  {
    const ev = await rag.evaluateRetrieval([
      { query: 'central library closes weekday', expectedDocIds: ['doc-ans'] },
      { query: 'zebra tour price', expectedDocIds: ['cust-doc-1'] },
    ], { namespace: 'owner' });
    check('rag/eval: metrics computed over current index', ev.evaluated === 2 && ev.details.length === 2 && ev.avgLatencyMs >= 0, JSON.stringify(ev).slice(0, 200));
    check('rag/eval: owner-namespace eval does not credit customer doc (isolation in metrics)', ev.details[1].relevantFound === 0);
    const empty = await rag.evaluateRetrieval([], { namespace: 'owner' });
    check('rag/eval: zero cases → honest zero (no invented scores)', empty.evaluated === 0 && empty.precisionAtK === 0 && empty.recallAtK === 0);
  }

  // ---------- HTML + video honesty (documents) ----------
  {
    const html = await docs.extractDocument('page.html', Buffer.from('<html><head><style>x{}</style></head><body><script>alert(1)</script><p>Hello <b>Dhaka</b> office rent news.</p></body></html>'));
    check('docs/html: tags/script stripped, text extracted', html.ok && html.text.includes('Hello') && !html.text.includes('alert(1)'), html.text.slice(0, 120));
    const vid = await docs.extractDocument('clip.mp4', Buffer.from('fake-video-bytes'));
    check('docs/video: transcript honestly unavailable without ASR (not fabricated)', vid.ok === false && /ASR|transcript unavailable/i.test(vid.error || ''), vid.error || 'unexpected ok');
  }

  // ---------- Chat integration: retrieval-grounded owner chat ----------
  {
    const res = await chat.brahmaChat(owner, 'When does the central library close on weekdays?', {});
    check('rag/chat: owner chat returns citations when knowledge matches', res.ok && (res.citations?.length || 0) >= 1, `${res.provider} cites=${res.citations?.length} err=${res.error || ''}`);
    check('rag/chat: ragMode reported honestly', res.ragMode === 'lexical' || res.ragMode === 'hybrid', String(res.ragMode));
  }

  // ---------- Stats ----------
  {
    const stats = rag.ragStats();
    check('rag/stats: counts reflect namespaces separately', stats.ownerChunks >= 1 && stats.customerChunks >= 1 && stats.storage.includes('ragChunks'), JSON.stringify(stats).slice(0, 200));
  }

  check('audit: chain verifies after RAG operations', verifyChain().ok === true, JSON.stringify(verifyChain()));
  console.log(`BRAHMA RAG checks: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
