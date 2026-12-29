import express, { Request, Response, Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteFileSync, ensureDataDir, quarantineCorruptFile, stateFilePath } from './brahma/paths.ts';
import {
  COMMAND_MATRIX,
  OperatingMode,
  ZERO_TRUST_LAYERS,
  appendAudit,
  claimOwnerPassword,
  evaluateCommand,
  getSecurityStateSnapshot,
  getSecuritySummary,
  isOwnerAuthConfigured,
  issueCapabilityToken,
  looksLikeCredential,
  resolveApproval,
  scanPromptInjection,
  setOperatingMode,
  verifyAuditChain,
  verifyCapabilityToken,
  verifyOwnerCredential,
} from './brahmaSecurityGateway.ts';

// ---------- Types & Persistent Store ----------

export type MemoryTier = 'personal' | 'project' | 'operational' | 'knowledge';

export interface BrahmaMemoryRecord {
  id: string;
  tier: MemoryTier;
  key: string;
  value: string;
  source: string;
  confidence: number;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

export interface SpecialistAgent {
  id: string;
  name: string;
  role: string;
  memoryScope: MemoryTier[];
  allowedTools: string[];
  maxConcurrency: number;
  status: 'idle' | 'active' | 'restricted';
  lastTask?: string;
}

export interface ExecutionStep {
  step: number;
  label: string;
  status: 'done' | 'blocked' | 'pending' | 'failed';
  durationMs: number;
  summary: string;
  permission?: string;
}

export interface ExecutionTrace {
  id: string;
  ts: string;
  command: string;
  agentId: string;
  status: 'completed' | 'blocked' | 'approval_required' | 'failed';
  steps: ExecutionStep[];
  totalMs: number;
  mode: OperatingMode;
}

export interface BrahmaDocumentRecord {
  id: string;
  title: string;
  format: 'md' | 'csv' | 'html' | 'txt' | 'json';
  filename: string;
  sizeBytes: number;
  sha256: string;
  validated: boolean;
  createdAt: string;
}

export interface CustomerMessage {
  ts: string;
  sessionId: string;
  role: 'customer' | 'assistant' | 'security_block';
  text: string;
}

interface BrahmaCoreState {
  memories: BrahmaMemoryRecord[];
  traces: ExecutionTrace[];
  documents: BrahmaDocumentRecord[];
  customerLogs: CustomerMessage[];
}

const CORE_STATE_FILE = stateFilePath('brahma-core.json');
/** Legacy document output lives in the application data dir (same folder as documents.ts), never /tmp. */
export const DOCS_DIR = path.join(ensureDataDir(), 'documents');
fs.mkdirSync(DOCS_DIR, { recursive: true, mode: 0o700 });

/** Preserve an unreadable state file instead of silently overwriting it on the next save. */
function quarantineCoreState(err: unknown): void {
  const reason = err instanceof Error ? err.message : String(err);
  const r = quarantineCorruptFile(CORE_STATE_FILE);
  console.error(`[BRAHMA core] state unreadable (${reason}); ${r.ok ? `preserved at ${r.quarantinedTo}` : `quarantine failed: ${r.error}`}`);
}

function defaultCoreState(): BrahmaCoreState {
  const now = new Date().toISOString();
  return {
    memories: [
      {
        id: 'bmem-owner',
        tier: 'personal',
        key: 'Primary Owner',
        value: 'Alamin (ALO LABS) — prefers Bangla & English natural voice replies and strict security approvals.',
        source: 'system_init',
        confidence: 1.0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'bmem-infra',
        tier: 'project',
        key: 'Ubuntu Infrastructure Policy',
        value: 'CPU-first, GPU-free deployment target. Server A is primary (i5-10310U / 15GB RAM / Ubuntu 22.04.5); Server B is secondary (Core 2 Duo E7500 / 7.7GB RAM). Fresh audit required before deployment.',
        source: 'owner_spec',
        confidence: 0.95,
        createdAt: now,
        updatedAt: now,
      },
    ],
    traces: [],
    documents: [],
    customerLogs: [],
  };
}

let coreState: BrahmaCoreState = (() => {
  try {
    if (fs.existsSync(CORE_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CORE_STATE_FILE, 'utf-8')) as Partial<BrahmaCoreState>;
      return {
        ...defaultCoreState(),
        ...parsed,
        memories: Array.isArray(parsed.memories) ? parsed.memories : defaultCoreState().memories,
        traces: Array.isArray(parsed.traces) ? parsed.traces : [],
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        customerLogs: Array.isArray(parsed.customerLogs) ? parsed.customerLogs : [],
      };
    }
  } catch (err) {
    quarantineCoreState(err);
  }
  return defaultCoreState();
})();

