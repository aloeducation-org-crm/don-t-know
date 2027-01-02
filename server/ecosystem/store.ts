/**
 * ALO AI Ecosystem — Durable Locked JSON Store (`alo-ecosystem.json`).
 * Reuses existing `withFileLock`, `atomicWriteFileSync`, `quarantineCorruptFile`,
 * and `stateFilePath` from ALO BRAHMA — zero duplicate locking code.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { withFileLock } from '../brahma/store.ts';
import { atomicWriteFileSync, ensureDataDir, quarantineCorruptFile, readJsonFile, restrictFilePermissions, stateFilePath, dataDir } from '../brahma/paths.ts';
import type { EcosystemStore } from './types.ts';

export const ECOSYSTEM_STORE_VERSION = 1;
const STORE_FILE = () => process.env.ALO_ECOSYSTEM_FILE?.trim() || stateFilePath('alo-ecosystem.json');
const LOCK_FILE = () => `${STORE_FILE()}.lock`;

export function createEmptyEcosystemStore(): EcosystemStore {
  return {
    version: ECOSYSTEM_STORE_VERSION,
    catalog: [],
    discoveryAgents: [],
    vault: [],
    accounts: [],
    quotaBuckets: [],
    usageEvents: [],
    circuits: {},
    routingConfig: {
      defaultStrategy: 'free-first',
      freeFirst: true,
      localFirst: true,
      taskOverrides: { coding: 'local-first', chat: 'free-first' },
      roundRobinCursor: 0,
    },
    apiKeys: [],
    smsProviders: [],
    smsMessages: [],
    smsOptOuts: [],
    emailProviders: [],
    emailMessages: [],
    emailSuppressions: [],
    employeeOverrides: {},
    employeeTasks: [],
    officeSettings: { maxConcurrent: 8, dailyTaskBudget: 500 },
    benchmarks: [],
    scheduledJobs: [
      { id: 'job-quota-sync', name: 'Quota Synchronization', schedule: '*/15 * * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-health-probe', name: 'Provider Health Checks', schedule: '*/5 * * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-discovery', name: 'Free-Tier Resource Discovery', schedule: '0 */6 * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-repo-updates', name: 'Repository Metadata Watch', schedule: '0 3 * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-expiry-alerts', name: 'Quota Expiry & Reset Alerts', schedule: '0 * * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-reverify', name: 'Resource Re-Verification', schedule: '0 4 * * 0', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-reconcile', name: 'Usage Ledger Reconciliation', schedule: '30 * * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
      { id: 'job-office-sched', name: 'Virtual Office Task Scheduler', schedule: '*/1 * * * *', lastRunAt: null, status: 'idle', detail: 'Awaiting first run' },
    ],
    idempotencyCache: {},
    updatedAt: new Date().toISOString(),
  };
}

function migrateEcosystem(raw: unknown): EcosystemStore {
  const base = createEmptyEcosystemStore();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<EcosystemStore>;
  return {
    ...base,
    ...r,
    version: ECOSYSTEM_STORE_VERSION,
    catalog: Array.isArray(r.catalog) ? r.catalog : [],
    discoveryAgents: Array.isArray(r.discoveryAgents) ? r.discoveryAgents : [],
    vault: Array.isArray(r.vault) ? r.vault : [],
    accounts: Array.isArray(r.accounts) ? r.accounts : [],
    quotaBuckets: Array.isArray(r.quotaBuckets) ? r.quotaBuckets : [],
    usageEvents: Array.isArray(r.usageEvents) ? r.usageEvents : [],
    circuits: r.circuits && typeof r.circuits === 'object' ? r.circuits : {},
    routingConfig: r.routingConfig && typeof r.routingConfig === 'object'
      ? { ...base.routingConfig, ...r.routingConfig }
      : base.routingConfig,
    apiKeys: Array.isArray(r.apiKeys) ? r.apiKeys : [],
    smsProviders: Array.isArray(r.smsProviders) ? r.smsProviders : [],
    smsMessages: Array.isArray(r.smsMessages) ? r.smsMessages : [],
    smsOptOuts: Array.isArray(r.smsOptOuts) ? r.smsOptOuts : [],
    emailProviders: Array.isArray(r.emailProviders) ? r.emailProviders : [],
    emailMessages: Array.isArray(r.emailMessages) ? r.emailMessages : [],
    emailSuppressions: Array.isArray(r.emailSuppressions) ? r.emailSuppressions : [],
    employeeOverrides: r.employeeOverrides && typeof r.employeeOverrides === 'object' ? r.employeeOverrides : {},
    employeeTasks: Array.isArray(r.employeeTasks) ? r.employeeTasks : [],
    officeSettings: r.officeSettings && typeof r.officeSettings === 'object' ? { ...base.officeSettings, ...r.officeSettings } : base.officeSettings,
    benchmarks: Array.isArray(r.benchmarks) ? r.benchmarks : [],
    scheduledJobs: Array.isArray(r.scheduledJobs) && r.scheduledJobs.length ? r.scheduledJobs : base.scheduledJobs,
    idempotencyCache: r.idempotencyCache && typeof r.idempotencyCache === 'object' ? r.idempotencyCache : {},
  };
}

let lastQuarantined: string | null = null;

export function readEcosystem(): EcosystemStore {
  const file = STORE_FILE();
  ensureDataDir(dataDir());
  if (!fs.existsSync(file)) return createEmptyEcosystemStore();
  restrictFilePermissions(file);
  const res = readJsonFile<unknown>(file);
  if (!res.ok) {
    const q = quarantineCorruptFile(file);
    lastQuarantined = q.quarantinedTo ?? null;
    console.error(`[ALO ECOSYSTEM] Store unreadable (${res.error}). Quarantined: ${lastQuarantined ?? 'failed'}`);
    return createEmptyEcosystemStore();
  }
  return migrateEcosystem(res.value);
}

/**
 * Atomic cross-process read-modify-write transaction.
 * Guarantees concurrent quota reservations cannot overspend remaining budget.
 */
export function transactEcosystem<T>(fn: (store: EcosystemStore) => T, opts: { persist?: boolean } = {}): T {
  const shouldPersist = opts.persist !== false;
  return withFileLock(LOCK_FILE(), () => {
    const store = readEcosystem();
    const out = fn(store);
    if (shouldPersist) {
      store.updatedAt = new Date().toISOString();
      atomicWriteFileSync(STORE_FILE(), JSON.stringify(store, null, 2));
    }
    return out;
  });
}

export function ecosystemStoreInfo() {
  return {
    file: STORE_FILE(),
    version: ECOSYSTEM_STORE_VERSION,
    quarantinedCorruptFile: lastQuarantined,
  };
}

export const ecoId = (prefix: string) => `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
