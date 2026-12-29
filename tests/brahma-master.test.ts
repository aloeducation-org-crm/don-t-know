/**
 * BRAHMA master-acceptance checks: Host Executor (allowlist/validation/SSRF
 * guard/honest failures), broker→executor dispatch, plan timeout/retry/
 * cancel, evolution metrics (real derived), agent-task restart recovery,
 * Knowledge Center (ingest/dedup/secret-refusal/lexical search), and HTTP
 * wiring in real token mode (child process).
 */
process.env.BRAHMA_AUDIT_FILE = `/tmp/brahma-audit-master-${Date.now()}.jsonl`;

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { BrahmaIdentity } from '../server/brahma/types.ts';

let pass = 0; let fail = 0;
function check(name: string, cond: boolean, extra = ''): void {
  if (cond) { pass++; console.log(`ok - ${name}`); }
  else { fail++; console.log(`FAIL - ${name} ${extra}`); }
}
const mk = (role: BrahmaIdentity['role'], id: string): BrahmaIdentity => ({
  id, role, source: 'master-test',
  context: { ip: '127.0.0.1', userAgent: 'master-suite', server: 'unknown', mode: 'standard' },
});
const owner = mk('owner', 'owner-master');
const agent = mk('agent', 'agent-master');

async function main(): Promise<void> {
  const hx = await import('../server/brahma/hostExecutor.ts');
  const evo = await import('../server/brahma/evolution.ts');
  const know = await import('../server/brahma/knowledge.ts');
  const tasks = await import('../server/brahma/agentTasks.ts');
  const { decideApproval } = await import('../server/brahma/approvals.ts');
  const { issueCapabilityToken } = await import('../server/brahma/securityGateway.ts');
  const { getStore, touch } = await import('../server/brahma/store.ts');
  const { verifyChain } = await import('../server/brahma/audit.ts');
  const gh = await import('../server/brahma/github.ts');
  const cw = await import('../server/brahma/codingWorkspace.ts');
  const sa = await import('../server/brahma/serverAgent.ts');
  const voice = await import('../server/brahma/voiceServices.ts');
  const providers = await import('../server/brahma/providers.ts');

  // ---------- Host Executor validation + allowlists ----------
  process.env.HOST_EXECUTOR_SERVICES = 'brahma-testsvc';
  delete process.env.HOST_HEALTH_URLS;
  {
    const bad = await hx.executeHostOperation(owner, 'service.status', { service: 'x; rm -rf /' });
    check('executor: shell-metachar service name refused pre-exec', bad.ok === false && bad.refused === true);
    const unlisted = await hx.executeHostOperation(owner, 'service.status', { service: 'sshd' });
    check('executor: non-allowlisted service refused', unlisted.ok === false && unlisted.refused === true && /allowlist/i.test(unlisted.detail));
    const st = await hx.executeHostOperation(owner, 'service.status', { service: 'brahma-testsvc' });
    check('executor: allowlisted status runs argv-exec, honest outcome (no fake active)', st.op === 'service.status' && typeof st.detail === 'string' && st.detail.length > 0 && (st.ok === true || /failed|inactive|not booted|connect/i.test(st.detail)), st.detail.slice(0, 160));
    const badHost = await hx.executeHostOperation(owner, 'dns.verify', { host: 'evil;touch${IFS}/tmp/pwn' });
    check('executor: invalid host refused pre-exec', badHost.ok === false && badHost.refused === true);
    const dnsR = await hx.executeHostOperation(owner, 'dns.verify', { host: 'localhost' });
    check('executor: dns.verify localhost resolves (resolve4→lookup fallback)', dnsR.ok === true && Array.isArray(dnsR.data?.addresses) && (dnsR.data!.addresses as string[]).length > 0, dnsR.detail.slice(0, 160));
    const tlsR = await hx.executeHostOperation(owner, 'tls.verify', { host: 'nonexistent.invalid', port: 443 });
    check('executor: tls.verify unreachable host fails honestly', tlsR.ok === false && /failed honestly/i.test(tlsR.detail), tlsR.detail.slice(0, 160));
    const healthBlocked = await hx.executeHostOperation(owner, 'app.health', { url: 'http://127.0.0.1:9/health' });
    check('executor: app.health SSRF guard (unallowlisted origin refused)', healthBlocked.ok === false && healthBlocked.refused === true);
    process.env.HOST_HEALTH_URLS = 'http://127.0.0.1:9';
    const healthAttempt = await hx.executeHostOperation(owner, 'app.health', { url: 'http://127.0.0.1:9/health' });
    check('executor: allowlisted origin actually attempted (honest connect failure)', healthAttempt.refused !== true && healthAttempt.ok === false, healthAttempt.detail.slice(0, 160));
    delete process.env.HOST_HEALTH_URLS;
    const unknownOp = await hx.executeHostOperation(owner, 'shell.run' as never, {});
    check('executor: unknown/arbitrary op refused (allowlist-only)', unknownOp.ok === false && unknownOp.refused === true);
  }

  // ---------- Executor backup ops (real) ----------
  {
    const created = await hx.executeHostOperation(owner, 'backup.create');
    check('executor: backup.create real snapshot', created.ok === true && Boolean(created.data?.file), created.detail.slice(0, 160));
    const verified = await hx.executeHostOperation(owner, 'backup.verify');
    check('executor: backup.verify isolated drill PASS', verified.ok === true && /untouched/i.test(verified.detail), verified.detail.slice(0, 160));
  }

  // ---------- Broker → executor dispatch ----------
  {
    const req = evo.requestPrivilege(agent, { action: 'restart service brahma-testsvc', justification: 'master suite executor dispatch', args: { service: 'brahma-testsvc' } });
    check('broker: restart request pending (policy level)', req.ok === true && Boolean(req.approvalId), JSON.stringify(req.error));
    const dec = decideApproval(req.approvalId!, owner, true, 'suite');
    const tok = dec.capabilityToken!;
    const dispatched = await evo.executePrivileged(owner, { action: 'restart service brahma-testsvc', capabilityToken: tok, args: { service: 'brahma-testsvc' } });
    const inner = dispatched.result as { ok?: boolean; detail?: string } | undefined;
    check('broker→executor: dispatched to host:service.restart, honest inner outcome', dispatched.ok === true && dispatched.handler === 'host:service.restart' && inner?.ok === false, JSON.stringify(inner || dispatched).slice(0, 200));
    const replay = await evo.executePrivileged(owner, { action: 'restart service brahma-testsvc', capabilityToken: tok, args: { service: 'brahma-testsvc' } });
    check('broker→executor: token replay refused', replay.ok === false);
    const req2 = evo.requestPrivilege(agent, { action: 'restart service whatever', justification: 'master suite invalid args', args: { service: 'x; rm -rf /' } });
    const dec2 = decideApproval(req2.approvalId!, owner, true, 'suite');
    const tok2 = dec2.capabilityToken!;
    const badArgs = await evo.executePrivileged(owner, { action: 'restart service whatever', capabilityToken: tok2, args: { service: 'x; rm -rf /' } });
    const inner2 = badArgs.result as { refused?: boolean } | undefined;
    check('broker→executor: shell-metachar args refused by executor validation', badArgs.ok === true && inner2?.refused === true, JSON.stringify(inner2 || badArgs).slice(0, 200));
  }

  // ---------- Plan timeout / retry / cancel ----------
  {
    evo.EVO_TOOLS.push({ name: 'test.hang', actionText: 'evolution run hang test', run: () => new Promise(() => { /* never resolves */ }) });
    try {
      const t = await evo.executePlan(owner, 'timeout probe', [{ id: 'h', title: 'Hang', action: 'evolution run hang test', tool: 'test.hang' }], { timeoutMs: 60 });
      const h = t.results.find((r) => r.id === 'h');
      check('plan: per-step timeout enforced', h?.status === 'failed' && /timeout/i.test(h.detail), JSON.stringify(h));
    } finally {
      const i = evo.EVO_TOOLS.findIndex((x) => x.name === 'test.hang');
      if (i >= 0) evo.EVO_TOOLS.splice(i, 1);
    }
    const retry = await evo.executePlan(owner, 'retry probe', [{ id: 'u', title: 'Unknown', action: 'evolution run check health', tool: 'nope.tool' }], { retries: 1 });
    const u = retry.results.find((r) => r.id === 'u');
    check('plan: bounded retry attempted (attempts counted)', u?.status === 'failed' && /after 2 attempts/.test(u.detail), JSON.stringify(u));
    const cancel = await evo.executePlan(owner, 'cancel probe', [{ id: 'h', title: 'Health', action: 'evolution run check system health status' }], { cancelled: true });
    check('plan: cancellation stops execution fail-closed', cancel.results.every((r) => r.status === 'cancelled') && cancel.ok === false);
  }

  // ---------- Evolution metrics (real derived) ----------
  {
    await evo.runReAct(owner, 'check health status');
    const m = evo.evolutionMetrics();
    check('metrics: runs counted from persisted history', m.runs.total >= 2 && m.runs.byKind.react !== undefined, JSON.stringify(m.runs));
    check('metrics: self-edit + privilege counters present', typeof m.selfEdits === 'object' && typeof m.privileges === 'object');
  }

  // ---------- Agent task restart recovery ----------
  {
    const store = getStore();
    const fakeId = `task-recover-${Date.now()}`;
    store.agentTasks.unshift({ id: fakeId, title: 'restart recovery probe', agentId: 'developer-ai', status: 'running', steps: ['was running'], result: '', evidence: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    touch();
    const rec = tasks.recoverStaleTasks();
    const after = getStore().agentTasks.find((t) => t.id === fakeId);
    check('recovery: stale running task reset to queued with evidence step', rec.recovered.includes(fakeId) && after?.status === 'queued' && (after?.steps || []).some((s) => /Recovered after process restart/.test(s)));
    const idx = getStore().agentTasks.findIndex((t) => t.id === fakeId);
    if (idx >= 0) { getStore().agentTasks.splice(idx, 1); touch(); }
  }

  // ---------- Knowledge Center ----------
  {
    const uniq = `Ocean tides master note ${Date.now()} — the Bay of Bengal coast sees semi-diurnal tides.`;
    const i1 = know.ingestKnowledge(owner, { title: 'Bay of Bengal tides', source: 'master-suite', text: uniq, tags: ['ocean', 'geo'] });
    check('knowledge: ingest ok with meta', i1.ok === true && i1.item?.title === 'Bay of Bengal tides');
    const i2 = know.ingestKnowledge(owner, { title: 'Duplicate copy', source: 'master-suite', text: uniq });
    check('knowledge: content-hash dedup (same id, no duplicate stored)', i2.ok === true && i2.deduped === true && i2.item?.id === i1.item?.id);
    const secret = know.ingestKnowledge(owner, { title: 'bad', source: 'master-suite', text: 'deploy key: api_key = abcdef1234567890' });
    check('knowledge: secret-like text refused (never stored)', secret.ok === false && /secret/i.test(secret.error || ''));
    const hits = know.searchKnowledge('ocean tides bengal');
    check('knowledge: lexical search hit + mode honestly labeled', hits.mode === 'lexical' && hits.hits.some((h) => h.id === i1.item?.id));
    const doc = await know.ingestKnowledgeDocument(owner, { title: 'Tide doc', source: 'master-suite', fileName: 'tides.txt', buffer: Buffer.from('Document body: lunar gravity drives ocean tides twice daily.') });
    check('knowledge: document ingestion via real extraction', doc.ok === true && Boolean(doc.item?.id), JSON.stringify(doc.error || doc.item?.title));
    const del = know.deleteKnowledgeItem(owner, i1.item!.id);
    check('knowledge: owner delete works', del.ok === true && know.getKnowledgeItem(i1.item!.id) === undefined);
    check('knowledge: stats shape', typeof know.knowledgeStats().items === 'number');
  }

  // ---------- GitHub PR creation (validation + approval gate; creates NOTHING live) ----------
  {
    const badRepo = await gh.githubCreatePull('bad owner', 'repo', { title: 'x', head: 'alo/brahma/a', base: 'main' });
    check('pr-create: invalid owner/repo refused pre-network', badRepo.ok === false && /Invalid owner\/repo/.test(badRepo.error || ''));
    const noTitle = await gh.githubCreatePull('aloeducation-org-crm', 'don-t-know', { title: '', head: 'alo/brahma/a', base: 'main' });
    check('pr-create: empty title refused pre-network', noTitle.ok === false && /title/i.test(noTitle.error || ''));
    const sameBranch = await gh.githubCreatePull('aloeducation-org-crm', 'don-t-know', { title: 'x', head: 'main', base: 'main' });
    check('pr-create: head==base refused pre-network', sameBranch.ok === false && /differ/.test(sameBranch.error || ''));
    // Bogus-repo probe: reaches the real API only to receive an honest 404 (or honest no-token/TLS failure). Creates nothing.
    const probe = await gh.githubCreatePull('aloeducation-org-crm', 'definitely-not-a-real-repo-brahma-probe', { title: 'brahma probe (must not exist)', head: 'alo/brahma/probe', base: 'main' });
    check('pr-create: nonexistent repo → honest GitHub error, nothing created', probe.ok === false && /HTTP 404|not configured|request failed/i.test(probe.error || ''), (probe.error || '').slice(0, 160));
    // Approval gate on the workspace path (seeded record, no clone/network).
    const store = getStore();
    const wsId = `ws-pr-probe-${Date.now()}`;
    store.workspaces.push({ id: wsId, owner: 'aloeducation-org-crm', repo: 'don-t-know', branch: 'main', dir: os.tmpdir(), createdAt: new Date().toISOString(), changes: [] });
    touch();
    try {
      const gated = await cw.createWorkspacePullRequest(wsId, { title: 'probe' }, 'bad-token', () => ({ ok: false, reason: 'no valid approval token (test stub)' }));
      check('pr-create: workspace PR requires owner approval token (needsApproval, zero API writes)', gated.ok === false && gated.needsApproval === true);
      const missing = await cw.createWorkspacePullRequest('ws-does-not-exist', { title: 'x' }, 'tok', () => ({ ok: true, reason: '' }));
      check('pr-create: unknown workspace refused', missing.ok === false && /not found/i.test(missing.error || ''));
    } finally {
      const s2 = getStore();
      const i = s2.workspaces.findIndex((w) => w.id === wsId);
      if (i >= 0) { s2.workspaces.splice(i, 1); touch(); }
    }
  }

  // ---------- Auto-heal circuit breaker ----------
  {
    const svc = 'brahma-breaker-probe-svc';
    const incId = `inc-breaker-${Date.now()}`;
    const store = getStore();
    store.incidents.push({ id: incId, ts: new Date().toISOString(), service: svc, state: 'failed', evidence: 'probe', fixProposal: 'probe', status: 'open' });
    touch();
    try {
      const r1 = sa.requestIncidentFix(incId);
      const r2 = sa.requestIncidentFix(incId);
      const r3 = sa.requestIncidentFix(incId);
      check('breaker: first 3 remediation initiations allowed (awaiting-approval)', r1.ok === true && r2.ok === true && r3.ok === true);
      const st = sa.remediationBreakerStatus(svc);
      check('breaker: status reports attempts + OPEN at limit', st.attemptsLastHour === 3 && st.breakerOpen === true && st.maxPerHour === 3);
      const r4 = sa.requestIncidentFix(incId);
      check('breaker: 4th initiation refused (no restart loop)', r4.ok === false && /circuit breaker open/i.test(r4.error || ''));
    } finally {
      const s2 = getStore();
      s2.incidents = s2.incidents.filter((i) => i.id !== incId);
      s2.remediationLog = s2.remediationLog.filter((r) => r.service !== svc);
      touch();
    }
  }

  // ---------- Voice: real WAV in, honest service state out ----------
  {
    const savedFw = process.env.FASTER_WHISPER_URL;
    const savedPiper = process.env.PIPER_TTS_URL;
    delete process.env.FASTER_WHISPER_URL;
    delete process.env.PIPER_TTS_URL;
    try {
      const rate = 8000; const n = 2000;
      const data = Buffer.alloc(n * 2);
      for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), i * 2);
      const header = Buffer.alloc(44);
      header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
      header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
      header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
      header.write('data', 36); header.writeUInt32LE(data.length, 40);
      const wavB64 = Buffer.concat([header, data]).toString('base64');
      const tr = await voice.transcribeAudio(wavB64, 'audio/wav', 'bn');
      check('voice: real WAV input → honest unconfigured error (no fake transcript)', tr.ok === false && /FASTER_WHISPER_URL not configured/.test(tr.detail), tr.detail.slice(0, 160));
      const sy = await voice.synthesizeSpeech('সালাম, কেমন আছেন', undefined, 'bn');
      check('voice: Bangla TTS honest unconfigured (no Bangla-voice claim)', sy.ok === false && /PIPER_TTS_URL not configured/.test(sy.detail), sy.detail.slice(0, 160));
    } finally {
      if (savedFw !== undefined) process.env.FASTER_WHISPER_URL = savedFw;
      if (savedPiper !== undefined) process.env.PIPER_TTS_URL = savedPiper;
    }
  }

  // ---------- External model gateways: LiteLLM + OpenHinge (stub-contract verified) ----------
  {
    const savedLite = process.env.LITELLM_BASE_URL;
    const savedHinge = process.env.OPENHINGE_BASE_URL;
    delete process.env.LITELLM_BASE_URL;
    delete process.env.OPENHINGE_BASE_URL;
    const pre = await providers.providerStatuses();
    const preLite = pre.find((p) => p.id === 'litellm');
    const preHinge = pre.find((p) => p.id === 'openhinge');
    check('gateway: unconfigured LiteLLM/OpenHinge reported honestly (not reachable)', preLite?.configured === false && preLite?.reachable === false && preHinge?.configured === false);
    const http = await import('node:http');
    const stub = http.createServer((req, res) => {
      if (req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'stub-gw-model' }] })); return; }
      if (req.url === '/v1/chat/completions' && req.method === 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong' } }] })); return; }
      res.writeHead(404); res.end('{}');
    });
    await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
    const stubBase = `http://127.0.0.1:${(stub.address() as { port: number }).port}`;
    try {
      process.env.LITELLM_BASE_URL = stubBase;
      process.env.LITELLM_API_KEY = 'stub-key';
      process.env.OPENHINGE_BASE_URL = stubBase;
      const st = await providers.providerStatuses();
      const lite = st.find((p) => p.id === 'litellm');
      const hinge = st.find((p) => p.id === 'openhinge');
      check('gateway: LiteLLM status probes /v1/models (reachable + models listed)', lite?.configured === true && lite?.reachable === true && (lite.models || []).includes('stub-gw-model'), JSON.stringify(lite));
      check('gateway: OpenHinge status probes /v1/models (reachable + models listed)', hinge?.configured === true && hinge?.reachable === true && (hinge.models || []).includes('stub-gw-model'), JSON.stringify(hinge));
      const tl = await providers.testProvider('litellm', 'stub-gw-model');
      check('gateway: LiteLLM chat-completions test passes vs stub', tl.ok === true, tl.detail);
      const th = await providers.testProvider('openhinge', 'stub-gw-model');
      check('gateway: OpenHinge chat-completions test passes vs stub', th.ok === true, th.detail);
      const routed = await providers.routeTask('standard', 'public');
      check('gateway: standard routing prefers verified local gateway over cloud', routed.provider === 'litellm' || routed.provider === 'openhinge', JSON.stringify(routed));
      const routedSecret = await providers.routeTask('standard', 'secret');
      check('gateway: loopback gateway allowed for secret class (no egress)', routedSecret.provider === 'litellm' || routedSecret.provider === 'openhinge', JSON.stringify(routedSecret));
      // Remote gateway must NOT bypass egress policy for secret class:
      process.env.LITELLM_BASE_URL = 'https://gateway.example.invalid';
      process.env.OPENHINGE_BASE_URL = 'https://gateway.example.invalid';
      const remote = await providers.routeTask('standard', 'secret');
      check('gateway: REMOTE gateway not preferred for secret class (egress policy intact)', remote.provider !== 'litellm' && remote.provider !== 'openhinge', JSON.stringify(remote));
    } finally {
      stub.close();
      if (savedLite === undefined) delete process.env.LITELLM_BASE_URL; else process.env.LITELLM_BASE_URL = savedLite;
      if (savedHinge === undefined) delete process.env.OPENHINGE_BASE_URL; else process.env.OPENHINGE_BASE_URL = savedHinge;
      delete process.env.LITELLM_API_KEY;
    }
    process.env.LITELLM_BASE_URL = 'http://127.0.0.1:4000/v1/';
    check('gateway: base normalization strips trailing /v1', providers.gatewayBase('LITELLM_BASE_URL') === 'http://127.0.0.1:4000');
    delete process.env.LITELLM_BASE_URL;
  }

  check('audit: chain verifies after master operations', verifyChain().ok === true, JSON.stringify(verifyChain()));

  // ---------- HTTP wiring (child process, real token mode) ----------
  {
    const childScript = [
      "import express from 'express';",
      'const repo = process.cwd();',
      "const { createBrahmaRouter } = await import('file://' + repo + '/server/brahma/router.ts');",
      'const app = express(); app.use(express.json()); app.use(\'/api/brahma\', createBrahmaRouter());',
      "const srv = app.listen(0, '127.0.0.1');",
      "await new Promise((res) => srv.once('listening', res));",
      "const base = 'http://127.0.0.1:' + srv.address().port + '/api/brahma';",
      "const tok = process.env.BRAHMA_OWNER_TOKEN || '';",
      "const guestKb = await fetch(base + '/knowledge');",
      "const ownKb = await fetch(base + '/knowledge', { headers: { 'x-brahma-token': tok } });",
      "const ownSearch = await fetch(base + '/knowledge/search?q=tides', { headers: { 'x-brahma-token': tok } });",
      "const ops = await fetch(base + '/host/executor/ops');",
      "const opsBody = await ops.json().catch(() => ({}));",
      "const metrics = await fetch(base + '/evolution/metrics');",
      "const metricsBody = await metrics.json().catch(() => ({}));",
      "const guestIngest = await fetch(base + '/knowledge/ingest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'x', source: 'x', text: 'guest attempt body' }) });",
      "console.log('EVOHTTP::' + JSON.stringify({ guestKb: guestKb.status, ownKb: ownKb.status, ownSearch: ownSearch.status, ops: ops.status, opsCount: Array.isArray(opsBody.ops) ? opsBody.ops.length : -1, metrics: metrics.status, metricsTotal: metricsBody.metrics?.runs?.total ?? -1, guestIngest: guestIngest.status }));",
      'srv.close(); process.exit(0);',
    ].join('\n');
    const scriptPath = path.join(process.cwd(), 'data', `master-http-${Date.now()}.ts`);
    fs.writeFileSync(scriptPath, childScript, 'utf-8');
    let res: Record<string, unknown> = {};
    try {
      const out = execFileSync(process.execPath, ['--import', 'tsx', scriptPath], {
        cwd: process.cwd(), encoding: 'utf-8', timeout: 180_000,
        env: { ...process.env, BRAHMA_OWNER_TOKEN: 'master-suite-token', BRAHMA_AUDIT_FILE: `/tmp/brahma-audit-master-http-${Date.now()}.jsonl` },
      });
      const line = out.split('\n').find((l) => l.startsWith('EVOHTTP::'));
      if (line) res = JSON.parse(line.slice('EVOHTTP::'.length)) as Record<string, unknown>;
    } catch (e) {
      const err = e as { stderr?: Buffer | string; message?: string };
      console.log('http child failed:', String(err.stderr?.toString() || err.message || e).slice(0, 500));
    } finally {
      try { fs.unlinkSync(scriptPath); } catch { /* best effort */ }
    }
    check('http: guest knowledge list 401 in token mode (owner-private)', res.guestKb === 401, JSON.stringify(res));
    check('http: owner knowledge list/search 200', res.ownKb === 200 && res.ownSearch === 200);
    check('http: guest knowledge ingest 401', res.guestIngest === 401);
    // Owner-only since the remediation pass: anonymous callers must be refused (fail-closed).
    check('http: anonymous host executor ops refused 401', res.ops === 401, String(res.ops));
    check('http: anonymous evolution metrics refused 401', res.metrics === 401, String(res.metrics));
  }

  console.log(`\nBRAHMA master checks: ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