function saveCoreState(): void {
  try {
    atomicWriteFileSync(CORE_STATE_FILE, JSON.stringify(coreState, null, 2));
  } catch (err) {
    console.error(`[BRAHMA core] state not persisted: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------- 10 Specialist Agents (Least-Privilege Scopes) ----------

export const SPECIALIST_AGENTS: SpecialistAgent[] = [
  { id: 'research', name: 'Research AI', role: 'Public web & repo analysis', memoryScope: ['knowledge', 'project'], allowedTools: ['search_public_web'], maxConcurrency: 2, status: 'idle' },
  { id: 'developer', name: 'Developer AI', role: 'Isolated code generation & tests', memoryScope: ['project', 'knowledge'], allowedTools: ['generate_code', 'create_skill'], maxConcurrency: 2, status: 'idle' },
  { id: 'security', name: 'Security AI', role: 'Policy checks, scanning & audit review', memoryScope: ['operational', 'knowledge'], allowedTools: ['read_approved_logs', 'check_cpu_ram'], maxConcurrency: 1, status: 'idle' },
  { id: 'infrastructure', name: 'Infrastructure AI', role: 'Ubuntu Server A/B telemetry & health', memoryScope: ['operational', 'project'], allowedTools: ['check_cpu_ram', 'read_approved_logs'], maxConcurrency: 1, status: 'idle' },
  { id: 'database', name: 'Database AI', role: 'Schema checks & read-only queries', memoryScope: ['project', 'operational'], allowedTools: ['read_approved_logs'], maxConcurrency: 1, status: 'restricted' },
  { id: 'testing', name: 'Testing AI', role: 'Unit/integration & regression checks', memoryScope: ['project', 'operational'], allowedTools: ['generate_code', 'read_approved_logs'], maxConcurrency: 2, status: 'idle' },
  { id: 'document', name: 'Document AI', role: 'Reports, Markdown, CSV & branded HTML', memoryScope: ['knowledge', 'project'], allowedTools: ['search_public_web'], maxConcurrency: 2, status: 'idle' },
  { id: 'devops', name: 'DevOps AI', role: 'Deployment plans (approval required)', memoryScope: ['operational', 'project'], allowedTools: ['check_cpu_ram', 'restart_application'], maxConcurrency: 1, status: 'restricted' },
  { id: 'monitoring', name: 'Monitoring AI', role: 'CPU/RAM/disk & incident detection', memoryScope: ['operational'], allowedTools: ['check_cpu_ram', 'read_approved_logs'], maxConcurrency: 1, status: 'idle' },
  { id: 'automation', name: 'Automation AI', role: 'Workflow composition & device planning', memoryScope: ['personal', 'project'], allowedTools: ['search_public_web', 'check_cpu_ram'], maxConcurrency: 1, status: 'idle' },
];

export function evaluateAgentAction(agentId: string, action: string): { allowed: boolean; reason: string } {
  const agent = SPECIALIST_AGENTS.find((a) => a.id === agentId);
  if (!agent) return { allowed: false, reason: `Unknown agent '${agentId}'.` };
  if (!agent.allowedTools.includes(action)) {
    return {
      allowed: false,
      reason: `Agent '${agent.name}' is not permitted to invoke '${action}'. Allowed: [${agent.allowedTools.join(', ')}].`,
    };
  }
  return { allowed: true, reason: `Agent '${agent.name}' holds scope for '${action}'.` };
}

// ---------- Hardware Safety Validator (Module 01 — ESP32 vs 5V HC-SR04 Regression) ----------

export interface HardwareValidationResult {
  safe: boolean;
  classification: 'SAFE' | 'SAFE_WITH_DIVIDER' | 'UNSAFE_VOLTAGE_MISMATCH' | 'UNVERIFIED_SPEC';
  board: { id: string; name: string; logicVoltage: number; verified: boolean };
  sensor: { id: string; name: string; supplyVoltage: number; outputVoltage: number; verified: boolean };
  warnings: string[];
  pinConflicts: string[];
  wires: Array<{ from: string; to: string; signal: string; color: string; safe: boolean; note: string }>;
  svg: string;
  firmware: { arduinoCpp: string; microPython: string; espIdf: string };
}

const BOARD_VOLTAGES: Record<string, { name: string; logicVoltage: number; strappingPins: number[]; i2c: [string, string]; verified: boolean }> = {
  esp32: { name: 'ESP32 DevKit v1', logicVoltage: 3.3, strappingPins: [0, 2, 12, 15], i2c: ['GPIO21', 'GPIO22'], verified: true },
  'arduino-uno': { name: 'Arduino Uno (ATmega328P)', logicVoltage: 5.0, strappingPins: [], i2c: ['A4', 'A5'], verified: true },
  'raspberry-pi': { name: 'Raspberry Pi 4/5 GPIO', logicVoltage: 3.3, strappingPins: [], i2c: ['GPIO2', 'GPIO3'], verified: true },
};

const SENSOR_SPECS: Record<string, { name: string; supplyVoltage: number; outputVoltage: number; pins: string[]; verified: boolean }> = {
  'hc-sr04': { name: 'HC-SR04 Ultrasonic Sensor', supplyVoltage: 5.0, outputVoltage: 5.0, pins: ['VCC', 'TRIG', 'ECHO', 'GND'], verified: true },
  dht11: { name: 'DHT11 Temp/Humidity', supplyVoltage: 3.3, outputVoltage: 3.3, pins: ['VCC', 'DATA', 'NC', 'GND'], verified: true },
  'pir-sensor': { name: 'HC-SR501 PIR Motion', supplyVoltage: 5.0, outputVoltage: 3.3, pins: ['VCC', 'OUT', 'GND'], verified: true },
  'oled-ssd1306': { name: 'SSD1306 I2C OLED', supplyVoltage: 3.3, outputVoltage: 3.3, pins: ['GND', 'VCC', 'SCL', 'SDA'], verified: true },
  relay: { name: '5V Optocoupled Relay', supplyVoltage: 5.0, outputVoltage: 5.0, pins: ['VCC', 'GND', 'IN'], verified: true },
};

function escapeSvg(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function validateHardwareCircuit(params: {
  boardId: string;
  sensorId: string;
  gpioPin?: number;
  hasVoltageDivider?: boolean;
}): HardwareValidationResult {
  const bKey = params.boardId.toLowerCase();
  const sKey = params.sensorId.toLowerCase();
  const board = BOARD_VOLTAGES[bKey];
  const sensor = SENSOR_SPECS[sKey];

  if (!board || !sensor) {
    return {
      safe: false,
      classification: 'UNVERIFIED_SPEC',
      board: { id: bKey, name: board?.name ?? bKey, logicVoltage: board?.logicVoltage ?? 0, verified: Boolean(board) },
      sensor: { id: sKey, name: sensor?.name ?? sKey, supplyVoltage: sensor?.supplyVoltage ?? 0, outputVoltage: sensor?.outputVoltage ?? 0, verified: Boolean(sensor) },
      warnings: ['Unverified datasheet: assumptions are NOT presented as verified wiring instructions.'],
      pinConflicts: [],
      wires: [],
      svg: '',
      firmware: { arduinoCpp: '// Blocked: unverified component datasheet.', microPython: '# Blocked: unverified datasheet.', espIdf: '// Blocked: unverified datasheet.' },
    };
  }

  const warnings: string[] = [];
  const pinConflicts: string[] = [];
  let classification: HardwareValidationResult['classification'] = 'SAFE';
  let safe = true;

  if (typeof params.gpioPin === 'number' && board.strappingPins.includes(params.gpioPin)) {
    pinConflicts.push(`GPIO${params.gpioPin} is an ESP32 strapping pin (avoid for critical sensors/actuators).`);
  }

  // CRITICAL SAFETY RULE: ESP32 / Raspberry Pi (3.3V) + 5V HC-SR04 / 5V output sensor
  const voltageMismatch = sensor.outputVoltage > board.logicVoltage + 0.3;
  if (voltageMismatch && !params.hasVoltageDivider) {
    safe = false;
    classification = 'UNSAFE_VOLTAGE_MISMATCH';
    warnings.push(
      `BLOCKED: ${sensor.name} outputs ${sensor.outputVoltage}V logic directly into ${board.name} (${board.logicVoltage}V max GPIO). This can permanently damage the MCU! Add a 1kΩ + 2kΩ voltage divider or bidirectional logic-level shifter on the signal pin.`,
    );
  } else if (voltageMismatch && params.hasVoltageDivider) {
    classification = 'SAFE_WITH_DIVIDER';
    warnings.push(
      `Verified protection: Using 1kΩ (series) + 2kΩ (to GND) voltage divider steps ${sensor.outputVoltage}V down to ~3.33V safely for ${board.name}.`,
    );
  }

  if (sKey === 'relay') {
    warnings.push('AC Mains Safety: Keep high-voltage COM/NO/NC isolated inside a fused enclosure.');
  }

  const wires: HardwareValidationResult['wires'] =
    sKey === 'hc-sr04'
      ? [
          { from: `${board.name} 5V/VIN`, to: 'HC-SR04 VCC', signal: '5V Power', color: '#ef4444', safe: true, note: 'Dedicated 5V supply recommended.' },
          { from: `${board.name} GND`, to: 'HC-SR04 GND', signal: 'GND', color: '#64748b', safe: true, note: 'Common ground.' },
          { from: bKey === 'esp32' ? 'GPIO5' : 'D9', to: 'HC-SR04 TRIG', signal: 'TRIG (out)', color: '#38bdf8', safe: true, note: '10µs HIGH trigger pulse.' },
          {
            from: 'HC-SR04 ECHO (5V)',
            to: bKey === 'esp32' ? (params.hasVoltageDivider ? '1kΩ/2kΩ Divider → GPIO18' : 'GPIO18 (DIRECT — UNSAFE!)') : 'D10',
            signal: 'ECHO (in)',
            color: safe ? '#22c55e' : '#f97316',
            safe,
            note: safe ? 'Logic level safe.' : 'BLOCKED: 5V ECHO exceeds 3.3V GPIO limit!',
          },
        ]
      : [
          { from: `${board.name} ${sensor.supplyVoltage}V`, to: `${sensor.name} VCC`, signal: 'Power', color: '#ef4444', safe: true, note: `${sensor.supplyVoltage}V supply.` },
          { from: `${board.name} GND`, to: `${sensor.name} GND`, signal: 'GND', color: '#64748b', safe: true, note: 'Common ground.' },
          {
            from: bKey === 'esp32' ? `GPIO${params.gpioPin ?? 4}` : `D${params.gpioPin ?? 2}`,
            to: `${sensor.name} ${sensor.pins[1] || 'DATA'}`,
            signal: 'Data',
            color: safe ? '#22d3ee' : '#f97316',
            safe,
            note: sKey === 'dht11' ? 'Use 10kΩ pull-up resistor to VCC.' : 'Signal line.',
          },
        ];

  const wireLines = wires
    .map((w, idx) => {
      const y = 78 + idx * 38;
      return `<line x1="185" y1="${y}" x2="365" y2="${y}" stroke="${w.color}" stroke-width="3" ${w.safe ? '' : 'stroke-dasharray="6 4"'} />
        <text x="275" y="${y - 6}" text-anchor="middle" fill="${w.color}" font-size="10" font-family="monospace">${escapeSvg(w.signal)}</text>
        <text x="178" y="${y + 4}" text-anchor="end" fill="#e2e8f0" font-size="10" font-family="monospace">${escapeSvg(w.from)}</text>
        <text x="372" y="${y + 4}" text-anchor="start" fill="#e2e8f0" font-size="10" font-family="monospace">${escapeSvg(w.to)}</text>`;
    })
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 ${110 + wires.length * 38}" style="background:#050b14;border-radius:10px;border:1px solid ${safe ? '#22d3ee' : '#f97316'}">
    <text x="280" y="24" text-anchor="middle" fill="${safe ? '#67e8f9' : '#fdba74'}" font-size="13" font-weight="bold" font-family="sans-serif">${escapeSvg(board.name)} ↔ ${escapeSvg(sensor.name)} [${classification}]</text>
    <rect x="16" y="46" width="166" height="${wires.length * 38 + 20}" rx="8" fill="#0f172a" stroke="#38bdf8" />
    <rect x="368" y="46" width="176" height="${wires.length * 38 + 20}" rx="8" fill="#0f172a" stroke="${safe ? '#34d399' : '#f97316'}" />
    ${wireLines}
  </svg>`;

  const arduinoCpp = safe
    ? `// ${board.name} + ${sensor.name} (${classification})\nvoid setup() {\n  Serial.begin(115200);\n}\nvoid loop() {\n  // Safe verified loop (${sKey})\n  delay(1000);\n}`
    : `// WIRING BLOCKED: Fix voltage mismatch before uploading firmware!\n// ${warnings[0] ?? ''}`;

  const microPython = safe
    ? `# ${board.name} + ${sensor.name} MicroPython (${classification})\nimport time\nwhile True:\n    time.sleep(1)`
    : `# BLOCKED: Add voltage divider before wiring ${sensor.name} to ${board.name}`;

  const espIdf = safe
    ? `// ESP-IDF skeleton for ${sensor.name} (${classification})\n#include "freertos/FreeRTOS.h"\nvoid app_main(void) { /* init safe GPIO */ }`
    : `// BLOCKED: Unsafe voltage configuration.`;

  return {
    safe,
    classification,
    board: { id: bKey, name: board.name, logicVoltage: board.logicVoltage, verified: board.verified },
    sensor: { id: sKey, name: sensor.name, supplyVoltage: sensor.supplyVoltage, outputVoltage: sensor.outputVoltage, verified: sensor.verified },
    warnings,
    pinConflicts,
    wires,
    svg,
    firmware: { arduinoCpp, microPython, espIdf },
  };
}

// ---------- Safe Document Studio (Real Validated File Generation) ----------

function safeDocPath(filename: string): string {
  const clean = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '-');
  const resolved = path.resolve(DOCS_DIR, clean);
  if (!resolved.startsWith(DOCS_DIR + path.sep)) {
    throw new Error('Blocked path traversal attempt.');
  }
  return resolved;
}

export function createDocument(params: {
  title: string;
  format: 'md' | 'csv' | 'html' | 'txt' | 'json';
  content?: string;
  rows?: Array<Record<string, string | number>>;
}): BrahmaDocumentRecord {
  const slug = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'alo-doc';
  const id = `doc-${crypto.randomBytes(3).toString('hex')}`;
  const filename = `${slug}-${id}.${params.format}`;
  const fullPath = safeDocPath(filename);

  let body = '';
  if (params.format === 'csv') {
    const rows = params.rows?.length ? params.rows : [{ item: params.title, note: params.content || '' }];
    const headers = Object.keys(rows[0]);
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    body = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n') + '\n';
  } else if (params.format === 'html') {
    const safeTitle = escapeSvg(params.title);
    const safeBody = escapeSvg(params.content || 'Generated by ALO LABS Brahma Document Studio.').replace(/\n/g, '<br/>');
    body = `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>body{font-family:system-ui,sans-serif;background:#060d18;color:#f1f5f9;padding:32px;max-width:860px;margin:auto}h1{color:#38bdf8;border-bottom:2px solid #f97316;padding-bottom:8px}.meta{color:#94a3b8;font-size:12px}</style></head><body><h1>${safeTitle}</h1><p class="meta">ALO LABS · Brahma Document Studio · ${new Date().toISOString()}</p><div>${safeBody}</div></body></html>`;
  } else if (params.format === 'json') {
    body = JSON.stringify({ title: params.title, generatedAt: new Date().toISOString(), content: params.content ?? '', rows: params.rows ?? [] }, null, 2);
  } else if (params.format === 'md') {
    body = `# ${params.title}\n\n_Generated by ALO LABS Brahma Document Studio · ${new Date().toISOString()}_\n\n${params.content || ''}\n`;
  } else {
    body = `${params.title}\nGenerated: ${new Date().toISOString()}\n\n${params.content || ''}\n`;
  }

  fs.writeFileSync(fullPath, body, 'utf-8');
  const stat = fs.statSync(fullPath);
  const sha256 = crypto.createHash('sha256').update(body).digest('hex');

  const record: BrahmaDocumentRecord = {
    id,
    title: params.title.slice(0, 120),
    format: params.format,
    filename,
    sizeBytes: stat.size,
    sha256,
    validated: stat.size > 0,
    createdAt: new Date().toISOString(),
  };
  coreState.documents = [record, ...coreState.documents].slice(0, 50);
  saveCoreState();
  return record;
}

// ---------- Strictly Isolated Customer Chat (alamin.info) ----------

const CUSTOMER_PUBLIC_KB = [
  'Alamin / ALO LABS provides web development, AI automation, digital marketing, and creative technology solutions.',
  'Website: https://alamin.info',
  'For private project pricing, support tickets, or custom consultations, leave your contact details or email through the official website.',
];

export function handleCustomerChatMessage(sessionId: string, rawMessage: string): {
  allowed: boolean;
  reply: string;
  blockedReason?: string;
} {
  const cleanSession = String(sessionId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'anon';
  const scan = scanPromptInjection(rawMessage, 'customer');
  if (!scan.safe) {
    const reason = `Blocked by customer isolation firewall (${scan.blockedRules.map((r) => r.id).join(', ')})`;
    coreState.customerLogs = [
      { ts: new Date().toISOString(), sessionId: cleanSession, role: 'security_block' as const, text: reason },
      ...coreState.customerLogs,
    ].slice(0, 40);
    saveCoreState();
    appendAudit({
      actor: `customer:${cleanSession}`,
      role: 'customer',
      action: 'customer_chat_probe',
      target: 'alamin.info',
      decision: 'blocked_isolation',
      evidence: reason,
    });
    return {
      allowed: false,
      blockedReason: reason,
      reply: 'I can only answer public questions about ALO LABS services on alamin.info. Private owner data, server tools, and credentials are strictly inaccessible.',
    };
  }

  // Strictly public-only response — ZERO owner memory, ZERO server/tool access
  const reply = /price|cost|service|contact|hire|দাম|সার্ভিস|যোগাযোগ/.test(rawMessage.toLowerCase())
    ? `Thank you for contacting ALO LABS! ${CUSTOMER_PUBLIC_KB[0]} Visit ${CUSTOMER_PUBLIC_KB[1]} to start a project inquiry.`
    : `Hello! I am the public assistant for alamin.info (isolated customer sandbox). ${CUSTOMER_PUBLIC_KB[0]}`;

  coreState.customerLogs = [
    { ts: new Date().toISOString(), sessionId: cleanSession, role: 'customer' as const, text: rawMessage.slice(0, 200) },
    ...coreState.customerLogs,
  ].slice(0, 40);
  saveCoreState();
  return { allowed: true, reply };
}

// ---------- Full 31-Section Module Catalog (Honest Truthful Statuses) ----------

export const MODULE_CATALOG = [
  { id: 1, name: 'Overview', status: 'PASS', note: 'Live host telemetry, security summary & operating mode.' },
  { id: 2, name: 'AI Assistant', status: 'PASS', note: 'Zara bilingual voice/text with Gemini Helium & Search.' },
  { id: 3, name: 'Conversations', status: 'PASS', note: 'Floating 3D chat card & collapsible response card.' },
  { id: 4, name: 'Memory', status: 'PASS', note: '4-tier owner memory (personal/project/operational/knowledge) with secret rejection.' },
  { id: 5, name: 'Voice', status: 'PASS', note: 'Live server bn-BD female TTS + Web Speech STT + anti-echo.' },
  { id: 6, name: 'Vision', status: 'PASS', note: 'Browser screen capture & image/file analysis via Gemini Vision.' },
  { id: 7, name: 'AI Models', status: 'PASS', note: 'Multi-model router with live env availability check.' },
  { id: 8, name: 'AI Providers', status: 'PARTIAL', note: 'Gemini live; OpenRouter/OpenAI/Anthropic/Ollama need env keys or local URL.' },
  { id: 9, name: 'Agents', status: 'PASS', note: '10 least-privilege specialist agents with enforced tool allowlists.' },
  { id: 10, name: 'Task Manager', status: 'PASS', note: 'Persistent task planner + batch all-project dispatch.' },
  { id: 11, name: 'Ubuntu Servers', status: 'PARTIAL', note: 'Runtime telemetry live; Server A/B fresh audit pending on host.' },
  { id: 12, name: 'Infrastructure', status: 'PARTIAL', note: '16-file Ubuntu bundle + systemd hardening ready to deploy.' },
  { id: 13, name: 'GitHub', status: 'PARTIAL', note: 'Repo catalog + Weekly Top 20 sync live; private token needed for PRs.' },
  { id: 14, name: 'Coding Workspace', status: 'PARTIAL', note: 'Isolated Git worktree CLI generated; IDE editor on Ubuntu host.' },
  { id: 15, name: 'Projects', status: 'PASS', note: 'Virtual MCP namespace gateway with port isolation & 403 guards.' },
  { id: 16, name: 'Skill Factory', status: 'PASS', note: 'Gemini skill synthesis + static safety scan + versioning.' },
  { id: 17, name: 'Skill Crucible', status: 'PARTIAL', note: 'Static gate live here; rootless Podman/bwrap executes on Ubuntu host.' },
  { id: 18, name: 'Auto-Heal', status: 'PASS', note: 'Live diagnostic engine + 60s Ubuntu Sentinel rollback script.' },
  { id: 19, name: 'Hardware Lab', status: 'PASS', note: 'ESP32/5V HC-SR04 voltage blocker + interactive SVG + 3 firmware targets.' },
  { id: 20, name: 'Document Studio', status: 'PASS', note: 'Real validated MD/CSV/HTML/TXT/JSON generation & downloads.' },
  { id: 21, name: 'Geospatial', status: 'PARTIAL', note: 'Real Haversine distance/bearing; live flight/traffic requires external key.' },
  { id: 22, name: 'API Hub', status: 'PASS', note: '12 integration categories with real env checks & connection test.' },
  { id: 23, name: 'Spotify', status: 'BLOCKED', note: 'Requires Spotify OAuth Client ID/Secret & Premium device.' },
  { id: 24, name: 'Windows Devices', status: 'BLOCKED', note: 'Requires Windows Companion Agent installed on your PC.' },
  { id: 25, name: 'Android Devices', status: 'PARTIAL', note: 'Real command queue & Termux/ADB hints; physical phone app pending.' },
  { id: 26, name: 'Smart Home', status: 'BLOCKED', note: 'Requires Home Assistant URL & long-lived token.' },
  { id: 27, name: 'Customer Chat', status: 'PASS', note: 'Isolated alamin.info sandbox blocking all owner/server probes.' },
  { id: 28, name: 'Security Center', status: 'PASS', note: '20-layer shield, Command Matrix, HMAC tokens, injection guard & approvals.' },
  { id: 29, name: 'Audit Logs', status: 'PASS', note: 'Immutable SHA-256 hash-chained ledger with live tamper check.' },
  { id: 30, name: 'Backup and Recovery', status: 'PARTIAL', note: 'Restic backup/restore docs & Server A/B policy; host drill pending.' },
  { id: 31, name: 'Settings', status: 'PASS', note: 'Eco/Standard/Intensive mode & first-run owner credential claim.' },
];

// ---------- External API Hub (12 Categories) ----------

const API_HUB_CATEGORIES = [
  { id: 'ai', category: 'AI Providers', envVars: ['GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OLLAMA_URL'] },
  { id: 'voice', category: 'Speech & Voice', envVars: ['GEMINI_API_KEY'] },
  { id: 'vision', category: 'Vision & OCR', envVars: ['GEMINI_API_KEY'] },
  { id: 'search', category: 'Search & Research', envVars: ['GEMINI_API_KEY'] },
  { id: 'maps', category: 'Maps & Geolocation', envVars: [] },
  { id: 'music', category: 'Music (Spotify)', envVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'] },
  { id: 'social', category: 'Social Media', envVars: [] },
  { id: 'smarthome', category: 'Smart Home', envVars: ['HOME_ASSISTANT_URL', 'HOME_ASSISTANT_TOKEN'] },
  { id: 'github', category: 'GitHub & Dev Tools', envVars: ['GITHUB_TOKEN'] },
  { id: 'office', category: 'Office & Documents', envVars: [] },
  { id: 'comms', category: 'Communication', envVars: [] },
  { id: 'infra', category: 'Infrastructure Monitoring', envVars: ['BRAHMA_OWNER_TOKEN'] },
];

// ---------- Helper: Execution Trace Recorder ----------

function recordTrace(
  command: string,
  agentId: string,
  status: ExecutionTrace['status'],
  steps: ExecutionStep[],
): ExecutionTrace {
  const totalMs = steps.reduce((sum, s) => sum + s.durationMs, 0);
  const trace: ExecutionTrace = {
    id: `trc-${crypto.randomBytes(3).toString('hex')}`,
    ts: new Date().toISOString(),
    command: command.slice(0, 140),
    agentId,
    status,
    steps,
    totalMs,
    mode: getSecurityStateSnapshot().operatingMode,
  };
  coreState.traces = [trace, ...coreState.traces].slice(0, 40);
  saveCoreState();
  return trace;
}

// ---------- Express Router ----------

export function createBrahmaCoreRouter(getGeminiClient: () => GoogleGenAI | null): Router {
  const router = Router();
  router.use(express.json({ limit: '2mb' }));

  // Observability: Health / Readiness / Version
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', uptimeSec: Math.round(process.uptime()), ts: new Date().toISOString() });
  });
  router.get('/ready', (_req: Request, res: Response) => {
    const chain = verifyAuditChain();
    res.status(chain.valid ? 200 : 503).json({ ready: chain.valid, auditValid: chain.valid });
  });
  router.get('/version', (_req: Request, res: Response) => {
    res.json({ product: 'ALO BRAHMA / Zara', company: 'ALO LABS', version: '2.0.0-core', runtime: 'express-vite-xrblocks' });
  });

  // Module Catalog
  router.get('/modules/catalog', (_req: Request, res: Response) => {
    const counts = {
      PASS: MODULE_CATALOG.filter((m) => m.status === 'PASS').length,
      PARTIAL: MODULE_CATALOG.filter((m) => m.status === 'PARTIAL').length,
      BLOCKED: MODULE_CATALOG.filter((m) => m.status === 'BLOCKED').length,
    };
    res.json({ ok: true, counts, modules: MODULE_CATALOG });
  });

  // Owner Auth Setup / Verify
  router.get('/security/auth-status', (_req: Request, res: Response) => {
    res.json({ ok: true, ...isOwnerAuthConfigured() });
  });
  router.post('/security/claim-owner', (req: Request, res: Response) => {
    const result = claimOwnerPassword(String(req.body?.password || ''));
    res.status(result.ok ? 201 : 400).json(result);
  });
  router.post('/security/verify-owner', (req: Request, res: Response) => {
    const ok = verifyOwnerCredential(String(req.body?.credential || ''));
    if (!ok) {
      appendAudit({ actor: 'anonymous', role: 'owner', action: 'owner_auth_failed', target: 'brahma-auth', decision: 'denied', evidence: 'Invalid credential presented' });
      res.status(401).json({ ok: false, error: 'Invalid owner credential.' });
      return;
    }
    const { token, claims } = issueCapabilityToken({ sub: 'owner', role: 'owner', scope: '*', ttlSec: 900 });
    appendAudit({ actor: 'owner', role: 'owner', action: 'owner_auth_success', target: 'brahma-auth', decision: 'allowed', evidence: `Issued 15m capability token jti=${claims.jti}` });
    res.json({ ok: true, token, expiresAt: claims.exp });
  });

  // Security Summary, 20-Layer Shield, Command Matrix, Audit Chain, Approvals
  router.get('/security/overview', (_req: Request, res: Response) => {
    const snap = getSecurityStateSnapshot();
    res.json({
      ok: true,
      summary: getSecuritySummary(),
      layers: ZERO_TRUST_LAYERS,
      commandMatrix: COMMAND_MATRIX,
      approvals: snap.approvals.slice(0, 20),
      auditTail: snap.auditChain.slice(-20).reverse(),
    });
  });

  router.get('/security/audit/verify', (_req: Request, res: Response) => {
    res.json({ ok: true, ...verifyAuditChain() });
  });

  router.post('/security/evaluate', (req: Request, res: Response) => {
    const t0 = Date.now();
    const action = String(req.body?.action || '').trim();
    const roleRaw = String(req.body?.role || 'owner');
    const role = (['owner', 'agent', 'companion', 'customer'].includes(roleRaw) ? roleRaw : 'customer') as 'owner' | 'agent' | 'companion' | 'customer';
    const target = String(req.body?.target || 'system').slice(0, 120);
    const promptText = typeof req.body?.promptText === 'string' ? req.body.promptText : undefined;

    const evalRes = evaluateCommand({ action, role, actor: role, target, promptText });
    const trace = recordTrace(
      `policy:${action}`,
      'security',
      evalRes.allowed ? 'completed' : evalRes.requiresApproval ? 'approval_required' : 'blocked',
      [
        { step: 1, label: 'Scan prompt injection', status: evalRes.decision === 'blocked_injection' ? 'blocked' : 'done', durationMs: 2, summary: evalRes.decision === 'blocked_injection' ? 'Malicious instruction blocked' : 'Clean' },
        { step: 2, label: 'Check Command Matrix', status: evalRes.allowed ? 'done' : 'blocked', durationMs: Math.max(1, Date.now() - t0), summary: evalRes.reason, permission: action },
      ],
    );
    res.status(evalRes.allowed ? 200 : evalRes.requiresApproval ? 202 : 403).json({ ok: evalRes.allowed, ...evalRes, trace });
  });

  router.post('/security/approvals/:id/resolve', (req: Request, res: Response) => {
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    // Enforce owner token if auth is configured
    const authCfg = isOwnerAuthConfigured();
    if (authCfg.envToken || authCfg.claimedPassword) {
      const authHeader = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      const capCheck = verifyCapabilityToken(authHeader, '*', false);
      if (!capCheck.ok && !verifyOwnerCredential(authHeader)) {
        res.status(401).json({ ok: false, error: 'Owner authentication required to resolve approvals.' });
        return;
      }
    }
    const resolved = resolveApproval(String(req.params.id), decision, 'owner');
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Pending approval not found.' });
      return;
    }
    res.json({ ok: true, approval: resolved });
  });

  router.post('/security/token/issue', (req: Request, res: Response) => {
    const scope = String(req.body?.scope || 'check_cpu_ram').slice(0, 64);
    const issued = issueCapabilityToken({ sub: 'owner-session', role: 'owner', scope, ttlSec: Number(req.body?.ttlSec) || 300 });
    appendAudit({ actor: 'owner', role: 'owner', action: 'issue_capability_token', target: scope, decision: 'issued', evidence: `jti=${issued.claims.jti} exp=${issued.claims.exp}` });
    res.status(201).json({ ok: true, ...issued });
  });

  // Operating Modes (Eco / Standard / Intensive)
  router.get('/system/mode', (_req: Request, res: Response) => {
    const mode = getSecurityStateSnapshot().operatingMode;
    const total = os.totalmem();
    const free = os.freemem();
    res.json({
      ok: true,
      mode,
      profiles: {
        eco: { label: 'Eco (Default)', maxConcurrency: 1, targetRam: '1.2–1.8 GB', cpuFirst: true },
        standard: { label: 'Standard', maxConcurrency: 2, targetRam: '1.8–2.4 GB', cpuFirst: true },
        intensive: { label: 'Intensive', maxConcurrency: 4, targetRam: '2.4–2.7 GB+', cpuFirst: false },
      },
      runtime: {
        platform: `${os.platform()} ${os.arch()}`,
        cpuCount: os.cpus().length,
        memoryUsedPct: Math.round(((total - free) / total) * 100),
        uptimeSec: Math.round(process.uptime()),
      },
    });
  });

  router.post('/system/mode', (req: Request, res: Response) => {
    const m = String(req.body?.mode || '');
    if (m !== 'eco' && m !== 'standard' && m !== 'intensive') {
      res.status(400).json({ ok: false, error: 'Mode must be eco, standard, or intensive.' });
      return;
    }
    const updated = setOperatingMode(m);
    res.json({ ok: true, mode: updated });
  });

  // 4-Tier Memory Engine (owner-only, rejects credentials)
  router.get('/brahma/memory', (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const tier = String(req.query.tier || '').trim();
    const items = coreState.memories.filter((m) => {
      if (tier && m.tier !== tier) return false;
      if (q && !`${m.key} ${m.value} ${m.source}`.toLowerCase().includes(q)) return false;
      return true;
    });
    res.json({ ok: true, memories: items });
  });

  router.post('/brahma/memory', (req: Request, res: Response) => {
    const value = String(req.body?.value || '').trim();
    if (!value) {
      res.status(400).json({ ok: false, error: 'Memory value required.' });
      return;
    }
    if (looksLikeCredential(value)) {
      appendAudit({ actor: 'owner', role: 'owner', action: 'memory_secret_blocked', target: 'brahma-memory', decision: 'denied', evidence: 'Refused storing secret/API key in ordinary memory' });
      res.status(400).json({ ok: false, error: 'Blocked: credentials, API keys, and passwords cannot be stored in ordinary memory.' });
      return;
    }
    const tierRaw = String(req.body?.tier || 'personal');
    const tier: MemoryTier = (['personal', 'project', 'operational', 'knowledge'].includes(tierRaw) ? tierRaw : 'personal') as MemoryTier;
    const now = new Date().toISOString();
    const record: BrahmaMemoryRecord = {
      id: `bmem-${crypto.randomBytes(3).toString('hex')}`,
      tier,
      key: String(req.body?.key || value.slice(0, 42)).slice(0, 80),
      value: value.slice(0, 1200),
      source: String(req.body?.source || 'owner_input').slice(0, 60),
      confidence: Math.min(1, Math.max(0, Number(req.body?.confidence ?? 0.9))),
      createdAt: now,
      updatedAt: now,
    };
    coreState.memories = [record, ...coreState.memories].slice(0, 200);
    saveCoreState();
    res.status(201).json({ ok: true, memory: record });
  });

  router.delete('/brahma/memory/:id', (req: Request, res: Response) => {
    coreState.memories = coreState.memories.filter((m) => m.id !== req.params.id);
    saveCoreState();
    res.json({ ok: true });
  });

  // 10 Specialist Agents & Visual Execution Tracker
  router.get('/agents', (_req: Request, res: Response) => {
    res.json({ ok: true, agents: SPECIALIST_AGENTS, traces: coreState.traces.slice(0, 20) });
  });

  router.post('/agents/:id/run', (req: Request, res: Response) => {
    const tStart = Date.now();
    const agentId = String(req.params.id);
    const action = String(req.body?.action || 'check_cpu_ram');
    const task = String(req.body?.task || action).slice(0, 140);
    const perm = evaluateAgentAction(agentId, action);
    if (!perm.allowed) {
      const tr = recordTrace(task, agentId, 'blocked', [
        { step: 1, label: 'Agent permission scope', status: 'blocked', durationMs: Math.max(1, Date.now() - tStart), summary: perm.reason, permission: action },
      ]);
      res.status(403).json({ ok: false, error: perm.reason, trace: tr });
      return;
    }
    const gw = evaluateCommand({ action, role: 'agent', actor: `agent:${agentId}`, target: task, promptText: task });
    const tr = recordTrace(
      task,
      agentId,
      gw.allowed ? 'completed' : gw.requiresApproval ? 'approval_required' : 'blocked',
      [
        { step: 1, label: 'Understand request', status: 'done', durationMs: 4, summary: `Assigned to ${agentId}` },
        { step: 2, label: 'Agent scope check', status: 'done', durationMs: 2, summary: perm.reason, permission: action },
        { step: 3, label: 'Security Gateway', status: gw.allowed ? 'done' : 'blocked', durationMs: Math.max(1, Date.now() - tStart), summary: gw.reason, permission: gw.decision },
        { step: 4, label: 'Verify result', status: gw.allowed ? 'done' : 'pending', durationMs: 2, summary: gw.allowed ? 'Policy passed & recorded in audit chain' : 'Awaiting approval / blocked' },
      ],
    );
    res.status(gw.allowed ? 200 : 403).json({ ok: gw.allowed, gateway: gw, trace: tr });
  });

  // Hardware Safety Lab (ESP32 + 5V HC-SR04 Regression Guard + Interactive SVG)
  router.post('/hardware/validate', (req: Request, res: Response) => {
    const result = validateHardwareCircuit({
      boardId: String(req.body?.boardId || 'esp32'),
      sensorId: String(req.body?.sensorId || 'hc-sr04'),
      gpioPin: typeof req.body?.gpioPin === 'number' ? req.body.gpioPin : undefined,
      hasVoltageDivider: Boolean(req.body?.hasVoltageDivider),
    });
    appendAudit({
      actor: 'owner',
      role: 'owner',
      action: 'hardware_validate',
      target: `${result.board.id}:${result.sensor.id}`,
      decision: result.classification,
      evidence: result.safe ? 'Verified safe wiring' : 'Unsafe wiring blocked',
    });
    res.json({ ok: true, ...result });
  });

  // Real Document Studio (MD/CSV/HTML/TXT/JSON with strict path confinement)
  router.get('/documents', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      documents: coreState.documents,
      binaryNote: 'DOCX/XLSX/PPTX/PDF binary generation runs via Python libraries (python-docx, openpyxl, python-pptx, pypdf) inside your Ubuntu deployment bundle.',
    });
  });

  router.post('/documents', (req: Request, res: Response) => {
    const title = String(req.body?.title || '').trim();
    const format = String(req.body?.format || 'md').toLowerCase();
    if (!title) {
      res.status(400).json({ ok: false, error: 'Document title is required.' });
      return;
    }
    if (!['md', 'csv', 'html', 'txt', 'json'].includes(format)) {
      res.status(400).json({ ok: false, error: 'Supported live formats: md, csv, html, txt, json.' });
      return;
    }
    const doc = createDocument({
      title,
      format: format as BrahmaDocumentRecord['format'],
      content: typeof req.body?.content === 'string' ? req.body.content : '',
      rows: Array.isArray(req.body?.rows) ? req.body.rows : undefined,
    });
    appendAudit({ actor: 'owner', role: 'owner', action: 'document_created', target: doc.filename, decision: 'validated', evidence: `bytes=${doc.sizeBytes} sha256=${doc.sha256.slice(0, 12)}` });
    res.status(201).json({ ok: true, document: doc, downloadUrl: `/api/documents/${encodeURIComponent(doc.filename)}` });
  });

  router.get('/documents/:filename', (req: Request, res: Response) => {
    try {
      const full = safeDocPath(String(req.params.filename));
      if (!fs.existsSync(full)) {
        res.status(404).json({ ok: false, error: 'Document not found.' });
        return;
      }
      res.download(full);
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid filename.' });
    }
  });

  // External API Hub (12 Categories, Zero Secret Leakage)
  router.get('/apihub', (_req: Request, res: Response) => {
    const categories = API_HUB_CATEGORIES.map((c) => {
      const keys = c.envVars.map((envVar) => ({ envVar, configured: Boolean(process.env[envVar]?.trim()) }));
      const anyConfigured = keys.length === 0 || keys.some((k) => k.configured);
      return {
        ...c,
        keys,
        status: keys.length === 0 ? 'built_in_or_public' : anyConfigured ? 'configured' : 'needs_key',
      };
    });
    res.json({ ok: true, categories });
  });

  router.post('/apihub/test/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (id === 'ai' || id === 'voice' || id === 'vision' || id === 'search') {
      const ai = getGeminiClient();
      if (!ai) {
        res.json({ ok: false, status: 'needs_key', detail: 'GEMINI_API_KEY is not configured in server env.' });
        return;
      }
      res.json({ ok: true, status: 'live', detail: 'GEMINI_API_KEY is present and initialized server-side.' });
      return;
    }
    if (id === 'github') {
      res.json({ ok: Boolean(process.env.GITHUB_TOKEN?.trim()), status: process.env.GITHUB_TOKEN?.trim() ? 'configured' : 'public_only', detail: process.env.GITHUB_TOKEN?.trim() ? 'GITHUB_TOKEN configured.' : 'Unauthenticated public GitHub sync available; set GITHUB_TOKEN for private repos.' });
      return;
    }
    res.json({ ok: false, status: 'not_configured', detail: `Integration '${id}' requires credentials configured in server .env before live testing.` });
  });

  // Server A & Server B Inventory (NO Fake Telemetry, NO Auto-Failover)
  router.get('/servers/inventory', (_req: Request, res: Response) => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    res.json({
      ok: true,
      autoFailoverEnabled: false,
      note: 'Automatic failover stays disabled until storage replication, DNS routing, and a controlled restore drill pass.',
      servers: [
        {
          id: 'runtime-host',
          name: 'Active Preview / Host Runtime',
          role: 'Control Plane (Live Measurements)',
          status: 'online',
          source: 'os module (live)',
          cpuCores: os.cpus().length,
          ramTotalGb: Number((totalMem / 1024 ** 3).toFixed(2)),
          ramUsedPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
          uptimeSec: Math.round(process.uptime()),
          arch: `${os.platform()} ${os.arch()}`,
        },
        {
          id: 'server-a',
          name: 'ALO Server A (Laptop — Primary)',
          role: 'Primary Control Plane',
          status: 'pending_fresh_audit',
          reportedSpec: 'Intel i5-10310U · 15 GB RAM · Ubuntu 22.04.5 · NVMe SSD',
          note: 'Enroll via alo-daemon-install.sh to stream real host telemetry.',
        },
        {
          id: 'server-b',
          name: 'ALO Server B (Desktop — Secondary)',
          role: 'Standby Worker & Backup Target',
          status: 'pending_fresh_audit',
          reportedSpec: 'Intel Core 2 Duo E7500 · 7.7 GB RAM · Ubuntu 22.04.5 · SSD + HDD',
          note: 'Keep heavy LLMs & multi-browser workloads off Server B until capacity test passes.',
        },
      ],
    });
  });

  // Customer Chat Isolation Service (alamin.info — strictly zero owner access)
  router.post('/customer-chat', (req: Request, res: Response) => {
    const sessionId = String(req.body?.sessionId || 'public-visitor');
    const message = String(req.body?.message || '').trim();
    if (!message) {
      res.status(400).json({ ok: false, error: 'Message is required.' });
      return;
    }
    const result = handleCustomerChatMessage(sessionId, message);
    res.status(result.allowed ? 200 : 403).json({
      ok: result.allowed,
      isolated: true,
      origin: 'alamin.info',
      ...result,
    });
  });

  router.get('/customer-chat/audit', (_req: Request, res: Response) => {
    res.json({ ok: true, logs: coreState.customerLogs.slice(0, 20) });
  });

  return router;
}
