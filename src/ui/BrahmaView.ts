import {
  brahmaAddMemory, brahmaApprovals, brahmaAudit, brahmaCatalog, brahmaComponents, brahmaDecide,
  brahmaDeleteMemory, brahmaExecute, brahmaHardwareCheck, brahmaMemories, brahmaPromoteSkill,
  brahmaRollbackSkill, brahmaScan, brahmaSelfAudit, brahmaSetMode, brahmaSkills, brahmaStageSkill,
  brahmaStatus, getBrahmaToken, setBrahmaToken,
  type BrahmaExecution,
} from '../services/BrahmaClient.ts';

export interface BrahmaViewCallbacks { onToast: (msg: string) => void; onSpeakReply: (summary: string, detail: string) => void }

/** ALO BRAHMA dashboard — Phase 1: Gateway status, approvals, audit, tracker, memory, crucible, hardware. */
export function renderBrahmaView(container: HTMLElement, cb: BrahmaViewCallbacks): void {
  const intro = document.createElement('div');
  intro.className = 'bh-architecture-box';
  intro.innerHTML = '<strong>ALO BRAHMA — Your Personal AI Twin</strong><br>Intelligence · Security · Autonomy · Control. Brain, Security Gateway and Execution stay separate: no model gets Ubuntu root, no skill runs in production unsandboxed, destructive work is never automatic without your instruction. Security is measured by threat model, independent testing, isolation, access control, audit and recovery.';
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
    const o = out(); const tok = input('BRAHMA_OWNER_TOKEN (optional, stored locally only)');
    tok.value = getBrahmaToken(); tok.type = 'password';
    const save = btn('Save token'); const refresh = btn('Refresh', true);
    const modes = row();
    const load = async () => { try { const s = await brahmaStatus(); o.textContent = `Role: ${s.identity?.role ?? '—'} (${s.identity?.source ?? ''})\nAuth: ${s.authMode}${s.tokenConfigured ? ' (token set)' : ' — DEV OPEN: set BRAHMA_OWNER_TOKEN on Ubuntu!'}\nHealth: ${s.health?.status} · RAM ${s.health?.memUsedPct}% · mode ${s.health?.mode}\nPending approvals: ${s.approvals?.pending ?? 0} · Modules 25 · Layers 20 · Agents 9 (8 specialists + orchestrator)`; } catch (e) { o.textContent = err(e); } };
    save.addEventListener('click', () => { setBrahmaToken(tok.value.trim()); cb.onToast('Brahma token saved locally'); void load(); });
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

  // 8 Catalog: modules/agents/roadmap
  {
    const c = makeCard('🗺️', '25 Modules · 8 Agents · Roadmap', 'Phase 1 Foundation live here · later phases honest status');
    const o = out();
    void brahmaCatalog().then((d) => { o.textContent = `MODULES\n${d.modules.map((m: { n: number; name: string; phase: number; status: string }) => `${m.n}. ${m.name} [P${m.phase} · ${m.status}]`).join('\n')}\n\nAGENTS\n${d.agents.map((a) => `${a.name}: ${a.role}`).join('\n')}\n\nROADMAP\n${d.roadmap.map((r) => `P${r.phase} ${r.name}`).join(' → ')}`; }).catch((e) => { o.textContent = err(e); });
    c.appendChild(o);
  }
}
