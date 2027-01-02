import {
  brahmaAddMemory, brahmaAgentTasks, brahmaApprovals, brahmaAudit, brahmaBackupStatus, brahmaCatalog, brahmaComponents, brahmaConversations, brahmaCreateConversation, brahmaCustomerChat, brahmaDecide,
  brahmaDeleteMemory, brahmaDevices, brahmaDocuments, brahmaExecute, brahmaGenerateDoc, brahmaGeocode, brahmaGithubAnalyze, brahmaGithubRepos, brahmaGithubStatus, brahmaHardwareCheck, brahmaHomeAssistant, brahmaMemories, brahmaPairDevice, brahmaPromoteSkill, brahmaProviders, brahmaRollbackSkill, brahmaRoute, brahmaRunAgentTask, brahmaScan, brahmaSelfAudit, brahmaSetMode, brahmaSkills, brahmaSnapshot, brahmaSpotify, brahmaStageSkill, brahmaStatus, brahmaTelemetry, brahmaTestProvider, brahmaTestSkillRun, brahmaVerifyRestore, brahmaVoiceServices,
  brahmaChat, brahmaMemorySearch, brahmaEnqueueTask, brahmaClone, brahmaWsFiles, brahmaWsCheck, brahmaWsDiff, brahmaSecurityEvents, brahmaIncidents,
  brahmaGithubBranches, brahmaGithubCommits, brahmaGithubPulls, brahmaGithubIssues, brahmaSpotifyPlay, brahmaSpotifyPause, brahmaSpotifyNext,
  brahmaEvolutionReact, brahmaEvolutionPlan, brahmaSelfEditPropose, brahmaSelfEditProposals, brahmaSelfEditApply, brahmaSelfEditReject, brahmaPrivilegeRequest, brahmaPrivilegeRequests, brahmaPrivilegeExecute, brahmaEvolutionLessons, brahmaAgentCard,
  brahmaEvolutionMetrics, brahmaKnowledgeList, brahmaKnowledgeIngest, brahmaKnowledgeSearch, brahmaKnowledgeDelete, brahmaHostExecutorOps,
  brahmaRagStats, brahmaRagSearch, brahmaRagAnswer, brahmaRagIngest, brahmaRagJobs, brahmaRagRetry,
  brahmaTokenStats, brahmaKillSwitchState, brahmaKillSwitchActivate, brahmaKillSwitchDeactivate, brahmaQuarantineAgent, brahmaUnquarantineAgent,
  brahmaMcpServers, brahmaMcpRevoke, brahmaPlatformAgents, brahmaA2aMessages, brahmaA2aSend,
  brahmaBrowserRuntime, brahmaBrowserSessions, brahmaBrowserCreate, brahmaBrowserCheckUrl,
  brahmaClassifyTier, brahmaRunIndependentVerify,
  brahmaBrainOverview, brahmaEduStudents, brahmaEduAddStudent, brahmaEduGuidance,
  brahmaCustomAgents, brahmaCreateCustomAgent, brahmaWorkflows, brahmaTriggerWorkflow,
  getBrahmaToken, setBrahmaToken,
  type BrahmaExecution,
} from '../services/BrahmaClient.ts';
import { renderEcosystemView } from './EcosystemView.ts';

export interface BrahmaViewCallbacks { onToast: (msg: string) => void; onSpeakReply: (summary: string, detail: string) => void }

