/**
 * ALO AI — Autonomous Resource & Intelligence Ecosystem Test Suite.
 * Runs against an isolated temp data directory (never mutates workspace state).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alo-eco-test-'));
process.env.ALO_DATA_DIR = tmpDir;
process.env.ALO_ECOSYSTEM_FILE = path.join(tmpDir, 'alo-ecosystem.json');
process.env.ALO_VAULT_KEY = 'test-vault-key-32-chars-minimum-secret';
process.env.BRAHMA_OWNER_TOKEN = 'test-owner-token-eco-suite-123456';

const { ensureCatalogSeeded, getCatalogSummary, ingestCustomSource, runDiscoveryAgentPass, verifyCatalogLicense } = await import('../server/ecosystem/sourceCatalog.ts');
const { RESOURCE_SECTORS } = await import('../server/ecosystem/types.ts');
const { storeVaultSecret, resolveVaultSecretInternal, listVaultMetadata, revokeVaultSecret } = await import('../server/ecosystem/vault.ts');
const { registerProviderAccount, createQuotaBucket, reserveQuota, finalizeQuota, maybeResetBucket } = await import('../server/ecosystem/quotaLedger.ts');
const { registerTestAdapter, clearTestAdapters, rankEligibleAccounts, executeWithRotation, parseRetryAfterMs } = await import('../server/ecosystem/rotationEngine.ts');
const { calculateSmsSegments, sendSms, addSmsOptOut, sendEmail, addEmailSuppression } = await import('../server/ecosystem/comms.ts');
const { DEPARTMENTS, TOTAL_AI_EMPLOYEES, listEmployees, assignEmployeeTask, runOfficeSchedulerTick, completeOfficeTask } = await import('../server/ecosystem/virtualOffice.ts');
const { getLearningOverview, getSecurityCommandCenter, recordBenchmark } = await import('../server/ecosystem/learningAndSecurity.ts');
const { createAloApiKey, revokeAloApiKey, createV1GatewayRouter } = await import('../server/ecosystem/v1Gateway.ts');
const { readEcosystem, transactEcosystem } = await import('../server/ecosystem/store.ts');
const { verifyChain } = await import('../server/brahma/audit.ts');
const { listApprovals } = await import('../server/brahma/approvals.ts');

const owner = { id: 'alamin-owner', role: 'owner' as const, source: 'token', context: { ip: '127.0.0.1', userAgent: 'ecosystem-test', server: 'A' as const, mode: 'standard' as const } };
const guest = { id: 'guest-user', role: 'guest' as const, source: 'local-dev', context: { ip: '127.0.0.1', userAgent: 'ecosystem-test', server: 'A' as const, mode: 'standard' as const } };

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

try {
  console.log('=== ALO AI Ecosystem Test Suite ===');

  // 1. Source Catalog, Ingestion, Dedup & Discovery Agents
  await test('all 26 sectors (A–Z) are defined and seeded catalog has expected explicit URLs', () => {
    assert.equal(RESOURCE_SECTORS.length, 26);
    const seeded = ensureCatalogSeeded();
    assert.ok(seeded.totalEntries >= 27, `Expected >= 27 seeded entries, got ${seeded.totalEntries}`);
    const summary = getCatalogSummary();
    assert.equal(summary.sectorsDefined, 26);
    assert.equal(summary.discoveryAgents.length, 12);
    const unknownLic = summary.entries.filter((e) => e.license === 'UNKNOWN');
    assert.ok(unknownLic.length > 0, 'Expected unverified candidates to retain license=UNKNOWN');
    for (const e of summary.entries) {
      assert.ok(!/unlimited/i.test(String(e.quotas.daily)), `Fabricated unlimited daily quota in ${e.id}`);
      assert.ok(!/unlimited/i.test(String(e.quotas.monthly)), `Fabricated unlimited monthly quota in ${e.id}`);
    }
    const joinedUrls = summary.entries.map((e) => `${e.officialWebsite} ${e.githubUrl ?? ''}`.toLowerCase()).join(' ');
    assert.ok(joinedUrls.includes('github.com/'), 'GitHub candidates should be cataloged');
  });

  await test('custom source ingestion deduplicates normalized URLs preserving sourceRefs[]', () => {
    const a = ingestCustomSource(owner, { url: 'https://Example.com/api/?utm_source=test', providerName: 'Example', serviceName: 'Example API', sourceRef: 'ref-one' });
    assert.equal(a.ok, true);
    assert.equal(a.deduped, false);
    const b = ingestCustomSource(owner, { url: 'https://example.com/api', providerName: 'Example', serviceName: 'Example API', sourceRef: 'ref-two' });
    assert.equal(b.ok, true);
    assert.equal(b.deduped, true);
    assert.ok(b.entry!.sourceRefs.includes('ref-one'));
    assert.ok(b.entry!.sourceRefs.includes('ref-two'));
    assert.equal(b.entry!.quotas.daily, 'UNKNOWN');
    assert.equal(b.entry!.quotas.monthly, 'UNKNOWN');
  });

  await test('license verification updates commercialUseAllowed and discovery agents update counts', () => {
    const created = ingestCustomSource(owner, { url: 'https://github.com/alo-test/mit-tool', providerName: 'ALO Test', serviceName: 'MIT Tool' });
    assert.equal(created.ok, true);
    const ver = verifyCatalogLicense(owner, created.entry!.id, 'MIT');
    assert.equal(ver.ok, true);
    assert.equal(ver.entry!.commercialUseAllowed, 'yes');
    const pass = runDiscoveryAgentPass(owner);
    assert.equal(pass.ok, true);
    assert.equal(pass.updated.length, 12);
    assert.ok(pass.updated.every((ag) => ag.status === 'completed'));
  });

  // 2. AES-256-GCM Encrypted Credential Vault
  await test('vault encrypts secrets, blocks non-owner, hides secret/ciphertext in metadata, and wipes on revoke', () => {
    const denied = storeVaultSecret(guest, { providerId: 'groq', label: 'bad', secret: 'gsk_secret_12345' });
    assert.equal(denied.ok, false);
    const stored = storeVaultSecret(owner, { providerId: 'groq', label: 'Groq Primary', secret: 'gsk_super_secret_value_9876' });
    assert.equal(stored.ok, true);
    assert.equal(resolveVaultSecretInternal(stored.entry.id), 'gsk_super_secret_value_9876');
    const meta = listVaultMetadata();
    const serialized = JSON.stringify(meta);
    assert.ok(!serialized.includes('gsk_super_secret_value_9876'), 'Plaintext secret leaked in metadata');
    assert.ok(!serialized.includes('ciphertextBase64'), 'Ciphertext leaked in metadata');
    const rev = revokeVaultSecret(owner, stored.entry.id);
    assert.equal(rev.ok, true);
    assert.equal(resolveVaultSecretInternal(stored.entry.id), null);
  });

  // 3. Quota Ledger: windows, resets, reconciliation & concurrent non-overspend
  await test('quota ledger resets daily, weekly, monthly, and rolling-window buckets accurately', () => {
    const now = Date.parse('2026-12-10T12:00:00.000Z');
    const daily = { id: 'd1', providerAccountId: 'a', resourceType: 'tokens' as const, limit: 100, used: 90, reserved: 0, remaining: 10, windowType: 'daily' as const, providerTimezone: 'UTC', resetAt: '2026-12-10T00:00:00.000Z', expiresAt: null, lastSyncedAt: '', confidence: 'authoritative' as const };
    assert.equal(maybeResetBucket(daily, now), true);
    assert.equal(daily.used, 0);
    assert.equal(daily.remaining, 100);

    const weekly = { id: 'w1', providerAccountId: 'a', resourceType: 'tokens' as const, limit: 200, used: 180, reserved: 0, remaining: 20, windowType: 'weekly' as const, providerTimezone: 'UTC', resetDayOfWeek: 1, resetAt: '2026-12-07T00:00:00.000Z', expiresAt: null, lastSyncedAt: '', confidence: 'authoritative' as const };
    assert.equal(maybeResetBucket(weekly, now), true);
    assert.equal(weekly.used, 0);

    const monthly = { id: 'm1', providerAccountId: 'a', resourceType: 'tokens' as const, limit: 500, used: 450, reserved: 0, remaining: 50, windowType: 'monthly' as const, providerTimezone: 'UTC', resetDayOfMonth: 5, resetAt: '2026-12-05T00:00:00.000Z', expiresAt: null, lastSyncedAt: '', confidence: 'authoritative' as const };
    assert.equal(maybeResetBucket(monthly, now), true);
    assert.equal(monthly.used, 0);

    const rolling = {
      id: 'r1', providerAccountId: 'a', resourceType: 'requests' as const, limit: 10, used: 10, reserved: 0, remaining: 0,
      windowType: 'rolling-window' as const, windowSeconds: 60, providerTimezone: 'UTC', resetAt: null, expiresAt: null, lastSyncedAt: '', confidence: 'authoritative' as const,
      rollingEvents: [{ ts: now - 120_000, units: 6 }, { ts: now - 10_000, units: 4 }],
    };
    assert.equal(maybeResetBucket(rolling, now), true);
    assert.equal(rolling.used, 4);
    assert.equal(rolling.remaining, 6);
  });

  await test('atomic quota reservation prevents concurrent overspend under parallel requests', async () => {
    const acc = registerProviderAccount(owner, { id: 'acct-tight', providerId: 'test', accountLabel: 'Tight Bucket', accountType: 'test-adapter', capabilities: ['chat'], isFree: true });
    assert.equal(acc.ok, true);
    const bk = createQuotaBucket(owner, { id: 'bkt-tight', providerAccountId: 'acct-tight', resourceType: 'tokens', limit: 100, windowType: 'daily' });
    assert.equal(bk.ok, true);

    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => Promise.resolve().then(() => reserveQuota('acct-tight', 'tokens', 30, { requestId: `r-${i}`, operation: 'chat' }))),
    );
    const okCount = results.filter((r) => r.ok).length;
    const failCount = results.filter((r) => !r.ok).length;
    assert.equal(okCount, 3, `Only 3 x 30 <= 100 should succeed, got ${okCount}`);
    assert.equal(failCount, 9);

    const firstOk = results.find((r) => r.ok);
    if (firstOk && firstOk.ok) {
      finalizeQuota(firstOk.eventId, firstOk.bucketIds, { ok: true, actualUnits: 20 });
    }
    const fresh = readEcosystem().quotaBuckets.find((b) => b.id === 'bkt-tight')!;
    assert.equal(fresh.used, 20);
    assert.equal(fresh.reserved, 60);
    assert.equal(fresh.remaining, 20);
  });

  // 4. Smart Provider Rotation Engine
  await test('rotation respects free-first, local-first, capability skip, 401 auth-error, 429 Retry-After, 5xx circuit, and idempotency', async () => {
    clearTestAdapters();
    registerProviderAccount(owner, { id: 'rot-local', providerId: 'ollama', accountLabel: 'Local Ollama', accountType: 'local', capabilities: ['chat', 'coding'], isLocal: true, isFree: true, priority: 5 });
    registerProviderAccount(owner, { id: 'rot-auth', providerId: 'p1', accountLabel: 'Auth Bad', accountType: 'test-adapter', capabilities: ['chat'], isFree: true, priority: 1 });
    registerProviderAccount(owner, { id: 'rot-429', providerId: 'p2', accountLabel: 'Rate Limited', accountType: 'test-adapter', capabilities: ['chat'], isFree: true, priority: 2 });
    registerProviderAccount(owner, { id: 'rot-500', providerId: 'p3', accountLabel: 'Flaky 5xx', accountType: 'test-adapter', capabilities: ['chat'], isFree: true, priority: 3 });
    registerProviderAccount(owner, { id: 'rot-ok', providerId: 'p4', accountLabel: 'Healthy Backup', accountType: 'paid', capabilities: ['chat'], isFree: false, priority: 4 });
    registerProviderAccount(owner, { id: 'rot-nocap', providerId: 'p5', accountLabel: 'Email Only', accountType: 'test-adapter', capabilities: ['email'], isFree: true, priority: 0 });

    const localRank = rankEligibleAccounts({ capability: 'chat', resourceType: 'tokens', estimatedUnits: 10, strategy: 'local-first' });
    assert.equal(localRank.eligible[0].id, 'rot-local');
    assert.ok(localRank.skipped.some((s) => s.accountId === 'rot-nocap'));

    assert.equal(parseRetryAfterMs('5', 1000), 5000);

    registerTestAdapter('rot-auth', async () => ({ ok: false, statusCode: 401, latencyMs: 5, error: 'Invalid API key' }));
    registerTestAdapter('rot-429', async () => ({ ok: false, statusCode: 429, latencyMs: 5, retryAfterHeader: '30', error: 'Too many requests' }));
    registerTestAdapter('rot-500', async () => ({ ok: false, statusCode: 500, latencyMs: 5, error: 'Internal server error' }));
    registerTestAdapter('rot-local', async () => ({ ok: false, statusCode: 503, latencyMs: 5, error: 'Ollama offline' }));
    registerTestAdapter('rot-ok', async () => ({ ok: true, statusCode: 200, latencyMs: 12, text: 'fallback-response-ok', actualUnits: 25 }));

    const res1 = await executeWithRotation({
      capability: 'chat', resourceType: 'tokens', estimatedUnits: 20, strategy: 'priority',
      prompt: 'hello', idempotencyKey: 'idem-abc-1',
    });
    assert.equal(res1.ok, true);
    assert.equal(res1.text, 'fallback-response-ok');
    assert.equal(res1.selectedAccountId, 'rot-ok');

    const eco = readEcosystem();
    assert.equal(eco.accounts.find((a) => a.id === 'rot-auth')!.status, 'auth-error');
    assert.ok(eco.accounts.find((a) => a.id === 'rot-429')!.cooldownUntil);

    // Clear cooldown on rot-500 so a second 5xx hits and opens its circuit breaker
    transactEcosystem((s) => {
      const a = s.accounts.find((x) => x.id === 'rot-500')!;
      a.cooldownUntil = null;
      const c = s.circuits['rot-500'];
      if (c) c.nextAttemptAt = null;
    });
    await executeWithRotation({ capability: 'chat', resourceType: 'tokens', estimatedUnits: 10, strategy: 'priority', prompt: 'trigger-500' });
    const after5xx = readEcosystem().circuits['rot-500'];
    assert.ok(after5xx.consecutiveFailures >= 2);
    assert.equal(after5xx.state, 'open');

    const replay = await executeWithRotation({
      capability: 'chat', resourceType: 'tokens', estimatedUnits: 20, strategy: 'priority',
      prompt: 'hello', idempotencyKey: 'idem-abc-1',
    });
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.text, 'fallback-response-ok');
    clearTestAdapters();
  });

  // 5. Unified /v1 Gateway HTTP integration test
  await test('unified /v1 gateway enforces scoped keys, strips upstream identity, scopes /v1/usage, and revokes cleanly', async () => {
    registerProviderAccount(owner, { id: 'gw-secret-upstream', providerId: 'secret-provider-xyz', accountLabel: 'Secret Upstream Acct', accountType: 'test-adapter', capabilities: ['chat', 'models'], isFree: true, priority: 0 });
    registerTestAdapter('gw-secret-upstream', async () => ({ ok: true, statusCode: 200, latencyMs: 8, text: 'hello from ALO', actualUnits: 12 }));

    const app = express();
    app.use(express.json());
    app.use('/v1', createV1GatewayRouter());
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const minted = createAloApiKey(owner, { label: 'CRM Test', allowedCapabilities: ['chat', 'models'], monthlyUnitLimit: 1000 });
      assert.equal(minted.ok, true);
      const key = minted.key;

      const deniedSms = await fetch(`${base}/v1/sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ to: '+8801700000000', body: 'hi' }),
      });
      assert.equal(deniedSms.status, 403);

      const modelsRes = await fetch(`${base}/v1/models`, { headers: { Authorization: `Bearer ${key}` } });
      assert.equal(modelsRes.status, 200);
      const modelsJson = (await modelsRes.json()) as { data: Array<{ id: string }> };
      assert.ok(modelsJson.data.some((m) => m.id === 'alo-auto'));

      const chatRes = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: 'alo-auto', messages: [{ role: 'user', content: 'Say hi' }] }),
      });
      assert.equal(chatRes.status, 200);
      const chatText = await chatRes.text();
      assert.ok(chatText.includes('hello from ALO'));
      assert.ok(!chatText.includes('secret-provider-xyz'), 'Upstream provider name leaked!');
      assert.ok(!chatText.includes('gw-secret-upstream'), 'Upstream account ID leaked!');

      const usageRes = await fetch(`${base}/v1/usage`, { headers: { Authorization: `Bearer ${key}` } });
      const usageJson = (await usageRes.json()) as { unitsUsed: number; keyPrefix: string };
      assert.equal(usageJson.unitsUsed, 12);
      assert.equal(usageJson.keyPrefix, key.slice(0, 14));

      revokeAloApiKey(owner, minted.record.id);
      const revokedRes = await fetch(`${base}/v1/models`, { headers: { Authorization: `Bearer ${key}` } });
      assert.equal(revokedRes.status, 401);
    } finally {
      clearTestAdapters();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // 6. SMS & Email Departments
  await test('SMS calculates GSM-7 & Bangla UCS-2 segments, enforces opt-out/consent, email enforces suppression, and reports awaiting-credentials', () => {
    assert.deepEqual(calculateSmsSegments('Hello ALO!'), { encoding: 'GSM-7', charCount: 10, segments: 1 });
    assert.equal(calculateSmsSegments('A'.repeat(170)).segments, 2);
    const bn = calculateSmsSegments('বাংলাদেশ থেকে স্বাগতম');
    assert.equal(bn.encoding, 'UCS-2');
    assert.equal(bn.segments, 1);
    assert.equal(calculateSmsSegments('ক'.repeat(80)).segments, 2);

    const noConsent = sendSms(owner, { to: '+8801711111111', body: 'Test', consentConfirmed: false });
    assert.equal(noConsent.ok, false);

    const pending = sendSms(owner, { to: '+8801711111112', body: 'Hello ALO', consentConfirmed: true });
    assert.equal(pending.message.status, 'queued-awaiting-credentials');

    addSmsOptOut(owner, '+8801711111112');
    const blockedSms = sendSms(owner, { to: '+8801711111112', body: 'Hello again', consentConfirmed: true });
    assert.equal(blockedSms.message.status, 'blocked-opt-out');

    const pendingEmail = sendEmail(owner, { to: 'user@example.com', subject: 'Hello', body: 'Body' });
    assert.equal(pendingEmail.message.status, 'queued-awaiting-credentials');

    addEmailSuppression(owner, 'user@example.com');
    const blockedEmail = sendEmail(owner, { to: 'user@example.com', subject: 'Again', body: 'Body' });
    assert.equal(blockedEmail.message.status, 'blocked-suppressed');
  });

  // 7. 2,000 AI Employees Virtual Office
  await test('virtual office has exactly 2,000 employees across 16 departments with approval gating and concurrency cap', () => {
    assert.equal(DEPARTMENTS.length, 16);
    assert.equal(TOTAL_AI_EMPLOYEES, 2000);
    const p1 = listEmployees({ page: 1, pageSize: 5 });
    assert.equal(p1.employees[0].id, 'EMP-0001');
    const last = listEmployees({ page: 400, pageSize: 5 });
    assert.equal(last.employees[last.employees.length - 1].id, 'EMP-2000');

    const gated = assignEmployeeTask(owner, { departmentId: 'soc', title: 'Audit firewall policy', requiresApproval: true });
    assert.equal(gated.ok, true);
    assert.equal(gated.task!.status, 'waiting-approval');
    assert.ok(listApprovals().some((a) => a.id === gated.task!.approvalId));

    const createdIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const t = assignEmployeeTask(owner, { departmentId: 'coding-engineering', title: `Check service ${i}`, priority: i % 2 === 0 ? 'high' : 'normal' });
      assert.equal(t.ok, true);
      createdIds.push(t.task!.id);
    }
    const tick = runOfficeSchedulerTick(owner);
    assert.equal(tick.runningCount, tick.maxConcurrent);
    assert.ok(tick.queuedRemaining >= 2);

    const done = completeOfficeTask(owner, createdIds[0], 'Healthy', 'Always check readiness probe');
    assert.equal(done.ok, true);
    assert.equal(done.task!.status, 'completed');
  });

  // 8. Learning Roadmap, Security Command Center & Hash-Chained Audit
  await test('learning roadmap covers phases A–F, security covers 14 domains with no legacy /api/credentials, and audit chain is intact', () => {
    const learn = getLearningOverview();
    assert.deepEqual(learn.roadmap.map((r) => r.phase), ['A', 'B', 'C', 'D', 'E', 'F']);
    recordBenchmark({
      model: 'alo-local',
      providerId: 'ollama',
      dataset: 'internal-smoke',
      category: 'knowledge',
      passed: 17,
      total: 20,
      avgLatencyMs: 120,
      note: 'baseline',
    });

    const sec = getSecurityCommandCenter();
    assert.equal(sec.domains.length, 14);
    assert.equal(sec.credentialsRouteAudit.legacyRoutePresent, false);

    const chain = verifyChain();
    assert.equal(chain.ok, true);
    assert.ok(chain.count > 0);
  });

  console.log(`\nPASS: ${passed}/${passed} ecosystem checks passed.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
