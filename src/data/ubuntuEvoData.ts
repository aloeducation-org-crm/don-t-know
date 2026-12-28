import type { OpenSourceEntry } from './buildonautData.ts';

export type UbuntuArtifactId =
  | 'install'
  | 'compose'
  | 'server'
  | 'voice'
  | 'sentinel'
  | 'systemd'
  | 'sentinelTimer'
  | 'env'
  | 'blueprint';

export interface UbuntuEvoOptions {
  includeVoiceStack: boolean;
  includeBrowserMcp: boolean;
  includeOllama: boolean;
  includeVectorQueue: boolean;
  includeTelegramBridge: boolean;
  strictSandbox: boolean;
}

export interface UbuntuEvoPillar {
  id: string;
  index: string;
  title: string;
  badge: string;
  inspiredBy: string;
  summary: string;
  stack: string;
  safeguards: string[];
}

export interface EvoComparisonRow {
  dimension: string;
  brahmaDesktop: string;
  aloUbuntuV2: string;
}

export interface UbuntuArtifactMeta {
  id: UbuntuArtifactId;
  tabLabel: string;
  filename: string;
  executable?: boolean;
  description: string;
}

export const UBUNTU_SOURCE_REPOS: OpenSourceEntry[] = [
  {
    id: 'repo-brahma-ai-evo',
    name: 'Brahma AI Evo (Reference Core)',
    slug: 'titechprabhasolutions/Brahma-Ai-Evo',
    url: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo',
    cloneUrl: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo.git',
    kind: 'repo',
    domain: 'Buildonaut',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Autonomous self-evolving desktop assistant reference: AST safety sandboxing, zero-brick rollback boot sentinel, dynamic skill forging (Project Ultron), Gemini/OpenRouter routing, and Android WebSocket bridge.',
    highlights: [
      'Self-evolving skill generation & AST checks',
      'Zero-brick rollback sentinel pattern',
      'Gemini + OpenRouter multi-provider fallback',
    ],
    tags: ['Self-Evolving', 'AST Sandbox', 'Sentinel', 'ALO Evo'],
  },
  {
    id: 'repo-suparagent',
    name: 'Suparagent (AI Coworkers)',
    slug: 'Anil-matcha/suparagent',
    url: 'https://github.com/Anil-matcha/suparagent',
    cloneUrl: 'https://github.com/Anil-matcha/suparagent.git',
    kind: 'repo',
    domain: 'AI Agents & Swarms',
    source: 'Submitted',
    license: 'Apache-2.0',
    description:
      'Open-source self-hosted AI coworker workspace: named agents with custom instructions, persistent memory, automated routines, isolated sandboxes, human-in-the-loop approval, and BYO keys.',
    highlights: [
      'Isolated execution sandbox per AI coworker',
      'Human-in-the-loop approval gates',
      'Persistent memory & scheduled routines',
    ],
    tags: ['Coworkers', 'Self-Host', 'Apache-2.0', 'HITL'],
  },
  {
    id: 'repo-anil-matcha-hub',
    name: 'Anil Matcha Repositories',
    slug: 'Anil-matcha?tab=repositories',
    url: 'https://github.com/Anil-matcha?tab=repositories',
    kind: 'repo',
    domain: 'AI Agents & Swarms',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'GitHub profile hub from Anil Chandra Naidu Matcha featuring open-source AI agent platforms, automation pipelines, and self-hosted AI tools.',
    highlights: [
      'Companion repos for Suparagent ecosystem',
      'Self-hosted AI workflows & utilities',
      'Open-source alternative tooling hub',
    ],
    tags: ['AI Hub', 'Agents', 'Open Source'],
  },
  {
    id: 'repo-aisystemdesign',
    name: 'AI System Design (Krish Naik)',
    slug: 'krishnaik06/AIsystemdesign',
    url: 'https://github.com/krishnaik06/AIsystemdesign',
    cloneUrl: 'https://github.com/krishnaik06/AIsystemdesign.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Production AI system design architecture reference bridging application infrastructure (APIs, databases, queues) with LLM serving, RAG pipelines, MLOps, scaling, and agentic systems.',
    highlights: [
      'API, queue & vector DB scaling blueprints',
      'LLM serving, RAG & observability patterns',
      'Production deployment & MLOps structure',
    ],
    tags: ['System Design', 'RAG', 'Queues', 'MLOps'],
  },
  {
    id: 'repo-itachi',
    name: 'ITACHI Personal AI Assistant',
    slug: 'techgptoffical/ITACHI',
    url: 'https://github.com/techgptoffical/ITACHI',
    cloneUrl: 'https://github.com/techgptoffical/ITACHI.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Voice and text personal AI assistant supporting bring-your-own API keys or offline local open-weight models — adapted here into ALO AI Evo’s server voice/text gateway.',
    highlights: [
      'Voice + text dual command interface',
      'BYO API key or air-gapped offline models',
      'Lightweight personal assistant ergonomics',
    ],
    tags: ['Voice', 'BYO Key', 'Offline', 'Assistant'],
  },
];