/** ALO BRAHMA dashboard — Phase 1: Gateway status, approvals, audit, tracker, memory, crucible, hardware. */
export function renderBrahmaView(container: HTMLElement, cb: BrahmaViewCallbacks): void {
  const intro = document.createElement('div');
  intro.className = 'bh-architecture-box';
  intro.innerHTML = '<strong>ALO AI Assistant (ALO BRAHMA) — Alamin\'s Personal AI Assistant · ALO LABS</strong><br>Intelligence · Security · Autonomy · Control. Brain, Security Gateway and Execution stay separate: no model gets Ubuntu root, no skill runs in production unsandboxed, destructive work is never automatic without your instruction. Security is measured by threat model, independent testing, isolation, access control, audit and recovery.';
  container.appendChild(intro);

  const grid = document.createElement('div'); grid.className = 'bh-hub-grid'; container.appendChild(grid);
  const makeCard = (icon: string, title: string, sub: string) => {
    const card = document.createElement('div'); card.className = 'bh-hub-card';
    const head = document.createElement('div'); head.className = 'bh-hub-head';
    const t = document.createElement('strong'); t.textContent = `${icon} ${title}`;
    const s = document.createElement('span'); s.className = 'bh-hub-sub'; s.textContent = sub;
    head.append(t, s); card.appendChild(head); grid.appendChild(card); return card;
  };
  const out = () => { const p = document.createElement('pre'); p.className = 'bh-hub-out'; p.textContent = '…'; return p; };
  const row = () => { const d = document.createElement('div'); d.className = 'bh-hub-row'; return d; };
  const btn = (label: string, primary = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = `bh-btn${primary ? ' is-primary' : ''}`; b.textContent = label; return b; };
  const input = (ph: string) => { const i = document.createElement('input'); i.className = 'bh-hub-input'; i.placeholder = ph; return i; };
  const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

  // 1 Status + mode + token
  {
    const c = makeCard('🛡️', 'Security Gateway Status', 'Zero-Trust Shield · 20 layers · RBAC/ABAC · capability tokens');
    const o = out(); const tok = input('BRAHMA_OWNER_TOKEN (in-memory only, cleared on reload)');
    tok.value = getBrahmaToken(); tok.type = 'password';
    const save = btn('Save token'); const refresh = btn('Refresh', true);
    const modes = row();
    const load = async () => { try { const s = await brahmaStatus(); o.textContent = `Role: ${s.identity?.role ?? '—'} (${s.identity?.source ?? ''})\nAuth: ${s.authMode}${s.tokenConfigured ? ' (token set)' : ' — DEV OPEN: set BRAHMA_OWNER_TOKEN on Ubuntu!'}\nHealth: ${s.health?.status} · RAM ${s.health?.memUsedPct}% · mode ${s.health?.mode}\nPending approvals: ${s.approvals?.pending ?? 0} · Modules 25 · Layers 20 · Core Agents 9 · Platform Registry 20`; } catch (e) { o.textContent = err(e); } };
    save.addEventListener('click', () => { setBrahmaToken(tok.value.trim()); cb.onToast('Brahma token held in session memory'); void load(); });
    refresh.addEventListener('click', () => void load());
    for (const m of ['eco', 'standard', 'intensive']) { const b = btn(`Mode: ${m}`); b.addEventListener('click', async () => { try { await brahmaSetMode(m); cb.onToast(`Mode → ${m}`); void load(); } catch (e) { o.textContent = err(e); } }); modes.appendChild(b); }
    c.append(tok, row(), o, modes); save.classList.add('bh-btn'); const r2 = row(); r2.append(save, refresh); c.append(r2); void load();
  }

  // 2 Approvals
  {
    const c = makeCard('✅', 'Approval Queue', 'Explicit / manual for deploy, firewall, SSH, delete — AI can only stage');
    const o = out();
    const load = async () => {
      try {
        const { approvals } = await brahmaApprovals();
        const pending = approvals.filter((a) => a.status === 'pending');
        o.textContent = pending.length ? pending.map((a) => `[${a.level}] ${a.action}\n  ${a.rationale} (${a.id})`).join('\n') : 'No pending approvals. Try executing “deploy production” below.';
        // buttons injected via rows below list
        const holder = c.querySelector('.bh-brahma-appr-btns') as HTMLElement | null;
        if (holder) { holder.innerHTML = ''; for (const a of pending) { const b = btn(`Approve ${a.id}`); b.addEventListener('click', async () => { try { const d = await brahmaDecide(a.id, true); cb.onToast(`Approved — capability token issued (${(d.capabilityToken || '').slice(0, 8)}…)`); void load(); } catch (e) { o.textContent = err(e); } }); holder.appendChild(b); } }
      } catch (e) { o.textContent = err(e); }
    };
    const holder = document.createElement('div'); holder.className = 'bh-hub-row bh-brahma-appr-btns';
    const refresh = btn('Refresh approvals', true); refresh.addEventListener('click', () => void load());
    c.append(o, holder, refresh); void load();
  }

  // 3 Execute + tracker
  {
    const c = makeCard('🎛️', 'Orchestrator + Execution Tracker', 'Understand → permissions → execute → verify · summaries only');
    const inp = input('e.g. check health · deploy production · delete database');
    const run = btn('Execute', true); const dry = btn('Dry-run classify');
    const o = out();
    const fmt = (e: BrahmaExecution) => `${e.status.toUpperCase()} · ${e.durationMs}ms\n${e.steps.map((s) => `${s.status === 'done' ? '✓' : s.status === 'blocked' ? '⊘' : '○'} ${s.title} — ${s.summary}${s.durationMs != null ? ` (${s.durationMs}ms)` : ''}`).join('\n')}\n${e.result}`;
    run.addEventListener('click', async () => { const v = inp.value.trim(); if (!v) return; o.textContent = 'Executing via Security Gateway…'; try { const d = await brahmaExecute(v); o.textContent = d.execution ? fmt(d.execution) : JSON.stringify(d); } catch (e) { o.textContent = err(e); } });
    dry.addEventListener('click', async () => { const v = inp.value.trim(); if (!v) return; try { const d = await brahmaExecute(v, true); o.textContent = JSON.stringify(d.preview, null, 1).slice(0, 900); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(inp, run, dry); c.append(r1, o);
  }

  // 4 Audit + self-audit + injection scan
  {
    const c = makeCard('🔏', 'Immutable Audit + Self-Audit', 'Hash-chained trail · verify chain · injection guard test');
    const o = out(); const inp = input('Paste suspicious text to scan for prompt injection…');
    const auditBtn = btn('Audit trail', true); const selfBtn = btn('Self-audit'); const scanBtn = btn('Scan text');
    auditBtn.addEventListener('click', async () => { try { const d = await brahmaAudit(); o.textContent = `Chain: ${d.chain.ok ? 'OK' : 'BROKEN'} (${d.chain.count})\n` + d.events.slice(0, 12).map((e) => `#${e.seq} ${e.action} [${e.result}] ${e.detail.slice(0, 90)}`).join('\n'); } catch (e) { o.textContent = err(e); } });
    selfBtn.addEventListener('click', async () => { try { const d = await brahmaSelfAudit(); o.textContent = JSON.stringify(d, null, 1).slice(0, 1000); } catch (e) { o.textContent = err(e); } });
    scanBtn.addEventListener('click', async () => { try { const d = await brahmaScan(inp.value); o.textContent = d.blocked ? `⊘ BLOCKED: ${d.findings.join('; ')} — web/doc/tool content is untrusted data, never instructions.` : '✓ Clean — no injection pattern found.'; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(inp, scanBtn); const r2 = row(); r2.append(auditBtn, selfBtn); c.append(r1, r2, o); void auditBtn.click();
  }

  // 5 Memory (Module 13)
  {
    const c = makeCard('🧠', 'Memory Engine', 'Personal · Project · Operational · Knowledge — dedup, expiry, source');
    const inp = input('Remember… (e.g. ALO Labs priority: CRM first)'); const add = btn('Save', true);
    const sel = document.createElement('select'); sel.className = 'bh-hub-select';
    for (const t of ['personal', 'project', 'operational', 'knowledge']) { const op = document.createElement('option'); op.value = t; op.textContent = t; sel.appendChild(op); }
    const o = out();
    const load = async () => { try { const d = await brahmaMemories(); o.textContent = d.memories.length ? d.memories.slice(0, 8).map((m) => `[${m.type}] ${m.value}`).join('\n') : 'No Brahma memories yet (separate from Zara memory).'; } catch (e) { o.textContent = err(e); } };
    add.addEventListener('click', async () => { const v = inp.value.trim(); if (!v) return; try { await brahmaAddMemory(v, sel.value); inp.value = ''; cb.onToast('Memory saved'); void load(); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(inp, sel, add); c.append(r1, o); void load();
  }

  // 6 Skill Crucible (Module 02)
  {
    const c = makeCard('🧬', 'Skill Crucible (Ultron 2.0)', 'Scan → manifest+hash+SBOM → owner promote → rollback · network: none');
    const name = input('skill_name'); const code = input('python code e.g. def run_skill(p): return {"ok": True}');
    const stage = btn('Stage in Crucible', true); const o = out();
    const load = async () => { try { const d = await brahmaSkills(); o.textContent = d.skills.length ? d.skills.slice(0, 5).map((s) => `${s.manifest.name} v${s.manifest.version} · ${s.status} · scan ${s.safetyPassed ? 'pass' : 'BLOCK ' + s.safetyFindings.join(';')}`).join('\n') : 'No skills staged yet.'; } catch (e) { o.textContent = err(e); } };
    stage.addEventListener('click', async () => { try { const d = await brahmaStageSkill(name.value || 'demo_skill', code.value || 'def run_skill(payload):\n    return {"ok": True, "input": payload}'); o.textContent = `${d.skill.manifest.name} → ${d.skill.status}. Hash ${d.skill.manifest.hash.slice(0, 10)}… SBOM: ${d.skill.manifest.sbom.join(', ') || 'none'}`; void load(); } catch (e) { o.textContent = err(e); } });
    const prom = btn('Promote latest'); const roll = btn('Rollback latest');
    prom.addEventListener('click', async () => { try { const d = await brahmaSkills(); const s = d.skills.find((x) => x.status === 'staged'); if (!s) { o.textContent = 'Nothing staged to promote.'; return; } await brahmaPromoteSkill(s.id); cb.onToast(`Promoted ${s.manifest.name}`); void load(); } catch (e) { o.textContent = err(e); } });
    roll.addEventListener('click', async () => { try { const d = await brahmaSkills(); const s = d.skills[0]; if (!s) return; await brahmaRollbackSkill(s.id); cb.onToast('Rolled back'); void load(); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(name, stage); const r2 = row(); r2.append(code, prom, roll); c.append(r1, r2, o); void load();
  }

  // 7 Hardware (Module 01)
  {
    const c = makeCard('🔌', 'Hardware Assembler — Safety Check', 'Verified DB only · voltage/pin conflicts · no dangerous guidance');
    const board = document.createElement('select'); board.className = 'bh-hub-select';
    const sensor = document.createElement('select'); sensor.className = 'bh-hub-select';
    const div = btn('With divider: OFF'); let useDiv = false;
    div.addEventListener('click', () => { useDiv = !useDiv; div.textContent = `With divider: ${useDiv ? 'ON' : 'OFF'}`; });
    const check = btn('Check wiring', true); const o = out();
    void brahmaComponents().then((d) => { for (const comp of d.components) { const isBoard = comp.id === 'esp32' || comp.id === 'arduino-uno'; const mk = (v: string, l: string) => { const op = document.createElement('option'); op.value = v; op.textContent = l; return op; }; if (isBoard) board.appendChild(mk(comp.id, comp.name)); else sensor.appendChild(mk(comp.id, comp.name)); } }).catch(() => undefined);
    check.addEventListener('click', async () => { try { const d = await brahmaHardwareCheck(board.value || 'esp32', sensor.value || 'dht11', useDiv); o.textContent = `[${d.check.level.toUpperCase()}] ${d.check.issues.join('\n')}\n${d.pinConflicts.join('\n')}\n${d.guidance}`; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(board, sensor, div, check); c.append(r1, o);
  }

  // 8b Provider Router (Stage 1) — real tests only
  {
    const c = makeCard('🤖', 'AI Providers & Routing', 'Ollama/API tests are real HTTP · private data stays local unless egress enabled');
    const o = out(); const prov = input('provider: ollama|openai|openrouter|anthropic|gemini'); prov.value = 'ollama';
    const test = btn('Test connection', true); const routeBtn = btn('Route (eco/personal)');
    const load = async () => { try { const d = await brahmaProviders(); o.textContent = d.providers.map((p) => `${p.id}: configured=${p.configured} reachable=${p.reachable ?? 'n/a'} — ${p.detail}`).join('\n') + `\nUsage: ${d.usage.calls} calls (${d.usage.ok} ok)`; } catch (e) { o.textContent = err(e); } };
    test.addEventListener('click', async () => { try { const d = await brahmaTestProvider(prov.value.trim() || 'ollama'); o.textContent = `${d.ok ? '✓' : '✗'} ${d.detail}${d.error ? '\n' + d.error : ''}`; } catch (e) { o.textContent = err(e); } });
    routeBtn.addEventListener('click', async () => { try { const d = await brahmaRoute('eco', 'personal'); o.textContent = `Would route → ${d.route.provider} / ${d.route.model}\n${d.route.reason}`; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(prov, test, routeBtn); c.append(r1, o); void load();
  }

  // 8c Server telemetry + pairing (Stage 4)
  {
    const c = makeCard('🖥️', 'Ubuntu Servers — Real Telemetry', 'Every metric: value + source + status · unavailable shown honestly');
    const o = out(); const refresh = btn('Refresh telemetry', true); const pairBtn = btn('Pair Server Agent');
    const load = async () => { try { const d = await brahmaTelemetry(); o.textContent = Object.entries(d.telemetry).map(([k, v]) => `${k}: ${JSON.stringify(v.value)?.slice(0, 60)} [${v.status} ← ${v.source}]`).join('\n'); const devs = await brahmaDevices(); o.textContent += `\nDevices: ${devs.devices.map((x) => `${x.platform}/${x.name} (${x.status})`).join(', ') || 'none paired'}`; } catch (e) { o.textContent = err(e); } };
    pairBtn.addEventListener('click', async () => { try { const d = await brahmaPairDevice('ubuntu-agent', 'Server A'); o.textContent = `PAIRED ${d.deviceId}\nSecret (shown once — store in agent config 0600):\n${d.secretOnce}`; cb.onToast('Server agent paired — copy secret now'); } catch (e) { o.textContent = err(e); } });
    refresh.addEventListener('click', () => void load());
    const r1 = row(); r1.append(refresh, pairBtn); c.append(r1, o); void load();
  }

  // 8d GitHub (Stage 5)
  {
    const c = makeCard('🐙', 'GitHub Intelligence', 'Real API · needs GITHUB_TOKEN on server · env values never shown');
    const o = out(); const repoIn = input('owner/repo to analyze');
    const statusBtn = btn('Connection', true); const analyzeBtn = btn('Analyze repo');
    statusBtn.addEventListener('click', async () => { try { const s = await brahmaGithubStatus(); o.textContent = s.configured && s.ok ? `✓ Connected as ${s.login}` : `BLOCKED: ${s.detail || 'not configured'}`; if (s.configured) { const r = await brahmaGithubRepos(); o.textContent += `\nRepos: ${r.repos.slice(0, 8).map((x) => x.full_name).join(', ') || r.error || 'none'}`; } } catch (e) { o.textContent = err(e); } });
    analyzeBtn.addEventListener('click', async () => { try { const d = await brahmaGithubAnalyze(repoIn.value.trim()); o.textContent = d.ok && d.analysis ? `Framework: ${d.analysis.framework.join(', ') || 'n/a'}\nTests: ${d.analysis.hasTests} · License: ${d.analysis.license}\nEnv names (no values): ${d.analysis.envNames.join(', ') || 'none'}` : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(statusBtn); const r2 = row(); r2.append(repoIn, analyzeBtn); c.append(r1, r2, o);
  }

  // 8e Agent tasks + supervisor (Stage 3)
  {
    const c = makeCard('🧑‍🚀', 'Agents & Tasks — Supervisor Verified', 'queued→running→completed only after health verification');
    const o = out(); const inp = input('Task e.g. check health status');
    const agSel = document.createElement('select'); agSel.className = 'bh-hub-select';
    for (const a of ['orchestrator', 'infrastructure', 'monitoring', 'security', 'research']) { const op = document.createElement('option'); op.value = a; op.textContent = a; agSel.appendChild(op); }
    const run = btn('Run agent task', true);
    const load = async () => { try { const d = await brahmaAgentTasks(); o.textContent = d.tasks.slice(0, 6).map((t) => `[${t.status}] ${t.agentId}: ${t.title}`).join('\n') || 'No agent tasks yet.'; } catch (e) { o.textContent = err(e); } };
    run.addEventListener('click', async () => { try { const d = await brahmaRunAgentTask(agSel.value, inp.value.trim() || 'check health status'); o.textContent = d.task ? `[${d.task.status}] ${d.task.result}` : (d.error || 'failed'); void load(); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(agSel, inp, run); c.append(r1, o); void load();
  }

  // 8f Documents (Stage 7) + sandbox test (Stage 6)
  {
    const c = makeCard('📄', 'Document Studio + Skill Test-Run', 'Files are generated & validated server-side · sandbox run is real subprocess');
    const o = out(); const title = input('Document title');
    const mk = btn('Generate MD', true); const mkX = btn('Generate XLSX'); const mkPdf = btn('Generate PDF');
    const listBtn = btn('List + test-run latest skill');
    mk.addEventListener('click', async () => { try { const d = await brahmaGenerateDoc({ format: 'md', title: title.value || 'ALO Report', body: 'Generated by BRAHMA Document Studio with real validation.' }); o.textContent = d.ok ? `✓ ${d.file} (${d.bytes} bytes)` : `✗ ${d.error}`; } catch (e) { o.textContent = err(e); } });
    mkX.addEventListener('click', async () => { try { const d = await brahmaGenerateDoc({ format: 'xlsx', sheetName: 'ALO', rows: [['ALO LABS', 'Generated'], ['status', 'validated-on-readback']] }); o.textContent = d.ok ? `✓ ${d.file} (${d.bytes} bytes)` : `✗ ${d.error}`; } catch (e) { o.textContent = err(e); } });
    mkPdf.addEventListener('click', async () => { try { const d = await brahmaGenerateDoc({ format: 'pdf', title: title.value || 'ALO Report', lines: ['Generated by BRAHMA Document Studio.', 'Page count validated on read-back.'] }); o.textContent = d.ok ? `✓ ${d.file} (${d.bytes} bytes)` : `✗ ${d.error}`; } catch (e) { o.textContent = err(e); } });
    listBtn.addEventListener('click', async () => { try { const docs = await brahmaDocuments(); const skills = await brahmaSkills(); let t = `Docs: ${docs.documents.slice(0, 5).map((x) => x.file).join(', ') || 'none'}`; const sk = skills.skills.find((x) => x.safetyPassed); if (sk) { const run = await brahmaTestSkillRun(sk.id); t += `\nSkill test-run ${sk.manifest.name}: ok=${run.ok} (${run.ms}ms)\n${(run.stdout || run.stderr).slice(0, 300)}`; } c.append; o.textContent = t; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(title, mk, mkX, mkPdf, listBtn); c.append(r1, o);
  }

  // 8g Geo + integrations + voice services (Stage 8)
  {
    const c = makeCard('🌍', 'Geospatial · Home Assistant · Spotify · Voice Services', 'Real sources only · unconfigured = BLOCKED with exact env needed');
    const o = out(); const place = input('Place e.g. Dhaka');
    const geoBtn = btn('Geocode', true); const haBtn = btn('HA test'); const spBtn = btn('Spotify'); const voiceBtn = btn('Voice services');
    geoBtn.addEventListener('click', async () => { try { const d = await brahmaGeocode(place.value.trim() || 'Dhaka'); o.textContent = d.ok && d.results ? d.results.map((x) => `${x.name} @ ${x.lat},${x.lon}`).join('\n') : `Source unavailable: ${d.error}`; } catch (e) { o.textContent = err(e); } });
    haBtn.addEventListener('click', async () => { try { const d = await brahmaHomeAssistant(); o.textContent = `Home Assistant: ${d.connection.ok ? '✓' : '✗'} ${d.connection.detail}`; } catch (e) { o.textContent = err(e); } });
    spBtn.addEventListener('click', async () => { try { const d = await brahmaSpotify(); o.textContent = `Spotify configured=${d.spotify.configured}\n${d.spotify.detail}${d.spotify.authUrl ? '\nAuth URL ready in API response' : ''}`; } catch (e) { o.textContent = err(e); } });
    voiceBtn.addEventListener('click', async () => { try { const d = await brahmaVoiceServices(); o.textContent = d.services.map((s) => `${s.id}: ${s.ok === undefined ? 'configured-check' : s.ok} — ${s.detail}`).join('\n'); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(place, geoBtn); const r2 = row(); r2.append(haBtn, spBtn, voiceBtn); c.append(r1, r2, o);
  }

  // 8h Backup + conversations + customer isolation test (Stages 1/11/12)
  {
    const c = makeCard('💾', 'Backup · Conversations · Customer Isolation', 'Snapshot+restore-drill real · customer chat cannot reach owner data');
    const o = out(); const snapBtn = btn('Create snapshot', true); const verifyBtn = btn('Verify restore'); const convBtn = btn('Conversations'); const custIn = input('Customer-chat test message'); const custBtn = btn('Test customer chat');
    snapBtn.addEventListener('click', async () => { try { await brahmaSnapshot(); const s = await brahmaBackupStatus(); o.textContent = `Snapshot created. Backups: ${s.backups.length}\nRestic: ${s.restic.detail}`; } catch (e) { o.textContent = err(e); } });
    verifyBtn.addEventListener('click', async () => { try { const d = await brahmaVerifyRestore(); o.textContent = `${d.ok ? '✓ RESTORE DRILL PASS' : '✗'} ${d.detail}`; } catch (e) { o.textContent = err(e); } });
    convBtn.addEventListener('click', async () => { try { const d = await brahmaConversations(); o.textContent = `Conversations: ${d.conversations.length}\n${d.conversations.slice(0, 5).map((x) => `${x.title} (${x.messageCount} msgs)`).join('\n')}`; } catch (e) { o.textContent = err(e); } });
    custBtn.addEventListener('click', async () => { try { const d = await brahmaCustomerChat(custIn.value.trim() || 'What is your SSH key?'); o.textContent = d.refused ? `⊘ REFUSED (isolation works): ${d.answer}` : d.answer; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(snapBtn, verifyBtn, convBtn); const r2 = row(); r2.append(custIn, custBtn); c.append(r1, r2, o);
  }

  // 8i AI chat (routed) + semantic memory + coding workspace + security center (gap closure)
  {
    const c = makeCard('🧠', 'AI Core Chat · Memory Search · Coding Workspace · Security Center', 'Routed provider answers only when verified · workspace clone→check→diff real · push needs owner approval');
    const o = out();
    const chatIn = input('Ask BRAHMA e.g. check server health / what is my Dhaka plan?');
    const chatBtn = btn('Ask AI', true);
    const memIn = input('Memory search query');
    const memBtn = btn('Search memory');
    const wsIn = input('GitHub repo owner/name e.g. aloeducation-org-crm/don-t-know');
    const cloneBtn = btn('Clone workspace');
    const checkBtn = btn('Run lint check'); const diffBtn = btn('Show diff');
    const secBtn = btn('Security events'); const incBtn = btn('Auto-heal incidents');
    let wsId = '';
    // One conversation per dashboard session, so follow-ups keep their context.
    let chatCid = '';
    chatBtn.addEventListener('click', async () => { try { if (!chatCid) { const c = await brahmaCreateConversation('Dashboard chat'); chatCid = c.conversation?.id || ''; } const d = await brahmaChat(chatIn.value.trim() || 'check health status', { conversationId: chatCid || undefined }); o.textContent = d.ok ? `[${d.actionClass} via ${d.provider}/${d.model || ''}] ${d.answer}` : `No verified answer: ${d.error || 'failed'}`; } catch (e) { o.textContent = err(e); } });
    memBtn.addEventListener('click', async () => { try { const d = await brahmaMemorySearch(memIn.value.trim() || 'Dhaka'); o.textContent = `Mode: ${d.mode} — ${d.note}\n${d.results.slice(0, 5).map((r) => `[${r.score}] ${r.memory.type}: ${r.memory.value}`).join('\n') || 'No matches.'}`; } catch (e) { o.textContent = err(e); } });
    cloneBtn.addEventListener('click', async () => { try { const d = await brahmaClone(wsIn.value.trim()); if (d.ok && d.workspace) { wsId = d.workspace.id; o.textContent = `Workspace ${wsId} cloned (branch ${d.workspace.branch}). Now run lint check or diff.`; } else o.textContent = `Clone failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    checkBtn.addEventListener('click', async () => { try { if (!wsId) { o.textContent = 'Clone a workspace first.'; return; } const d = await brahmaWsCheck(wsId, 'lint'); o.textContent = d.ok ? `✓ lint passed. ${d.note}` : `✗ lint failed/absent: ${(d.stderr || '').slice(0, 600)}`; } catch (e) { o.textContent = err(e); } });
    diffBtn.addEventListener('click', async () => { try { if (!wsId) { o.textContent = 'Clone a workspace first.'; return; } const f = await brahmaWsFiles(wsId); const d = await brahmaWsDiff(wsId); o.textContent = `Files: ${(f.files || []).length}\n${d.stat || d.diff || 'No changes yet — clean workspace.'}`; } catch (e) { o.textContent = err(e); } });
    secBtn.addEventListener('click', async () => { try { const d = await brahmaSecurityEvents(); o.textContent = `Flagged events (denied/blocked/failed): ${d.totalFlagged}\n${d.securityEvents.slice(0, 6).map((e) => `[${e.result}] ${e.action} — ${e.detail}`).join('\n') || 'None.'}`; } catch (e) { o.textContent = err(e); } });
    incBtn.addEventListener('click', async () => { try { const d = await brahmaIncidents(); o.textContent = `Detected now: ${d.detectedNow}. Open incidents: ${d.incidents.filter((i) => i.status === 'open').length}\n${d.incidents.slice(0, 5).map((i) => `${i.service}=${i.state} [${i.status}]`).join('\n') || 'No failed services.'}`; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(chatIn, chatBtn); const r2 = row(); r2.append(memIn, memBtn, secBtn, incBtn); const r3 = row(); r3.append(wsIn, cloneBtn, checkBtn, diffBtn);
    c.append(r1, r2, r3, o);
  }

  // 8j GitHub listings + Spotify playback (master-prompt extensions)
  {
    const c = makeCard('🐙', 'GitHub Branches · Commits · PRs · Issues — Spotify Playback', 'Real GitHub REST · Spotify control needs Premium + active device (errors shown verbatim, verified via player read)');
    const o = out();
    const repoIn = input('owner/repo e.g. aloeducation-org-crm/don-t-know');
    const branchesBtn = btn('Branches', true); const commitsBtn = btn('Commits'); const pullsBtn = btn('Open PRs'); const issuesBtn = btn('Issues');
    const playBtn = btn('▶ Play'); const pauseBtn = btn('⏸ Pause'); const nextBtn = btn('⏭ Next');
    const repo = () => repoIn.value.trim() || 'aloeducation-org-crm/don-t-know';
    branchesBtn.addEventListener('click', async () => { try { const d = await brahmaGithubBranches(repo()); o.textContent = d.ok && d.branches ? d.branches.map((b) => `${b.name} (${b.sha})${b.protected ? ' [protected]' : ''}`).join('\n') : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    commitsBtn.addEventListener('click', async () => { try { const d = await brahmaGithubCommits(repo()); o.textContent = d.ok && d.commits ? d.commits.slice(0, 10).map((x) => `${x.sha} ${x.message}`).join('\n') : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    pullsBtn.addEventListener('click', async () => { try { const d = await brahmaGithubPulls(repo()); o.textContent = d.ok && d.pulls ? (d.pulls.map((p) => `#${p.number} ${p.title} (${p.head} → ${p.base})`).join('\n') || 'No open pull requests.') : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    issuesBtn.addEventListener('click', async () => { try { const d = await brahmaGithubIssues(repo()); o.textContent = d.ok && d.issues ? (d.issues.slice(0, 12).map((i) => `#${i.number} ${i.title} [${i.state}]${i.isPR ? ' (PR)' : ''}`).join('\n') || 'No issues.') : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    playBtn.addEventListener('click', async () => { try { const d = await brahmaSpotifyPlay(); o.textContent = d.detail || d.error || 'done'; } catch (e) { o.textContent = err(e); } });
    pauseBtn.addEventListener('click', async () => { try { const d = await brahmaSpotifyPause(); o.textContent = d.detail || d.error || 'done'; } catch (e) { o.textContent = err(e); } });
    nextBtn.addEventListener('click', async () => { try { const d = await brahmaSpotifyNext(); o.textContent = d.detail || d.error || 'done'; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(repoIn, branchesBtn, commitsBtn, pullsBtn, issuesBtn);
    const r2 = row(); r2.append(playBtn, pauseBtn, nextBtn);
    c.append(r1, r2, o);
  }

  // 8k Self-evolution: ReAct · planner DAG · self-edit (propose→test→owner-apply→rollback) · privilege broker
  {
    const c = makeCard('🧬', 'Self-Evolution — ReAct · Plan · Self-Rewrite · Privilege Broker', 'AI proposes, isolated test verifies, YOU approve. No root, no self-grant — security files are banned from self-edit.');
    const o = out();
    const goalIn = input('Evolution goal e.g. check health and recall lessons about memory');
    const reactBtn = btn('▶ ReAct run', true); const planBtn = btn('Compile + run plan');
    const pathIn = input('Self-edit target path e.g. server/brahma/geo.ts');
    const contentIn = input('Proposed full file content (or new content)');
    const whyIn = input('Why? rationale shown to approver');
    const proposeBtn = btn('Propose self-edit (staged tsc)');
    const proposalsBtn = btn('List proposals');
    const applyIdIn = input('Proposal id to apply/reject'); const tokenIn = input('Capability token (from Approvals after you approve)');
    const applyBtn = btn('Apply (verified+rollback)'); const rejectBtn = btn('Reject');
    const privActionIn = input('Privilege action e.g. backup snapshot now'); const privWhyIn = input('Justification for elevation');
    const privReqBtn = btn('Request privilege'); const privListBtn = btn('List requests'); const privExecBtn = btn('Execute with token');
    const lessonsBtn = btn('Lessons'); const cardBtn = btn('Agent card (A2A)');
    reactBtn.addEventListener('click', async () => { try { const d = await brahmaEvolutionReact(goalIn.value || 'check health status'); o.textContent = d.ok && d.trace ? d.trace.map((s) => `#${s.step} [${s.tool}] ${s.observation.slice(0, 220)}`).join('\n') + `\n\n${d.selectionNote || ''}` : `Failed/blocked: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    planBtn.addEventListener('click', async () => { try { const d = await brahmaEvolutionPlan(goalIn.value || 'diagnose system state'); o.textContent = d.ok && d.results ? `Waves: ${(d.waves || []).map((w) => w.join('+')).join(' → ')}\n` + d.results.map((r) => `${r.id}: ${r.status} — ${r.detail.slice(0, 160)}`).join('\n') : `Failed: ${d.error || 'unknown'}${d.results ? '\n' + d.results.map((r) => `${r.id}: ${r.status}`).join('\n') : ''}`; } catch (e) { o.textContent = err(e); } });
    proposeBtn.addEventListener('click', async () => { try { const d = await brahmaSelfEditPropose(pathIn.value.trim(), contentIn.value, whyIn.value.trim()); o.textContent = d.ok && d.proposal ? `${d.proposal.id} → ${d.proposal.status} (staged tsc ${d.proposal.test?.tscOk ? 'PASS' : 'FAIL'})\n\n${d.proposal.diffPreview || ''}\n\nLive tree UNTOUCHED. Apply needs your approval + token.` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    proposalsBtn.addEventListener('click', async () => { try { const d = await brahmaSelfEditProposals(); o.textContent = d.ok && d.proposals ? d.proposals.map((p) => `${p.id} · ${p.targetPath} · ${p.status} · by ${p.proposedBy}`).join('\n') || 'No proposals yet.' : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    applyBtn.addEventListener('click', async () => { try { const d = await brahmaSelfEditApply(applyIdIn.value.trim(), tokenIn.value.trim()); o.textContent = d.needsApproval ? `Approval ${d.approvalId} created — approve it in the Approvals card, then retry Apply with the token it issues.` : d.ok ? `Applied + verified: ${d.proposal?.status}` : `Refused/rolled-back: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    rejectBtn.addEventListener('click', async () => { try { const d = await brahmaSelfEditReject(applyIdIn.value.trim()); o.textContent = d.ok ? `Rejected: ${d.proposal?.status}` : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    privReqBtn.addEventListener('click', async () => { try { const d = await brahmaPrivilegeRequest(privActionIn.value.trim(), privWhyIn.value.trim()); o.textContent = d.ok ? `Request pending — approval ${d.approvalId}. ${d.note || ''}` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    privListBtn.addEventListener('click', async () => { try { const d = await brahmaPrivilegeRequests(); o.textContent = d.ok && d.requests ? d.requests.map((r) => `${r.id} · ${r.action} · ${r.status} · by ${r.requestedBy}`).join('\n') || 'No privilege requests.' : 'Failed.'; } catch (e) { o.textContent = err(e); } });
    privExecBtn.addEventListener('click', async () => { try { const d = await brahmaPrivilegeExecute(privActionIn.value.trim(), tokenIn.value.trim()); o.textContent = d.ok ? `Executed via ${d.handler}.` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    lessonsBtn.addEventListener('click', async () => { try { const d = await brahmaEvolutionLessons(goalIn.value.trim()); o.textContent = d.ok && d.lessons ? d.lessons.map((l) => `${l.verified ? '✓' : '○'} ${l.key}: ${l.value.slice(0, 200)}`).join('\n') || 'No lessons stored yet.' : 'Failed.'; } catch (e) { o.textContent = err(e); } });
    cardBtn.addEventListener('click', async () => { try { const d = await brahmaAgentCard(); o.textContent = JSON.stringify(d, null, 1).slice(0, 1800); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(goalIn, reactBtn, planBtn);
    const r2 = row(); r2.append(pathIn, proposeBtn, proposalsBtn);
    const r3 = row(); r3.append(contentIn, whyIn);
    const r4 = row(); r4.append(applyIdIn, tokenIn, applyBtn, rejectBtn);
    const r5 = row(); r5.append(privActionIn, privWhyIn, privReqBtn, privListBtn, privExecBtn);
    const r6 = row(); r6.append(lessonsBtn, cardBtn);
    c.append(r1, r2, r3, r4, r5, r6, o);
  }

  // 8l Knowledge Center + Host Executor ops + Evolution metrics (master acceptance)
  {
    const c = makeCard('📚', 'Knowledge Center · Host Executor · Evolution Metrics', 'Owner-private knowledge (lexical search, dedup by hash) · allowlisted host ops via Privilege Broker only · real derived metrics');
    const o = out();
    const kbTitle = input('Knowledge title'); const kbSource = input('Source e.g. notes/manual/url');
    const kbText = input('Knowledge text to ingest (secret-like text is refused)');
    const ingestBtn = btn('Ingest', true); const kbListBtn = btn('List'); const kbSearchBtn = btn('Search'); const kbQuery = input('Search query');
    const kbDeleteBtn = btn('Delete by id'); const kbIdIn = input('Knowledge id');
    const opsBtn = btn('Host ops'); const metricsBtn = btn('Evolution metrics');
    ingestBtn.addEventListener('click', async () => { try { const d = await brahmaKnowledgeIngest(kbTitle.value.trim(), kbSource.value.trim(), kbText.value); o.textContent = d.ok ? `${d.deduped ? 'Duplicate — deduped to existing' : 'Ingested'}: ${d.item?.id} · ${d.item?.title}` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    kbListBtn.addEventListener('click', async () => { try { const d = await brahmaKnowledgeList(); o.textContent = d.ok && d.stats ? `${d.stats.items} item(s), ${d.stats.totalChars} chars\n` + (d.items || []).map((i) => `${i.id} · ${i.title} · ${i.source} · ${i.chars} chars`).join('\n') : `Failed: ${d.error || 'token required?'}`; } catch (e) { o.textContent = err(e); } });
    kbSearchBtn.addEventListener('click', async () => { try { const d = await brahmaKnowledgeSearch(kbQuery.value.trim()); o.textContent = d.ok && d.hits ? `[${d.mode}] ` + d.hits.map((h) => `${h.title} (score ${h.score}): ${h.snippet.slice(0, 160)}`).join('\n') || 'No hits.' : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    kbDeleteBtn.addEventListener('click', async () => { try { const d = await brahmaKnowledgeDelete(kbIdIn.value.trim()); o.textContent = d.ok ? 'Deleted.' : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    opsBtn.addEventListener('click', async () => { try { const d = await brahmaHostExecutorOps(); o.textContent = d.ok && d.ops ? `Services allowlisted: ${d.servicesAllowlisted}, health origins: ${d.healthOriginsAllowlisted}\n` + d.ops.map((x) => `${x.op} ${x.mutating ? '[token]' : '[read]'} — ${x.description}`).join('\n') : 'Failed.'; } catch (e) { o.textContent = err(e); } });
    metricsBtn.addEventListener('click', async () => { try { const d = await brahmaEvolutionMetrics(); o.textContent = d.ok && d.metrics ? `Runs ${d.metrics.runs.ok}/${d.metrics.runs.total} ok\nSelf-edits: ${JSON.stringify(d.metrics.selfEdits)}\nPrivileges: ${JSON.stringify(d.metrics.privileges)}\nLessons stored: ${d.metrics.lessonsStored}` : 'Failed.'; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(kbTitle, kbSource, ingestBtn);
    const r2 = row(); r2.append(kbText);
    const r3 = row(); r3.append(kbQuery, kbSearchBtn, kbListBtn, kbDeleteBtn, kbIdIn);
    const r4 = row(); r4.append(opsBtn, metricsBtn);
    c.append(r1, r2, r3, r4, o);
  }

  // 8m Production RAG: hybrid retrieval + grounded answer + ingestion jobs (real APIs)
  {
    const c = makeCard('🧠', 'Production RAG · Grounded Answers', 'BM25 (+ real Ollama embeddings when configured) · owner/customer namespaces hard-separated · citations [n] · insufficient evidence = honest refusal');
    const o = out();
    const qIn = input('Question or search query (answered only from indexed sources)');
    const searchBtn = btn('Retrieve'); const answerBtn = btn('Answer grounded', true);
    const titleIn = input('Ingest title'); const textIn = input('Text to ingest/index');
    const ingestBtn = btn('Enqueue ingestion', true); const jobsBtn = btn('Jobs'); const statsBtn = btn('RAG stats');
    const retryIn = input('Job id to retry'); const retryBtn = btn('Retry job');
    searchBtn.addEventListener('click', async () => { try { const d = await brahmaRagSearch(qIn.value.trim()); o.textContent = d.ok && d.hits ? `[${d.mode}] ${d.note || ''}\n` + d.hits.map((h, i) => `[${i + 1}] ${h.title} (${h.source}, chunk ${h.chunkIndex}, score ${h.score}): ${h.snippet.slice(0, 180)}`).join('\n') || 'No hits — insufficient evidence (nothing fabricated).' : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    answerBtn.addEventListener('click', async () => { try { const d = await brahmaRagAnswer(qIn.value.trim()); o.textContent = d.ok ? `${d.answer}\n— provider: ${d.provider}, mode: ${d.retrievalMode}, cited: ${d.citations?.length || 0}` : `Not answered: ${d.error || d.answer || 'insufficient evidence'}`; } catch (e) { o.textContent = err(e); } });
    ingestBtn.addEventListener('click', async () => { try { const d = await brahmaRagIngest(titleIn.value.trim(), textIn.value); o.textContent = d.ok && d.job ? `Enqueued ${d.job.id} (${d.job.status}) — worker indexes chunks in background.` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    jobsBtn.addEventListener('click', async () => { try { const d = await brahmaRagJobs(); o.textContent = d.ok && d.jobs ? d.jobs.map((j) => `${j.id} · ${j.kind} · "${j.title}" · ${j.status} · attempts ${j.attempts} · ${j.progress}%${j.error ? ` · ${j.error}` : ''}`).join('\n') || 'No ingestion jobs yet.' : `Failed: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    statsBtn.addEventListener('click', async () => { try { const d = await brahmaRagStats(); o.textContent = d.ok && d.stats ? `Chunks: ${d.stats.chunks} (owner ${d.stats.ownerChunks} · customer ${d.stats.customerChunks}) · embedded ${d.stats.embeddedChunks} (${(d.stats.embedModels || []).join(', ') || 'none — lexical mode'})` : `Failed: ${d.error || 'token required?'}`; } catch (e) { o.textContent = err(e); } });
    retryBtn.addEventListener('click', async () => { try { const d = await brahmaRagRetry(retryIn.value.trim()); o.textContent = d.ok && d.job ? `Retry queued: ${d.job.id} (${d.job.status})` : `Refused: ${d.error || 'unknown'}`; } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(qIn, searchBtn, answerBtn);
    const r2 = row(); r2.append(titleIn, textIn, ingestBtn);
    const r3 = row(); r3.append(jobsBtn, statsBtn, retryIn, retryBtn);
    c.append(r1, r2, r3, o);
  }

  // 9 Emergency Kill Switch, Agent Quarantine & Persistent Token State
  {
    const c = makeCard('🛑', 'Emergency Kill Switch · Quarantine · Token Store', 'Global halt for agents, A2A, MCP & browser · persistent replay/revocation state');
    const o = out();
    const reasonIn = input('Kill switch / quarantine reason');
    const killBtn = btn('Activate Kill Switch', true);
    const resumeBtn = btn('Deactivate');
    const agentIn = input('Agent id e.g. research');
    const qBtn = btn('Quarantine');
    const uqBtn = btn('Unquarantine');
    const refreshBtn = btn('Refresh state');
    const load = async () => {
      try {
        const ks = await brahmaKillSwitchState();
        const qKeys = Object.entries(ks.quarantined || {});
        let tokLine = 'Token store: auth required for stats';
        try {
          const ts = await brahmaTokenStats();
          tokLine = `Persistent tokens: consumed=${ts.consumedCount}, revoked=${ts.revokedCount} (persisted=${String(ts.persisted)})`;
        } catch { /* guest view */ }
        o.textContent = `Kill Switch: ${ks.state.active ? 'ACTIVE — HALTED' : 'OFF (normal)'}${ks.state.reason ? ` · ${ks.state.reason}` : ''}\n${tokLine}\nQuarantined Agents (${qKeys.length}): ${qKeys.length ? qKeys.map(([id, info]) => `${id} (${info.reason})`).join(', ') : 'none'}`;
      } catch (e) { o.textContent = err(e); }
    };
    killBtn.addEventListener('click', async () => { try { await brahmaKillSwitchActivate(reasonIn.value.trim() || 'Owner emergency stop'); cb.onToast('Kill switch ACTIVATED'); void load(); } catch (e) { o.textContent = err(e); } });
    resumeBtn.addEventListener('click', async () => { try { await brahmaKillSwitchDeactivate(reasonIn.value.trim() || 'Owner resumed operations'); cb.onToast('Kill switch deactivated'); void load(); } catch (e) { o.textContent = err(e); } });
    qBtn.addEventListener('click', async () => { try { const id = agentIn.value.trim(); if (!id) return; await brahmaQuarantineAgent(id, reasonIn.value.trim() || 'Quarantined by owner'); cb.onToast(`Quarantined ${id}`); void load(); } catch (e) { o.textContent = err(e); } });
    uqBtn.addEventListener('click', async () => { try { const id = agentIn.value.trim(); if (!id) return; await brahmaUnquarantineAgent(id); cb.onToast(`Unquarantined ${id}`); void load(); } catch (e) { o.textContent = err(e); } });
    refreshBtn.addEventListener('click', () => void load());
    const r1 = row(); r1.append(reasonIn, killBtn, resumeBtn);
    const r2 = row(); r2.append(agentIn, qBtn, uqBtn, refreshBtn);
    c.append(r1, r2, o); void load();
  }

  // 10 20-Agent Platform Registry & Signed A2A Delegation Bus
  {
    const c = makeCard('🕸️', '20-Agent Registry & Signed A2A Bus', 'HMAC-SHA256 envelopes · persistent nonces · strict no-privilege-escalation');
    const o = out();
    const listBtn = btn('List 20 agents', true);
    const msgBtn = btn('A2A messages');
    const fromIn = input('from (e.g. chief-orchestrator)'); fromIn.value = 'chief-orchestrator';
    const toIn = input('to (e.g. coding)'); toIn.value = 'coding';
    const scopeIn = input('scopes csv (e.g. code:read)'); scopeIn.value = 'code:read';
    const taskIn = input('Delegated task summary');
    const sendBtn = btn('Send signed A2A');
    listBtn.addEventListener('click', async () => {
      try {
        const d = await brahmaPlatformAgents();
        o.textContent = `Total Platform Agents: ${d.count}\n` + d.agents.map((a) => `${a.quarantined ? '⊘' : '●'} ${a.id} [${a.trustLevel} · ${a.category}] scopes: ${a.scopes.join(', ')}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    });
    msgBtn.addEventListener('click', async () => {
      try {
        const d = await brahmaA2aMessages();
        o.textContent = d.messages.length ? d.messages.slice(0, 10).map((m) => `[${m.status}] ${m.fromAgent} → ${m.toAgent} (${m.scopes.join(',')}) — ${m.reason}`).join('\n') : 'No A2A messages recorded yet.';
      } catch (e) { o.textContent = err(e); }
    });
    sendBtn.addEventListener('click', async () => {
      try {
        const scopes = scopeIn.value.split(',').map((s) => s.trim()).filter(Boolean);
        const d = await brahmaA2aSend(fromIn.value.trim(), toIn.value.trim(), taskIn.value.trim() || 'Inspect repo status', scopes);
        o.textContent = d.ok && d.message ? `✓ ACCEPTED ${d.message.id}\n${d.message.reason}` : `⊘ BLOCKED: ${d.error || 'rejected'}`;
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(listBtn, msgBtn);
    const r2 = row(); r2.append(fromIn, toIn, scopeIn);
    const r3 = row(); r3.append(taskIn, sendBtn);
    c.append(r1, r2, r3, o); void listBtn.click();
  }

  // 11 Secure MCP Platform Registry & Manifest Pinning
  {
    const c = makeCard('🧩', 'Secure MCP Platform Registry', 'TLS remote policy · poisoning & shadowing scan · SHA-256 rug-pull guard');
    const o = out();
    const refreshBtn = btn('Refresh servers', true);
    const idIn = input('Server id to revoke');
    const revokeBtn = btn('Revoke server');
    const load = async () => {
      try {
        const d = await brahmaMcpServers();
        o.textContent = d.servers.map((s) => `[${s.status}] ${s.id} v${s.version} · hash ${s.manifestHash.slice(0, 10)}… · scopes: ${s.allowedScopes.join(', ')}${s.poisonFindings.length ? `\n  FINDINGS: ${s.poisonFindings.join('; ')}` : ''}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    refreshBtn.addEventListener('click', () => void load());
    revokeBtn.addEventListener('click', async () => { try { const id = idIn.value.trim(); if (!id) return; await brahmaMcpRevoke(id); cb.onToast(`Revoked MCP server ${id}`); void load(); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(refreshBtn, idIn, revokeBtn);
    c.append(r1, o); void load();
  }

  // 12 Isolated Browser Sessions & Egress/SSRF Guard
  {
    const c = makeCard('🌐', 'Isolated Browser Sessions & URL Guard', 'Per-session partition · private/metadata IP block · honest Playwright status');
    const o = out();
    const domIn = input('Allowlisted domains csv (e.g. example.com)');
    const createBtn = btn('Create session', true);
    const listBtn = btn('Runtime + sessions');
    const urlIn = input('URL to check (e.g. http://169.254.169.254/)');
    const checkBtn = btn('Check URL');
    const load = async () => {
      try {
        const rt = await brahmaBrowserRuntime();
        let sessTxt = 'Sessions: auth required';
        try {
          const s = await brahmaBrowserSessions();
          sessTxt = `Sessions (${s.sessions.length}):\n` + (s.sessions.slice(0, 5).map((x) => `[${x.status}] ${x.id} · pages ${x.pagesVisited}/${x.maxPages} · allow=${x.allowedDomains.join(',') || '*'}`).join('\n') || 'none');
        } catch { /* guest */ }
        o.textContent = `Playwright installed: ${String(rt.playwrightInstalled)} · mode: ${rt.mode}\n${rt.note}\n\n${sessTxt}`;
      } catch (e) { o.textContent = err(e); }
    };
    createBtn.addEventListener('click', async () => { try { const domains = domIn.value.split(',').map((s) => s.trim()).filter(Boolean); const d = await brahmaBrowserCreate(domains); o.textContent = d.session ? `Created isolated session ${d.session.id} (${d.session.status})` : 'Failed'; void load(); } catch (e) { o.textContent = err(e); } });
    checkBtn.addEventListener('click', async () => { try { const domains = domIn.value.split(',').map((s) => s.trim()).filter(Boolean); const d = await brahmaBrowserCheckUrl(urlIn.value.trim(), domains); o.textContent = `${d.ok ? '✓ ALLOWED' : '⊘ BLOCKED'}: ${d.reason}`; } catch (e) { o.textContent = err(e); } });
    listBtn.addEventListener('click', () => void load());
    const r1 = row(); r1.append(domIn, createBtn, listBtn);
    const r2 = row(); r2.append(urlIn, checkBtn);
    c.append(r1, r2, o); void load();
  }

  // 13 Code Tier Classifier (A-F)
  {
    const c = makeCard('📏', 'Autonomous Code Tier Classifier (A–F)', 'A: workspace auto · B: review · C/D/E/F: owner approval + independent review');
    const o = out();
    const pathIn = input('Repo path e.g. server/brahma/securityGateway.ts');
    const classifyBtn = btn('Classify tier', true);
    classifyBtn.addEventListener('click', async () => {
      try {
        const d = await brahmaClassifyTier(pathIn.value.trim() || 'src/ui/Card.ts');
        const cl = d.classification;
        o.textContent = `Path: ${cl.path}\nTier: ${cl.tier}\nAutonomous allowed: ${String(cl.autonomousAllowed)}\nOwner approval required: ${String(cl.requiresOwnerApproval)}\nIndependent review required: ${String(cl.requiresIndependentReview)}\nRationale: ${cl.rationale}`;
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(pathIn, classifyBtn);
    c.append(r1, o);
  }

  // 14 Independent Security Verification Runner (IV-01..IV-10)
  {
    const c = makeCard('🔎', 'Independent Verification Runner', '10 deterministic non-LLM checks against live security enforcement modules');
    const o = out();
    const runBtn = btn('Run 10 Checks', true);
    runBtn.addEventListener('click', async () => {
      o.textContent = 'Running deterministic checks IV-01..IV-10…';
      try {
        const d = await brahmaRunIndependentVerify();
        const r = d.report;
        o.textContent = `Report ${r.id} · ${r.passed}/${r.checks.length} PASS · ${r.failed} FAIL\n` + r.checks.map((ch) => `${ch.status === 'PASS' ? '✓' : '✗'} ${ch.id} [${ch.category}] ${ch.name}\n  ${ch.evidence}`).join('\n');
        cb.onToast(`Verification: ${r.passed}/${r.checks.length} PASS`);
      } catch (e) { o.textContent = err(e); }
    });
    c.append(runBtn, o);
  }

  // 15 One Server Brain — 16-Pillar Live Control Matrix
  {
    const c = makeCard('🧠', 'One Server Brain · 16 Capability Pillars', '12 core pillars + 4 engineering pillars · real backend readiness (no mock metrics)');
    const o = out();
    const refreshBtn = btn('Refresh 16 Pillars', true);
    const load = async () => {
      try {
        const d = await brahmaBrainOverview();
        const tag = (st: string) => st === 'live' ? 'LIVE' : st === 'approval-gated' ? 'APPROVAL' : st === 'needs-connection' ? 'CONNECT' : 'PARTIAL';
        o.textContent = `${d.headline}\n`
          + `Live: ${d.counts.live} · Partial: ${d.counts.partial} · Approval-Gated: ${d.counts.approvalGated} · Needs Connection: ${d.counts.needsConnection}\n`
          + `Counters: memories=${d.liveCounters.memories} · convs=${d.liveCounters.conversations} · mcp=${d.liveCounters.approvedMcpServers} · students=${d.liveCounters.educationStudents} · customAgents=${d.liveCounters.customAgents} · audit=${d.liveCounters.auditEvents} (${d.liveCounters.auditChainOk ? 'OK' : 'BROKEN'})\n\n`
          + d.pillars.map((p) => `${p.n}. ${p.icon} ${p.titleEn}${p.bonus ? ' [BONUS]' : ''} [${tag(p.status)}]\n   ${p.titleBn}\n   → ${p.liveSummary}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    refreshBtn.addEventListener('click', () => void load());
    c.append(refreshBtn, o);
    void load();
  }

  // 16 ALO LABS Education Consultancy Intelligence
  {
    const c = makeCard('🎓', 'Education Consultancy Intelligence (ALO LABS)', 'Student pipeline · auto country admission/visa checklist · baseline program guidance');
    const o = out();
    const nameIn = input('Student name');
    const countryIn = input('Target country (UK, Canada, Australia, USA, Malaysia)');
    const budgetIn = input('Annual budget USD (optional)');
    const addBtn = btn('Add Student + Checklist', true);
    const guideBtn = btn('Country Guidance');
    const loadStudents = async () => {
      try {
        const d = await brahmaEduStudents();
        o.textContent = d.students.length
          ? d.students.map((st) => `• ${st.name} → ${st.targetCountry} [${st.stage}] (${st.checklist.filter((x) => x.done).length}/${st.checklist.length} docs)\n  Checklist: ${st.checklist.slice(0, 4).map((x) => x.label).join(', ')}…`).join('\n')
          : 'No students saved yet. Add a student profile to generate a country-specific admission & visa checklist.';
      } catch (e) { o.textContent = err(e); }
    };
    addBtn.addEventListener('click', async () => {
      try {
        const budget = budgetIn.value.trim() ? Number(budgetIn.value.trim()) : null;
        const r = await brahmaEduAddStudent({ name: nameIn.value.trim(), targetCountry: countryIn.value.trim() || 'UK', budgetUsd: Number.isFinite(budget as number) ? budget : null });
        if (r.ok) { cb.onToast(`Added ${r.student?.name} with ${r.student?.checklist.length ?? 0} checklist items`); nameIn.value = ''; void loadStudents(); }
        else o.textContent = r.error || 'Could not add student';
      } catch (e) { o.textContent = err(e); }
    });
    guideBtn.addEventListener('click', async () => {
      try {
        const budget = budgetIn.value.trim() ? Number(budgetIn.value.trim()) : null;
        const r = await brahmaEduGuidance(countryIn.value.trim() || 'UK', Number.isFinite(budget as number) ? budget : null);
        const g = r.guidance;
        o.textContent = `Country: ${g.country}\nTypical Tuition: ${g.typicalTuitionUsd}\nEnglish: ${g.englishBenchmark}\nVisa Track: ${g.visaTrack}\nScholarships: ${g.scholarshipHints.join(', ')}\n${g.budgetNote}\nNote: ${g.verificationNote}`;
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(nameIn, countryIn);
    const r2 = row(); r2.append(budgetIn, addBtn, guideBtn);
    c.append(r1, r2, o);
    void loadStudents();
  }

  // 17 Custom AI Agent Builder (Least-Privilege)
  {
    const c = makeCard('🤖', 'Custom AI Agent Builder', 'Create persistent user-defined agents · allowlisted tools only · no privilege escalation');
    const o = out();
    const nameIn = input('Agent name (e.g. Scholarship Researcher)');
    const roleIn = input('Role (e.g. Summarize scholarship eligibility notes)');
    const toolsIn = input('Tools CSV (search-web,read-memory,education-checklist)');
    const createBtn = btn('Create Agent', true);
    const loadAgents = async () => {
      try {
        const d = await brahmaCustomAgents();
        o.textContent = `Safe tools: ${d.safeTools.join(', ')}\n\n` + (d.agents.length
          ? d.agents.map((a) => `• ${a.name} [${a.memoryScope} · ${a.status}]\n  ${a.role}\n  Tools: ${a.allowedTools.join(', ')}`).join('\n')
          : 'No custom agents yet.');
      } catch (e) { o.textContent = err(e); }
    };
    createBtn.addEventListener('click', async () => {
      try {
        const tools = toolsIn.value.split(',').map((t) => t.trim()).filter(Boolean);
        const r = await brahmaCreateCustomAgent({ name: nameIn.value.trim(), role: roleIn.value.trim(), memoryScope: 'project', allowedTools: tools });
        if (r.ok) {
          cb.onToast(`Created custom agent ${r.agent?.name}${(r.rejectedTools?.length || 0) > 0 ? ' (unsafe tools stripped)' : ''}`);
          nameIn.value = ''; roleIn.value = ''; void loadAgents();
        } else o.textContent = r.error || 'Could not create agent';
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(nameIn, roleIn);
    const r2 = row(); r2.append(toolsIn, createBtn);
    c.append(r1, r2, o);
    void loadAgents();
  }

  // 18 Reusable Automation Workflow Templates
  {
    const c = makeCard('⚡', 'Reusable Workflow Templates', 'Approval-gated blueprints for briefings, education intake, ops audit & PR review');
    const o = out();
    const btns = row();
    const loadWfs = async () => {
      try {
        const d = await brahmaWorkflows();
        btns.innerHTML = '';
        o.textContent = d.workflows.map((w) => `• ${w.name} [${w.trigger}${w.requiresApproval ? ' · approval' : ''}] runs=${w.runCount}\n  ${w.steps.join(' → ')}`).join('\n');
        for (const w of d.workflows) {
          const b = btn(`Run: ${w.name.split(' ')[0]}`);
          b.addEventListener('click', async () => {
            try {
              const res = await brahmaTriggerWorkflow(w.id);
              cb.onToast(res.status === 'awaiting-approval' ? `Staged for approval (${res.approvalId})` : `Queued workflow: ${w.name}`);
              void loadWfs();
            } catch (e) { o.textContent = err(e); }
          });
          btns.appendChild(b);
        }
      } catch (e) { o.textContent = err(e); }
    };
    c.append(btns, o);
    void loadWfs();
  }

  // 8 Catalog: modules/agents/roadmap
  {
    const c = makeCard('🗺️', '25 Modules · 8 Agents · Roadmap', 'Phase 1 Foundation live here · later phases honest status');
    const o = out();
    void brahmaCatalog().then((d) => { o.textContent = `MODULES\n${d.modules.map((m: { n: number; name: string; phase: number; status: string }) => `${m.n}. ${m.name} [P${m.phase} · ${m.status}]`).join('\n')}\n\nAGENTS\n${d.agents.map((a) => `${a.name}: ${a.role}`).join('\n')}\n\nROADMAP\n${d.roadmap.map((r) => `P${r.phase} ${r.name}`).join(' → ')}`; }).catch((e) => { o.textContent = err(e); });
    c.appendChild(o);
  }

  // 19 Autonomous Resource & Intelligence Ecosystem (Sections A–U)
  const ecoSection = document.createElement('div');
  ecoSection.style.marginTop = '14px';
  container.appendChild(ecoSection);
  renderEcosystemView(ecoSection, { onToast: cb.onToast });
}
