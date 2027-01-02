/**
 * ALO AI Ecosystem — Owner-Gated Internal Admin API (`/api/ecosystem/*`).
 * Reuses existing `resolveIdentity`, `authMode`, `audit`, and `apiErrorHandler`.
 * Serves all 21 Internal Admin Dashboard sections (A–U).
 */
import { Router, type Request, type Response } from 'express';
import { apiErrorHandler } from '../apiError.ts';
import { authMode, resolveIdentity } from '../brahma/securityGateway.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { addEmailSuppression, addSmsOptOut, getCommsOverview, sendEmail, sendSms } from './comms.ts';
import { getEcosystemFlags } from './featureFlags.ts';
import { getLearningOverview, getSecurityCommandCenter, recordBenchmark } from './learningAndSecurity.ts';
import { createQuotaBucket, getQuotaOverview, registerProviderAccount } from './quotaLedger.ts';
import { getRotationStatus, rankEligibleAccounts } from './rotationEngine.ts';
import { ensureCatalogSeeded, getCatalogSummary, ingestCustomSource, runDiscoveryAgentPass, verifyCatalogLicense } from './sourceCatalog.ts';
import { readEcosystem, transactEcosystem } from './store.ts';
import { ALO_CANONICAL_API_URL, RESOURCE_SECTORS, type RoutingStrategy } from './types.ts';
import { createAloApiKey, listAloApiKeys, revokeAloApiKey } from './v1Gateway.ts';
import { listVaultMetadata, revokeVaultSecret, storeVaultSecret, vaultKeyStatus } from './vault.ts';
import { assignEmployeeTask, completeOfficeTask, getOfficeOverview, listEmployees, runOfficeSchedulerTick } from './virtualOffice.ts';

function id(req: Request): BrahmaIdentity { return resolveIdentity(req); }