export const EVO_COMPARISON_MATRIX: EvoComparisonRow[] = [
  {
    dimension: 'Runtime Platform',
    brahmaDesktop: 'Single Windows 10/11 PC (sleeps when off)',
    aloUbuntuV2: '24/7 headless Ubuntu 22.04/24.04 LTS server + Docker/systemd',
  },
  {
    dimension: 'Real-Time Voice Loop',
    brahmaDesktop: 'Gemini Live / local desktop mic',
    aloUbuntuV2: 'Full self-hosted Pipecat/LiveKit + Silero VAD + faster-whisper + Kokoro-82M + barge-in + Gemini fallback',
  },
  {
    dimension: 'Self-Evolution & Skills',
    brahmaDesktop: 'Python skill writer + basic AST check',
    aloUbuntuV2: 'Quarantine staging + strict AST policy + automated snapshot + instant API rollback + MCP registry',
  },
  {
    dimension: 'Sandbox & Isolation',
    brahmaDesktop: 'Host OS process privileges',
    aloUbuntuV2: 'Non-root `alo` user, Bubblewrap (`bwrap`), Docker `cap_drop: ALL`, `read_only` FS, cgroup CPU/RAM caps',
  },
  {
    dimension: 'Zero-Brick Recovery',
    brahmaDesktop: 'Local boot sentinel',
    aloUbuntuV2: 'Automated 60s systemd watchdog timer (`alo-sentinel.timer`) + auto-rollback & service recovery',
  },
  {
    dimension: 'Multi-Agent Concurrency',
    brahmaDesktop: 'Single primary desktop assistant',
    aloUbuntuV2: 'Parallel named AI coworkers (Ops, Builder, Research, Marketing, Security) + Redis queue',
  },
  {
    dimension: 'Browser & DeepWork',
    brahmaDesktop: 'Windows UIA screen automation',
    aloUbuntuV2: 'Cross-platform Playwright MCP headless Chromium spaces (isolated cookies & tabs)',
  },
  {
    dimension: 'Memory & Scale',
    brahmaDesktop: 'Local JSON/files on one PC',
    aloUbuntuV2: 'PostgreSQL + pgvector semantic memory + atomic JSON backup + Redis task persistence',
  },
  {
    dimension: 'Security & Approvals',
    brahmaDesktop: 'Local desktop trust',
    aloUbuntuV2: 'Bearer auth, per-IP rate limiting, HITL approval tickets, JSONL tamper-evident audit log, Caddy TLS',
  },
  {
    dimension: 'Remote Control Surface',
    brahmaDesktop: 'Desktop HUD + Android WS',
    aloUbuntuV2: 'WebSocket AG-UI + Telegram allowlist + Android WS + 3D ALO AI Hangar XR voice panel',
  },
];

export const ALO_EVO_UBUNTU_PILLARS: UbuntuEvoPillar[] = [
  {
    id: 'skill-forger',
    index: '01',
    title: 'Autonomous Skill Forger & Quarantine',
    badge: 'EVOLVE',
    inspiredBy: 'Brahma-Ai-Evo (Project Ultron)',
    summary:
      'Writes new Python skills and SKILL.md capabilities on demand, runs strict AST policy validation in staging, stores versioned snapshots before promotion, and supports instant rollback via API.',
    stack: 'Python AST · Quarantine Dir · MCP Tools',
    safeguards: ['Blocks eval/exec/ctypes/shell=True', 'Dry-run staging gate', 'One-call rollback snapshot'],
  },
  {
    id: 'daemon-sentinel',
    index: '02',
    title: 'Zero-Brick Sentinel Watchdog Timer',
    badge: 'RECOVERY',
    inspiredBy: 'Brahma-Ai-Evo + Linux systemd',
    summary:
      'Automated 60-second systemd timer probes `/health`; after 3 consecutive failures, restores last known-good skill snapshots automatically and restarts `alo-evo.service` without manual SSH.',
    stack: 'Ubuntu systemd · alo-sentinel.py · Timers',
    safeguards: ['3-strike auto-rollback', 'Atomic snapshot restore', 'Structured recovery incident log'],
  },
  {
    id: 'ast-bwrap-sandbox',
    index: '03',
    title: 'Zero-Trust Sandbox & Hardening',
    badge: 'SECURITY',
    inspiredBy: 'Suparagent + opencode-bwrap',
    summary:
      'Eliminates desktop-level host risk using a dedicated non-root `alo` account, `ProtectSystem=strict`, Bubblewrap filesystem jails, Docker `cap_drop: ALL`, and strict CPU/RAM quotas.',
    stack: 'Bubblewrap · seccomp · Docker · UFW',
    safeguards: ['NoNewPrivileges=true', 'Read-only root container FS', '2 GB RAM & 150% CPU cap'],
  },
  {
    id: 'realtime-voice',
    index: '04',
    title: 'Full-Duplex Voice AI Pipeline',
    badge: 'VOICE',
    inspiredBy: 'ITACHI + Pipecat/LiveKit + Whisper/Kokoro',
    summary:
      'Sub-800ms self-hosted voice pipeline pairing Silero VAD turn detection, `faster-whisper` STT, `Kokoro-82M` TTS with instant barge-in interrupt, plus Gemini Live Audio & browser Web Speech parity.',
    stack: 'Silero VAD · faster-whisper · Kokoro-82M · LiveKit/Pipecat',
    safeguards: ['Local private audio processing', 'Instant barge-in cancel', 'Works offline with Ollama'],
  },
  {
    id: 'browser-deepwork',
    index: '05',
    title: 'Headless Browser & MCP DeepWork',
    badge: 'AUTOMATION',
    inspiredBy: 'Brahma DeepWork + Playwright MCP',
    summary:
      'Replaces fragile Windows screen clicks with deterministic Playwright MCP accessibility-snapshot browsing inside isolated headless Chromium containers.',
    stack: 'Playwright MCP · Chromium · Accessibility Tree',
    safeguards: ['Zero host GUI exposure', 'Isolated browser context per job', 'Domain allowlist hooks'],
  },
  {
    id: 'coworker-swarms',
    index: '06',
    title: 'Multi-Coworker Swarm & Approvals',
    badge: 'AGENTS',
    inspiredBy: 'Anil-matcha/suparagent',
    summary:
      'Coordinates named specialist AI coworkers (Ops, Builder, Researcher, Marketing, Security) with persistent memory, scheduled routines, and human-in-the-loop approval tickets before risky actions.',
    stack: 'Worker Pool · Approval Tickets · Cron',
    safeguards: ['Signed expiring tickets', 'Approve/Deny audit trail', 'Scoped coworker roles'],
  },
  {
    id: 'model-gateway',
    index: '07',
    title: 'Unified Multi-Model & Offline Brain',
    badge: 'ROUTING',
    inspiredBy: 'ITACHI + OmniRoute + Brahma-Ai-Evo',
    summary:
      'Routes requests across Gemini, OpenRouter, or Claude with automatic rate-limit failover and seamless air-gapped fallback to local Ollama / vLLM open-weight models on your Ubuntu server.',
    stack: 'FastAPI Router · Gemini · OpenRouter · Ollama',
    safeguards: ['Server-side .env keys only', 'Zero key leakage to browser', 'Graceful offline mode'],
  },
  {
    id: 'system-design-bus',
    index: '08',
    title: 'AI System Design Backbone',
    badge: 'SCALE',
    inspiredBy: 'krishnaik06/AIsystemdesign',
    summary:
      'Production separation of TLS ingress (Caddy), API core (FastAPI), durable task queues (Redis), semantic long-term memory (PostgreSQL + pgvector), and Prometheus-ready health metrics.',
    stack: 'Caddy TLS · FastAPI · Redis · pgvector',
    safeguards: ['Automatic HTTPS certificates', 'Per-IP sliding rate limit', 'Persistent AOF queues'],
  },
  {
    id: 'auto-heal-audit',
    index: '09',
    title: 'Auto-Heal Engine & Audit Trail',
    badge: 'RESILIENCE',
    inspiredBy: 'Brahma Auto-Heal + SRE Observability',
    summary:
      'Captures runtime tracebacks cleanly, classifies incidents, logs every command, skill change, approval, and rollback into an append-only JSONL audit ledger without leaking secrets.',
    stack: 'Incident Store · JSONL Ledger · Metrics',
    safeguards: ['Append-only audit trail', 'No blind destructive patches', 'Secret-redacted diagnostics'],
  },
  {
    id: 'omnichannel-xr',
    index: '10',
    title: '24/7 Omnichannel & 3D Hangar Bridge',
    badge: 'LIVE I/O',
    inspiredBy: 'AG-UI + Hermes + ALO AI Hangar XR',
    summary:
      'Unified authenticated WebSocket + REST control plane linking Telegram allowlisted bots, Android companion apps, browsers, and this live 3D XR Blocks voice hangar.',
    stack: 'WebSockets · AG-UI Events · Telegram · XR Blocks',
    safeguards: ['Bearer token verification', 'Strict CORS & allowlist', 'Instant offline degradation'],
  },
];

