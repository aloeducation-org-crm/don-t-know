/** ALO BRAHMA — Monitor Engine: lightweight CPU/RAM/disk health (no heavy deps). */
import fs from 'node:fs';
import os from 'node:os';
import type { HealthSnapshot, OperatingMode } from './types.ts';

let mode: OperatingMode = 'eco';
export function getMode(): OperatingMode { return mode; }
export function setMode(m: OperatingMode): OperatingMode { mode = m; return mode; }

const RAM_BUDGET: Record<OperatingMode, number> = { eco: 1200, standard: 2000, intensive: 2700 };

export function getHealthSnapshot(): HealthSnapshot & { budget: { mode: OperatingMode; activeTargetMb: number; note: string } } {
  const total = os.totalmem(); const free = os.freemem();
  const usedPct = Math.round(((total - free) / total) * 100);
  let diskUsedPct: number | null = null;
  try {
    const st = fs.statfsSync('/');
    diskUsedPct = Math.round(((st.blocks - st.bfree) / st.blocks) * 100);
  } catch { /* cross-platform fallback */ }
  const status: HealthSnapshot['status'] = usedPct >= 90 || (diskUsedPct !== null && diskUsedPct >= 95) ? 'critical' : usedPct >= 75 ? 'degraded' : 'healthy';
  return {
    ts: new Date().toISOString(), uptimeSec: Math.round(os.uptime()),
    loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
    memUsedPct: usedPct, memTotalMb: Math.round(total / 1048576), memUsedMb: Math.round((total - free) / 1048576),
    diskUsedPct, geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()), mode, status,
    budget: { mode, activeTargetMb: RAM_BUDGET[mode], note: 'Design target 1.2–2.7 GB active (excl. DB/browser/LLM). Benchmark on Server A before production claim.' },
  };
}

export const RESOURCE_BUDGET = [
  { service: 'Core API', targetMb: '150–350' }, { service: 'Dashboard', targetMb: '100–250' },
  { service: 'Security gateway', targetMb: '100–200' }, { service: 'Memory service', targetMb: '150–300' },
  { service: 'Skill registry', targetMb: '50–100' }, { service: 'Monitoring', targetMb: '150–300' },
  { service: 'Voice services', targetMb: '300–700' }, { service: 'Background workers', targetMb: '200–500' },
];