export function createEcosystemAdminRouter(): Router {
  const r = Router();

  // Fail-closed owner/operator gate in token mode
  r.use((req, res, next) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') {
      res.status(401).json({ ok: false, error: 'Owner token required for /api/ecosystem.', code: 'AUTH_REQUIRED' });
      return;
    }
    next();
  });

  // A. Unified Overview
  r.get('/overview', (_req, res) => {
    ensureCatalogSeeded();
    const flags = getEcosystemFlags();
    const catalog = getCatalogSummary();
    const quota = getQuotaOverview();
    const rot = getRotationStatus();
    const office = getOfficeOverview();
    const sec = getSecurityCommandCenter();
    const learn = getLearningOverview();
    const eco = readEcosystem();
    res.json({
      ok: true,
      canonicalApiUrl: ALO_CANONICAL_API_URL,
      flags,
      stats: {
        totalCatalogResources: catalog.total,
        sectorsDefined: RESOURCE_SECTORS.length,
        sectorsPopulated: catalog.sectorsPopulated,
        discoveryAgents: catalog.discoveryAgents.length,
        registeredAccounts: quota.accounts.length,
        activeAccounts: quota.accounts.filter((a) => a.status === 'active').length,
        disabledAccounts: quota.accounts.filter((a) => a.status === 'disabled').length,
        authErrorAccounts: quota.accounts.filter((a) => a.status === 'auth-error').length,
        vaultSecrets: listVaultMetadata().filter((v) => v.status === 'active').length,
        activeApiKeys: eco.apiKeys.filter((k) => k.status === 'active').length,
        quotaTotals: quota.totals,
        aiEmployees: office.totalEmployees,
        departments: office.departmentCount,
        localVsExternal: learn.localVsExternal,
        securitySummary: sec.summary,
        scheduledJobs: eco.scheduledJobs.length,
      },
      routing: rot.routingConfig,
      attachedFilesNote: catalog.attachedFilesNote,
      scheduledJobs: eco.scheduledJobs,
    });
  });

  // B/C/M. Catalog & Source Ingestion
  r.get('/catalog', (req, res) => {
    res.json({
      ok: true,
      sectors: RESOURCE_SECTORS,
      ...getCatalogSummary({
        sectorCode: req.query.sector ? String(req.query.sector) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        q: req.query.q ? String(req.query.q) : undefined,
      }),
    });
  });
  r.post('/catalog/ingest', (req: Request, res: Response) => {
    const out = ingestCustomSource(id(req), req.body || {});
    res.status(out.ok ? (out.deduped ? 200 : 201) : 400).json(out);
  });
  r.post('/catalog/:id/verify-license', (req: Request, res: Response) => {
    const out = verifyCatalogLicense(id(req), String(req.params.id), String(req.body?.license || ''));
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/discovery/run', (req: Request, res: Response) => {
    res.json(runDiscoveryAgentPass(id(req), req.body?.agentId ? String(req.body.agentId) : undefined));
  });

  // D. Encrypted Credential Vault (METADATA ONLY — never returns plaintext!)
  r.get('/vault', (_req, res) => res.json({ ok: true, keyStatus: vaultKeyStatus(), entries: listVaultMetadata() }));
  r.post('/vault', (req: Request, res: Response) => {
    const out = storeVaultSecret(id(req), req.body || {});
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.delete('/vault/:id', (req: Request, res: Response) => {
    const out = revokeVaultSecret(id(req), String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });

  // E/F/R. Quota Ledger & Provider Accounts
  r.get('/quotas', (_req, res) => res.json({ ok: true, ...getQuotaOverview() }));
  r.post('/accounts', (req: Request, res: Response) => {
    const out = registerProviderAccount(id(req), req.body || {});
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.post('/quotas/buckets', (req: Request, res: Response) => {
    const out = createQuotaBucket(id(req), req.body || {});
    res.status(out.ok ? 201 : 400).json(out);
  });

  // G/S. Smart Rotation Engine
  r.get('/rotation', (_req, res) => res.json({ ok: true, ...getRotationStatus() }));
  r.post('/rotation/config', (req: Request, res: Response) => {
    const allowed: RoutingStrategy[] = ['priority', 'weighted', 'round-robin', 'least-used', 'lowest-cost', 'quality', 'latency', 'health', 'task-specific', 'free-first', 'local-first', 'user-configured'];
    const strategy = String(req.body?.defaultStrategy || '');
    const updated = transactEcosystem((s) => {
      if (allowed.includes(strategy as RoutingStrategy)) s.routingConfig.defaultStrategy = strategy as RoutingStrategy;
      if (typeof req.body?.freeFirst === 'boolean') s.routingConfig.freeFirst = req.body.freeFirst;
      if (typeof req.body?.localFirst === 'boolean') s.routingConfig.localFirst = req.body.localFirst;
      return s.routingConfig;
    });
    res.json({ ok: true, routingConfig: updated });
  });
  r.post('/rotation/simulate', (req: Request, res: Response) => {
    res.json({ ok: true, ...rankEligibleAccounts({ capability: req.body?.capability || 'chat', resourceType: req.body?.resourceType || 'tokens', estimatedUnits: Number(req.body?.estimatedUnits || 250), strategy: req.body?.strategy, dataClass: req.body?.dataClass || 'public' }) });
  });

  // ALO /v1 API Keys
  r.get('/api-keys', (_req, res) => res.json({ ok: true, keys: listAloApiKeys() }));
  r.post('/api-keys', (req: Request, res: Response) => {
    const out = createAloApiKey(id(req), req.body || {});
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.delete('/api-keys/:id', (req: Request, res: Response) => {
    const out = revokeAloApiKey(id(req), String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });

  // J/K. SMS & Email Departments
  r.get('/comms', (_req, res) => res.json({ ok: true, ...getCommsOverview() }));
  r.post('/comms/sms/test', (req: Request, res: Response) => {
    const out = sendSms(id(req), req.body || {});
    res.status(out.ok ? 200 : 202).json(out);
  });
  r.post('/comms/sms/opt-out', (req: Request, res: Response) => res.json(addSmsOptOut(id(req), String(req.body?.phone || ''))));
  r.post('/comms/email/test', (req: Request, res: Response) => {
    const out = sendEmail(id(req), req.body || {});
    res.status(out.ok ? 200 : 202).json(out);
  });
  r.post('/comms/email/suppress', (req: Request, res: Response) => res.json(addEmailSuppression(id(req), String(req.body?.email || ''))));

  // N/O. 2,000 AI Employees Virtual Office
  r.get('/office', (_req, res) => res.json({ ok: true, ...getOfficeOverview() }));
  r.get('/office/employees', (req, res) => {
    res.json({
      ok: true,
      ...listEmployees({
        departmentId: req.query.departmentId ? String(req.query.departmentId) : undefined,
        page: Number(req.query.page || 1),
        pageSize: Number(req.query.pageSize || 25),
      }),
    });
  });
  r.post('/office/tasks', (req: Request, res: Response) => {
    const out = assignEmployeeTask(id(req), req.body || {});
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.post('/office/scheduler/tick', (req: Request, res: Response) => res.json({ ok: true, ...runOfficeSchedulerTick(id(req)) }));
  r.post('/office/tasks/:id/complete', (req: Request, res: Response) => {
    const out = completeOfficeTask(id(req), String(req.params.id), String(req.body?.result || ''), req.body?.lesson ? String(req.body.lesson) : undefined);
    res.status(out.ok ? 200 : 404).json(out);
  });

  // P. Continuous Learning & Independence Roadmap
  r.get('/learning', (_req, res) => res.json({ ok: true, ...getLearningOverview() }));
  r.post('/learning/benchmarks', (req: Request, res: Response) => {
    res.status(201).json({ ok: true, benchmark: recordBenchmark(req.body) });
  });

  // Q. Upwind-Inspired Security Command Center
  r.get('/security', (_req, res) => res.json({ ok: true, ...getSecurityCommandCenter() }));

  r.use(apiErrorHandler);
  return r;
}