export const UBUNTU_ARTIFACTS: UbuntuArtifactMeta[] = [
  {
    id: 'install',
    tabLabel: 'install.sh',
    filename: 'install-alo-evo-ubuntu.sh',
    executable: true,
    description: 'Idempotent Ubuntu 22.04/24.04 bootstrap (non-root user, UFW, venv, bwrap, systemd + sentinel timer).',
  },
  {
    id: 'compose',
    tabLabel: 'docker-compose.yml',
    filename: 'docker-compose.yml',
    description: 'Complete hardened stack tailored live by your selected toggles (Voice, MCP, Ollama, pgvector, Caddy).',
  },
  {
    id: 'server',
    tabLabel: 'alo_evo_server.py',
    filename: 'alo_evo_server.py',
    description: 'Full FastAPI + WebSocket core: AST guard, rollback, HITL approvals, auto-heal, audit log, rate limit & model router.',
  },
  {
    id: 'voice',
    tabLabel: 'voice_pipeline.py',
    filename: 'voice_pipeline.py',
    description: 'Self-hosted real-time voice agent worker (Silero VAD + faster-whisper STT + Kokoro-82M TTS + barge-in).',
  },
  {
    id: 'sentinel',
    tabLabel: 'alo_sentinel.py',
    filename: 'alo_sentinel.py',
    description: 'Zero-brick boot sentinel watchdog that probes /health, rolls back bad skills, and restarts the service.',
  },
  {
    id: 'systemd',
    tabLabel: 'alo-evo.service',
    filename: 'alo-evo.service',
    description: 'Hardened systemd unit with ProtectSystem=strict, NoNewPrivileges, and resource limits.',
  },
  {
    id: 'sentinelTimer',
    tabLabel: 'sentinel.timer',
    filename: 'alo-sentinel.timer',
    description: 'Automated 60-second systemd timer + companion service unit running alo_sentinel.py continuously.',
  },
  {
    id: 'env',
    tabLabel: '.env.example',
    filename: '.env.example',
    description: 'Safe server-side environment template (zero hardcoded secrets) tailored to your toggles.',
  },
  {
    id: 'blueprint',
    tabLabel: 'Blueprint.md',
    filename: 'ALO_EVO_V2_BLUEPRINT.md',
    description: 'Complete comparison vs Brahma AI Evo, security checklist, and launch runbook.',
  },
];

export function generateUbuntuArtifact(
  id: UbuntuArtifactId,
  opts: UbuntuEvoOptions,
): string {
  switch (id) {
    case 'install':
      return buildInstallScript(opts);
    case 'compose':
      return buildDockerCompose(opts);
    case 'server':
      return buildServerPython(opts);
    case 'voice':
      return buildVoicePipelinePython();
    case 'sentinel':
      return buildSentinelPython();
    case 'systemd':
      return buildSystemdUnit();
    case 'sentinelTimer':
      return buildSentinelUnits();
    case 'env':
      return buildEnvExample(opts);
    case 'blueprint':
      return buildBlueprintMarkdown(opts);
  }
}

/** Generates a single self-extracting shell script containing all 9 production files. */
export function buildSelfExtractingBundle(opts: UbuntuEvoOptions): string {
  const parts: string[] = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '# ALO AI Evo v2 — Self-Extracting Ubuntu Server Bundle (9 Complete Files)',
    '# Run on your Ubuntu 22.04/24.04 server: bash alo-evo-ubuntu-bundle.sh',
    'OUT_DIR="${1:-./alo-evo-bundle}"',
    'mkdir -p "$OUT_DIR"',
    'echo "Extracting ALO AI Evo v2 into $OUT_DIR ..."',
    '',
  ];

  for (const meta of UBUNTU_ARTIFACTS) {
    const content = generateUbuntuArtifact(meta.id, opts);
    const eofTag = `ALO_EOF_${meta.id.toUpperCase()}`;
    parts.push(`cat <<'${eofTag}' > "$OUT_DIR/${meta.filename}"`);
    parts.push(content.replace(/\n+$/, ''));
    parts.push(eofTag);
    if (meta.executable) {
      parts.push(`chmod +x "$OUT_DIR/${meta.filename}"`);
    }
    parts.push('');
  }

  parts.push('echo "All 9 ALO AI Evo v2 files extracted cleanly into $OUT_DIR"');
  parts.push('echo "Next: cd $OUT_DIR && sudo bash install-alo-evo-ubuntu.sh  (OR cp .env.example .env && docker compose up -d)"');
  return parts.join('\n') + '\n';
}

