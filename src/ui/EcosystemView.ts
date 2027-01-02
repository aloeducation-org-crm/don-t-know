/**
 * ALO AI — Autonomous Resource & Intelligence Ecosystem Admin Dashboard.
 * Covers all internal admin sections (A–U) backed strictly by live `/api/ecosystem/*` endpoints.
 * Security: uses safe DOM APIs (textContent only, never untrusted innerHTML) and never renders
 * decrypted credentials or upstream secrets. Token stays in memory via getBrahmaToken().
 */
import { getBrahmaToken } from '../services/BrahmaClient.ts';

export interface EcosystemViewCallbacks {
  onToast: (msg: string) => void;
}

const ROUTING_STRATEGIES = [
  'priority', 'weighted', 'round-robin', 'least-used', 'lowest-cost', 'quality',
  'latency', 'health', 'task-specific', 'free-first', 'local-first', 'user-configured',
] as const;

async function ecoFetch<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getBrahmaToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers['x-brahma-token'] = token;
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api/ecosystem${path}`, { ...init, headers });
  const data = (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  }
  return data;
}

export function renderEcosystemView(container: HTMLElement, cb: EcosystemViewCallbacks): void {
  const banner = document.createElement('div');
  banner.className = 'bh-architecture-box';
  const strong = document.createElement('strong');
  strong.textContent = 'ALO AI — Autonomous Resource & Intelligence Ecosystem (Sections A–U)';
  const br = document.createElement('br');
  const desc = document.createTextNode(
    'Canonical API: https://api.alolabs.net/v1 · Single ALO API key · 26 resource sectors · 12 discovery agents · '
    + 'AES-256-GCM vault (metadata only) · atomic non-overspend quota ledger · smart provider rotation · '
    + '2,000 AI employees virtual office · Upwind-inspired 14-domain security command center. '
    + 'Unknown quotas remain explicitly UNKNOWN; unconfigured providers report awaiting-credentials.',
  );
  banner.append(strong, br, desc);
  container.appendChild(banner);

  const grid = document.createElement('div');
  grid.className = 'bh-hub-grid';
  container.appendChild(grid);

  const makeCard = (icon: string, title: string, sub: string) => {
    const card = document.createElement('div');
    card.className = 'bh-hub-card';
    const head = document.createElement('div');
    head.className = 'bh-hub-head';
    const t = document.createElement('strong');
    t.textContent = `${icon} ${title}`;
    const s = document.createElement('span');
    s.className = 'bh-hub-sub';
    s.textContent = sub;
    head.append(t, s);
    card.appendChild(head);
    grid.appendChild(card);
    return card;
  };
  const out = () => { const p = document.createElement('pre'); p.className = 'bh-hub-out'; p.textContent = '…'; return p; };
  const row = () => { const d = document.createElement('div'); d.className = 'bh-hub-row'; return d; };
  const btn = (label: string, primary = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `bh-btn${primary ? ' is-primary' : ''}`;
    b.textContent = label;
    return b;
  };
  const input = (ph: string, type = 'text') => {
    const i = document.createElement('input');
    i.type = type;
    i.className = 'bh-hub-input';
    i.placeholder = ph;
    return i;
  };
  const select = (opts: readonly string[]) => {
    const s = document.createElement('select');
    s.className = 'bh-hub-select';
    for (const v of opts) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      s.appendChild(o);
    }
    return s;
  };
  const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

  // A + T + U: Ecosystem Overview, Feature Flags, Scheduled Jobs
  {
    const c = makeCard('🌐', 'A · Ecosystem Overview & Scheduled Jobs', 'Live stats across 26 sectors, vault, quotas, rotation, 2,000 employees, flags & jobs');
    const o = out();
    const refreshBtn = btn('Refresh Overview', true);
    const load = async () => {
      try {
        const d = await ecoFetch<{
          canonicalApiUrl: string;
          flags: Record<string, boolean>;
          stats: {
            totalCatalogResources: number; sectorsDefined: number; sectorsPopulated: number;
            discoveryAgents: number; registeredAccounts: number; activeAccounts: number;
            disabledAccounts: number; authErrorAccounts: number; vaultSecrets: number;
            activeApiKeys: number; aiEmployees: number; departments: number;
            localVsExternal: { localCalls: number; externalCalls: number; totalCalls: number };
            securitySummary: { live: number; partial: number; warning: number; notDeployed: number };
            quotaTotals: { trackedBuckets: number; totalLimit: number; totalUsed: number; totalRemaining: number; estimatedCostUsd: number; actualCostUsd: number };
          };
          routing: { defaultStrategy: string; freeFirst: boolean; localFirst: boolean };
          attachedFilesNote: string | null;
          scheduledJobs: Array<{ id: string; name: string; schedule: string; status: string; lastRunAt: string | null; detail: string }>;
        }>('/overview');
        const st = d.stats;
        const flagLine = Object.entries(d.flags).map(([k, v]) => `${k}=${v ? 'on' : 'off'}`).join(' · ');
        const jobsLine = d.scheduledJobs.map((j) => `  • ${j.name} [${j.schedule}] · ${j.status}`).join('\n') || '  (none)';
        const localPct = st.localVsExternal.totalCalls > 0
          ? Math.round((st.localVsExternal.localCalls / st.localVsExternal.totalCalls) * 100)
          : 0;
        o.textContent = [
          `Canonical API: ${d.canonicalApiUrl}`,
          `Catalog: ${st.totalCatalogResources} resources · ${st.sectorsPopulated}/${st.sectorsDefined} sectors populated · ${st.discoveryAgents} discovery agents`,
          `Accounts: ${st.registeredAccounts} total (active=${st.activeAccounts}, disabled=${st.disabledAccounts}, auth-error=${st.authErrorAccounts})`,
          `Vault secrets: ${st.vaultSecrets} active (plaintext never exposed) · ALO /v1 keys: ${st.activeApiKeys} active`,
          `Quotas: ${st.quotaTotals.trackedBuckets} buckets · used=${st.quotaTotals.totalUsed} / ${st.quotaTotals.totalLimit} (rem=${st.quotaTotals.totalRemaining})`,
          `Routing: ${d.routing.defaultStrategy} (freeFirst=${String(d.routing.freeFirst)}, localFirst=${String(d.routing.localFirst)})`,
          `Virtual Office: ${st.aiEmployees} AI employees across ${st.departments} departments`,
          `Local vs External: ${localPct}% local (local=${st.localVsExternal.localCalls}, ext=${st.localVsExternal.externalCalls})`,
          `Security 14-Domain Summary: live=${st.securitySummary.live}, partial=${st.securitySummary.partial}, warning=${st.securitySummary.warning}, notDeployed=${st.securitySummary.notDeployed}`,
          `Flags: ${flagLine}`,
          ...(d.attachedFilesNote ? [`Attachments: ${d.attachedFilesNote}`] : []),
          `Scheduled Jobs:\n${jobsLine}`,
        ].join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    refreshBtn.addEventListener('click', () => void load());
    c.append(refreshBtn, o);
    void load();
  }

  // B + C + M: 26-Sector Resource Catalog, Source Ingestion, 12 Discovery Agents
  {
    const c = makeCard('📚', 'B/C/M · Resource Catalog & 12 Discovery Agents', '26 sectors (A–Z) · deduplicated with sourceRefs[] · unknown quotas stay UNKNOWN');
    const qIn = input('Search catalog or sector (e.g. github, ollama, sms)');
    const sectorIn = input('Sector code A–Z (optional)');
    const filterBtn = btn('Load Catalog', true);
    const runDiscBtn = btn('Run 12 Discovery Agents');
    const urlIn = input('Ingest URL (https://...)');
    const nameIn = input('Resource name (optional)');
    const ingestBtn = btn('Ingest Source');
    const licIdIn = input('Catalog entry ID');
    const licIn = input('Verified license (e.g. MIT, Apache-2.0)');
    const licBtn = btn('Verify License');
    const o = out();

    const load = async () => {
      try {
        const params = new URLSearchParams();
        if (qIn.value.trim()) params.set('q', qIn.value.trim());
        if (sectorIn.value.trim()) params.set('sector', sectorIn.value.trim().toUpperCase());
        const d = await ecoFetch<{
          total: number;
          sectorsPopulated: number;
          entries: Array<{ id: string; providerName: string; serviceName: string; sectorCode: string; status: string; license: string; quotas: { daily: number | 'UNKNOWN'; monthly: number | 'UNKNOWN'; rateLimit: string }; sourceRefs: string[]; officialWebsite: string }>;
          discoveryAgents: Array<{ id: string; name: string; sectors: string[]; discoveredCount: number; verifiedCount: number; status: string }>;
        }>(`/catalog?${params.toString()}`);
        const top = d.entries.slice(0, 14).map((e) =>
          `[${e.sectorCode}|${e.status}] ${e.providerName} — ${e.serviceName} (${e.id})\n  lic=${e.license} · quota(d/m)=${String(e.quotas.daily)}/${String(e.quotas.monthly)} · refs=${e.sourceRefs.length} · ${e.officialWebsite}`,
        );
        const agents = d.discoveryAgents.map((a) => `• ${a.name} [${a.sectors.join(',')}] found=${a.discoveredCount} verified=${a.verifiedCount} (${a.status})`).join('\n');
        o.textContent = `Showing ${Math.min(14, d.entries.length)} of ${d.total} resources (${d.sectorsPopulated}/26 sectors populated)\n\n${top.join('\n') || '(no matches)'}\n\nDISCOVERY AGENTS (${d.discoveryAgents.length}):\n${agents}`;
      } catch (e) { o.textContent = err(e); }
    };
    filterBtn.addEventListener('click', () => void load());
    runDiscBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ updated: Array<{ name: string; discoveredCount: number }> }>('/discovery/run', { method: 'POST', body: '{}' });
        cb.onToast(`Discovery pass complete (${r.updated.length} agents)`);
        o.textContent = r.updated.map((a) => `✓ ${a.name}: ${a.discoveredCount} catalog records`).join('\n');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    ingestBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ deduped?: boolean; entry?: { id: string; serviceName: string; sectorCode: string } }>('/catalog/ingest', {
          method: 'POST',
          body: JSON.stringify({ url: urlIn.value.trim(), serviceName: nameIn.value.trim() || undefined, sectorCode: sectorIn.value.trim().toUpperCase() || undefined }),
        });
        cb.onToast(r.deduped ? 'Merged into existing catalog entry' : `Ingested ${r.entry?.serviceName || 'source'}`);
        urlIn.value = ''; nameIn.value = '';
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    licBtn.addEventListener('click', async () => {
      try {
        await ecoFetch(`/catalog/${encodeURIComponent(licIdIn.value.trim())}/verify-license`, {
          method: 'POST',
          body: JSON.stringify({ license: licIn.value.trim() }),
        });
        cb.onToast('License verification updated');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(qIn, sectorIn, filterBtn, runDiscBtn);
    const r2 = row(); r2.append(urlIn, nameIn, ingestBtn);
    const r3 = row(); r3.append(licIdIn, licIn, licBtn);
    c.append(r1, r2, r3, o);
    void load();
  }

  // D: AES-256-GCM Encrypted Credential Vault (metadata only)
  {
    const c = makeCard('🔐', 'D · Encrypted Credential Vault (AES-256-GCM)', 'Secrets encrypted server-side · never returned in plaintext or ciphertext to clients');
    const provIn = input('Provider id (e.g. groq, resend, twilio)');
    const labelIn = input('Credential label');
    const secretIn = input('Secret value (write-only)', 'password');
    const saveBtn = btn('Store Encrypted', true);
    const revokeIdIn = input('Vault entry ID to revoke');
    const revokeBtn = btn('Revoke');
    const refreshBtn = btn('Refresh Metadata');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{
          keyStatus: { configured: boolean; mode: string };
          entries: Array<{ id: string; providerId: string; label: string; last4: string; fingerprint: string; status: string; algorithm: string }>;
        }>('/vault');
        const list = d.entries.length
          ? d.entries.map((v) => `[${v.status}] ${v.id} · ${v.providerId} / ${v.label} · ****${v.last4} (${v.algorithm})`).join('\n')
          : 'No encrypted vault entries stored yet.';
        o.textContent = `Key mode: ${d.keyStatus.mode} (configured=${String(d.keyStatus.configured)})\nSet ALO_VAULT_KEY in Ubuntu .env for persistent production encryption.\n\n${list}`;
      } catch (e) { o.textContent = err(e); }
    };
    saveBtn.addEventListener('click', async () => {
      try {
        await ecoFetch('/vault', {
          method: 'POST',
          body: JSON.stringify({ providerId: provIn.value.trim(), label: labelIn.value.trim(), secret: secretIn.value }),
        });
        secretIn.value = '';
        cb.onToast('Credential encrypted & stored (write-only)');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    revokeBtn.addEventListener('click', async () => {
      try {
        await ecoFetch(`/vault/${encodeURIComponent(revokeIdIn.value.trim())}`, { method: 'DELETE' });
        cb.onToast('Vault credential revoked & wiped');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    refreshBtn.addEventListener('click', () => void load());
    const r1 = row(); r1.append(provIn, labelIn, secretIn, saveBtn);
    const r2 = row(); r2.append(revokeIdIn, revokeBtn, refreshBtn);
    c.append(r1, r2, o);
    void load();
  }

  // E + F + R: Provider Accounts & Atomic Non-Overspend Quota Ledger
  {
    const c = makeCard('📊', 'E/F/R · Provider Accounts & Quota Ledger', 'Atomic reservations prevent overspend · daily/weekly/monthly/rolling resets');
    const accLabelIn = input('Account label');
    const provIn = input('Provider id (e.g. ollama, groq)');
    const addAccBtn = btn('Register Account');
    const bAccIn = input('Account ID for bucket');
    const bLimIn = input('Limit (number)');
    const bWinSel = select(['daily', 'weekly', 'monthly', 'rolling-window', 'per-minute', 'per-hour', 'lifetime', 'credit']);
    const addBucketBtn = btn('Add Bucket', true);
    const refreshBtn = btn('Refresh Quotas');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{
          accounts: Array<{ id: string; providerId: string; accountLabel: string; status: string; isLocal: boolean; capabilities: string[]; lastError?: string }>;
          buckets: Array<{ id: string; providerAccountId: string; resourceType: string; windowType: string; limit: number; used: number; reserved: number; remaining: number; resetAt: string | null }>;
          totals: { trackedBuckets: number; totalLimit: number; totalUsed: number; totalRemaining: number; estimatedCostUsd: number; actualCostUsd: number };
        }>('/quotas');
        const accLines = d.accounts.map((a) => `• ${a.accountLabel} (${a.id}) [${a.status}${a.isLocal ? ' · local' : ''}] caps=${a.capabilities.join(',')}${a.lastError ? ` · err=${a.lastError}` : ''}`);
        const bLines = d.buckets.map((b) => `• ${b.id} (${b.providerAccountId}) ${b.resourceType}/${b.windowType}: used=${b.used} reserved=${b.reserved} rem=${b.remaining} limit=${b.limit}${b.resetAt ? ` reset=${b.resetAt.slice(0, 16)}` : ''}`);
        o.textContent = `Totals: tracked=${d.totals.trackedBuckets} · used=${d.totals.totalUsed}/${d.totals.totalLimit} · rem=${d.totals.totalRemaining} · est=$${d.totals.estimatedCostUsd}\n\nACCOUNTS (${d.accounts.length}):\n${accLines.join('\n') || '(none)'}\n\nBUCKETS (${d.buckets.length}):\n${bLines.join('\n') || '(none)'}`;
      } catch (e) { o.textContent = err(e); }
    };
    addAccBtn.addEventListener('click', async () => {
      try {
        await ecoFetch('/accounts', { method: 'POST', body: JSON.stringify({ accountLabel: accLabelIn.value.trim(), providerId: provIn.value.trim() || 'custom' }) });
        cb.onToast('Provider account registered');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    addBucketBtn.addEventListener('click', async () => {
      try {
        await ecoFetch('/quotas/buckets', {
          method: 'POST',
          body: JSON.stringify({ providerAccountId: bAccIn.value.trim(), resourceType: 'tokens', windowType: bWinSel.value, limit: Number(bLimIn.value) }),
        });
        cb.onToast('Quota bucket created');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    refreshBtn.addEventListener('click', () => void load());
    const r1 = row(); r1.append(accLabelIn, provIn, addAccBtn);
    const r2 = row(); r2.append(bAccIn, bLimIn, bWinSel, addBucketBtn, refreshBtn);
    c.append(r1, r2, o);
    void load();
  }

  // G + S: Smart Provider Rotation Engine (12 modes)
  {
    const c = makeCard('🔀', 'G/S · Smart Provider Rotation Engine', '12 routing modes · circuit breakers · 401≠quota · 429 Retry-After cooldown');
    const stratSel = select(ROUTING_STRATEGIES);
    const setStratBtn = btn('Apply Strategy', true);
    const simCapSel = select(['chat', 'coding', 'responses', 'sms', 'email', 'embeddings']);
    const simBtn = btn('Simulate Route');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{
          routingConfig: { defaultStrategy: string; freeFirst: boolean; localFirst: boolean };
          circuits: Record<string, { state: string; consecutiveFailures: number; nextAttemptAt: string | null; lastReason: string }>;
          accounts: Array<{ id: string; label: string; status: string; isLocal: boolean; isFree: boolean }>;
        }>('/rotation');
        stratSel.value = d.routingConfig.defaultStrategy;
        const cbLines = Object.entries(d.circuits).map(([id, x]) => `• ${id}: ${x.state} (fails=${x.consecutiveFailures}${x.nextAttemptAt ? `, next=${x.nextAttemptAt.slice(11, 19)}` : ''})`);
        o.textContent = `Strategy: ${d.routingConfig.defaultStrategy} (freeFirst=${String(d.routingConfig.freeFirst)}, localFirst=${String(d.routingConfig.localFirst)})\nAccounts tracked: ${d.accounts.length}\n\nCIRCUITS:\n${cbLines.join('\n') || '(all circuits healthy / closed)'}`;
      } catch (e) { o.textContent = err(e); }
    };
    setStratBtn.addEventListener('click', async () => {
      try {
        await ecoFetch('/rotation/config', { method: 'POST', body: JSON.stringify({ defaultStrategy: stratSel.value }) });
        cb.onToast(`Routing strategy → ${stratSel.value}`);
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    simBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{
          eligible: Array<{ id: string; accountLabel: string; providerId: string }>;
          skipped: Array<{ accountId: string; reason: string }>;
        }>('/rotation/simulate', {
          method: 'POST',
          body: JSON.stringify({ capability: simCapSel.value, strategy: stratSel.value }),
        });
        o.textContent = `Simulation (${simCapSel.value} / ${stratSel.value}):\nELIGIBLE (${r.eligible.length}):\n`
          + (r.eligible.map((a) => `  ✓ ${a.accountLabel} (${a.id})`).join('\n') || '  (none)')
          + `\nSKIPPED (${r.skipped.length}):\n`
          + (r.skipped.map((s) => `  ⊘ ${s.accountId}: ${s.reason}`).join('\n') || '  (none)');
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(stratSel, setStratBtn, simCapSel, simBtn);
    c.append(r1, o);
    void load();
  }

  // Unified ALO /v1 API Keys
  {
    const c = makeCard('🔑', 'Unified ALO /v1 API Keys', 'Scoped SHA-256 keys (shown ONCE on mint) · zero upstream leakage to external apps');
    const lblIn = input('Client app label (e.g. ALO CRM Prod)');
    const capsIn = input('Capabilities csv (chat,responses,models,coding)');
    const mintBtn = btn('Mint Key', true);
    const revIn = input('Key ID to revoke');
    const revBtn = btn('Revoke Key');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{ keys: Array<{ id: string; label: string; prefix: string; status: string; allowedCapabilities: string[]; unitsUsed: number }> }>('/api-keys');
        o.textContent = d.keys.length
          ? d.keys.map((k) => `[${k.status}] ${k.id} · ${k.label} · ${k.prefix}… · used=${k.unitsUsed} · caps=${k.allowedCapabilities.join(',')}`).join('\n')
          : 'No ALO /v1 API keys minted yet.';
      } catch (e) { o.textContent = err(e); }
    };
    mintBtn.addEventListener('click', async () => {
      try {
        const allowedCapabilities = capsIn.value.split(',').map((s) => s.trim()).filter(Boolean);
        const r = await ecoFetch<{ key: string; record: { id: string } }>('/api-keys', {
          method: 'POST',
          body: JSON.stringify({ label: lblIn.value.trim() || 'ALO App', allowedCapabilities: allowedCapabilities.length ? allowedCapabilities : undefined }),
        });
        cb.onToast(`Minted key ${r.record.id} (shown once)`);
        o.textContent = `COPY ONCE (not stored in plaintext):\n${r.key}\n\nID: ${r.record.id}`;
      } catch (e) { o.textContent = err(e); }
    });
    revBtn.addEventListener('click', async () => {
      try {
        await ecoFetch(`/api-keys/${encodeURIComponent(revIn.value.trim())}`, { method: 'DELETE' });
        cb.onToast('API key revoked');
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(lblIn, capsIn, mintBtn);
    const r2 = row(); r2.append(revIn, revBtn);
    c.append(r1, r2, o);
    void load();
  }

  // J + K: SMS & Email Resource Departments
  {
    const c = makeCard('📨', 'J/K · SMS & Email Resource Departments', 'GSM-7 / Bangla UCS-2 segment math · opt-out & suppression · SPF/DKIM/DMARC status');
    const smsTo = input('+8801XXXXXXXXX');
    const smsBody = input('SMS text (try Bangla for UCS-2 segments!)');
    const smsBtn = btn('Queue Test SMS', true);
    const emTo = input('recipient@example.com');
    const emSubj = input('Subject');
    const emBtn = btn('Queue Test Email');
    const optOutIn = input('Phone or email to suppress/opt-out');
    const optSmsBtn = btn('Opt-out SMS');
    const supEmBtn = btn('Suppress Email');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{
          sms: { providers: Array<{ name: string; status: string }>; optOutCount: number; recentMessages: unknown[] };
          email: { providers: Array<{ name: string; status: string; spfStatus: string; dkimStatus: string; dmarcStatus: string }>; suppressionCount: number; recentMessages: unknown[] };
        }>('/comms');
        o.textContent = [
          `SMS providers: ${d.sms.providers.map((p) => `${p.name}[${p.status}]`).join(', ') || 'none configured'} · recent=${d.sms.recentMessages.length} · optOuts=${d.sms.optOutCount}`,
          `Email providers: ${d.email.providers.map((p) => `${p.name}[${p.status} SPF:${p.spfStatus} DKIM:${p.dkimStatus} DMARC:${p.dmarcStatus}]`).join(', ') || 'none configured'} · recent=${d.email.recentMessages.length} · suppressed=${d.email.suppressionCount}`,
        ].join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    smsBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ message: { status: string; encoding: string; segments: number; reason: string } }>('/comms/sms/test', {
          method: 'POST',
          body: JSON.stringify({ to: smsTo.value.trim(), body: smsBody.value, consentConfirmed: true }),
        });
        o.textContent = `SMS → ${r.message.status} · encoding=${r.message.encoding} · segments=${r.message.segments}\n${r.message.reason}`;
      } catch (e) { o.textContent = err(e); }
    });
    emBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ message: { status: string; reason: string } }>('/comms/email/test', {
          method: 'POST',
          body: JSON.stringify({ to: emTo.value.trim(), subject: emSubj.value.trim() || 'ALO test', body: 'ALO Email test.' }),
        });
        o.textContent = `Email → ${r.message.status}\n${r.message.reason}`;
      } catch (e) { o.textContent = err(e); }
    });
    optSmsBtn.addEventListener('click', async () => { try { await ecoFetch('/comms/sms/opt-out', { method: 'POST', body: JSON.stringify({ phone: optOutIn.value.trim() }) }); cb.onToast('SMS opt-out added'); void load(); } catch (e) { o.textContent = err(e); } });
    supEmBtn.addEventListener('click', async () => { try { await ecoFetch('/comms/email/suppress', { method: 'POST', body: JSON.stringify({ email: optOutIn.value.trim() }) }); cb.onToast('Email suppression added'); void load(); } catch (e) { o.textContent = err(e); } });
    const r1 = row(); r1.append(smsTo, smsBody, smsBtn);
    const r2 = row(); r2.append(emTo, emSubj, emBtn);
    const r3 = row(); r3.append(optOutIn, optSmsBtn, supEmBtn);
    c.append(r1, r2, r3, o);
    void load();
  }

  // N + O: 2,000 AI Employees Virtual Office
  {
    const c = makeCard('🏢', 'N/O · 2,000 AI Employees Virtual Office', '16 departments (EMP-0001..EMP-2000) · concurrency-capped scheduler · approval gating');
    const deptIn = input('Department id (e.g. coding-engineering, soc)');
    const taskIn = input('Assign task title');
    const assignBtn = btn('Assign Task', true);
    const tickBtn = btn('Run Scheduler Tick');
    const empBtn = btn('List Employees (p1)');
    const o = out();

    const load = async () => {
      try {
        const d = await ecoFetch<{
          totalEmployees: number; departmentCount: number;
          settings: { maxConcurrent: number; dailyTaskBudget: number };
          taskCounts: { queued: number; running: number; waitingApproval: number; completed: number };
          departments: Array<{ id: string; name: string; headcount: number }>;
        }>('/office');
        o.textContent = `Total: ${d.totalEmployees} employees across ${d.departmentCount} departments (maxConcurrent=${d.settings.maxConcurrent})\n`
          + `Queue: queued=${d.taskCounts.queued} · running=${d.taskCounts.running} · waitingApproval=${d.taskCounts.waitingApproval} · completed=${d.taskCounts.completed}\n\n`
          + d.departments.map((dp) => `• ${dp.id} (${dp.headcount} emp) — ${dp.name}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    assignBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ task: { id: string; status: string; employeeId: string } }>('/office/tasks', {
          method: 'POST',
          body: JSON.stringify({ departmentId: deptIn.value.trim() || 'exec-office', title: taskIn.value.trim() || 'Daily ops summary' }),
        });
        cb.onToast(`Assigned ${r.task.id} to ${r.task.employeeId} (${r.task.status})`);
        taskIn.value = '';
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    tickBtn.addEventListener('click', async () => {
      try {
        const r = await ecoFetch<{ dispatched: number; runningCount: number; maxConcurrent: number; queuedRemaining: number }>('/office/scheduler/tick', { method: 'POST', body: '{}' });
        cb.onToast(`Scheduler: dispatched=${r.dispatched}, running=${r.runningCount}/${r.maxConcurrent}`);
        void load();
      } catch (e) { o.textContent = err(e); }
    });
    empBtn.addEventListener('click', async () => {
      try {
        const params = new URLSearchParams({ page: '1', pageSize: '12' });
        if (deptIn.value.trim()) params.set('departmentId', deptIn.value.trim());
        const r = await ecoFetch<{
          totalEmployees: number; totalMatching?: number;
          employees: Array<{ id: string; role: string; departmentId: string; status: string; tasksCompleted: number }>;
        }>(`/office/employees?${params.toString()}`);
        o.textContent = `Employees (${r.totalMatching ?? r.totalEmployees} matching, showing first 12):\n` + r.employees.map((e) => `• ${e.id} [${e.departmentId}] ${e.role} · ${e.status} · done=${e.tasksCompleted}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    });
    const r1 = row(); r1.append(deptIn, taskIn, assignBtn);
    const r2 = row(); r2.append(tickBtn, empBtn);
    c.append(r1, r2, o);
    void load();
  }

  // P: Continuous Learning & Model Independence Roadmap (Phases A–F)
  {
    const c = makeCard('📈', 'P · Continuous Learning & Model Independence', 'Phases A–F · honest RAG/knowledge/skills vs fine-tuning · local inference slots');
    const o = out();
    const refreshBtn = btn('Refresh Roadmap', true);
    const load = async () => {
      try {
        const d = await ecoFetch<{
          trainingDistinction: { knowledgeRecords: number; ragChunks: number; memories: number; fineTunedModels: number; note: string };
          localVsExternal: { localCalls: number; externalCalls: number; totalCalls: number };
          inferenceEngines: Array<{ id: string; url: string; status: string }>;
          roadmap: Array<{ phase: string; name: string; status: string; detail: string }>;
        }>('/learning');
        o.textContent = `${d.trainingDistinction.note}\nRAG chunks=${d.trainingDistinction.ragChunks} · knowledge=${d.trainingDistinction.knowledgeRecords} · memories=${d.trainingDistinction.memories} · fineTuned=${d.trainingDistinction.fineTunedModels}\n`
          + `Local vs External calls: local=${d.localVsExternal.localCalls}, external=${d.localVsExternal.externalCalls}, total=${d.localVsExternal.totalCalls}\n\n`
          + `LOCAL INFERENCE SLOTS:\n${d.inferenceEngines.map((e) => `• ${e.id} (${e.url}): ${e.status}`).join('\n')}\n\n`
          + `ROADMAP (A–F):\n${d.roadmap.map((p) => `Phase ${p.phase} [${p.status}] ${p.name}\n  ${p.detail}`).join('\n')}`;
      } catch (e) { o.textContent = err(e); }
    };
    refreshBtn.addEventListener('click', () => void load());
    c.append(refreshBtn, o);
    void load();
  }

  // Q: Upwind-Inspired 14-Domain Security Command Center
  {
    const c = makeCard('🛡️', 'Q · Security Command Center (14 Domains)', 'Upwind-inspired runtime posture · secret hygiene · legacy /api/credentials audit');
    const o = out();
    const refreshBtn = btn('Refresh Posture', true);
    const load = async () => {
      try {
        const d = await ecoFetch<{
          summary: { live: number; partial: number; warning: number; notDeployed: number };
          credentialsRouteAudit: { legacyRoutePresent: boolean; note: string };
          domains: Array<{ id: string; name: string; status: string; evidence: string }>;
        }>('/security');
        o.textContent = `Summary: live=${d.summary.live} · partial=${d.summary.partial} · warning=${d.summary.warning} · notDeployed=${d.summary.notDeployed}\n`
          + `Legacy /api/credentials route present: ${String(d.credentialsRouteAudit.legacyRoutePresent)} — ${d.credentialsRouteAudit.note}\n\n`
          + d.domains.map((dm, idx) => `${idx + 1}. [${dm.status}] ${dm.name}\n   ${dm.evidence}`).join('\n');
      } catch (e) { o.textContent = err(e); }
    };
    refreshBtn.addEventListener('click', () => void load());
    c.append(refreshBtn, o);
    void load();
  }
}
