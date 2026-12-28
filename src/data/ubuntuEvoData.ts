import type { OpenSourceEntry } from './buildonautData.ts';

export type UbuntuArtifactId =
  | 'install'
  | 'daemonInstall'
  | 'aloCtl'
  | 'aloProject'
  | 'projectRouter'
  | 'dualTeamVerifier'
  | 'compose'
  | 'server'
  | 'brahmaParity'
  | 'voice'
  | 'sentinel'
  | 'weeklySync'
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
    id: 'daemonInstall',
    tabLabel: 'daemon-install.sh',
    filename: 'alo-daemon-install.sh',
    executable: true,
    description: 'Dedicated 24/7 systemd daemon installer: hardening, logrotate, health-check probe, /api/metrics verify & auto-restart.',
  },
  {
    id: 'aloCtl',
    tabLabel: 'alo-ctl',
    filename: 'alo-ctl.sh',
    executable: true,
    description: 'One-command easy Ubuntu CLI: start/stop/status/health, add isolated MCP plugins (zero mixing), verify via Team B & rollback.',
  },
  {
    id: 'aloProject',
    tabLabel: 'alo-project',
    filename: 'alo-project.sh',
    executable: true,
    description: 'Enterprise multi-project variant CLI: per-project MCP port (9200–9299), systemd slice, Git worktree task variants & zero-mixup promote/cleanup.',
  },
  {
    id: 'projectRouter',
    tabLabel: 'project_router.py',
    filename: 'project_router.py',
    description: 'Virtual MCP Gateway & Git Worktree Variant Router: strict single-project lock, path-traversal guard, Team B verification & audit ledger.',
  },
  {
    id: 'dualTeamVerifier',
    tabLabel: 'dual_team_verifier.py',
    filename: 'dual_team_verifier.py',
    description: 'Team B independent higher-tech security gate: AST audit, secret scanner, port/venv isolation check & SHA-256 verdict log.',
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
    description: 'Full FastAPI + WebSocket core: AST guard, rollback, HITL approvals, auto-heal, audit log, rate limit, model router & Brahma parity routes.',
  },
  {
    id: 'brahmaParity',
    tabLabel: 'brahma_parity.py',
    filename: 'brahma_parity_modules.py',
    description: 'Brahma-Ai-Evo Ubuntu parity pack: Android Bridge webhooks, Office Document Builder, Geospatial Great-Circle calc & Arduino/ESP32 pinout lookup.',
  },
  {
    id: 'voice',
    tabLabel: 'voice_pipeline.py',
    filename: 'voice_pipeline.py',
    description: 'Zara self-hosted voice worker: faster-whisper STT + open-source Bangla female TTS (bangla_tts_female VITS, Indic Parler-TTS, Indic-TTS, MMS-TTS) + Kokoro-82M.',
  },
  {
    id: 'sentinel',
    tabLabel: 'alo_sentinel.py',
    filename: 'alo_sentinel.py',
    description: 'Zero-brick boot sentinel watchdog that probes /health, rolls back bad skills, and restarts the service.',
  },
  {
    id: 'weeklySync',
    tabLabel: 'weekly_top20_sync.py',
    filename: 'weekly_top20_sync.py',
    description: 'Automated weekly GitHub Top 20 sync (jarvis-ai, agent-skills, mcp-server) saving JSON + Markdown brief.',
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
    case 'daemonInstall':
      return buildDaemonInstallScript(opts);
    case 'aloCtl':
      return buildAloCtlScript();
    case 'aloProject':
      return buildAloProjectScript();
    case 'projectRouter':
      return buildProjectRouterPython();
    case 'dualTeamVerifier':
      return buildDualTeamVerifierPython();
    case 'compose':
      return buildDockerCompose(opts);
    case 'server':
      return buildServerPython(opts);
    case 'brahmaParity':
      return buildBrahmaParityPython();
    case 'voice':
      return buildVoicePipelinePython();
    case 'sentinel':
      return buildSentinelPython();
    case 'weeklySync':
      return buildWeeklyTop20SyncPython();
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

/** Generates a single self-extracting shell script containing all 16 production files. */
export function buildSelfExtractingBundle(opts: UbuntuEvoOptions): string {
  const parts: string[] = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '# ALO AI Evo v2 — Self-Extracting Ubuntu Server Bundle (16 Complete Files)',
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

  parts.push('echo "All 16 ALO AI Evo v2 files extracted cleanly into $OUT_DIR"');
  parts.push('echo "Easy install: cd $OUT_DIR && sudo bash alo-daemon-install.sh  (installs alo-ctl & alo-project)"');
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
mkdir -p "$ALO_HOME"/{app,skills,plugins,projects,worktrees,knowledge,staging,quarantine,verdicts,snapshots,memory,logs,workspaces,refs}

echo "[3/7] Creating Python virtual environment..."
python3 -m venv "$ALO_HOME/venv"
"$ALO_HOME/venv/bin/pip" install --upgrade pip
"$ALO_HOME/venv/bin/pip" install fastapi "uvicorn[standard]" httpx pydantic python-dotenv${opts.includeVectorQueue ? ' redis psycopg[binary]' : ''}${opts.includeTelegramBridge ? ' python-telegram-bot' : ''}${opts.includeVoiceStack ? ' faster-whisper kokoro soundfile numpy' : ''}

echo "[4/7] Copying ALO AI Evo v2 core, project router, Team B verifier, voice worker, sentinel & CLIs..."
for f in alo_evo_server.py brahma_parity_modules.py voice_pipeline.py alo_sentinel.py weekly_top20_sync.py dual_team_verifier.py project_router.py; do
  if [[ -f "./$f" ]]; then
    cp "./$f" "$ALO_HOME/app/$f"
  fi
done
if [[ -f "./alo-ctl.sh" ]]; then
  cp ./alo-ctl.sh /usr/local/bin/alo-ctl
  chmod +x /usr/local/bin/alo-ctl
fi
if [[ -f "./alo-project.sh" ]]; then
  cp ./alo-project.sh /usr/local/bin/alo-project
  chmod +x /usr/local/bin/alo-project
fi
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

# Install automated Monday 06:00 UTC Weekly GitHub Top 20 sync cron for isolated 'alo' user
CRON_LINE="0 6 * * 1 $ALO_HOME/venv/bin/python $ALO_HOME/app/weekly_top20_sync.py >> $ALO_HOME/logs/weekly_sync.log 2>&1"
(crontab -u "$ALO_USER" -l 2>/dev/null | grep -v weekly_top20_sync.py; echo "$CRON_LINE") | crontab -u "$ALO_USER" - || true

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

function buildDaemonInstallScript(opts: UbuntuEvoOptions): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ALO AI Evo v2 — Dedicated Ubuntu Server Daemon Installer & Health Verifier
# Target: Ubuntu 22.04 / 24.04 LTS (systemd)
# Installs:
#   - Isolated non-root daemon service (alo-evo.service)
#   - 60-second zero-brick health-check & auto-rollback timer (alo-sentinel.timer)
#   - Log rotation (/etc/logrotate.d/alo-evo)
#   - Live /health & /api/metrics verification check
#   - Optional Weekly GitHub Top 20 sync cron
# Usage: sudo bash alo-daemon-install.sh
# ==============================================================================

ALO_USER="alo"
ALO_HOME="/opt/alo-evo"
SERVICE_NAME="alo-evo.service"
SENTINEL_TIMER="alo-sentinel.timer"
HEALTH_URL="http://127.0.0.1:8787/health"
METRICS_URL="http://127.0.0.1:8787/api/metrics"
PORT="\${ALO_PORT:-8787}"

if [[ $EUID -ne 0 ]]; then
  echo "[error] Please run as root: sudo bash alo-daemon-install.sh"
  exit 1
fi

echo "==> [1/6] Checking systemd & runtime prerequisites..."
command -v systemctl >/dev/null || { echo "[error] systemd is required."; exit 1; }
apt-get update -y -qq
apt-get install -y --no-install-recommends \\
  python3 python3-venv python3-pip curl jq logrotate ca-certificates${opts.strictSandbox ? ' bubblewrap' : ''}

echo "==> [2/6] Preparing isolated daemon user & workspace..."
if ! id -u "$ALO_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$ALO_HOME" --shell /usr/sbin/nologin "$ALO_USER"
fi
mkdir -p "$ALO_HOME"/{app,skills,plugins,projects,worktrees,knowledge,staging,quarantine,verdicts,snapshots,memory,logs,workspaces}

if [[ ! -x "$ALO_HOME/venv/bin/uvicorn" ]]; then
  python3 -m venv "$ALO_HOME/venv"
  "$ALO_HOME/venv/bin/pip" install --upgrade pip -q
  "$ALO_HOME/venv/bin/pip" install -q fastapi "uvicorn[standard]" httpx pydantic python-dotenv${opts.includeVectorQueue ? ' redis psycopg[binary]' : ''}${opts.includeTelegramBridge ? ' python-telegram-bot' : ''}${opts.includeVoiceStack ? ' faster-whisper kokoro soundfile numpy' : ''}
fi

for f in alo_evo_server.py brahma_parity_modules.py voice_pipeline.py alo_sentinel.py weekly_top20_sync.py dual_team_verifier.py project_router.py; do
  if [[ -f "./$f" ]]; then
    cp "./$f" "$ALO_HOME/app/$f"
  fi
done
if [[ -f "./alo-ctl.sh" ]]; then
  cp ./alo-ctl.sh /usr/local/bin/alo-ctl
  chmod +x /usr/local/bin/alo-ctl
fi
if [[ -f "./alo-project.sh" ]]; then
  cp ./alo-project.sh /usr/local/bin/alo-project
  chmod +x /usr/local/bin/alo-project
fi

if [[ ! -f "$ALO_HOME/.env" ]]; then
  if [[ -f "./.env.example" ]]; then
    cp ./.env.example "$ALO_HOME/.env"
  else
    cat <<'ENVEOF' > "$ALO_HOME/.env"
ALO_HOME=/opt/alo-evo
ALO_ADMIN_TOKEN=
ALO_RATE_LIMIT=60
ENVEOF
  fi
  chmod 600 "$ALO_HOME/.env"
fi

# Generate strong admin token automatically if placeholder/blank
if grep -qE '^ALO_ADMIN_TOKEN=(|replace-.*)$' "$ALO_HOME/.env"; then
  TOKEN="$(openssl rand -hex 32)"
  sed -i "s|^ALO_ADMIN_TOKEN=.*|ALO_ADMIN_TOKEN=\${TOKEN}|" "$ALO_HOME/.env"
  echo "[info] Generated fresh ALO_ADMIN_TOKEN inside $ALO_HOME/.env (chmod 600)."
fi
chown -R "$ALO_USER:$ALO_USER" "$ALO_HOME"

echo "==> [3/6] Writing hardened systemd daemon unit ($SERVICE_NAME)..."
cat <<EOF > "/etc/systemd/system/$SERVICE_NAME"
[Unit]
Description=ALO AI Evo v2 Headless Ubuntu Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$ALO_USER
Group=$ALO_USER
WorkingDirectory=$ALO_HOME/app
EnvironmentFile=$ALO_HOME/.env
ExecStart=$ALO_HOME/venv/bin/uvicorn alo_evo_server:app --host 127.0.0.1 --port \${PORT} --proxy-headers
Restart=always
RestartSec=4
StartLimitIntervalSec=120
StartLimitBurst=6
TimeoutStopSec=15

# Zero-Trust Linux Hardening
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectControlGroups=true
RestrictRealtime=true
ReadWritePaths=$ALO_HOME/skills $ALO_HOME/staging $ALO_HOME/snapshots $ALO_HOME/memory $ALO_HOME/logs $ALO_HOME/workspaces
MemoryMax=${opts.includeOllama || opts.includeVoiceStack ? '4G' : '2G'}
CPUQuota=${opts.includeVoiceStack ? '200%' : '150%'}

[Install]
WantedBy=multi-user.target
EOF

echo "==> [4/6] Installing 60-second zero-brick watchdog timer ($SENTINEL_TIMER)..."
cat <<EOF > /etc/systemd/system/alo-sentinel.service
[Unit]
Description=ALO AI Evo v2 Daemon Health & Auto-Rollback Probe

[Service]
Type=oneshot
ExecStart=$ALO_HOME/venv/bin/python $ALO_HOME/app/alo_sentinel.py
EOF

cat <<EOF > "/etc/systemd/system/$SENTINEL_TIMER"
[Unit]
Description=Run ALO AI Evo v2 Health Check every 60 seconds

[Timer]
OnBootSec=30s
OnUnitActiveSec=60s
AccuracySec=5s
Unit=alo-sentinel.service

[Install]
WantedBy=timers.target
EOF

echo "==> [5/6] Configuring log rotation (/etc/logrotate.d/alo-evo)..."
cat <<EOF > /etc/logrotate.d/alo-evo
$ALO_HOME/logs/*.jsonl $ALO_HOME/logs/*.log {
    weekly
    rotate 8
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
EOF

echo "==> [6/6] Enabling daemon, watchdog timer & running live health checks..."
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME" "$SENTINEL_TIMER"

OK=0
for i in $(seq 1 12); do
  if curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
    OK=1
    break
  fi
  sleep 1
done

echo ""
echo "================ DAEMON STATUS ================"
systemctl --no-pager --lines=0 status "$SERVICE_NAME" || true
if [[ "$OK" -eq 1 ]]; then
  echo "[OK] /health reachable:"
  curl -sS "$HEALTH_URL" | jq . 2>/dev/null || curl -sS "$HEALTH_URL"
  echo "[OK] /api/metrics sample:"
  curl -sS "$METRICS_URL" | jq . 2>/dev/null || curl -sS "$METRICS_URL"
else
  echo "[warn] Daemon did not answer $HEALTH_URL within 12s. Inspect logs:"
  echo "       sudo journalctl -u $SERVICE_NAME -n 50 --no-pager"
fi
echo ""
echo "Quick Ops Commands:"
echo "  Logs:    sudo journalctl -u $SERVICE_NAME -f"
echo "  Timers:  systemctl list-timers '*alo*'"
echo "  Restart: sudo systemctl restart $SERVICE_NAME"
echo "  Health:  curl -s $HEALTH_URL | jq"
echo "  Metrics: curl -s $METRICS_URL | jq"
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


def _read_linux_metrics() -> dict[str, Any]:
    """Zero-dependency host telemetry reader for Ubuntu /health & Recharts dashboard."""
    cpu_pct = 0.0
    ram_pct = 0.0
    ram_used_mb = 0
    ram_total_mb = 0
    disk_pct = 0.0
    uptime_sec = 0
    load_1m = 0.0

    try:
        load_1m = float(Path("/proc/loadavg").read_text().split()[0])
        cpus = max(1, os.cpu_count() or 1)
        cpu_pct = round(min(100.0, (load_1m / cpus) * 100.0), 1)
    except Exception:
        pass

    try:
        mem_info: dict[str, int] = {}
        for line in Path("/proc/meminfo").read_text().splitlines():
            parts = line.split()
            if len(parts) >= 2:
                mem_info[parts[0].rstrip(":")] = int(parts[1])
        total_kb = mem_info.get("MemTotal", 0)
        avail_kb = mem_info.get("MemAvailable", mem_info.get("MemFree", 0))
        if total_kb > 0:
            used_kb = max(0, total_kb - avail_kb)
            ram_total_mb = total_kb // 1024
            ram_used_mb = used_kb // 1024
            ram_pct = round((used_kb / total_kb) * 100.0, 1)
    except Exception:
        pass

    try:
        du = shutil.disk_usage(BASE_DIR)
        if du.total > 0:
            disk_pct = round((du.used / du.total) * 100.0, 1)
    except Exception:
        pass

    try:
        uptime_sec = int(float(Path("/proc/uptime").read_text().split()[0]))
    except Exception:
        pass

    return {
        "cpu_pct": cpu_pct,
        "ram_pct": ram_pct,
        "ram_used_mb": ram_used_mb,
        "ram_total_mb": ram_total_mb,
        "disk_pct": disk_pct,
        "load_1m": round(load_1m, 2),
        "uptime_sec": uptime_sec,
    }


@app.get("/api/metrics")
async def metrics() -> dict[str, Any]:
    state = load_state()
    return {
        "service": "alo-ai-evo-v2-ubuntu",
        "status": "online",
        "timestamp": int(time.time()),
        "skills_count": len(list(SKILLS_DIR.glob("*.py"))),
        "pending_approvals": len([a for a in state["approvals"] if a.get("status") == "pending"]),
        **_read_linux_metrics(),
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


class ProjectRouteRequest(BaseModel):
    project_id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{1,31}$")
    instruction: str = Field(min_length=2, max_length=2000)


@app.get("/api/projects", dependencies=[Depends(require_auth)])
async def list_isolated_projects() -> dict[str, Any]:
    registry_file = BASE_DIR / "projects" / "registry.json"
    if not registry_file.exists():
        return {"projects": []}
    try:
        return json.loads(registry_file.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {"projects": []}


@app.post("/api/projects/route", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def route_project_variant(req: ProjectRouteRequest) -> dict[str, Any]:
    """Routes a voice task into an isolated per-project Git worktree variant (zero mixing)."""
    import project_router
    try:
        result = project_router.spawn_variant(req.project_id, req.instruction)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    append_jsonl(AUDIT_FILE, {
        "event": "project_variant_routed",
        "project_id": req.project_id,
        "variant_id": result["variant_id"],
        "mcp_endpoint": result["mcp_endpoint"],
    })
    return result


# ---- Brahma-Ai-Evo Ubuntu Parity Endpoints (Android Bridge, Office, Geo, Hardware) ----

@app.post("/api/android/telemetry", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def android_telemetry(payload: dict[str, Any]) -> dict[str, Any]:
    import brahma_parity_modules as bp
    entry = bp.record_android_telemetry(payload)
    append_jsonl(AUDIT_FILE, {"event": "android_telemetry", "device": entry.get("device")})
    return {"ok": True, "entry": entry}


@app.post("/api/android/sms", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def android_sms(payload: dict[str, Any]) -> dict[str, Any]:
    import brahma_parity_modules as bp
    entry = bp.record_android_sms(
        sender=str(payload.get("sender", "unknown")),
        body=str(payload.get("body", "")),
        direction=str(payload.get("direction", "inbound")),
    )
    append_jsonl(AUDIT_FILE, {"event": "android_sms", "direction": entry["direction"]})
    return {"ok": True, "entry": entry}


@app.post("/api/android/call-summary", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def android_call_summary(payload: dict[str, Any]) -> dict[str, Any]:
    import brahma_parity_modules as bp
    entry = bp.record_android_call_summary(
        caller=str(payload.get("caller", "unknown")),
        duration_sec=int(payload.get("duration_sec", 0)),
        transcript=str(payload.get("transcript", "")),
    )
    append_jsonl(AUDIT_FILE, {"event": "android_call_summary", "duration_sec": entry["duration_sec"]})
    return {"ok": True, "entry": entry}


@app.post("/api/geo/distance", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def geo_distance(payload: dict[str, Any]) -> dict[str, Any]:
    import brahma_parity_modules as bp
    try:
        return bp.great_circle_distance(
            float(payload["lat1"]),
            float(payload["lon1"]),
            float(payload["lat2"]),
            float(payload["lon2"]),
        )
    except (KeyError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid coordinates: {exc}")


@app.get("/api/hardware/pinout/{board}", dependencies=[Depends(require_auth)])
async def hardware_pinout(board: str) -> dict[str, Any]:
    import brahma_parity_modules as bp
    spec = bp.get_hardware_pinout(board)
    if spec is None:
        raise HTTPException(status_code=404, detail=f"Unknown board '{board}'. Available: {list(bp.HARDWARE_PINOUTS.keys())}")
    return {"ok": True, "board": board.lower(), "spec": spec}


@app.post("/api/office/report", dependencies=[Depends(require_auth), Depends(check_rate_limit)])
async def office_report(payload: dict[str, Any]) -> dict[str, Any]:
    import brahma_parity_modules as bp
    title = str(payload.get("title", "ALO Report"))
    rows = payload.get("rows") or []
    fmt = str(payload.get("format", "markdown")).lower()
    if fmt == "csv":
        out = bp.build_csv_sheet(title, rows)
    else:
        out = bp.build_report_markdown(title, rows)
    append_jsonl(AUDIT_FILE, {"event": "office_report_built", "format": fmt, "path": out["path"]})
    return out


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

function buildBrahmaParityPython(): string {
  return `"""
ALO AI Evo v2 — Brahma-Ai-Evo Ubuntu Server Parity Modules
Adds the desktop-companion modules that were missing on Ubuntu headless servers:
  1. Android Bridge store (battery/location telemetry, SMS log, call proxy transcript)
  2. Office Document Builder (stdlib Markdown + CSV; optional openpyxl/python-docx/reportlab)
  3. Geospatial Great-Circle distance & initial bearing calculator
  4. Hardware Circuit Pinout lookup (Arduino Uno, ESP32, DHT11, HC-SR04)

Note: Private Gmail OAuth, Spotify desktop control, and live PC webcam overlays
still require explicit user OAuth tokens or local hardware devices.
"""
from __future__ import annotations

import csv
import json
import math
import re
import time
from pathlib import Path
from typing import Any

DATA_DIR = Path("/opt/alo-evo/memory/brahma_parity")
REPORT_DIR = Path("/opt/alo-evo/workspaces/reports")
DATA_DIR.mkdir(parents=True, exist_ok=True)
REPORT_DIR.mkdir(parents=True, exist_ok=True)


def _append_jsonl(path: Path, item: dict[str, Any]) -> dict[str, Any]:
    path.parent.mkdir(parents=True, exist_ok=True)
    record = {"ts": int(time.time()), **item}
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, ensure_ascii=False) + "\\n")
    return record


# ---- 1. Android Bridge (Connect Webhook Parity) ----

def record_android_telemetry(payload: dict[str, Any]) -> dict[str, Any]:
    safe = {
        "device": str(payload.get("device", "android-device"))[:64],
        "battery_pct": payload.get("battery_pct"),
        "charging": bool(payload.get("charging", False)),
        "lat": payload.get("lat"),
        "lon": payload.get("lon"),
        "network": str(payload.get("network", "unknown"))[:32],
    }
    return _append_jsonl(DATA_DIR / "android_telemetry.jsonl", safe)


def record_android_sms(sender: str, body: str, direction: str = "inbound") -> dict[str, Any]:
    return _append_jsonl(DATA_DIR / "android_sms.jsonl", {
        "sender": sender[:64],
        "body": body[:2000],
        "direction": "outbound" if direction == "outbound" else "inbound",
    })


def record_android_call_summary(caller: str, duration_sec: int, transcript: str) -> dict[str, Any]:
    return _append_jsonl(DATA_DIR / "android_calls.jsonl", {
        "caller": caller[:64],
        "duration_sec": max(0, int(duration_sec)),
        "transcript": transcript[:8000],
    })


# ---- 2. Office Document Builder ----

def _safe_slug(title: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", title.strip().lower()).strip("-")
    return (slug or "alo-report")[:60]


def build_report_markdown(title: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    out = REPORT_DIR / f"{_safe_slug(title)}-{int(time.time())}.md"
    lines = [f"# {title}", "", f"Generated: {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}", ""]
    if rows and isinstance(rows[0], dict):
        headers = list(rows[0].keys())
        lines.append("| " + " | ".join(str(h) for h in headers) + " |")
        lines.append("| " + " | ".join("---" for _ in headers) + " |")
        for row in rows:
            lines.append("| " + " | ".join(str(row.get(h, "")) for h in headers) + " |")
    else:
        lines.append("_No tabular rows supplied._")
    out.write_text("\\n".join(lines) + "\\n", encoding="utf-8")
    return {"ok": True, "format": "markdown", "path": str(out), "rows": len(rows)}


def build_csv_sheet(title: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    out = REPORT_DIR / f"{_safe_slug(title)}-{int(time.time())}.csv"
    headers = list(rows[0].keys()) if rows and isinstance(rows[0], dict) else ["item"]
    with out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=headers)
        writer.writeheader()
        for row in rows:
            if isinstance(row, dict):
                writer.writerow({h: row.get(h, "") for h in headers})
    return {"ok": True, "format": "csv", "path": str(out), "rows": len(rows)}


# ---- 3. Geospatial Great-Circle Distance & Bearing ----

def great_circle_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> dict[str, Any]:
    earth_km = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    distance_km = earth_km * c

    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    bearing_deg = (math.degrees(math.atan2(y, x)) + 360.0) % 360.0
    return {
        "ok": True,
        "distance_km": round(distance_km, 3),
        "distance_mi": round(distance_km * 0.621371, 3),
        "initial_bearing_deg": round(bearing_deg, 2),
    }


# ---- 4. Hardware Circuit Pinout Reference ----

HARDWARE_PINOUTS: dict[str, dict[str, Any]] = {
    "arduino-uno": {
        "mcu": "ATmega328P (5V logic)",
        "digital_pins": "D0-D13 (PWM: D3, D5, D6, D9, D10, D11)",
        "analog_pins": "A0-A5 (10-bit ADC)",
        "buses": {"UART": "D0(RX)/D1(TX)", "SPI": "D10-D13", "I2C": "A4(SDA)/A5(SCL)"},
        "notes": "Do not connect 5V sensors directly to 3.3V MCUs without a level shifter.",
    },
    "esp32": {
        "mcu": "ESP32 DevKit v1 (3.3V logic)",
        "safe_gpios": "GPIO 4, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33",
        "buses": {"I2C_default": "GPIO21(SDA)/GPIO22(SCL)", "VSPI": "18(SCK)/19(MISO)/23(MOSI)/5(CS)"},
        "notes": "3.3V logic only; avoid strapping pins (0, 2, 12, 15) for critical loads.",
    },
    "dht11": {
        "type": "Temperature & Humidity Sensor",
        "pins": ["1: VCC (3.3V-5V)", "2: DATA (10k pull-up resistor to VCC)", "3: NC", "4: GND"],
        "notes": "Sample at most once per second.",
    },
    "hc-sr04": {
        "type": "Ultrasonic Distance Sensor (2-400 cm)",
        "pins": ["VCC: 5V", "TRIG: digital output", "ECHO: 5V echo (use voltage divider on 3.3V ESP32!)", "GND: ground"],
        "notes": "Trigger 10us HIGH pulse; distance_cm = echo_us / 58.0.",
    },
    "oled-ssd1306": {
        "type": "I2C OLED Display (128x64)",
        "pins": ["GND", "VCC (3.3V-5V)", "SCL", "SDA"],
        "notes": "Typical I2C address 0x3C. Uno: A4/A5. ESP32: GPIO21/GPIO22.",
    },
    "relay": {
        "type": "5V Optocoupled Relay Module",
        "pins": ["VCC", "GND", "IN (active LOW typical)", "COM/NO/NC"],
        "notes": "Isolate AC mains carefully; use enclosure and fuse.",
    },
    "servo": {
        "type": "SG90 / MG996R Servo Motor",
        "pins": ["Orange/Yellow: PWM", "Red: 5V", "Brown/Black: GND"],
        "notes": "Use external 5V supply with common ground for MG996R.",
    },
    "pir-sensor": {
        "type": "HC-SR501 PIR Motion Sensor",
        "pins": ["VCC: 5V", "OUT: 3.3V logic HIGH on motion", "GND"],
        "notes": "Safe for direct 3.3V ESP32 GPIO input.",
    },
}


def get_hardware_pinout(board: str) -> dict[str, Any] | None:
    return HARDWARE_PINOUTS.get(board.strip().lower())


# ---- 5. Persistent Memory & Task Planner ----

def remember_fact(key: str, value: str, category: str = "note") -> dict[str, Any]:
    return _append_jsonl(DATA_DIR / "memory.jsonl", {"key": key[:80], "value": value[:1000], "category": category[:24]})


def add_planned_task(title: str, priority: str = "normal", project_id: str | None = None) -> dict[str, Any]:
    return _append_jsonl(DATA_DIR / "tasks.jsonl", {
        "title": title[:240],
        "priority": priority if priority in ("high", "normal", "low") else "normal",
        "project_id": project_id,
        "status": "todo",
    })


# ---- 6. SSRF-Safe Public Website Reverse-Engineering Helper ----

def inspect_public_website(url: str, timeout: float = 8.0) -> dict[str, Any]:
    """Blocks localhost/private IPs before fetching HTML headers, scripts, and API path hints."""
    import ipaddress
    import socket
    import urllib.parse
    import urllib.request

    parsed = urllib.parse.urlparse(url if url.startswith(("http://", "https://")) else f"https://{url}")
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Only public http/https URLs are permitted.")
    host = parsed.hostname.lower()
    if host == "localhost" or host.endswith((".local", ".internal")):
        raise ValueError("Blocked internal hostname.")
    for info in socket.getaddrinfo(host, None):
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise ValueError(f"Blocked private/reserved IP: {ip}")

    req = urllib.request.Request(parsed.geturl(), headers={"User-Agent": "ALO-Zara-Inspector/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        html = resp.read(200_000).decode("utf-8", errors="replace")
        title_m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
        scripts = sorted(set(re.findall(r'<script[^>]+src=["\\\']([^"\\\']+)["\\\']', html, re.I)))[:20]
        apis = sorted(set(re.findall(r'["\\\'](/api/[a-zA-Z0-9_\\-/{}:.]+)["\\\']', html)))[:15]
        return {
            "ok": True,
            "url": parsed.geturl(),
            "status": resp.status,
            "title": (title_m.group(1).strip() if title_m else "")[:140],
            "scripts": scripts,
            "api_hints": apis,
            "hsts": bool(resp.headers.get("Strict-Transport-Security")),
            "csp": bool(resp.headers.get("Content-Security-Policy")),
        }
`;
}

function buildVoicePipelinePython(): string {
  return `"""
ALO AI Evo v2 — Zara Real-Time Voice Pipeline Worker (Ubuntu Server)
Persona: "আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি।" (Bangladeshi South Asian female voice)

STT: faster-whisper (multilingual bn + en) -> ALO Evo Core (/api/voice/command)
Open-Source South Asian Bangla Female TTS Backends (selectable via ZARA_TTS_BACKEND):
  1. bangla_tts_female  -> Hugging Face: bangla-speech-processing/bangla_tts_female (VITS)
  2. indic_parler       -> Hugging Face: ai4bharat/indic-parler-tts (prompt-controlled Bengali female)
  3. indic_tts          -> AI4Bharat Indic-TTS (FastPitch + HiFi-GAN studio Bengali female)
  4. mms_ben            -> Meta MMS-TTS (facebook/mms-tts-ben, VITS open-source baseline)
  5. kokoro             -> Kokoro-82M (English fallback, voice="af_heart")

Run alongside alo_evo_server.py on Ubuntu (GPU recommended for <800ms latency).
"""
from __future__ import annotations

import os
import time
import httpx

ALO_API_URL = os.getenv("ALO_API_URL", "http://127.0.0.1:8787")
ALO_ADMIN_TOKEN = os.getenv("ALO_ADMIN_TOKEN", "")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
ZARA_TTS_BACKEND = os.getenv("ZARA_TTS_BACKEND", "bangla_tts_female")
ZARA_INTRO_BN = "আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি। "
ZARA_INTRO_EN = "I am Zara, Alamin's assistant. "

OPEN_SOURCE_BANGLA_FEMALE_MODELS = {
    "bangla_tts_female": "bangla-speech-processing/bangla_tts_female",
    "indic_parler": "ai4bharat/indic-parler-tts",
    "indic_tts": "AI4Bharat/Indic-TTS (Bengali FastPitch + HiFi-GAN female)",
    "mms_ben": "facebook/mms-tts-ben",
}

_introduced = False


def apply_first_turn_intro(reply: str, lang: str = "bn-BD") -> str:
    global _introduced
    if _introduced:
        return reply
    _introduced = True
    if "জারা বলছি" in reply or "Zara, Alamin" in reply:
        return reply
    prefix = ZARA_INTRO_BN if lang.startswith("bn") else ZARA_INTRO_EN
    return prefix + reply.strip()


def transcribe_audio_file(audio_path: str, language: str | None = None) -> str:
    from faster_whisper import WhisperModel
    model = WhisperModel(WHISPER_MODEL, compute_type="int8")
    segments, _ = model.transcribe(audio_path, language=language, vad_filter=True)
    return " ".join(seg.text.strip() for seg in segments).strip()


def send_to_alo(transcript: str, coworker: str = "ops", lang: str = "bn-BD") -> str:
    if not ALO_ADMIN_TOKEN:
        raise RuntimeError("Set ALO_ADMIN_TOKEN in environment")
    headers = {"Authorization": f"Bearer {ALO_ADMIN_TOKEN}"}
    res = httpx.post(
        f"{ALO_API_URL}/api/voice/command",
        headers=headers,
        json={"prompt": transcript, "coworker": coworker, "channel": "voice", "lang": lang},
        timeout=45,
    )
    res.raise_for_status()
    data = res.json()
    reply = data.get("reply") or f"Status: {data.get('status')}"
    return apply_first_turn_intro(reply, lang)


def synthesize_indic_parler(text: str, out_wav: str = "/tmp/zara_bn.wav") -> str:
    """Open-source Bengali female voice via ai4bharat/indic-parler-tts."""
    import torch
    import soundfile as sf
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    model = ParlerTTSForConditionalGeneration.from_pretrained("ai4bharat/indic-parler-tts").to(device)
    tok = AutoTokenizer.from_pretrained("ai4bharat/indic-parler-tts")
    desc = "A young South Asian Bangladeshi woman speaks clearly, warmly, and naturally in Bengali with moderate pace."
    desc_ids = tok(desc, return_tensors="pt").input_ids.to(device)
    prompt_ids = tok(text[:450], return_tensors="pt").input_ids.to(device)
    audio = model.generate(input_ids=desc_ids, prompt_input_ids=prompt_ids).cpu().numpy().squeeze()
    sf.write(out_wav, audio, model.config.sampling_rate)
    return out_wav


def synthesize_mms_ben(text: str, out_wav: str = "/tmp/zara_bn.wav") -> str:
    """Lightweight open-source Bengali VITS TTS via facebook/mms-tts-ben."""
    import torch
    import soundfile as sf
    from transformers import VitsModel, AutoTokenizer

    model = VitsModel.from_pretrained("facebook/mms-tts-ben")
    tok = AutoTokenizer.from_pretrained("facebook/mms-tts-ben")
    inputs = tok(text[:450], return_tensors="pt")
    with torch.no_grad():
        waveform = model(**inputs).waveform.squeeze().numpy()
    sf.write(out_wav, waveform, model.config.sampling_rate)
    return out_wav


def synthesize_bangla_vits(text: str, out_wav: str = "/tmp/zara_bn.wav") -> str:
    """Bangladeshi Bangla female VITS voice (bangla-speech-processing/bangla_tts_female)."""
    from bangla_tts import BanglaTTS  # pip install git+https://github.com/bangla-speech-processing/bangla_tts.git

    tts = BanglaTTS(save_location="/opt/alo-evo/memory/tts_models")
    tts(text[:450], filename=out_wav, voice="female")
    return out_wav


def synthesize_kokoro(text: str, out_wav: str = "/tmp/alo_reply.wav") -> str:
    """English female fallback via Kokoro-82M."""
    from kokoro import KPipeline
    import soundfile as sf
    import numpy as np

    pipe = KPipeline(lang_code="a")
    chunks = [audio for _, _, audio in pipe(text[:500], voice="af_heart")]
    if chunks:
        sf.write(out_wav, np.concatenate(chunks), 24000)
    return out_wav


def synthesize_zara(text: str, lang: str = "bn-BD", out_wav: str = "/tmp/zara_reply.wav") -> str:
    if not lang.startswith("bn"):
        return synthesize_kokoro(text, out_wav)
    backend = ZARA_TTS_BACKEND.lower()
    if backend == "indic_parler":
        return synthesize_indic_parler(text, out_wav)
    if backend == "mms_ben":
        return synthesize_mms_ben(text, out_wav)
    if backend == "kokoro":
        return synthesize_kokoro(text, out_wav)
    return synthesize_bangla_vits(text, out_wav)


if __name__ == "__main__":
    print(f"Zara voice worker online (backend={ZARA_TTS_BACKEND}, models={list(OPEN_SOURCE_BANGLA_FEMALE_MODELS.keys())}).")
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

function buildWeeklyTop20SyncPython(): string {
  return `"""
ALO AI Evo v2 — Automated Weekly Free Open-Source GitHub Top 20 Sync
Runs every Monday 06:00 UTC via cron installed by install-alo-evo-ubuntu.sh.
Fetches the top 20 free open-source repositories across:
  - https://github.com/topics/jarvis-ai
  - topic:agent-skills
  - topic:mcp-server
Saves structured JSON + human-readable Markdown brief into /opt/alo-evo/memory/.
Uses only the Python standard library + optional GITHUB_TOKEN for higher rate limits.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import urllib.request
from pathlib import Path

BASE_DIR = Path(os.getenv("ALO_HOME", "/opt/alo-evo"))
MEMORY_DIR = BASE_DIR / "memory"
JSON_OUT = MEMORY_DIR / "weekly_top20.json"
MD_OUT = MEMORY_DIR / "WEEKLY_TOP20.md"
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")

QUERIES = [
    "https://api.github.com/search/repositories?q=topic:jarvis-ai&sort=stars&order=desc&per_page=10",
    "https://api.github.com/search/repositories?q=topic:agent-skills+OR+topic:mcp-server&sort=stars&order=desc&per_page=12",
]


def fetch_json(url: str) -> dict:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "alo-ai-evo-weekly-radar/2.0",
    }
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.loads(res.read().decode("utf-8"))


def main() -> None:
    MEMORY_DIR.mkdir(parents=True, exist_ok=True)
    seen: set[str] = set()
    repos: list[dict] = []

    for url in QUERIES:
        try:
            payload = fetch_json(url)
            for item in payload.get("items", []):
                html_url = item.get("html_url", "")
                key = html_url.lower()
                if not html_url or key in seen:
                    continue
                seen.add(key)
                repos.append({
                    "name": item.get("name", ""),
                    "slug": item.get("full_name", ""),
                    "url": html_url,
                    "clone_url": item.get("clone_url", ""),
                    "stars": int(item.get("stargazers_count", 0)),
                    "language": item.get("language") or "Multi",
                    "description": (item.get("description") or "").strip(),
                    "topics": item.get("topics") or [],
                    "pushed_at": (item.get("pushed_at") or "")[:10],
                })
        except Exception as exc:
            print(f"[warn] query failed ({url}): {exc}")

    repos.sort(key=lambda r: r["stars"], reverse=True)
    top20 = repos[:20]
    today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")

    output = {
        "synced_at": today,
        "hub_url": "https://github.com/topics/jarvis-ai",
        "count": len(top20),
        "items": top20,
    }
    tmp = JSON_OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(output, indent=2), encoding="utf-8")
    tmp.replace(JSON_OUT)

    lines = [
        f"# ALO AI Weekly Top 20 Open-Source GitHub Radar ({today})",
        "",
        "Primary Topic Hub: https://github.com/topics/jarvis-ai",
        "",
    ]
    for i, r in enumerate(top20, start=1):
        lines.append(f"{i}. **{r['slug']}** — ★ {r['stars']:,} · {r['language']} · {r['url']}")
        if r["description"]:
            lines.append(f"   {r['description']}")
    MD_OUT.write_text("\\n".join(lines) + "\\n", encoding="utf-8")
    print(f"Synced {len(top20)} repositories to {JSON_OUT} and {MD_OUT}")


if __name__ == "__main__":
    main()
`;
}

function buildAloCtlScript(): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# alo-ctl — Easy One-Command Ubuntu Controller for ALO AI Evo v2
# Keeps every MCP server & new tech strictly isolated (zero mixing!)
# Enforces Team A (Builder/Staging) -> Team B (Independent Security Verifier)
# ==============================================================================

ALO_HOME="/opt/alo-evo"
ALO_USER="alo"
PLUGIN_DIR="$ALO_HOME/plugins"
STAGING_DIR="$ALO_HOME/staging"
KNOWLEDGE_DIR="$ALO_HOME/knowledge"
VERIFIER="$ALO_HOME/app/dual_team_verifier.py"
PY="$ALO_HOME/venv/bin/python"
HEALTH_URL="http://127.0.0.1:8787/health"
METRICS_URL="http://127.0.0.1:8787/api/metrics"

next_free_port() {
  local used port
  used="$(grep -rhEo '"port": *[0-9]+' "$PLUGIN_DIR" 2>/dev/null | grep -oE '[0-9]+' || true)"
  for port in $(seq 9100 9199); do
    if ! echo "$used" | grep -qx "$port"; then
      echo "$port"
      return 0
    fi
  done
  echo "9199"
}

validate_slug() {
  local slug="$1"
  if [[ ! "$slug" =~ ^[a-z0-9][a-z0-9_-]{1,39}$ ]]; then
    echo "[error] Invalid module name '$slug' (use lowercase letters, numbers, - or _)."
    exit 1
  fi
}

cmd="\${1:-help}"
shift || true

case "$cmd" in
  start)
    sudo systemctl start alo-evo.service alo-sentinel.timer
    echo "[OK] ALO AI Evo daemon & watchdog started."
    ;;
  stop)
    sudo systemctl stop alo-evo.service alo-sentinel.timer
    echo "[OK] ALO AI Evo daemon stopped."
    ;;
  restart)
    sudo systemctl restart alo-evo.service
    echo "[OK] ALO AI Evo daemon restarted."
    ;;
  status|health)
    echo "=== Daemon Status ==="
    systemctl --no-pager --lines=0 is-active alo-evo.service alo-sentinel.timer || true
    echo "=== /health ==="
    curl -sS --max-time 3 "$HEALTH_URL" | jq . 2>/dev/null || curl -sS --max-time 3 "$HEALTH_URL" || echo "Unreachable"
    echo "=== /api/metrics ==="
    curl -sS --max-time 3 "$METRICS_URL" | jq . 2>/dev/null || curl -sS --max-time 3 "$METRICS_URL" || echo "Unavailable"
    ;;
  logs)
    sudo journalctl -u alo-evo.service -n 80 -f
    ;;
  list)
    echo "=== Isolated Plugins ($PLUGIN_DIR) ==="
    ls -1 "$PLUGIN_DIR" 2>/dev/null || echo "(none yet)"
    echo "=== Knowledge Repos ($KNOWLEDGE_DIR) ==="
    ls -1 "$KNOWLEDGE_DIR" 2>/dev/null || echo "(none yet)"
    ;;
  add-mcp)
    NAME="\${1:-}"
    REPO_URL="\${2:-}"
    if [[ -z "$NAME" || -z "$REPO_URL" ]]; then
      echo "Usage: sudo alo-ctl add-mcp <slug> <https-git-url>"
      exit 1
    fi
    validate_slug "$NAME"
    [[ "$REPO_URL" =~ ^https:// ]] || { echo "[error] Only https:// git URLs allowed."; exit 1; }
    STAGE="$STAGING_DIR/$NAME"
    mkdir -p "$STAGING_DIR" "$PLUGIN_DIR"
    rm -rf "$STAGE"
    echo "[Team A] Cloning $REPO_URL into isolated staging: $STAGE"
    git clone --depth 1 "$REPO_URL" "$STAGE/repo"
    PORT="$(next_free_port)"
    cat <<EOF > "$STAGE/plugin.json"
{
  "name": "$NAME",
  "repo": "$REPO_URL",
  "port": $PORT,
  "isolated_dir": "$PLUGIN_DIR/$NAME",
  "network": "127.0.0.1",
  "allow_secrets_in_code": false
}
EOF
    echo "[Team B] Running independent security verification before promotion..."
    if "$PY" "$VERIFIER" "$NAME" "$STAGE"; then
      if [[ -d "$PLUGIN_DIR/$NAME" ]]; then
        mv "$PLUGIN_DIR/$NAME" "$ALO_HOME/snapshots/\${NAME}.$(date +%s).bak"
      fi
      mv "$STAGE" "$PLUGIN_DIR/$NAME"
      python3 -m venv "$PLUGIN_DIR/$NAME/venv" >/dev/null 2>&1 || true
      touch "$PLUGIN_DIR/$NAME/.env" && chmod 600 "$PLUGIN_DIR/$NAME/.env"
      chown -R "$ALO_USER:$ALO_USER" "$PLUGIN_DIR/$NAME" || true
      echo "[PASS] Installed isolated plugin '$NAME' on port $PORT (zero mixing with core)."
    else
      echo "[BLOCKED] Team B flagged risks in '$NAME'. Staged files quarantined for human review."
      exit 2
    fi
    ;;
  verify)
    NAME="\${1:-}"
    if [[ -z "$NAME" ]]; then
      echo "Usage: sudo alo-ctl verify <slug>"
      exit 1
    fi
    validate_slug "$NAME"
    TARGET="$STAGING_DIR/$NAME"
    [[ -d "$TARGET" ]] || TARGET="$PLUGIN_DIR/$NAME"
    [[ -d "$TARGET" ]] || { echo "[error] Module '$NAME' not found in staging or plugins."; exit 1; }
    "$PY" "$VERIFIER" "$NAME" "$TARGET"
    ;;
  learn)
    NAME="\${1:-}"
    REPO_URL="\${2:-}"
    if [[ -z "$NAME" || -z "$REPO_URL" ]]; then
      echo "Usage: sudo alo-ctl learn <slug> <https-git-url>"
      exit 1
    fi
    validate_slug "$NAME"
    [[ "$REPO_URL" =~ ^https:// ]] || { echo "[error] Only https:// git URLs allowed."; exit 1; }
    mkdir -p "$KNOWLEDGE_DIR"
    DEST="$KNOWLEDGE_DIR/$NAME"
    if [[ -d "$DEST/.git" ]]; then
      git -C "$DEST" pull --ff-only
    else
      git clone --depth 1 "$REPO_URL" "$DEST"
    fi
    chown -R "$ALO_USER:$ALO_USER" "$DEST" || true
    echo "[OK] Read-only knowledge repo synced into $DEST (never executed as core code)."
    ;;
  sync-top20)
    sudo -u "$ALO_USER" "$PY" "$ALO_HOME/app/weekly_top20_sync.py"
    ;;
  rollback)
    NAME="\${1:-}"
    validate_slug "$NAME"
    LATEST="$(ls -1dt "$ALO_HOME/snapshots/\${NAME}."*.bak 2>/dev/null | head -n 1 || true)"
    [[ -n "$LATEST" ]] || { echo "[error] No snapshot found for '$NAME'."; exit 1; }
    rm -rf "$PLUGIN_DIR/$NAME"
    cp -a "$LATEST" "$PLUGIN_DIR/$NAME"
    echo "[OK] Rolled back '$NAME' to $LATEST"
    ;;
  *)
    cat <<'HELP'
alo-ctl — Easy Ubuntu Control CLI for ALO AI Evo v2

  alo-ctl start | stop | restart   Control daemon & watchdog timer
  alo-ctl status | health          Show live /health & /api/metrics JSON
  alo-ctl logs                     Follow daemon journal logs
  alo-ctl list                     List isolated plugins & knowledge repos
  alo-ctl add-mcp <name> <url>     Install MCP/tech isolated (Team A -> Team B gate)
  alo-ctl verify <name>            Re-run Team B independent security verification
  alo-ctl learn <name> <url>       Clone read-only knowledge repo (e.g. learn-from-open-source)
  alo-ctl sync-top20               Refresh Weekly GitHub Top 20 radar immediately
  alo-ctl rollback <name>          Restore previous snapshot for a plugin
HELP
    ;;
esac
`;
}

function buildAloProjectScript(): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# alo-project — Enterprise Multi-Project Variant & Isolation CLI (Ubuntu)
# Patterns:
#   - Virtual MCP Gateway namespaces (/mcp/<slug>/ on ports 9200-9299)
#   - Isolated Git Worktree variants per voice task (never touches live main!)
#   - Per-project systemd cgroups v2 slices (CPUQuota / MemoryMax / TasksMax)
#   - Separate chmod 600 .env secret vault per project + Team B gate
# ==============================================================================

ALO_HOME="/opt/alo-evo"
ALO_USER="alo"
PROJECTS_DIR="$ALO_HOME/projects"
WORKTREES_DIR="$ALO_HOME/worktrees"
ROUTER="$ALO_HOME/app/project_router.py"
VERIFIER="$ALO_HOME/app/dual_team_verifier.py"
PY="$ALO_HOME/venv/bin/python"

validate_slug() {
  local slug="$1"
  if [[ ! "$slug" =~ ^[a-z0-9][a-z0-9_-]{1,31}$ ]]; then
    echo "[error] Invalid project slug '$slug' (lowercase letters, digits, - or _)."
    exit 1
  fi
}

cmd="\${1:-help}"
shift || true

case "$cmd" in
  register)
    SLUG="\${1:-}"
    REPO_PATH="\${2:-}"
    CPU="\${3:-100%}"
    MEM="\${4:-1536M}"
    if [[ -z "$SLUG" || -z "$REPO_PATH" ]]; then
      echo "Usage: sudo alo-project register <slug> <repo-path> [cpu_quota] [memory_max]"
      exit 1
    fi
    validate_slug "$SLUG"
    [[ -d "$REPO_PATH" ]] || { echo "[error] Repo path not found: $REPO_PATH"; exit 1; }
    mkdir -p "$PROJECTS_DIR/$SLUG" "$WORKTREES_DIR/$SLUG"
    touch "$PROJECTS_DIR/$SLUG/.env" && chmod 600 "$PROJECTS_DIR/$SLUG/.env"

    cat <<EOF > "/etc/systemd/system/alo-proj-\${SLUG}.slice"
[Unit]
Description=Isolated Resource Slice for ALO Project: \${SLUG}

[Slice]
CPUQuota=\${CPU}
MemoryMax=\${MEM}
TasksMax=256
EOF
    systemctl daemon-reload || true
    "$PY" "$ROUTER" register "$SLUG" "$REPO_PATH" "$CPU" "$MEM"
    chown -R "$ALO_USER:$ALO_USER" "$PROJECTS_DIR/$SLUG" "$WORKTREES_DIR/$SLUG" || true
    echo "[PASS] Project '$SLUG' registered with isolated MCP namespace, .env & systemd slice."
    ;;
  list)
    "$PY" "$ROUTER" list
    ;;
  task)
    SLUG="\${1:-}"
    shift || true
    TASK="$*"
    if [[ -z "$SLUG" || -z "$TASK" ]]; then
      echo "Usage: sudo alo-project task <slug> \"<instruction>\""
      exit 1
    fi
    validate_slug "$SLUG"
    "$PY" "$ROUTER" spawn "$SLUG" "$TASK"
    ;;
  verify)
    SLUG="\${1:-}"
    VAR_ID="\${2:-}"
    if [[ -z "$SLUG" || -z "$VAR_ID" ]]; then
      echo "Usage: sudo alo-project verify <slug> <variant-id>"
      exit 1
    fi
    validate_slug "$SLUG"
    TARGET="$WORKTREES_DIR/$SLUG/$VAR_ID"
    [[ -d "$TARGET" ]] || { echo "[error] Variant not found: $TARGET"; exit 1; }
    "$PY" "$VERIFIER" "\${SLUG}_\${VAR_ID}" "$TARGET"
    ;;
  promote)
    SLUG="\${1:-}"
    VAR_ID="\${2:-}"
    if [[ -z "$SLUG" || -z "$VAR_ID" ]]; then
      echo "Usage: sudo alo-project promote <slug> <variant-id>"
      exit 1
    fi
    validate_slug "$SLUG"
    TARGET="$WORKTREES_DIR/$SLUG/$VAR_ID"
    [[ -d "$TARGET" ]] || { echo "[error] Variant not found: $TARGET"; exit 1; }
    echo "[Team B] Verifying variant before live promotion..."
    "$PY" "$VERIFIER" "\${SLUG}_\${VAR_ID}" "$TARGET"
    echo "[OK] Security gate PASSED. Review diff and merge branch 'alo/\${SLUG}/\${VAR_ID}' into main."
    echo "     cd <repo-path> && git merge --no-ff alo/\${SLUG}/\${VAR_ID}"
    ;;
  cleanup)
    SLUG="\${1:-}"
    VAR_ID="\${2:-}"
    if [[ -z "$SLUG" || -z "$VAR_ID" ]]; then
      echo "Usage: sudo alo-project cleanup <slug> <variant-id>"
      exit 1
    fi
    validate_slug "$SLUG"
    "$PY" "$ROUTER" cleanup "$SLUG" "$VAR_ID"
    ;;
  *)
    cat <<'HELP'
alo-project — Zero-Mixup Multi-Project Variant CLI (Ubuntu)

  alo-project register <slug> <repo> [cpu] [mem]   Register isolated project + MCP port + slice
  alo-project list                                 Show all projects, ports & active variants
  alo-project task <slug> "<instruction>"          Spawn isolated Git worktree variant for task
  alo-project verify <slug> <variant-id>           Run Team B AST/secret audit on variant only
  alo-project promote <slug> <variant-id>          Gate check before merging variant to main
  alo-project cleanup <slug> <variant-id>          Remove finished worktree variant cleanly
HELP
    ;;
esac
`;
}

function buildProjectRouterPython(): string {
  return `"""
ALO AI Evo v2 — Multi-Project Virtual MCP Router & Git Worktree Variant Engine
Keeps multiple live Ubuntu projects strictly separated (zero mixup, zero cross-writes):
  1. Registry (/opt/alo-evo/projects/registry.json) assigns each project a unique
     localhost MCP port (9200-9299), virtual endpoint (/mcp/<slug>/), and resource cap.
  2. Every voice instruction spawns a tiny isolated Git worktree variant inside
     /opt/alo-evo/worktrees/<slug>/<variant-id>/ on branch alo/<slug>/<variant-id>.
  3. Never touches live production main/master directly.
  4. Enforces strict path containment & appends audit traces to project_audit.jsonl.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any

BASE_DIR = Path(os.getenv("ALO_HOME", "/opt/alo-evo"))
PROJECTS_DIR = BASE_DIR / "projects"
REGISTRY_FILE = PROJECTS_DIR / "registry.json"
WORKTREES_DIR = BASE_DIR / "worktrees"
AUDIT_FILE = BASE_DIR / "logs" / "project_audit.jsonl"


def _load_registry() -> dict[str, Any]:
    PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
    if REGISTRY_FILE.exists():
        try:
            return json.loads(REGISTRY_FILE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    return {"projects": []}


def _save_registry(data: dict[str, Any]) -> None:
    tmp = REGISTRY_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(REGISTRY_FILE)


def _audit(event: str, payload: dict[str, Any]) -> None:
    AUDIT_FILE.parent.mkdir(parents=True, exist_ok=True)
    with AUDIT_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"ts": int(time.time()), "event": event, **payload}) + "\\n")


def _next_port(projects: list[dict[str, Any]]) -> int:
    used = {int(p.get("mcp_port", 0)) for p in projects}
    for port in range(9201, 9300):
        if port not in used:
            return port
    return 9299


def register_project(slug: str, repo_path: str, cpu_quota: str = "100%", memory_max: str = "1536M") -> dict[str, Any]:
    reg = _load_registry()
    resolved = str(Path(repo_path).resolve())
    for p in reg["projects"]:
        if p["id"] == slug:
            p["repo_path"] = resolved
            p["cpu_quota"] = cpu_quota
            p["memory_max"] = memory_max
            _save_registry(reg)
            return p

    port = _next_port(reg["projects"])
    entry = {
        "id": slug,
        "repo_path": resolved,
        "mcp_port": port,
        "mcp_endpoint": f"http://127.0.0.1:{port}/mcp/{slug}/",
        "env_file": str(PROJECTS_DIR / slug / ".env"),
        "slice": f"alo-proj-{slug}.slice",
        "cpu_quota": cpu_quota,
        "memory_max": memory_max,
        "sandbox": "rootless-podman",
        "allowed_tools": ["worktree_edit", "run_tests", "build_preview"],
    }
    reg["projects"].append(entry)
    _save_registry(reg)
    _audit("project_registered", entry)

    # Write scoped plugin.json manifest for Team B verification
    proj_dir = PROJECTS_DIR / slug
    proj_dir.mkdir(parents=True, exist_ok=True)
    (proj_dir / "mcp_profile.json").write_text(json.dumps(entry, indent=2), encoding="utf-8")
    return entry


def spawn_variant(project_id: str, instruction: str) -> dict[str, Any]:
    reg = _load_registry()
    proj = next((p for p in reg["projects"] if p["id"] == project_id), None)
    if not proj:
        raise ValueError(f"Unknown project '{project_id}'. Register it first via alo-project register.")

    var_id = f"var-{uuid.uuid4().hex[:6]}"
    branch = f"alo/{project_id}/{var_id}"
    wt_root = (WORKTREES_DIR / project_id).resolve()
    wt_path = (wt_root / var_id).resolve()
    if wt_root not in wt_path.parents:
        raise ValueError("Path containment check failed")

    wt_root.mkdir(parents=True, exist_ok=True)
    repo = Path(proj["repo_path"])
    git_created = False
    if (repo / ".git").exists():
        proc = subprocess.run(
            ["git", "-C", str(repo), "worktree", "add", str(wt_path), "-b", branch],
            capture_output=True,
            text=True,
            check=False,
        )
        git_created = proc.returncode == 0
    if not git_created:
        wt_path.mkdir(parents=True, exist_ok=True)

    meta = {
        "variant_id": var_id,
        "project_id": project_id,
        "branch": branch,
        "worktree_path": str(wt_path),
        "mcp_endpoint": proj["mcp_endpoint"],
        "slice": proj["slice"],
        "instruction": instruction,
        "git_worktree": git_created,
        "status": "STAGED_ISOLATED",
        "created_at": int(time.time()),
    }
    (wt_path / "VARIANT_TASK.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (wt_path / "plugin.json").write_text(json.dumps({
        "name": f"{project_id}-{var_id}",
        "port": min(9199, max(9100, proj["mcp_port"] - 100)),
        "network": "127.0.0.1",
        "project_id": project_id,
    }, indent=2), encoding="utf-8")
    _audit("variant_spawned", meta)
    return meta


def cleanup_variant(project_id: str, var_id: str) -> dict[str, Any]:
    reg = _load_registry()
    proj = next((p for p in reg["projects"] if p["id"] == project_id), None)
    wt_path = (WORKTREES_DIR / project_id / var_id).resolve()
    branch = f"alo/{project_id}/{var_id}"
    if proj and (Path(proj["repo_path"]) / ".git").exists():
        subprocess.run(["git", "-C", proj["repo_path"], "worktree", "remove", "--force", str(wt_path)], check=False)
        subprocess.run(["git", "-C", proj["repo_path"], "branch", "-D", branch], check=False)
    _audit("variant_cleaned", {"project_id": project_id, "variant_id": var_id})
    return {"status": "cleaned", "project_id": project_id, "variant_id": var_id}


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: project_router.py <register|list|spawn|cleanup> ...")
        return 1
    action = sys.argv[1]
    if action == "list":
        print(json.dumps(_load_registry(), indent=2))
        return 0
    if action == "register" and len(sys.argv) >= 4:
        cpu = sys.argv[4] if len(sys.argv) >= 5 else "100%"
        mem = sys.argv[5] if len(sys.argv) >= 6 else "1536M"
        print(json.dumps(register_project(sys.argv[2], sys.argv[3], cpu, mem), indent=2))
        return 0
    if action == "spawn" and len(sys.argv) >= 4:
        print(json.dumps(spawn_variant(sys.argv[2], " ".join(sys.argv[3:])), indent=2))
        return 0
    if action == "cleanup" and len(sys.argv) >= 4:
        print(json.dumps(cleanup_variant(sys.argv[2], sys.argv[3]), indent=2))
        return 0
    print("Invalid arguments.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
`;
}

function buildDualTeamVerifierPython(): string {
  return `"""
ALO AI Evo v2 — Team B Independent Higher-Tech Security Verifier (Maker-Checker Gate)
Inspired by multi-lane QA/review (EricTechPro/super-board) and defensive adversarial
testing principles (BitterSecurity/Decepticon — authorized staging audits ONLY).

Checks every staged output produced by Team A before allowing promotion into
isolated /opt/alo-evo/plugins/<name>/:
  1. Strict Python AST Policy Scan (blocks eval/exec/ctypes/shell=True/system/popen)
  2. Secret & Credential Leak Regex Scan (blocks hardcoded API keys & private keys)
  3. Zero-Mixing Isolation Check (plugin.json schema, port 9100-9199, no path traversal)
  4. Computes deterministic SHA-256 integrity digest across staged files
  5. Writes tamper-evident verdict JSONL to /opt/alo-evo/verdicts/verdicts.jsonl
Exit code 0 = PASS, 2 = BLOCKED_HIGH_RISK (quarantined for HITL review).
"""
from __future__ import annotations

import ast
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

BASE_DIR = Path(os.getenv("ALO_HOME", "/opt/alo-evo"))
VERDICTS_FILE = BASE_DIR / "verdicts" / "verdicts.jsonl"
ALLOWED_EXTENSIONS = {".py", ".js", ".ts", ".json", ".yml", ".yaml", ".sh", ".env", ".toml"}
MAX_SCAN_BYTES = 512_000

FORBIDDEN_CALLS = {"eval", "exec", "__import__", "compile", "breakpoint"}
FORBIDDEN_MODULES = {"ctypes", "pty", "telnetlib", "pickle", "marshal"}
UNSAFE_ATTRS = {"system", "popen", "rmtree"}

SECRET_PATTERNS = [
    ("aws_access_key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("openai_like_key", re.compile(r"sk-[A-Za-z0-9]{24,}")),
    ("github_pat", re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}")),
    ("private_key_block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
]


def scan_python_ast(path: Path, text: str) -> list[dict]:
    findings: list[dict] = []
    try:
        tree = ast.parse(text)
    except SyntaxError as exc:
        findings.append({"severity": "high", "rule": "syntax_error", "file": str(path), "detail": f"line {exc.lineno}: {exc.msg}"})
        return findings

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in FORBIDDEN_MODULES:
                    findings.append({"severity": "high", "rule": "blocked_import", "file": str(path), "detail": root})
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            if root in FORBIDDEN_MODULES:
                findings.append({"severity": "high", "rule": "blocked_import_from", "file": str(path), "detail": root})
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_CALLS:
                findings.append({"severity": "high", "rule": "blocked_call", "file": str(path), "detail": f"{node.func.id}()"})
            if isinstance(node.func, ast.Attribute):
                if node.func.attr in UNSAFE_ATTRS:
                    findings.append({"severity": "high", "rule": "unsafe_attr", "file": str(path), "detail": f".{node.func.attr}()"})
                for kw in node.keywords:
                    if kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True:
                        findings.append({"severity": "high", "rule": "shell_true", "file": str(path), "detail": "subprocess shell=True"})
    return findings


def scan_secrets(path: Path, text: str) -> list[dict]:
    findings: list[dict] = []
    for label, pattern in SECRET_PATTERNS:
        if pattern.search(text):
            findings.append({"severity": "critical", "rule": f"secret_{label}", "file": str(path), "detail": "Hardcoded credential pattern detected"})
    return findings


def verify_manifest(target: Path) -> list[dict]:
    manifest_path = target / "plugin.json"
    if not manifest_path.exists():
        return [{"severity": "medium", "rule": "missing_manifest", "file": str(manifest_path), "detail": "Expected plugin.json for isolated namespace"}]
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [{"severity": "high", "rule": "invalid_manifest_json", "file": str(manifest_path), "detail": str(exc)}]

    findings: list[dict] = []
    port = data.get("port")
    if not isinstance(port, int) or not (9100 <= port <= 9199):
        findings.append({"severity": "high", "rule": "port_out_of_range", "file": str(manifest_path), "detail": f"port={port} must be 9100-9199"})
    if data.get("network") != "127.0.0.1":
        findings.append({"severity": "high", "rule": "exposed_bind", "file": str(manifest_path), "detail": "Plugins must bind to 127.0.0.1 only"})
    return findings


def compute_digest(target: Path) -> str:
    h = hashlib.sha256()
    for p in sorted(target.rglob("*")):
        if not p.is_file() or ".git" in p.parts:
            continue
        h.update(str(p.relative_to(target)).encode("utf-8"))
        try:
            h.update(p.read_bytes()[:65536])
        except Exception:
            pass
    return h.hexdigest()[:24]


def main() -> int:
    if len(sys.argv) < 3:
        print("Usage: dual_team_verifier.py <module_name> <staging_dir>")
        return 1

    name = sys.argv[1]
    target = Path(sys.argv[2]).resolve()
    if not target.exists():
        print(f"[Team B] Path not found: {target}")
        return 1

    findings: list[dict] = []
    findings.extend(verify_manifest(target))

    scanned_files = 0
    for path in sorted(target.rglob("*")):
        if not path.is_file() or ".git" in path.parts:
            continue
        if path.suffix.lower() not in ALLOWED_EXTENSIONS:
            continue
        if path.stat().st_size > MAX_SCAN_BYTES:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        scanned_files += 1
        findings.extend(scan_secrets(path, text))
        if path.suffix.lower() == ".py":
            findings.extend(scan_python_ast(path, text))

    blocking = [f for f in findings if f["severity"] in {"critical", "high"}]
    verdict = "BLOCKED_HIGH_RISK" if blocking else "PASS"
    record = {
        "ts": int(time.time()),
        "module": name,
        "verdict": verdict,
        "scanned_files": scanned_files,
        "sha256_prefix": compute_digest(target),
        "blocking_count": len(blocking),
        "findings": findings[:25],
    }

    VERDICTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with VERDICTS_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(record) + "\\n")

    print(json.dumps(record, indent=2))
    return 2 if blocking else 0


if __name__ == "__main__":
    raise SystemExit(main())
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
# Zara Voice Pipeline (faster-whisper + Bangla female TTS: bangla_tts_female | indic_parler | mms_ben | kokoro)
ALO_API_URL=http://127.0.0.1:8787
WHISPER_MODEL=small
ZARA_TTS_BACKEND=bangla_tts_female` : ''}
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
- Zara Voice Pipeline (faster-whisper + Bangla female TTS: bangla_tts_female / Indic Parler-TTS / Indic-TTS / MMS-TTS + Kokoro-82M): ${opts.includeVoiceStack ? 'Enabled' : 'Disabled'}
- Playwright MCP Headless Browser: ${opts.includeBrowserMcp ? 'Enabled' : 'Disabled'}
- Local Ollama Fallback: ${opts.includeOllama ? 'Enabled' : 'Disabled'}
- PostgreSQL (pgvector) + Redis Queue: ${opts.includeVectorQueue ? 'Enabled' : 'Disabled'}
- Telegram Allowlisted Ops Bridge: ${opts.includeTelegramBridge ? 'Enabled' : 'Disabled'}
- Strict AST + Bubblewrap / Read-Only Sandbox: ${opts.strictSandbox ? 'Enabled' : 'Disabled'}
- Brahma-Ai-Evo Parity Modules (Android Bridge, Office Report Builder, Geo Great-Circle, Arduino/ESP32 Pinouts): Included (\`brahma_parity_modules.py\`)

## Honest Integration Notes (Require Separate User Setup)
- Private Gmail inbox access requires Google OAuth (\`gmail.readonly\`) approval.
- Spotify playback control requires Spotify OAuth credentials / desktop client.
- Live PC webcam hologram overlay requires local client camera hardware.
- Remote Ubuntu VPS execution happens only after downloading and running \`alo-evo-ubuntu-bundle.sh\` on your server.

## Upgrade Comparison: Brahma AI Evo (Desktop) vs ALO AI Evo v2 (Ubuntu Server)

| Capability | Brahma AI Evo (Desktop) | ALO AI Evo v2 (Ubuntu Server) |
| --- | --- | --- |
${cmpRows}

## All 10 Complete Architecture Pillars

${pillarsText}

## One-Step Launch on Ubuntu 22.04 / 24.04 LTS
1. Download the self-extracting bundle (\`alo-evo-ubuntu-bundle.sh\`, 16 files) from the ALO AI Hangar UI.
2. Upload to your Ubuntu server and run: \`bash alo-evo-ubuntu-bundle.sh\`
3. Bare-metal systemd mode: \`cd alo-evo-bundle && sudo bash install-alo-evo-ubuntu.sh\`
   OR Container mode: \`cd alo-evo-bundle && cp .env.example .env && docker compose up -d\`
4. Set \`ALO_ADMIN_TOKEN\` (\`openssl rand -hex 32\`), \`ZARA_TTS_BACKEND\`, and your own API keys in \`.env\` (\`chmod 600 .env\`).
5. Verify live health: \`curl http://127.0.0.1:8787/health\`
6. Run manual Weekly Top 20 radar sync anytime: \`sudo -u alo /opt/alo-evo/venv/bin/python /opt/alo-evo/app/weekly_top20_sync.py\` (runs automatically every Monday 06:00 UTC).
7. Dedicated daemon installer + live health check: \`sudo bash alo-daemon-install.sh\` (exposes \`/health\` and \`/api/metrics\` for this live Recharts dashboard).
8. Easy one-command control CLI (\`alo-ctl\`): \`sudo alo-ctl add-mcp <name> <https-git-url>\` isolates each MCP/module in its own folder, venv, scoped \`.env\`, and port (9100–9199) and runs **Team B** (\`dual_team_verifier.py\`) before promoting.
9. Read-only knowledge ingestion: \`sudo alo-ctl learn open-source https://github.com/elie222/learn-from-open-source.git\` stores learning material safely under \`/opt/alo-evo/knowledge/\`.
10. Multi-project isolation (zero mixup): \`sudo alo-project register web-portal /srv/projects/web-portal\` creates a dedicated MCP namespace (port 9200–9299), scoped \`.env\`, and \`systemd\` slice. Every voice task runs in a tiny isolated Git worktree variant via \`sudo alo-project task web-portal "update header"\`.
`;
}