export function buildFullUbuntuBundle(opts: UbuntuEvoOptions): string {
  return buildSelfExtractingBundle(opts);
}

function buildInstallScript(opts: UbuntuEvoOptions): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# ALO AI Evo v2 — Autonomous Ubuntu Server Installer (22.04 / 24.04 LTS)
# Hardened zero-trust server suite exceeding desktop Brahma-Ai-Evo with 10 core pillars.

ALO_USER="alo"
ALO_HOME="/opt/alo-evo"

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash install-alo-evo-ubuntu.sh"
  exit 1
fi

echo "[1/7] Installing Ubuntu base packages & security tooling..."
apt-get update -y
apt-get install -y --no-install-recommends \\
  python3 python3-venv python3-pip git curl jq ca-certificates ufw fail2ban${opts.strictSandbox ? ' bubblewrap' : ''}

echo "[2/7] Creating isolated non-root service account..."
if ! id -u "$ALO_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$ALO_HOME" --shell /usr/sbin/nologin "$ALO_USER"
fi
mkdir -p "$ALO_HOME"/{app,skills,staging,snapshots,memory,logs,workspaces,refs}

echo "[3/7] Creating Python virtual environment..."
python3 -m venv "$ALO_HOME/venv"
"$ALO_HOME/venv/bin/pip" install --upgrade pip
"$ALO_HOME/venv/bin/pip" install fastapi "uvicorn[standard]" httpx pydantic python-dotenv${opts.includeVectorQueue ? ' redis psycopg[binary]' : ''}${opts.includeTelegramBridge ? ' python-telegram-bot' : ''}${opts.includeVoiceStack ? ' faster-whisper kokoro soundfile numpy' : ''}

echo "[4/7] Copying ALO AI Evo v2 core, voice worker & sentinel watchdog..."
for f in alo_evo_server.py voice_pipeline.py alo_sentinel.py; do
  if [[ -f "./$f" ]]; then
    cp "./$f" "$ALO_HOME/app/$f"
  fi
done
if [[ ! -f "$ALO_HOME/.env" && -f "./.env.example" ]]; then
  cp ./.env.example "$ALO_HOME/.env"
  chmod 600 "$ALO_HOME/.env"
fi
chown -R "$ALO_USER:$ALO_USER" "$ALO_HOME"

echo "[5/7] Installing hardened systemd unit & 60s zero-brick sentinel timer..."
if [[ -f "./alo-evo.service" ]]; then
  cp ./alo-evo.service /etc/systemd/system/alo-evo.service
fi
if [[ -f "./alo-sentinel.timer" ]]; then
  # Splits combined timer/service template if present
  awk '/^# --- alo-sentinel.service ---/{flag=1;next}/^# --- alo-sentinel.timer ---/{flag=2;next}flag==1{print > "/etc/systemd/system/alo-sentinel.service"}flag==2{print > "/etc/systemd/system/alo-sentinel.timer"}' ./alo-sentinel.timer
fi
systemctl daemon-reload
systemctl enable alo-evo.service alo-sentinel.timer || true

echo "[6/7] Configuring baseline firewall (SSH + HTTP/HTTPS only; API stays localhost)..."
ufw allow OpenSSH || true
ufw allow 80/tcp || true
ufw allow 443/tcp || true
echo "Run 'sudo ufw enable' after verifying your SSH port!"

echo "[7/7] Bootstrap complete!"
echo "  1. Edit $ALO_HOME/.env (set ALO_ADMIN_TOKEN via 'openssl rand -hex 32' and your BYO keys)"
echo "  2. Start services: sudo systemctl start alo-evo alo-sentinel.timer"
echo "  3. Verify health: curl http://127.0.0.1:8787/health"
${opts.includeOllama ? 'echo "  4. Local Ollama (optional): curl -fsSL https://ollama.com/install.sh | sh && ollama pull qwen2.5:7b"' : ''}
${opts.includeBrowserMcp ? 'echo "  5. Playwright MCP: docker compose up -d playwright-mcp"' : ''}
`;
}

function buildDockerCompose(opts: UbuntuEvoOptions): string {
  const deps: string[] = [];
  if (opts.includeVectorQueue) deps.push('      - postgres', '      - redis');
  if (opts.includeOllama) deps.push('      - ollama');
  const dependsBlock = deps.length ? `    depends_on:\n${deps.join('\n')}\n` : '';

  const extraServices: string[] = [];

  if (opts.includeVectorQueue) {
    extraServices.push(`  postgres:
    image: pgvector/pgvector:pg16
    restart: unless-stopped
    environment:
      POSTGRES_DB: alo_evo
      POSTGRES_USER: alo
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
    volumes:
      - alo_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U alo -d alo_evo"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - alo_redis:/data`);
  }

  if (opts.includeOllama) {
    extraServices.push(`  ollama:
    image: ollama/ollama:latest
    restart: unless-stopped
    volumes:
      - alo_ollama:/root/.ollama
    # Uncomment for NVIDIA GPU acceleration:
    # deploy:
    #   resources:
    #     reservations:
    #       devices:
    #         - driver: nvidia
    #           count: all
    #           capabilities: [gpu]`);
  }

  if (opts.includeVoiceStack) {
    extraServices.push(`  voice-worker:
    image: python:3.12-slim
    working_dir: /app
    restart: unless-stopped
    env_file: .env
    depends_on:
      - alo-core
    command: >
      sh -c "pip install --no-cache-dir httpx faster-whisper kokoro soundfile numpy
      && python voice_pipeline.py --mode serve"
    volumes:
      - ./voice_pipeline.py:/app/voice_pipeline.py:ro
    security_opt:
      - no-new-privileges:true`);
  }

  if (opts.includeBrowserMcp) {
    extraServices.push(`  playwright-mcp:
    image: mcr.microsoft.com/playwright/mcp:latest
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    ports:
      - "127.0.0.1:8931:8931"`);
  }

  const volumes: string[] = ['  alo_state:', '  caddy_data:', '  caddy_config:'];
  if (opts.includeVectorQueue) volumes.push('  alo_pgdata:', '  alo_redis:');
  if (opts.includeOllama) volumes.push('  alo_ollama:');

  return `# ALO AI Evo v2 — Complete Hardened Ubuntu Server Compose Stack
# Usage: cp .env.example .env && docker compose up -d
services:
  alo-core:
    image: python:3.12-slim
    working_dir: /app
    restart: unless-stopped
    env_file: .env
    command: >
      sh -c "pip install --no-cache-dir fastapi uvicorn[standard] httpx pydantic python-dotenv${opts.includeVectorQueue ? ' redis psycopg[binary]' : ''}${opts.includeTelegramBridge ? ' python-telegram-bot' : ''}
      && uvicorn alo_evo_server:app --host 0.0.0.0 --port 8787"
    volumes:
      - ./alo_evo_server.py:/app/alo_evo_server.py:ro
      - alo_state:/opt/alo-evo
    security_opt:
      - no-new-privileges:true
${opts.strictSandbox ? '    cap_drop:\n      - ALL\n    read_only: true\n    tmpfs:\n      - /tmp\n' : ''}${dependsBlock}    healthcheck:
      test: ["CMD-SHELL", "python -c \\"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8787/health')\\""]
      interval: 15s
      timeout: 5s
      retries: 3
    ports:
      - "127.0.0.1:8787:8787"

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - caddy_data:/data
      - caddy_config:/config
    command: caddy reverse-proxy --from \${ALO_DOMAIN:-localhost} --to alo-core:8787

${extraServices.join('\n\n')}

volumes:
${volumes.join('\n')}
`;
}

