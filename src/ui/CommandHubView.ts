import {
  addTask,
  buildHardwareWorkflow,
  deleteMemory,
  deleteTask,
  dispatchAllProjects,
  fetchAndroidEvents,
  fetchForgedSkills,
  fetchMemories,
  fetchModels,
  fetchTasks,
  forgeSkill,
  generateAutomationPlan,
  inspectWebsite,
  promoteForgedSkill,
  queueAndroidCommand,
  runSelfHeal,
  saveMemory,
  selectActiveModel,
  updateTaskStatus,
} from '../services/ZaraCapabilitiesClient.ts';

export interface CommandHubCallbacks {
  onScreenCapture: () => void;
  onFilePick: () => void;
  onToast: (msg: string) => void;
  onSpeakReply: (summary: string, detail: string) => void;
}

/**
 * Renders all 9 live Zara autonomous capability cards inside the Menu modal
 * ("Command Hub") without cluttering the main 3D hangar viewport.
 */
export function renderCommandHub(
  container: HTMLElement,
  cb: CommandHubCallbacks,
): void {
  const intro = document.createElement('div');
  intro.className = 'bh-architecture-box';
  intro.textContent =
    'Zara 9-System Command Hub — Every card runs live backend APIs and responds directly to your voice commands in Bangla or English. Includes AnubhavChaturvedi Jarvis, EricTechPro agent loops, and Agent IDE (OpenCode/MCP) patterns.';
  container.appendChild(intro);

  const grid = document.createElement('div');
  grid.className = 'bh-hub-grid';
  container.appendChild(grid);

  const makeCard = (icon: string, title: string, subtitle: string) => {
    const card = document.createElement('div');
    card.className = 'bh-hub-card';
    const head = document.createElement('div');
    head.className = 'bh-hub-head';
    const t = document.createElement('strong');
    t.textContent = `${icon} ${title}`;
    const s = document.createElement('span');
    s.className = 'bh-hub-sub';
    s.textContent = subtitle;
    head.append(t, s);
    card.appendChild(head);
    grid.appendChild(card);
    return card;
  };

  const makeOut = () => {
    const out = document.createElement('pre');
    out.className = 'bh-hub-out';
    out.textContent = '';
    return out;
  };

  // 1. Android AI Assistant & Phone Automation
  {
    const c = makeCard('📱', 'Android Assistant', 'Termux / Tasker / ADB Queue');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const input = document.createElement('input');
    input.className = 'bh-hub-input';
    input.placeholder = 'e.g. Check battery, Send SMS, Open WhatsApp';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bh-btn is-primary';
    btn.textContent = 'Queue';
    const out = makeOut();
    const refresh = async () => {
      const items = await fetchAndroidEvents();
      out.textContent = items.length
        ? items.slice(0, 4).map((i) => `[${i.actionType}] ${i.command}\n  → ${i.adbHint}`).join('\n')
        : 'No phone commands queued yet.';
    };
    btn.addEventListener('click', async () => {
      const val = input.value.trim();
      if (!val) return;
      const res = await queueAndroidCommand(val);
      if (res.ok && res.item) {
        input.value = '';
        cb.onToast(`Queued Android action: ${res.item.actionType}`);
        await refresh();
      } else {
        out.textContent = res.error || 'Failed to queue.';
      }
    });
    row.append(input, btn);
    c.append(row, out);
    void refresh();
  }

  // 2. Website Reverse Engineering
  {
    const c = makeCard('🌐', 'Website Reverse Engineering', 'SSRF-Safe Live Inspector');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const input = document.createElement('input');
    input.className = 'bh-hub-input';
    input.placeholder = 'https://example.com';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bh-btn is-primary';
    btn.textContent = 'Inspect';
    const out = makeOut();
    btn.addEventListener('click', async () => {
      const url = input.value.trim();
      if (!url) return;
      out.textContent = 'Inspecting target site...';
      const res = await inspectWebsite(url, true);
      if (!res.ok) {
        out.textContent = res.error || 'Inspection failed.';
        return;
      }
      out.textContent = [
        `HTTP ${res.status} · ${res.title}`,
        `Tech: ${(res.techStack || []).join(', ') || 'none detected'}`,
        `Scripts: ${res.scripts?.length ?? 0} · Forms: ${res.formCount ?? 0} · Links: ${res.linkCount ?? 0}`,
        `API Hints: ${(res.apiHints || []).join(', ') || 'none'}`,
        `Headers: HSTS=${res.securityHeaders?.hsts}, CSP=${res.securityHeaders?.csp}`,
        res.aiSummary ? `\n${res.aiSummary}` : '',
      ].filter(Boolean).join('\n');
    });
    row.append(input, btn);
    c.append(row, out);
  }

  // 3. AI-Generated Skills & Self-Improvement
  {
    const c = makeCard('🧬', 'AI Skill Forge', 'AST/Static Safety Gate');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const input = document.createElement('input');
    input.className = 'bh-hub-input';
    input.placeholder = 'e.g. Disk cleanup report script';
    const sel = document.createElement('select');
    sel.className = 'bh-hub-select';
    ['python', 'bash', 'typescript'].forEach((lang) => {
      const opt = document.createElement('option');
      opt.value = lang;
      opt.textContent = lang;
      sel.appendChild(opt);
    });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bh-btn is-primary';
    btn.textContent = 'Forge';
    const list = document.createElement('div');
    list.className = 'bh-hub-list';
    const refresh = async () => {
      const skills = await fetchForgedSkills();
      list.innerHTML = '';
      if (!skills.length) {
        const empty = document.createElement('div');
        empty.className = 'bh-hub-sub';
        empty.textContent = 'No forged skills yet.';
        list.appendChild(empty);
        return;
      }
      for (const sk of skills.slice(0, 4)) {
        const item = document.createElement('div');
        item.className = 'bh-hub-item';
        const label = document.createElement('span');
        label.textContent = `${sk.name} v${sk.version} (${sk.language}) · ${sk.status}`;
        item.appendChild(label);
        if (sk.status === 'staged' && sk.safetyPassed) {
          const p = document.createElement('button');
          p.type = 'button';
          p.className = 'bh-btn';
          p.textContent = 'Promote';
          p.addEventListener('click', async () => {
            await promoteForgedSkill(sk.id);
            cb.onToast(`Promoted ${sk.name}`);
            await refresh();
          });
          item.appendChild(p);
        }
        list.appendChild(item);
      }
    };
    btn.addEventListener('click', async () => {
      const goal = input.value.trim();
      if (!goal) return;
      btn.disabled = true;
      btn.textContent = '...';
      const res = await forgeSkill(goal, sel.value as 'python' | 'bash' | 'typescript');
      btn.disabled = false;
      btn.textContent = 'Forge';
      if (res.ok && res.skill) {
        input.value = '';
        cb.onSpeakReply(`Skill ${res.skill.name} generated (${res.skill.status}).`, res.skill.code);
        await refresh();
      }
    });
    row.append(input, sel, btn);
    c.append(row, list);
    void refresh();
  }

  // 4. Self-Healing & Error Recovery
  {
    const c = makeCard('🛠️', 'Self-Healing Engine', 'Live Diagnostics & Recovery');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const input = document.createElement('input');
    input.className = 'bh-hub-input';
    input.placeholder = 'Optional traceback/error to diagnose';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bh-btn is-primary';
    btn.textContent = 'Run Heal';
    const out = makeOut();
    btn.addEventListener('click', async () => {
      out.textContent = 'Running self-heal scan...';
      const res = await runSelfHeal(input.value.trim());
      if (res.ok && res.record) {
        out.textContent = `[${res.record.status.toUpperCase()}]\n${res.record.diagnosis}\n\nNext: ${res.record.fixPlan}`;
      } else {
        out.textContent = res.error || 'Self-heal check failed.';
      }
    });
    row.append(input, btn);
    c.append(row, out);
  }

  // 5. PC Control, Browser Automation & All-Project Orchestration
  {
    const c = makeCard('🖥️', 'PC / Browser & All Projects', 'Virtual MCP Batch Control');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const input = document.createElement('input');
    input.className = 'bh-hub-input';
    input.placeholder = 'e.g. Check health across all projects';
    const batchBtn = document.createElement('button');
    batchBtn.type = 'button';
    batchBtn.className = 'bh-btn is-primary';
    batchBtn.textContent = 'Run All';
    const autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'bh-btn';
    autoBtn.textContent = 'Plan PC/Browser';
    const out = makeOut();
    batchBtn.addEventListener('click', async () => {
      const val = input.value.trim() || 'Status check and lint verification';
      const res = await dispatchAllProjects(val);
      if (res.ok && res.results) {
        out.textContent = res.results
          .map((r) => `${r.projectId} (:${r.mcpPort}) → ${r.ok ? 'STAGED' : 'BLOCKED'} [${r.tool}]`)
          .join('\n');
        cb.onToast(`Dispatched to ${res.dispatched} isolated project namespaces`);
      }
    });
    autoBtn.addEventListener('click', async () => {
      const val = input.value.trim();
      if (!val) return;
      out.textContent = 'Planning Playwright MCP automation...';
      const res = await generateAutomationPlan(val);
      out.textContent = res.plan || res.error || 'No plan returned.';
    });
    row.append(input, batchBtn, autoBtn);
    c.append(row, out);
  }

  // 6. Screen Intelligence & File Handling
  {
    const c = makeCard('👁️', 'Screen & File Intelligence', 'Gemini Multimodal Vision');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const scrBtn = document.createElement('button');
    scrBtn.type = 'button';
    scrBtn.className = 'bh-btn is-primary';
    scrBtn.textContent = 'Capture Screen';
    scrBtn.addEventListener('click', () => cb.onScreenCapture());
    const fileBtn = document.createElement('button');
    fileBtn.type = 'button';
    fileBtn.className = 'bh-btn';
    fileBtn.textContent = 'Upload File';
    fileBtn.addEventListener('click', () => cb.onFilePick());
    const hint = document.createElement('div');
    hint.className = 'bh-hub-sub';
    hint.textContent = 'Supports screenshots, PNG/JPG/WebP images, code, logs, Markdown, CSV & JSON.';
    row.append(scrBtn, fileBtn);
    c.append(row, hint);
  }

  // 7. Persistent Memory & Task Planning
  {
    const c = makeCard('🧠', 'Memory & Task Planner', 'Injected Into Every Zara Reply');
    const mRow = document.createElement('div');
    mRow.className = 'bh-hub-row';
    const mIn = document.createElement('input');
    mIn.className = 'bh-hub-input';
    mIn.placeholder = 'Remember something or add a task...';
    const memBtn = document.createElement('button');
    memBtn.type = 'button';
    memBtn.className = 'bh-btn';
    memBtn.textContent = '+ Memory';
    const taskBtn = document.createElement('button');
    taskBtn.type = 'button';
    taskBtn.className = 'bh-btn is-primary';
    taskBtn.textContent = '+ Task';
    const list = document.createElement('div');
    list.className = 'bh-hub-list';
    const refresh = async () => {
      const [mems, tasks] = await Promise.all([fetchMemories(), fetchTasks()]);
      list.innerHTML = '';
      for (const t of tasks.slice(0, 5)) {
        const item = document.createElement('div');
        item.className = 'bh-hub-item';
        const chk = document.createElement('button');
        chk.type = 'button';
        chk.className = 'bh-btn';
        chk.textContent = t.status === 'done' ? '✓' : '○';
        chk.addEventListener('click', async () => {
          await updateTaskStatus(t.id, t.status === 'done' ? 'todo' : 'done');
          await refresh();
        });
        const span = document.createElement('span');
        span.textContent = `[TASK] ${t.title}`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'bh-btn';
        del.textContent = '×';
        del.addEventListener('click', async () => {
          await deleteTask(t.id);
          await refresh();
        });
        item.append(chk, span, del);
        list.appendChild(item);
      }
      for (const m of mems.slice(0, 4)) {
        const item = document.createElement('div');
        item.className = 'bh-hub-item';
        const span = document.createElement('span');
        span.textContent = `[MEM] ${m.value}`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'bh-btn';
        del.textContent = '×';
        del.addEventListener('click', async () => {
          await deleteMemory(m.id);
          await refresh();
        });
        item.append(span, del);
        list.appendChild(item);
      }
    };
    memBtn.addEventListener('click', async () => {
      const val = mIn.value.trim();
      if (!val) return;
      await saveMemory(val, 'note');
      mIn.value = '';
      cb.onToast('Saved to persistent memory');
      await refresh();
    });
    taskBtn.addEventListener('click', async () => {
      const val = mIn.value.trim();
      if (!val) return;
      await addTask(val, 'normal');
      mIn.value = '';
      cb.onToast('Added to task planner');
      await refresh();
    });
    mRow.append(mIn, memBtn, taskBtn);
    c.append(mRow, list);
    void refresh();
  }

  // 8. Arduino & Sensor Workflows
  {
    const c = makeCard('🔌', 'Arduino & Sensor Workflows', 'Pinouts + Safe .ino Generator');
    const row = document.createElement('div');
    row.className = 'bh-hub-row';
    const boardSel = document.createElement('select');
    boardSel.className = 'bh-hub-select';
    ['esp32', 'arduino-uno'].forEach((b) => {
      const o = document.createElement('option');
      o.value = b;
      o.textContent = b.toUpperCase();
      boardSel.appendChild(o);
    });
    const sensorSel = document.createElement('select');
    sensorSel.className = 'bh-hub-select';
    ['dht11', 'hc-sr04', 'oled-ssd1306', 'relay', 'servo', 'pir-sensor'].forEach((s) => {
      const o = document.createElement('option');
      o.value = s;
      o.textContent = s;
      sensorSel.appendChild(o);
    });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bh-btn is-primary';
    btn.textContent = 'Build Sketch';
    const out = makeOut();
    btn.addEventListener('click', async () => {
      out.textContent = 'Generating wiring & firmware...';
      const res = await buildHardwareWorkflow(boardSel.value, sensorSel.value, `${boardSel.value} + ${sensorSel.value}`);
      out.textContent = res.firmware || res.error || 'Generation failed.';
    });
    row.append(boardSel, sensorSel, btn);
    c.append(row, out);
  }

  // 9. Multiple AI Models & Integrations
  {
    const c = makeCard('🤖', 'Multi-Model Router', 'Cloud + Local Ubuntu Backends');
    const list = document.createElement('div');
    list.className = 'bh-hub-list';
    void fetchModels().then(({ activeModel, models }) => {
      list.innerHTML = '';
      for (const m of models) {
        const item = document.createElement('div');
        item.className = 'bh-hub-item';
        const span = document.createElement('span');
        span.textContent = `${m.id} (${m.provider}) · ${m.status}`;
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = `bh-btn${activeModel === m.id ? ' is-primary' : ''}`;
        useBtn.textContent = activeModel === m.id ? 'Active' : 'Prefer';
        useBtn.addEventListener('click', async () => {
          await selectActiveModel(m.id);
          cb.onToast(`Model preference saved: ${m.id}`);
          useBtn.textContent = 'Active';
        });
        item.append(span, useBtn);
        list.appendChild(item);
      }
    });
    c.appendChild(list);
  }
}
