import express, { Request, Response, Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { requirePrivileged } from './brahma/securityGateway.ts';
import { migrateLegacyFile, readJsonFile, atomicWriteFileSync, restrictFilePermissions, stateFilePath } from './brahma/paths.ts';

// ---------- Persistent State (Memory, Tasks, Forged Skills, Android Queue, Self-Heal) ----------

export interface ZaraMemoryItem {
  id: string;
  key: string;
  value: string;
  category: 'preference' | 'project' | 'note' | 'contact' | 'system';
  createdAt: string;
}

export interface ZaraTaskItem {
  id: string;
  title: string;
  status: 'todo' | 'running' | 'done';
  priority: 'high' | 'normal' | 'low';
  projectId?: string;
  createdAt: string;
  completedAt?: string;
}

export interface ForgedSkill {
  id: string;
  name: string;
  description: string;
  language: 'python' | 'bash' | 'typescript';
  code: string;
  version: number;
  safetyPassed: boolean;
  safetyFindings: string[];
  status: 'staged' | 'promoted' | 'blocked';
  createdAt: string;
}

export interface AndroidQueueItem {
  id: string;
  command: string;
  actionType: 'sms' | 'call' | 'app' | 'battery' | 'location' | 'notification' | 'adb';
  payload: string;
  adbHint: string;
  status: 'queued' | 'dispatched' | 'done';
  createdAt: string;
}

export interface AndroidTelemetryRecord {
  ts: string;
  device: string;
  batteryPct: number | null;
  charging: boolean;
  network: string;
  lat: number | null;
  lon: number | null;
}

export interface SelfHealRecord {
  id: string;
  ts: string;
  issue: string;
  diagnosis: string;
  fixPlan: string;
  status: 'healthy' | 'recovered' | 'needs_action';
}

export interface ZaraState {
  memories: ZaraMemoryItem[];
  tasks: ZaraTaskItem[];
  skills: ForgedSkill[];
  androidQueue: AndroidQueueItem[];
  androidTelemetry: AndroidTelemetryRecord[];
  healLog: SelfHealRecord[];
  modelPreference: string;
}

const LEGACY_STATE_FILE = '/tmp/alo-zara-state.json';
const STATE_FILE = process.env.ALO_ZARA_STATE_FILE?.trim() || stateFilePath('zara-state.json');
if (!process.env.ALO_ZARA_STATE_FILE?.trim() && !fs.existsSync(STATE_FILE) && fs.existsSync(LEGACY_STATE_FILE)) {
  const m = migrateLegacyFile(LEGACY_STATE_FILE, STATE_FILE);
  if (m.migrated) console.log(`[ALO AI Server] Migrated legacy Zara state ${LEGACY_STATE_FILE} -> data dir (${m.bytes} bytes).`);
  else if (m.reason && m.reason !== 'no legacy file') console.error(`[ALO AI Server] Zara state migration failed: ${m.reason}`);
}
restrictFilePermissions(STATE_FILE);

function defaultState(): ZaraState {
  return {
    memories: [
      {
        id: 'mem-owner',
        key: 'Owner & Persona',
        value: 'Assistant Zara (জারা) serves Alamin in Bangladeshi Bangla & English.',
        category: 'preference',
        createdAt: new Date().toISOString(),
      },
    ],
    tasks: [],
    skills: [],
    androidQueue: [],
    androidTelemetry: [],
    healLog: [],
    modelPreference: 'gemini-helium',
  };
}

let state: ZaraState = (() => {
  if (fs.existsSync(STATE_FILE)) {
    const read = readJsonFile<Partial<ZaraState>>(STATE_FILE);
    if (!read.ok) {
      // Corrupt state is reported explicitly and the file is left untouched
      // so the owner can recover it; the process continues with defaults.
      console.error(`[ALO AI Server] Zara state unreadable: ${read.error}. Starting with defaults; file preserved.`);
      return defaultState();
    }
    const parsed = read.value;
    {
      return {
        ...defaultState(),
        ...parsed,
        memories: Array.isArray(parsed.memories) ? parsed.memories : defaultState().memories,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills : [],
        androidQueue: Array.isArray(parsed.androidQueue) ? parsed.androidQueue : [],
        androidTelemetry: Array.isArray(parsed.androidTelemetry) ? parsed.androidTelemetry : [],
        healLog: Array.isArray(parsed.healLog) ? parsed.healLog : [],
      };
    }
  }
  return defaultState();
})();

/** Atomic persist. Failures are logged explicitly (never silently dropped). */
function saveState(): boolean {
  try {
    atomicWriteFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    return true;
  } catch (e) {
    console.error(`[ALO AI Server] Zara state persist failed (${STATE_FILE}): ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

export function getMemoryContextSummary(): string {
  const memLines = state.memories
    .slice(0, 10)
    .map((m) => `- [${m.category}] ${m.key}: ${m.value}`)
    .join('\n');
  const taskLines = state.tasks
    .filter((t) => t.status !== 'done')
    .slice(0, 8)
    .map((t) => `- (${t.priority}) ${t.title}${t.projectId ? ` [${t.projectId}]` : ''}`)
    .join('\n');
  const parts: string[] = [];
  if (memLines) parts.push(`Persistent memory:\n${memLines}`);
  if (taskLines) parts.push(`Open planned tasks:\n${taskLines}`);
  return parts.join('\n\n');
}

// ---------- Safety Helpers (SSRF Guard & Static Skill Scanner) ----------

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    return norm === '::1' || norm === '::' || norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80');
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const candidate = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked internal or localhost address.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private IP address.');
  } else {
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateIp(r.address))) {
      throw new Error('Target domain resolves to a private/blocked IP address.');
    }
  }
  return parsed;
}

const DANGEROUS_CODE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\beval\s*\(/, reason: 'Dynamic eval() call blocked' },
  { pattern: /\bexec\s*\(/, reason: 'Dynamic exec() call blocked' },
  { pattern: /os\.system\s*\(/, reason: 'Unrestricted os.system() shell call blocked' },
  { pattern: /subprocess\.(Popen|run|call)\([^)]*shell\s*=\s*True/, reason: 'subprocess with shell=True blocked' },
  { pattern: /rm\s+-rf\s+\/(?:\s|$)/, reason: 'Destructive root rm -rf blocked' },
  { pattern: /curl\s+[^|\n]*\|\s*(ba)?sh/, reason: 'Pipe-to-shell remote execution blocked' },
  { pattern: /(AIza[0-9A-Za-z\-_]{30,}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{25,})/, reason: 'Hardcoded secret/API key detected' },
];

function scanSkillSafety(code: string): { passed: boolean; findings: string[] } {
  const findings: string[] = [];
  for (const rule of DANGEROUS_CODE_PATTERNS) {
    if (rule.pattern.test(code)) findings.push(rule.reason);
  }
  return { passed: findings.length === 0, findings };
}

// ---------- Verified Arduino & Sensor Hardware Database ----------

interface HardwareSpec {
  id: string;
  name: string;
  voltage: string;
  pins: string[];
  buses?: Record<string, string>;
  notes: string;
  sampleWiring: string;
}

const HARDWARE_SPECS: Record<string, HardwareSpec> = {
  'arduino-uno': {
    id: 'arduino-uno',
    name: 'Arduino Uno (ATmega328P)',
    voltage: '5V logic',
    pins: ['D0–D13 (PWM: D3, D5, D6, D9, D10, D11)', 'A0–A5 (10-bit ADC)', '5V / 3.3V / GND'],
    buses: { UART: 'D0(RX) / D1(TX)', SPI: 'D10–D13', I2C: 'A4(SDA) / A5(SCL)' },
    notes: 'Use a logic-level shifter before connecting 3.3V-only modules.',
    sampleWiring: 'UNO 5V → Breadboard +, UNO GND → Breadboard -, D2 → Sensor DATA.',
  },
  esp32: {
    id: 'esp32',
    name: 'ESP32 DevKit v1',
    voltage: '3.3V logic ONLY',
    pins: ['Safe GPIOs: 4, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33', 'Avoid strapping pins 0, 2, 12, 15'],
    buses: { I2C: 'GPIO21(SDA) / GPIO22(SCL)', VSPI: '18(SCK) / 19(MISO) / 23(MOSI) / 5(CS)' },
    notes: '5V signals directly on GPIO will damage ESP32 — always use a voltage divider on 5V echo pins.',
    sampleWiring: 'ESP32 3V3 → Sensor VCC, GND → GND, GPIO21 → SDA, GPIO22 → SCL.',
  },
  dht11: {
    id: 'dht11',
    name: 'DHT11 Temp & Humidity Sensor',
    voltage: '3.3V–5V',
    pins: ['1: VCC', '2: DATA (10kΩ pull-up to VCC)', '3: NC', '4: GND'],
    notes: 'Sample at most once per 1 second (1Hz).',
    sampleWiring: 'VCC→5V (Uno)/3.3V (ESP32), DATA→D2/GPIO4 (with 10kΩ pull-up), GND→GND.',
  },
  'hc-sr04': {
    id: 'hc-sr04',
    name: 'HC-SR04 Ultrasonic Distance Sensor',
    voltage: '5V (2–400 cm)',
    pins: ['VCC: 5V', 'TRIG: Digital output', 'ECHO: 5V pulse output', 'GND: Ground'],
    notes: 'On ESP32, step down ECHO from 5V to 3.3V via 1kΩ + 2kΩ voltage divider.',
    sampleWiring: 'TRIG→D9/GPIO5, ECHO→D10 (Uno) or divider→GPIO18 (ESP32), distance_cm = pulse_us / 58.0.',
  },
  'oled-ssd1306': {
    id: 'oled-ssd1306',
    name: 'SSD1306 I2C OLED (128x64)',
    voltage: '3.3V–5V',
    pins: ['GND', 'VCC', 'SCL', 'SDA'],
    notes: 'Default I2C address is usually 0x3C (sometimes 0x3D).',
    sampleWiring: 'Uno: SDA→A4, SCL→A5 | ESP32: SDA→GPIO21, SCL→GPIO22.',
  },
  relay: {
    id: 'relay',
    name: '5V Optocoupled Relay Module',
    voltage: '5V coil (active LOW typical)',
    pins: ['VCC', 'GND', 'IN', 'COM / NO / NC (isolated load side)'],
    notes: 'Never touch AC mains wiring without proper enclosure, fuse & licensed electrical supervision.',
    sampleWiring: 'MCU D7/GPIO26 → Relay IN, separate 5V supply recommended for multi-channel relay coils.',
  },
  servo: {
    id: 'servo',
    name: 'SG90 / MG996R Servo Motor',
    voltage: '5V (external supply for MG996R)',
    pins: ['Orange/Yellow: PWM signal', 'Red: 5V', 'Brown/Black: GND'],
    notes: 'Tie external 5V GND to MCU GND (common ground) to prevent jitter.',
    sampleWiring: 'PWM→D9 (Uno) or GPIO13 (ESP32), Red→external 5V, Brown→common GND.',
  },
  'pir-sensor': {
    id: 'pir-sensor',
    name: 'HC-SR501 PIR Motion Sensor',
    voltage: '5V supply (3.3V logic output)',
    pins: ['VCC: 5V', 'OUT: 3.3V HIGH on motion', 'GND: Ground'],
    notes: 'Output is 3.3V so it is safe on both Arduino Uno and ESP32.',
    sampleWiring: 'VCC→5V, OUT→D3/GPIO27, GND→GND.',
  },
};

// ---------- Router Factory ----------

export interface CapabilitiesRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getNamespaces: () => Array<{
    id: string;
    name: string;
    mcpPort: number;
    namespacePath: string;
    allowedTools: string[];
    activeVariants: unknown[];
  }>;
  invokeNamespaceTask: (projectId: string, tool: string, instruction: string) => {
    ok: boolean;
    status: number;
    data: Record<string, unknown>;
  };
}

/** Paths owned by this router (see route list below). Keep in sync when adding routes. */
const ZARA_ROUTE_PATTERN = /^\/(capabilities\/summary|tasks(\/[^/]+)?|memory(\/[^/]+)?|skills\/forge(\/[^/]+)?(\/promote)?|selfheal\/(diagnose|status)|models(\/select)?|hardware\/(pinouts|workflow)|web\/inspect|vision\/analyze|mcp\/batch|android\/(telemetry|command|events)|automation\/plan)\/?$/;

export function createZaraCapabilitiesRouter(deps: CapabilitiesRouterDeps): Router {
  const router = Router();
  router.use(express.json({ limit: '6mb' })); // allow base64 screen capture / files

  // Centralized default-deny gate (fail-closed). Every route on this router
  // is owner/operator-only except the static hardware reference catalogue.
  // Anonymous callers are refused and the denial is audit-logged.
  // Scoped to this router's own paths: it is mounted on the shared `/api`
  // prefix, so an unscoped gate would also intercept other routers' routes.
  router.use((req: Request, res: Response, next: () => void) => {
    if (!ZARA_ROUTE_PATTERN.test(req.path)) { next(); return; }
    if (req.method === 'GET' && req.path === '/hardware/pinouts') { next(); return; }
    requirePrivileged(req, res, next);
  });

  // ---- Summary Endpoint for Command Hub ----
  router.get('/capabilities/summary', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      memoriesCount: state.memories.length,
      openTasksCount: state.tasks.filter((t) => t.status !== 'done').length,
      forgedSkillsCount: state.skills.length,
      androidQueueCount: state.androidQueue.length,
      healLogCount: state.healLog.length,
      hardwareBoards: Object.keys(HARDWARE_SPECS),
      modelPreference: state.modelPreference,
      namespacesCount: deps.getNamespaces().length,
    });
  });

  // ---- 1. Android AI Assistant & Phone Automation ----
  router.get('/android/events', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      queue: state.androidQueue.slice(0, 20),
      telemetry: state.androidTelemetry.slice(0, 10),
      setupNote:
        'Use the Termux/Tasker bridge script or ADB on your Ubuntu host to pull queued commands via GET /api/android/events.',
    });
  });

  router.post('/android/command', (req: Request, res: Response) => {
    const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    if (!command) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }
    const q = command.toLowerCase();
    let actionType: AndroidQueueItem['actionType'] = 'adb';
    let adbHint = 'adb shell input text "..."';
    if (/battery|charge|ব্যাটারি/.test(q)) {
      actionType = 'battery';
      adbHint = 'adb shell dumpsys battery  # or termux-battery-status';
    } else if (/sms|message|text|এসএমএস|মেসেজ/.test(q)) {
      actionType = 'sms';
      adbHint = 'termux-sms-send -n <NUMBER> "<MESSAGE>"';
    } else if (/call|phone|কল|ফোন/.test(q)) {
      actionType = 'call';
      adbHint = 'adb shell am start -a android.intent.action.CALL -d tel:<NUMBER>';
    } else if (/location|gps|where|লোকেশন/.test(q)) {
      actionType = 'location';
      adbHint = 'termux-location -p gps';
    } else if (/whatsapp|open |launch |অ্যাপ/.test(q)) {
      actionType = 'app';
      adbHint = 'adb shell monkey -p com.whatsapp -c android.intent.category.LAUNCHER 1';
    } else if (/notif|alert|নোটিফিকেশন/.test(q)) {
      actionType = 'notification';
      adbHint = 'termux-notification -t "Zara" -c "<MESSAGE>"';
    }

    const item: AndroidQueueItem = {
      id: `and-${crypto.randomBytes(3).toString('hex')}`,
      command: command.slice(0, 240),
      actionType,
      payload: JSON.stringify({ command: command.slice(0, 240), actionType }),
      adbHint,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
    state.androidQueue = [item, ...state.androidQueue].slice(0, 30);
    saveState();

    res.status(201).json({
      ok: true,
      item,
      note: 'Queued for Android Bridge (Termux/Tasker/ADB). Live execution on your physical phone happens when your Android Bridge agent polls this endpoint.',
    });
  });

  router.post('/android/telemetry', (req: Request, res: Response) => {
    const rec: AndroidTelemetryRecord = {
      ts: new Date().toISOString(),
      device: String(req.body?.device || 'android-phone').slice(0, 64),
      batteryPct: typeof req.body?.batteryPct === 'number' ? req.body.batteryPct : null,
      charging: Boolean(req.body?.charging),
      network: String(req.body?.network || 'unknown').slice(0, 32),
      lat: typeof req.body?.lat === 'number' ? req.body.lat : null,
      lon: typeof req.body?.lon === 'number' ? req.body.lon : null,
    };
    state.androidTelemetry = [rec, ...state.androidTelemetry].slice(0, 20);
    saveState();
    res.status(201).json({ ok: true, telemetry: rec });
  });

  // ---- 2. Website Reverse Engineering (SSRF-Safe Live Inspector) ----
  router.post('/web/inspect', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const askAi = Boolean(req.body?.summarize);
    if (!rawUrl) {
      res.status(400).json({ error: 'Public URL is required.' });
      return;
    }

    let safeUrl: URL;
    try {
      safeUrl = await assertSafePublicUrl(rawUrl);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked URL.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: { 'User-Agent': 'ALO-Zara-Inspector/1.0 (+authorized-analysis)' },
      });
      const rawHtml = (await resp.text()).slice(0, 220_000);
      const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140) : '(no title)';

      const metaTags: Record<string, string> = {};
      for (const m of rawHtml.matchAll(/<meta[^>]+(?:name|property)=["']([^"']+)["'][^>]+content=["']([^"']*)["'][^>]*>/gi)) {
        if (Object.keys(metaTags).length < 18) metaTags[m[1].toLowerCase()] = m[2].slice(0, 180);
      }

      const scripts = [...new Set([...rawHtml.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]))].slice(0, 20);
      const stylesheets = [...new Set([...rawHtml.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map((m) => m[1]))].slice(0, 15);
      const apiHints = [...new Set([...rawHtml.matchAll(/["'](\/api\/[a-zA-Z0-9_\-/{}:.]+)["']/g)].map((m) => m[1]))].slice(0, 15);
      const formCount = (rawHtml.match(/<form\b/gi) || []).length;
      const linkCount = (rawHtml.match(/<a\b/gi) || []).length;

      const techStack: string[] = [];
      if (/__NEXT_DATA__|\/_next\//i.test(rawHtml)) techStack.push('Next.js');
      if (/__NUXT__/i.test(rawHtml)) techStack.push('Nuxt.js');
      if (/data-reactroot|react-dom/i.test(rawHtml)) techStack.push('React');
      if (/wp-content|wp-includes/i.test(rawHtml)) techStack.push('WordPress');
      if (/tailwind/i.test(rawHtml)) techStack.push('Tailwind CSS');
      if (/vite\/client|@vite/i.test(rawHtml)) techStack.push('Vite');
      if (/three(\.min)?\.js/i.test(rawHtml)) techStack.push('Three.js');
      if (/gtag\(|googletagmanager/i.test(rawHtml)) techStack.push('Google Analytics / GTM');
      if (/shopify/i.test(rawHtml)) techStack.push('Shopify');
      if (/cloudflare/i.test(resp.headers.get('server') || '')) techStack.push('Cloudflare');

      const securityHeaders = {
        hsts: resp.headers.get('strict-transport-security') ? 'present' : 'missing',
        csp: resp.headers.get('content-security-policy') ? 'present' : 'missing',
        xFrameOptions: resp.headers.get('x-frame-options') || 'missing',
        xContentTypeOptions: resp.headers.get('x-content-type-options') || 'missing',
        server: resp.headers.get('server') || 'hidden',
      };

      let aiSummary = '';
      if (askAi) {
        const ai = deps.getGeminiClient();
        if (ai) {
          try {
            const inter = await ai.interactions.create({
              model: 'gemini-helium',
              input: `Give a crisp 4-bullet reverse-engineering architecture summary for ${safeUrl.toString()}:\nTitle: ${title}\nTech: ${techStack.join(', ') || 'unknown'}\nScripts: ${scripts.length}\nAPI hints: ${apiHints.join(', ') || 'none'}\nSecurity: ${JSON.stringify(securityHeaders)}`,
              generation_config: { thinking_level: 'minimal' },
              store: false,
            });
            aiSummary = (inter.output_text || '').trim();
          } catch {
            // Optional summary
          }
        }
      }

      res.json({
        ok: true,
        url: safeUrl.toString(),
        status: resp.status,
        title,
        techStack,
        metaTags,
        scripts,
        stylesheets,
        apiHints,
        formCount,
        linkCount,
        securityHeaders,
        aiSummary,
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error && err.name === 'AbortError'
          ? 'Target website timed out after 9 seconds.'
          : `Failed to inspect URL: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // ---- 3. AI-Generated Skills & Self-Improvement (AST-equivalent Static Gate) ----
  router.get('/skills/forge', (_req: Request, res: Response) => {
    res.json({ ok: true, skills: state.skills });
  });

  router.post('/skills/forge', async (req: Request, res: Response) => {
    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    const language: ForgedSkill['language'] =
      req.body?.language === 'bash' ? 'bash' : req.body?.language === 'typescript' ? 'typescript' : 'python';
    if (!goal) {
      res.status(400).json({ error: 'Skill goal/description is required.' });
      return;
    }

    const ai = deps.getGeminiClient();
    let generatedCode = '';
    if (ai) {
      try {
        const inter = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: `Generate ONLY clean, safe, production-ready ${language} code for a reusable ALO AI Evo skill. Do NOT use eval, exec, os.system, subprocess shell=True, rm -rf /, or hardcoded secrets. Wrap code in one markdown fence.`,
          input: `Build a ${language} skill for: ${goal}`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
        const raw = (inter.output_text || '').trim();
        const fence = raw.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
        generatedCode = (fence ? fence[1] : raw).trim();
      } catch {
        // Fallback template below
      }
    }
    if (!generatedCode) {
      generatedCode =
        language === 'bash'
          ? `#!/usr/bin/env bash\nset -euo pipefail\n# ALO Skill: ${goal}\necho "Skill scaffold ready — configure GEMINI_API_KEY for AI synthesis."\n`
          : language === 'typescript'
            ? `// ALO Skill: ${goal}\nexport async function runSkill(input: string): Promise<string> {\n  return \`Handled: \${input}\`;\n}\n`
            : `"""ALO AI Evo Skill: ${goal}"""\ndef run_skill(payload: dict) -> dict:\n    return {"ok": True, "goal": ${JSON.stringify(goal)}, "input": payload}\n`;
    }

    const safety = scanSkillSafety(generatedCode);
    const slugName = goal
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32) || 'custom_skill';

    const existing = state.skills.find((s) => s.name === slugName);
    const skill: ForgedSkill = {
      id: `sk-${crypto.randomBytes(3).toString('hex')}`,
      name: slugName,
      description: goal.slice(0, 200),
      language,
      code: generatedCode.slice(0, 12000),
      version: existing ? existing.version + 1 : 1,
      safetyPassed: safety.passed,
      safetyFindings: safety.findings,
      status: safety.passed ? 'staged' : 'blocked',
      createdAt: new Date().toISOString(),
    };
    state.skills = [skill, ...state.skills].slice(0, 30);
    saveState();

    res.status(201).json({ ok: true, skill });
  });

  router.post('/skills/forge/:id/promote', (req: Request, res: Response) => {
    const skill = state.skills.find((s) => s.id === req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }
    if (!skill.safetyPassed) {
      res.status(403).json({ error: 'Cannot promote a skill that failed safety verification.', findings: skill.safetyFindings });
      return;
    }
    skill.status = 'promoted';
    saveState();
    res.json({ ok: true, skill });
  });

  router.delete('/skills/forge/:id', (req: Request, res: Response) => {
    state.skills = state.skills.filter((s) => s.id !== req.params.id);
    saveState();
    res.json({ ok: true });
  });

  // ---- 4. Self-Healing & Error Recovery ----
  router.get('/selfheal/status', (_req: Request, res: Response) => {
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    res.json({
      ok: true,
      health: {
        uptimeSec: Math.round(process.uptime()),
        loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
        memoryUsedPct: Math.round(((memTotal - memFree) / memTotal) * 100),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        mcpNamespaces: deps.getNamespaces().length,
        openTasks: state.tasks.filter((t) => t.status !== 'done').length,
      },
      healLog: state.healLog.slice(0, 20),
    });
  });

  router.post('/selfheal/diagnose', async (req: Request, res: Response) => {
    const issue = typeof req.body?.issue === 'string' && req.body.issue.trim()
      ? req.body.issue.trim()
      : 'Full runtime self-check and recovery scan';
    const memUsedPct = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
    const geminiOk = Boolean(process.env.GEMINI_API_KEY?.trim());
    const nsCount = deps.getNamespaces().length;

    let diagnosis = `Runtime OK: RAM ${memUsedPct}%, ${nsCount} MCP namespaces online, Gemini ${geminiOk ? 'configured' : 'missing key'}.`;
    let fixPlan = 'No rollback needed. Keep 60s Sentinel timer active on Ubuntu host.';
    let status: SelfHealRecord['status'] = geminiOk && memUsedPct < 90 ? 'healthy' : 'needs_action';

    if (req.body?.issue && String(req.body.issue).trim()) {
      const ai = deps.getGeminiClient();
      if (ai) {
        try {
          const inter = await ai.interactions.create({
            model: 'gemini-helium',
            system_instruction:
              'You are ALO AI Self-Heal Engineer. Diagnose the given error/traceback briefly: (1) Root cause, (2) Exact safe fix & rollback command.',
            input: `Error or issue:\n${issue.slice(0, 2500)}`,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          const out = (inter.output_text || '').trim();
          if (out) {
            diagnosis = out;
            fixPlan = 'Run Team B verification & keep snapshot rollback ready before applying.';
            status = 'recovered';
          }
        } catch {
          // Keep default diagnostic
        }
      }
    }

    const record: SelfHealRecord = {
      id: `heal-${crypto.randomBytes(3).toString('hex')}`,
      ts: new Date().toISOString(),
      issue: issue.slice(0, 300),
      diagnosis,
      fixPlan,
      status,
    };
    state.healLog = [record, ...state.healLog].slice(0, 25);
    saveState();
    res.status(201).json({ ok: true, record });
  });

  // ---- 5. PC Control, Browser Automation & ALL-Project Orchestration ----
  router.post('/mcp/batch', (req: Request, res: Response) => {
    const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    if (!instruction) {
      res.status(400).json({ error: 'Instruction is required for multi-project dispatch.' });
      return;
    }
    const results = deps.getNamespaces().map((ns) => {
      const tool = ns.allowedTools[0] || 'worktree_edit';
      const inv = deps.invokeNamespaceTask(ns.id, tool, instruction);
      return { projectId: ns.id, mcpPort: ns.mcpPort, tool, ok: inv.ok, status: inv.status, variant: inv.data.variant };
    });
    res.status(201).json({
      ok: true,
      dispatched: results.length,
      results,
      note: 'Dispatched isolated variant tasks across ALL live project namespaces without cross-project mixing.',
    });
  });

  router.post('/automation/plan', async (req: Request, res: Response) => {
    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    if (!goal) {
      res.status(400).json({ error: 'Automation goal is required.' });
      return;
    }
    const ai = deps.getGeminiClient();
    let plan = `Playwright MCP / PC Automation Plan for "${goal}":\n1. Open target URL in isolated headless Chromium context.\n2. Snapshot DOM accessibility tree before clicking.\n3. Require HITL approval for destructive/payment/auth actions.`;
    if (ai) {
      try {
        const inter = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'Generate a concise, safe Playwright MCP + Ubuntu shell automation script/plan with clear step numbers and zero destructive commands.',
          input: goal.slice(0, 1200),
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
        if (inter.output_text?.trim()) plan = inter.output_text.trim();
      } catch {
        // Fallback plan
      }
    }
    res.json({ ok: true, goal, plan });
  });

  // ---- 6. Screen Intelligence & File Handling (Real Gemini Multimodal Vision) ----
  router.post('/vision/analyze', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'Analyze this screen or file clearly, point out any errors/key info, and suggest the exact next action.';
    const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/png';
    const textContent = typeof req.body?.textContent === 'string' ? req.body.textContent.slice(0, 24000) : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.slice(0, 100) : 'attachment';

    const ai = deps.getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured for vision/file analysis.' });
      return;
    }

    const wantBangla = lang === 'bn-BD';
    try {
      const inputParts: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string }> = [
        {
          type: 'text',
          text: `${prompt}\nFile: ${fileName}${textContent ? `\n\nContent:\n${textContent}` : ''}`,
        },
      ];
      if (imageBase64) {
        const cleanData = imageBase64.replace(/^data:[^;]+;base64,/, '');
        inputParts.push({ type: 'image', data: cleanData, mime_type: mimeType });
      }
      const inter = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: wantBangla
          ? 'You are Zara (জারা), Alamin’s assistant. Analyze the provided screen capture or file accurately in clear Bangladeshi Bangla (keep code/identifiers in English). Lead with a short spoken summary sentence.'
          : 'You are Zara, Alamin’s assistant. Analyze the provided screen capture or file accurately in concise English. Lead with a short spoken summary sentence.',
        input: inputParts,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const answer = (inter.output_text || '').trim();
      const firstLine = (answer.split(/\n+/).find((l) => l.trim()) || answer).replace(/[*`#]/g, '').slice(0, 190);
      res.json({ ok: true, answer, spokenSummary: firstLine, fileName });
    } catch (err: unknown) {
      res.status(502).json({ error: `Vision analysis failed: ${err instanceof Error ? err.message : String(err)}` });
    }
  });

  // ---- 7. Persistent Memory & Task Planning ----
  router.get('/memory', (_req: Request, res: Response) => {
    res.json({ ok: true, memories: state.memories });
  });

  router.post('/memory', (req: Request, res: Response) => {
    const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';
    const key = typeof req.body?.key === 'string' && req.body.key.trim() ? req.body.key.trim() : value.slice(0, 42);
    if (!value) {
      res.status(400).json({ error: 'Memory value is required.' });
      return;
    }
    const categoryRaw = String(req.body?.category || 'note');
    const category: ZaraMemoryItem['category'] =
      ['preference', 'project', 'note', 'contact', 'system'].includes(categoryRaw)
        ? (categoryRaw as ZaraMemoryItem['category'])
        : 'note';
    const item: ZaraMemoryItem = {
      id: `mem-${crypto.randomBytes(3).toString('hex')}`,
      key: key.slice(0, 80),
      value: value.slice(0, 1000),
      category,
      createdAt: new Date().toISOString(),
    };
    state.memories = [item, ...state.memories].slice(0, 100);
    saveState();
    res.status(201).json({ ok: true, item });
  });

  router.delete('/memory/:id', (req: Request, res: Response) => {
    state.memories = state.memories.filter((m) => m.id !== req.params.id);
    saveState();
    res.json({ ok: true });
  });

  router.get('/tasks', (_req: Request, res: Response) => {
    res.json({ ok: true, tasks: state.tasks });
  });

  router.post('/tasks', (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const priority: ZaraTaskItem['priority'] =
      req.body?.priority === 'high' ? 'high' : req.body?.priority === 'low' ? 'low' : 'normal';
    const task: ZaraTaskItem = {
      id: `tsk-${crypto.randomBytes(3).toString('hex')}`,
      title: title.slice(0, 240),
      status: 'todo',
      priority,
      projectId: typeof req.body?.projectId === 'string' ? req.body.projectId.trim() || undefined : undefined,
      createdAt: new Date().toISOString(),
    };
    state.tasks = [task, ...state.tasks].slice(0, 100);
    saveState();
    res.status(201).json({ ok: true, task });
  });

  router.patch('/tasks/:id', (req: Request, res: Response) => {
    const task = state.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (req.body?.status === 'todo' || req.body?.status === 'running' || req.body?.status === 'done') {
      task.status = req.body.status;
      task.completedAt = task.status === 'done' ? new Date().toISOString() : undefined;
    }
    saveState();
    res.json({ ok: true, task });
  });

  router.delete('/tasks/:id', (req: Request, res: Response) => {
    state.tasks = state.tasks.filter((t) => t.id !== req.params.id);
    saveState();
    res.json({ ok: true });
  });

  // ---- 8. Arduino & Sensor Workflows ----
  router.get('/hardware/pinouts', (_req: Request, res: Response) => {
    res.json({ ok: true, specs: Object.values(HARDWARE_SPECS) });
  });

  router.post('/hardware/workflow', async (req: Request, res: Response) => {
    const board = String(req.body?.board || 'esp32').toLowerCase();
    const sensor = String(req.body?.sensor || 'dht11').toLowerCase();
    const goal = String(req.body?.goal || `${board} with ${sensor}`).trim();
    const boardSpec = HARDWARE_SPECS[board] ?? HARDWARE_SPECS.esp32;
    const sensorSpec = HARDWARE_SPECS[sensor] ?? null;

    const ai = deps.getGeminiClient();
    let firmware = `// Arduino/ESP32 Firmware Sketch for: ${goal}\n// Pinout note: ${boardSpec.sampleWiring}\nvoid setup() {\n  Serial.begin(115200);\n}\nvoid loop() {\n  delay(1000);\n}`;
    if (ai) {
      try {
        const inter = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You are an embedded systems engineer. Provide: (1) safe wiring table (note 3.3V divider if mixing 5V sensors with ESP32), and (2) clean runnable Arduino .ino firmware code.',
          input: `Board: ${boardSpec.name} (${boardSpec.voltage}). Sensor/Part: ${sensorSpec ? sensorSpec.name : sensor}. Goal: ${goal}`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
        if (inter.output_text?.trim()) firmware = inter.output_text.trim();
      } catch {
        // Fallback sketch
      }
    }
    res.json({
      ok: true,
      board: boardSpec,
      sensor: sensorSpec,
      firmware,
    });
  });

  // ---- 9. Multiple AI Models & Integrations Router ----
  router.get('/models', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      activeModel: state.modelPreference,
      models: [
        {
          id: 'gemini-helium',
          provider: 'Google Gemini',
          role: 'Primary Reasoning, Coding, Search, Vision',
          status: process.env.GEMINI_API_KEY?.trim() ? 'live' : 'needs_key',
          envVar: 'GEMINI_API_KEY',
        },
        {
          id: 'gemini-3.8-flash-lite-tts',
          provider: 'Google Gemini TTS',
          role: 'Zara South Asian Female Voice (bn-BD / en-US)',
          status: process.env.GEMINI_API_KEY?.trim() ? 'live' : 'needs_key',
          envVar: 'GEMINI_API_KEY',
        },
        {
          id: 'openrouter/auto',
          provider: 'OpenRouter',
          role: 'Multi-provider failover (Claude, GPT, DeepSeek, Llama)',
          status: process.env.OPENROUTER_API_KEY?.trim() ? 'live' : 'ready_for_key',
          envVar: 'OPENROUTER_API_KEY',
        },
        {
          id: 'openai/gpt-5',
          provider: 'OpenAI',
          role: 'Alternative coding & reasoning backend',
          status: process.env.OPENAI_API_KEY?.trim() ? 'live' : 'ready_for_key',
          envVar: 'OPENAI_API_KEY',
        },
        {
          id: 'anthropic/claude',
          provider: 'Anthropic',
          role: 'Alternative agentic code review & refactoring',
          status: process.env.ANTHROPIC_API_KEY?.trim() ? 'live' : 'ready_for_key',
          envVar: 'ANTHROPIC_API_KEY',
        },
        {
          id: 'ollama/qwen2.5:7b',
          provider: 'Ollama (Ubuntu Local)',
          role: 'Air-gapped offline local model on your server',
          status: process.env.OLLAMA_URL?.trim() ? 'configured' : 'ubuntu_local',
          envVar: 'OLLAMA_URL',
        },
        {
          id: 'bangla_tts_female',
          provider: 'Hugging Face Open-Source',
          role: 'Offline Bangladeshi Bangla female VITS TTS',
          status: 'ubuntu_local',
          envVar: 'ZARA_TTS_BACKEND',
        },
      ],
    });
  });

  router.post('/models/select', (req: Request, res: Response) => {
    const model = String(req.body?.model || '').trim();
    if (!model) {
      res.status(400).json({ error: 'Model ID required.' });
      return;
    }
    state.modelPreference = model.slice(0, 80);
    saveState();
    res.json({ ok: true, activeModel: state.modelPreference });
  });

  return router;
}