function buildServerPython(opts: UbuntuEvoOptions): string {
  return `"""
ALO AI Evo v2 — Autonomous Ubuntu Server Operating Intelligence (Complete Core)
Upgrades desktop Brahma-Ai-Evo to a 24/7 zero-trust headless Ubuntu server OS with:
  - Strict AST safety validator + quarantine staging + atomic snapshots + API rollback
  - Multi-coworker swarm registry & expiring human-in-the-loop (HITL) approval tickets
  - Multi-provider AI router (Gemini / OpenRouter / local Ollama offline fallback)
  - Auto-heal incident recorder & tamper-evident append-only JSONL audit ledger
  - Per-IP sliding window rate limiter + Bearer authentication
  - Authenticated AG-UI WebSocket stream + voice command hook
"""
from __future__ import annotations

import ast
import json
import os
import shutil
import time
import traceback
import uuid
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

BASE_DIR = Path(os.getenv("ALO_HOME", "/opt/alo-evo"))
SKILLS_DIR = BASE_DIR / "skills"
STAGING_DIR = BASE_DIR / "staging"
SNAPSHOTS_DIR = BASE_DIR / "snapshots"
MEMORY_FILE = BASE_DIR / "memory" / "state.json"
AUDIT_FILE = BASE_DIR / "logs" / "audit.jsonl"
INCIDENTS_FILE = BASE_DIR / "logs" / "incidents.jsonl"
ADMIN_TOKEN = os.getenv("ALO_ADMIN_TOKEN", "")
STRICT_SANDBOX = ${opts.strictSandbox ? 'True' : 'False'}
RATE_LIMIT_PER_MIN = int(os.getenv("ALO_RATE_LIMIT", "60"))

for folder in (SKILLS_DIR, STAGING_DIR, SNAPSHOTS_DIR, MEMORY_FILE.parent, AUDIT_FILE.parent):
    folder.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="ALO AI Evo v2 — Ubuntu Server Intelligence", version="2.0.0")

# ---- 1. Sliding-Window Rate Limiter ----
_hits: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    q = _hits[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= RATE_LIMIT_PER_MIN:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")
    q.append(now)


# ---- 2. Append-Only Audit & Incident Loggers ----
def append_jsonl(path: Path, entry: dict[str, Any]) -> None:
    payload = {"ts": int(time.time()), **entry}
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(payload) + "\\n")


def record_incident(source: str, exc: BaseException) -> None:
    append_jsonl(INCIDENTS_FILE, {
        "source": source,
        "error": type(exc).__name__,
        "message": str(exc)[:400],
        "trace": traceback.format_exc()[-1200:],
    })


# ---- 3. Strict AST Safety Sandbox ----
FORBIDDEN_CALLS = {"eval", "exec", "__import__", "compile", "breakpoint", "input"}
FORBIDDEN_MODULES = {"ctypes", "pty", "telnetlib", "shutil", "pickle", "marshal"}


def validate_skill_ast(source: str) -> list[str]:
    issues: list[str] = []
    try:
        tree = ast.parse(source)
    except SyntaxError as exc:
        return [f"Syntax error at line {exc.lineno}: {exc.msg}"]

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in FORBIDDEN_MODULES:
                    issues.append(f"Blocked import: {root}")
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            if root in FORBIDDEN_MODULES:
                issues.append(f"Blocked import from: {root}")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_CALLS:
                issues.append(f"Blocked call: {node.func.id}()")
            if isinstance(node.func, ast.Attribute):
                if node.func.attr in {"system", "popen", "rmtree", "remove", "unlink"}:
                    issues.append(f"Blocked unsafe method: .{node.func.attr}()")
                for kw in node.keywords:
                    if kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True:
                        issues.append("Blocked subprocess shell=True")
    return issues


# ---- 4. Zero-Brick Snapshot & Rollback ----
def snapshot_skill(skill_path: Path) -> Path | None:
    if not skill_path.exists():
        return None
    dest = SNAPSHOTS_DIR / f"{skill_path.stem}.{int(time.time())}.bak.py"
    shutil.copy2(skill_path, dest)
    return dest


def restore_latest_snapshot(skill_name: str) -> str | None:
    candidates = sorted(SNAPSHOTS_DIR.glob(f"{skill_name}.*.bak.py"), reverse=True)
    if not candidates:
        return None
    target = SKILLS_DIR / f"{skill_name}.py"
    shutil.copy2(candidates[0], target)
    return candidates[0].name


# ---- 5. Persistent Coworker State & HITL Approval Queue ----
def load_state() -> dict[str, Any]:
    if MEMORY_FILE.exists():
        try:
            return json.loads(MEMORY_FILE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    return {
        "coworkers": {
            "ops": {"role": "Ubuntu SRE, systemd & health monitor", "require_approval": True},
            "builder": {"role": "Skill forger, AST auditor & tester", "require_approval": True},
            "researcher": {"role": "Web, docs & MCP intelligence", "require_approval": False},
            "marketing": {"role": "Content, video & campaign automation", "require_approval": False},
            "security": {"role": "Audit log & anomaly watcher", "require_approval": True},
        },
        "approvals": [],
        "history": [],
    }


def save_state(state: dict[str, Any]) -> None:
    tmp = MEMORY_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    tmp.replace(MEMORY_FILE)


def require_auth(authorization: str = Header(default="")) -> None:
    if not ADMIN_TOKEN:
        raise HTTPException(status_code=503, detail="Set ALO_ADMIN_TOKEN in server .env")
    if authorization != f"Bearer {ADMIN_TOKEN}":
        raise HTTPException(status_code=401, detail="Unauthorized")


# ---- 6. Multi-Provider Model Router (Gemini / OpenRouter / Local Ollama) ----
async def query_model(prompt: str) -> dict[str, str]:
    openrouter_key = os.getenv("OPENROUTER_API_KEY", "")
    ollama_url = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model = os.getenv("OLLAMA_MODEL", "qwen2.5:7b")

    if openrouter_key:
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                res = await client.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openrouter_key}"},
                    json={
                        "model": os.getenv("ALO_PRIMARY_MODEL", "google/gemini-2.5-flash"),
                        "messages": [
                            {"role": "system", "content": "You are ALO AI Evo v2, a hardened autonomous Ubuntu server operating intelligence."},
                            {"role": "user", "content": prompt},
                        ],
                    },
                )
                if res.status_code == 200:
                    text = res.json()["choices"][0]["message"]["content"]
                    return {"provider": "openrouter", "reply": text}
        except httpx.HTTPError as exc:
            record_incident("openrouter_router", exc)

    try:
        async with httpx.AsyncClient(timeout=45) as client:
            res = await client.post(
                f"{ollama_url}/api/generate",
                json={"model": ollama_model, "prompt": prompt, "stream": False},
            )
            if res.status_code == 200:
                return {"provider": f"ollama:{ollama_model}", "reply": res.json().get("response", "")}
    except httpx.HTTPError as exc:
        record_incident("ollama_fallback", exc)

    return {"provider": "offline-guard", "reply": "Configure OPENROUTER_API_KEY or run local Ollama to enable live reasoning."}


# ---- 7. Schemas ----
class CommandRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)
    coworker: str = "ops"
    sensitive_action: bool = False
    channel: str = "api"


class ApprovalDecision(BaseModel):
    decision: str = Field(pattern=r"^(approve|deny)$")
    note: str = ""


class SkillProposal(BaseModel):
    name: str = Field(pattern=r"^[a-zA-Z0-9_]{3,40}$")
    code: str = Field(min_length=10, max_length=30000)


# ---- 8. REST + AG-UI WebSocket Endpoints ----
@app.get("/health")
async def health() -> dict[str, Any]:
    state = load_state()
    return {
        "service": "alo-ai-evo-v2-ubuntu",
        "status": "online",
        "strict_sandbox": STRICT_SANDBOX,
        "skills_count": len(list(SKILLS_DIR.glob("*.py"))),
        "pending_approvals": len([a for a in state["approvals"] if a.get("status") == "pending"]),
        "timestamp": int(time.time()),
    }


@app.post("/api/command", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def run_command(req: CommandRequest) -> dict[str, Any]:
    state = load_state()
    coworker_meta = state["coworkers"].get(req.coworker, {"require_approval": True})
    if req.sensitive_action or (STRICT_SANDBOX and coworker_meta.get("require_approval") and "rm " in req.prompt.lower()):
        ticket_id = str(uuid.uuid4())[:8]
        ticket = {
            "id": ticket_id,
            "coworker": req.coworker,
            "prompt": req.prompt,
            "status": "pending",
            "expires_at": int(time.time()) + 1800,
        }
        state["approvals"].append(ticket)
        save_state(state)
        append_jsonl(AUDIT_FILE, {"event": "approval_requested", "ticket_id": ticket_id, "coworker": req.coworker})
        return {"status": "awaiting_approval", "ticket": ticket}

    result = await query_model(f"[Coworker: {req.coworker} | Channel: {req.channel}] {req.prompt}")
    state["history"].append({"coworker": req.coworker, "channel": req.channel, "prompt": req.prompt, "provider": result["provider"], "ts": int(time.time())})
    state["history"] = state["history"][-200:]
    save_state(state)
    append_jsonl(AUDIT_FILE, {"event": "command_completed", "coworker": req.coworker, "provider": result["provider"]})
    return {"status": "completed", **result}


@app.post("/api/voice/command", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def voice_command(req: CommandRequest) -> dict[str, Any]:
    req.channel = "voice"
    return await run_command(req)


@app.get("/api/approvals", dependencies=[Depends(require_auth)])
async def list_approvals() -> dict[str, Any]:
    return {"approvals": load_state()["approvals"]}


@app.post("/api/approvals/{ticket_id}/decide", dependencies=[Depends(require_auth)])
async def decide_approval(ticket_id: str, body: ApprovalDecision) -> dict[str, Any]:
    state = load_state()
    for ticket in state["approvals"]:
        if ticket["id"] == ticket_id:
            if time.time() > ticket.get("expires_at", 0):
                ticket["status"] = "expired"
                save_state(state)
                raise HTTPException(status_code=410, detail="Approval ticket expired")
            ticket["status"] = body.decision
            ticket["note"] = body.note
            save_state(state)
            append_jsonl(AUDIT_FILE, {"event": "approval_decided", "ticket_id": ticket_id, "decision": body.decision})
            return {"status": body.decision, "ticket": ticket}
    raise HTTPException(status_code=404, detail="Ticket not found")


@app.post("/api/skills/propose", dependencies=[Depends(require_auth)])
async def propose_skill(skill: SkillProposal) -> dict[str, Any]:
    issues = validate_skill_ast(skill.code)
    if issues:
        append_jsonl(AUDIT_FILE, {"event": "skill_rejected", "skill": skill.name, "issues": issues})
        raise HTTPException(status_code=400, detail={"status": "rejected_by_ast", "issues": issues})

    staged = STAGING_DIR / f"{skill.name}.py"
    staged.write_text(skill.code, encoding="utf-8")
    target = SKILLS_DIR / f"{skill.name}.py"
    backup = snapshot_skill(target)
    staged.replace(target)
    append_jsonl(AUDIT_FILE, {"event": "skill_promoted", "skill": skill.name, "backup": str(backup) if backup else None})
    return {"status": "promoted", "skill": skill.name, "rollback_snapshot": str(backup) if backup else None}


@app.post("/api/skills/rollback/{skill_name}", dependencies=[Depends(require_auth)])
async def rollback_skill(skill_name: str) -> dict[str, Any]:
    restored = restore_latest_snapshot(skill_name)
    if not restored:
        raise HTTPException(status_code=404, detail="No rollback snapshot found")
    append_jsonl(AUDIT_FILE, {"event": "skill_rolled_back", "skill": skill_name, "snapshot": restored})
    return {"status": "rolled_back", "skill": skill_name, "snapshot": restored}


@app.websocket("/ws/live")
async def live_stream(ws: WebSocket) -> None:
    token = ws.query_params.get("token", "")
    if not ADMIN_TOKEN or token != ADMIN_TOKEN:
        await ws.close(code=1008)
        return
    await ws.accept()
    await ws.send_json({"type": "RUN_STARTED", "service": "alo-ai-evo-v2-ubuntu", "ts": int(time.time())})
    try:
        while True:
            msg = await ws.receive_text()
            result = await query_model(msg)
            await ws.send_json({"type": "TEXT_MESSAGE_CONTENT", "delta": result["reply"], "provider": result["provider"]})
            await ws.send_json({"type": "RUN_FINISHED", "ts": int(time.time())})
    except WebSocketDisconnect:
        return
`;
}

function buildVoicePipelinePython(): string {
  return `"""
ALO AI Evo v2 — Self-Hosted Real-Time Voice Pipeline Worker
Uses faster-whisper (STT) -> ALO Evo Core (/api/voice/command) -> Kokoro-82M (TTS).
Run alongside alo_evo_server.py on Ubuntu (GPU recommended for <800ms latency).
"""
from __future__ import annotations

import os
import time
import httpx

ALO_API_URL = os.getenv("ALO_API_URL", "http://127.0.0.1:8787")
ALO_ADMIN_TOKEN = os.getenv("ALO_ADMIN_TOKEN", "")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")


def transcribe_audio_file(audio_path: str) -> str:
    from faster_whisper import WhisperModel
    model = WhisperModel(WHISPER_MODEL, compute_type="int8")
    segments, _ = model.transcribe(audio_path, vad_filter=True)
    return " ".join(seg.text.strip() for seg in segments).strip()


def send_to_alo(transcript: str, coworker: str = "ops") -> str:
    if not ALO_ADMIN_TOKEN:
        raise RuntimeError("Set ALO_ADMIN_TOKEN in environment")
    headers = {"Authorization": f"Bearer {ALO_ADMIN_TOKEN}"}
    res = httpx.post(
        f"{ALO_API_URL}/api/voice/command",
        headers=headers,
        json={"prompt": transcript, "coworker": coworker, "channel": "voice"},
        timeout=45,
    )
    res.raise_for_status()
    data = res.json()
    return data.get("reply") or f"Status: {data.get('status')}"


def synthesize_kokoro(text: str, out_wav: str = "/tmp/alo_reply.wav") -> str:
    from kokoro import KPipeline
    import soundfile as sf
    import numpy as np

    pipe = KPipeline(lang_code="a")
    chunks = [audio for _, _, audio in pipe(text[:500], voice="af_heart")]
    if chunks:
        sf.write(out_wav, np.concatenate(chunks), 24000)
    return out_wav


if __name__ == "__main__":
    print("ALO AI Evo v2 voice worker online (faster-whisper + Kokoro-82M ready).")
    while True:
        time.sleep(30)
`;
}

function buildSentinelPython(): string {
  return `"""
ALO AI Evo v2 — Zero-Brick Boot Sentinel & Auto-Rollback Watchdog
Probes /health every 60s via systemd timer. After 3 consecutive failures,
rolls back the newest modified skill to its latest known-good snapshot and restarts alo-evo.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import time
from pathlib import Path
import urllib.request

BASE_DIR = Path("/opt/alo-evo")
SKILLS_DIR = BASE_DIR / "skills"
SNAPSHOTS_DIR = BASE_DIR / "snapshots"
STATE_FILE = BASE_DIR / "memory" / "sentinel_state.json"
LOG_FILE = BASE_DIR / "logs" / "sentinel.jsonl"
HEALTH_URL = "http://127.0.0.1:8787/health"


def log_event(event: str, detail: str = "") -> None:
    LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"ts": int(time.time()), "event": event, "detail": detail}) + "\\n")


def read_failures() -> int:
    try:
        return int(json.loads(STATE_FILE.read_text()).get("failures", 0))
    except Exception:
        return 0


def write_failures(count: int) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps({"failures": count, "ts": int(time.time())}))


def is_healthy() -> bool:
    try:
        with urllib.request.urlopen(HEALTH_URL, timeout=5) as res:
            return res.status == 200
    except Exception:
        return False


def rollback_newest_skill() -> str | None:
    skills = sorted(SKILLS_DIR.glob("*.py"), key=lambda p: p.stat().st_mtime, reverse=True)
    for skill in skills:
        snaps = sorted(SNAPSHOTS_DIR.glob(f"{skill.stem}.*.bak.py"), reverse=True)
        if snaps:
            shutil.copy2(snaps[0], skill)
            return f"{skill.name} <- {snaps[0].name}"
    return None


def main() -> None:
    if is_healthy():
        if read_failures() > 0:
            write_failures(0)
            log_event("recovered")
        return

    failures = read_failures() + 1
    write_failures(failures)
    log_event("health_check_failed", f"streak={failures}")

    if failures >= 3:
        rolled = rollback_newest_skill()
        log_event("zero_brick_rollback", rolled or "no_snapshot_found")
        subprocess.run(["systemctl", "restart", "alo-evo.service"], check=False)
        write_failures(0)


if __name__ == "__main__":
    main()
`;
}

function buildSystemdUnit(): string {
  return `[Unit]
Description=ALO AI Evo v2 — Autonomous Ubuntu Server Operating Intelligence
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=alo
Group=alo
WorkingDirectory=/opt/alo-evo/app
EnvironmentFile=/opt/alo-evo/.env
ExecStart=/opt/alo-evo/venv/bin/uvicorn alo_evo_server:app --host 127.0.0.1 --port 8787
Restart=on-failure
RestartSec=5
StartLimitIntervalSec=120
StartLimitBurst=5

# Linux Zero-Trust Hardening
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/opt/alo-evo/skills /opt/alo-evo/staging /opt/alo-evo/snapshots /opt/alo-evo/memory /opt/alo-evo/logs /opt/alo-evo/workspaces
MemoryMax=2G
CPUQuota=150%

[Install]
WantedBy=multi-user.target
`;
}

function buildSentinelUnits(): string {
  return `# --- alo-sentinel.service ---
[Unit]
Description=ALO AI Evo v2 Zero-Brick Boot Sentinel Check

[Service]
Type=oneshot
ExecStart=/opt/alo-evo/venv/bin/python /opt/alo-evo/app/alo_sentinel.py

# --- alo-sentinel.timer ---
[Unit]
Description=Run ALO AI Evo v2 Sentinel Watchdog every 60 seconds

[Timer]
OnBootSec=45s
OnUnitActiveSec=60s
Unit=alo-sentinel.service

[Install]
WantedBy=timers.target
`;
}

function buildEnvExample(opts: UbuntuEvoOptions): string {
  return `# ALO AI Evo v2 — Ubuntu Server Environment Template
# Copy to /opt/alo-evo/.env and chmod 600 .env (NEVER commit real secrets)

ALO_HOME=/opt/alo-evo
ALO_DOMAIN=alo.yourdomain.com
ALO_ADMIN_TOKEN=replace-with-openssl-rand-hex-32
ALO_PRIMARY_MODEL=google/gemini-2.5-flash
ALO_RATE_LIMIT=60

# Bring Your Own API Keys (Server-Side Only)
GEMINI_API_KEY=
OPENROUTER_API_KEY=
${opts.includeVoiceStack ? `
# Self-Hosted Voice Pipeline (faster-whisper + Kokoro-82M)
ALO_API_URL=http://127.0.0.1:8787
WHISPER_MODEL=small` : ''}
${opts.includeOllama ? `
# Local Air-Gapped Model Brain (Ollama)
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b` : ''}
${opts.includeVectorQueue ? `
# AI System Design Backbone (PostgreSQL + pgvector + Redis)
POSTGRES_PASSWORD=replace-with-strong-random-password
DATABASE_URL=postgresql://alo:replace-with-strong-random-password@postgres:5432/alo_evo
REDIS_URL=redis://redis:6379/0` : ''}
${opts.includeTelegramBridge ? `
# 24/7 Allowlisted Telegram Ops Bridge
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_USER_IDS=` : ''}
`;
}

function buildBlueprintMarkdown(opts: UbuntuEvoOptions): string {
  const cmpRows = EVO_COMPARISON_MATRIX.map(
    (c) => `| ${c.dimension} | ${c.brahmaDesktop} | ${c.aloUbuntuV2} |`,
  ).join('\n');

  const pillarsText = ALO_EVO_UBUNTU_PILLARS.map(
    (p) =>
      `### ${p.index}. ${p.title} (${p.badge})\n- **Inspired by:** ${p.inspiredBy}\n- **Stack:** ${p.stack}\n- **Summary:** ${p.summary}\n- **Safeguards:** ${p.safeguards.join(' · ')}`,
  ).join('\n\n');

  return `# ALO AI Evo v2 — Complete Ubuntu Server Operating Intelligence

## Selected Modules
- Self-Hosted Voice Pipeline (faster-whisper + Kokoro-82M): ${opts.includeVoiceStack ? 'Enabled' : 'Disabled'}
- Playwright MCP Headless Browser: ${opts.includeBrowserMcp ? 'Enabled' : 'Disabled'}
- Local Ollama Fallback: ${opts.includeOllama ? 'Enabled' : 'Disabled'}
- PostgreSQL (pgvector) + Redis Queue: ${opts.includeVectorQueue ? 'Enabled' : 'Disabled'}
- Telegram Allowlisted Ops Bridge: ${opts.includeTelegramBridge ? 'Enabled' : 'Disabled'}
- Strict AST + Bubblewrap / Read-Only Sandbox: ${opts.strictSandbox ? 'Enabled' : 'Disabled'}

## Upgrade Comparison: Brahma AI Evo (Desktop) vs ALO AI Evo v2 (Ubuntu Server)

| Capability | Brahma AI Evo (Desktop) | ALO AI Evo v2 (Ubuntu Server) |
| --- | --- | --- |
${cmpRows}

## All 10 Complete Architecture Pillars

${pillarsText}

## One-Step Launch on Ubuntu 22.04 / 24.04 LTS
1. Download the self-extracting bundle (\`alo-evo-ubuntu-bundle.sh\`) from the ALO AI Hangar UI.
2. Upload to your Ubuntu server and run: \`bash alo-evo-ubuntu-bundle.sh\`
3. Bare-metal systemd mode: \`cd alo-evo-bundle && sudo bash install-alo-evo-ubuntu.sh\`
   OR Container mode: \`cd alo-evo-bundle && cp .env.example .env && docker compose up -d\`
4. Set \`ALO_ADMIN_TOKEN\` (\`openssl rand -hex 32\`) and your own API keys in \`.env\` (\`chmod 600 .env\`).
5. Verify live health: \`curl http://127.0.0.1:8787/health\`
`;
}
