/**
 * ALO BRAHMA — Runtime dependency readiness (production gap closure).
 * Probes what is actually installed/configured on the host running this
 * process and reports, per dependency: status, version, service reachability,
 * required config, resource needs, install command, security implications,
 * verification command, and rollback. NOTHING is installed or changed here —
 * installation is owner-approved on Server A (ubuntu/install-runtime.sh).
 *
 * Honesty rule: this reports the CURRENT host. Server A values come from the
 * enrolled Server Agent telemetry round-trip (see ubuntu/audit-server-a.sh);
 * a sandbox run is labeled as such via BRAHMA_ENVIRONMENT/hostname.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';

const run = promisify(execFile);

export interface DependencyReadiness {
  id: string;
  name: string;
  status: 'installed' | 'configured-unreachable' | 'missing';
  version?: string;
  service: { configured: boolean; reachable?: boolean; detail: string };
  requiredConfig: string[];
  resources: string;
  installCommand: string;
  securityNotes: string;
  verifyCommand: string;
  rollback: string;
  detail: string;
}

async function binVersion(bin: string, args: string[]): Promise<{ installed: boolean; version?: string }> {
  try {
    const { stdout } = await run(bin, args, { timeout: 4000 });
    return { installed: true, version: stdout.trim().split('\n')[0]?.slice(0, 80) };
  } catch { return { installed: false }; }
}

async function httpHealth(url: string, ms = 3000): Promise<{ reachable: boolean; detail: string }> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return { reachable: r.ok, detail: `HTTP ${r.status} at ${url}` };
  } catch (e) { return { reachable: false, detail: `${url} unreachable: ${e instanceof Error ? e.message : String(e)}` }; }
}

export async function runtimeReadiness(): Promise<{ generatedAt: string; environment: string; hostname: string; note: string; dependencies: DependencyReadiness[]; summary: { installed: number; missing: number; configuredUnreachable: number } }> {
  const deps: DependencyReadiness[] = [];

  // Ollama (HTTP service)
  const ollamaUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const ollamaHealth = await httpHealth(`${ollamaUrl}/api/tags`);
  let ollamaModels = 0;
  if (ollamaHealth.reachable) {
    try {
      const r = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json() as { models?: unknown[] };
      ollamaModels = Array.isArray(j.models) ? j.models.length : 0;
    } catch { /* health already captured */ }
  }
  deps.push({
    id: 'ollama', name: 'Ollama (local LLM + embeddings)',
    status: ollamaHealth.reachable ? 'installed' : 'configured-unreachable',
    service: { configured: true, reachable: ollamaHealth.reachable, detail: ollamaHealth.reachable ? `Reachable at ${ollamaUrl}, ${ollamaModels} model(s) listed.` : ollamaHealth.detail },
    requiredConfig: ['OLLAMA_URL (default http://127.0.0.1:11434)', 'A pulled model (e.g. qwen2.5:3b) + embedding-capable model (nomic-embed-text) sized to Server A RAM/disk'],
    resources: 'Model-size dependent: 3B Q4 ~2GB RAM/2GB disk; 7B Q4 ~5GB RAM/4.7GB disk. Server B (old) must not run heavy models.',
    installCommand: 'curl -fsSL https://ollama.com/install.sh | sh  # Server A only, owner-approved (ubuntu/install-runtime.sh ollama)',
    securityNotes: 'Bind to loopback/private interface only; BRAHMA cloud egress rules still apply. Model pull = network egress to ollama registry (owner decision).',
    verifyCommand: `curl ${ollamaUrl}/api/tags && curl ${ollamaUrl}/api/generate -d '{"model":"<model>","prompt":"ping","stream":false}'`,
    rollback: 'sudo systemctl disable --now ollama; sudo rm -f /usr/local/bin/ollama; rm -rf ~/.ollama (deletes pulled models).',
    detail: ollamaHealth.reachable ? 'Ollama answering. Generation/streaming/embeddings paths are exercised by provider contract tests; real-model acceptance needs a pulled model on Server A.' : 'Ollama daemon not reachable here. BRAHMA keeps honest lexical memory fallback (never labeled semantic).',
  });

  // faster-whisper (HTTP service)
  const whisperUrl = (process.env.FASTER_WHISPER_URL || '').replace(/\/$/, '');
  const whisperHealth = whisperUrl ? await httpHealth(`${whisperUrl}/health`, 2500) : null;
  deps.push({
    id: 'faster-whisper', name: 'faster-whisper (STT service)',
    status: !whisperUrl ? 'missing' : whisperHealth?.reachable ? 'installed' : 'configured-unreachable',
    service: { configured: Boolean(whisperUrl), reachable: whisperHealth?.reachable, detail: whisperUrl ? (whisperHealth?.detail || 'unprobed') : 'FASTER_WHISPER_URL unset.' },
    requiredConfig: ['FASTER_WHISPER_URL (e.g. http://127.0.0.1:8011)', 'Service from ubuntu/voice/whisper-service.py with WHISPER_MODEL sized to CPU (tiny/base for tests; medium+ for Bangla quality)'],
    resources: 'tiny ~75MB RAM, base ~150MB, small/medium noticeably more; CPU-only transcription is slower than realtime for large models.',
    installCommand: 'ubuntu/install-runtime.sh voice  # creates /opt/alo-voice venv + installs faster-whisper (dry-run by default)',
    securityNotes: 'Audio never leaves the host (loopback service). BRAHMA proxies base64 with size caps; browser STT remains fallback.',
    verifyCommand: `curl ${whisperUrl || 'http://127.0.0.1:8011'}/health  # then POST /api/brahma/voice/transcribe with a real audio file`,
    rollback: 'sudo systemctl disable --now alo-whisper; rm -rf /opt/alo-voice; unset FASTER_WHISPER_URL.',
    detail: whisperUrl ? 'Service URL configured; health probed above.' : 'Not configured in this environment. Browser speech recognition is the honest fallback (labeled in UI).',
  });

  // Piper (HTTP service)
  const piperUrl = (process.env.PIPER_TTS_URL || '').replace(/\/$/, '');
  const piperHealth = piperUrl ? await httpHealth(`${piperUrl}/health`, 2500) : null;
  deps.push({
    id: 'piper', name: 'Piper TTS (local voice service)',
    status: !piperUrl ? 'missing' : piperHealth?.reachable ? 'installed' : 'configured-unreachable',
    service: { configured: Boolean(piperUrl), reachable: piperHealth?.reachable, detail: piperUrl ? (piperHealth?.detail || 'unprobed') : 'PIPER_TTS_URL unset.' },
    requiredConfig: ['PIPER_TTS_URL (e.g. http://127.0.0.1:8012)', 'Piper binary + voice model (.onnx) in PIPER_VOICES_DIR; Bangla support only when a tested bn voice exists — never claimed by default'],
    resources: 'Light: ~100-300MB RAM per voice; synth in near-realtime on CPU.',
    installCommand: 'ubuntu/install-runtime.sh voice  # installs piper service wrapper; voice models downloaded separately after quality test',
    securityNotes: 'Loopback service; synth uses temp files with cleanup (see piper-service.py). Text sent only to local service.',
    verifyCommand: `curl ${piperUrl || 'http://127.0.0.1:8012'}/health  # then POST /api/brahma/voice/synthesize {"text":"test"}`,
    rollback: 'sudo systemctl disable --now alo-piper; remove piper binary/voices; unset PIPER_TTS_URL.',
    detail: piperUrl ? 'Service URL configured; health probed above.' : 'Not configured here. Gemini/browser TTS fallback remains (labeled). Bangla voice: BLOCKED until a suitable model is actually tested.',
  });

  // Restic (binary)
  const resticBinPath = (process.env.RESTIC_BIN || 'restic').trim();
  const resticVer = await binVersion(resticBinPath, ['version']);
  const repoConfigured = Boolean((process.env.RESTIC_REPOSITORY || '').trim());
  const pwConfigured = Boolean((process.env.RESTIC_PASSWORD || '').trim()) || Boolean((process.env.RESTIC_PASSWORD_FILE || '').trim());
  deps.push({
    id: 'restic', name: 'Restic (encrypted backup)',
    status: resticVer.installed && repoConfigured && pwConfigured ? 'installed' : resticVer.installed ? 'configured-unreachable' : 'missing',
    version: resticVer.version,
    service: { configured: repoConfigured && pwConfigured, reachable: resticVer.installed && repoConfigured, detail: !resticVer.installed ? `Binary '${resticBinPath}' not found.` : !repoConfigured ? 'RESTIC_REPOSITORY unset.' : !pwConfigured ? 'Repository set but no RESTIC_PASSWORD(_FILE).' : 'Binary + repository + password configured.' },
    requiredConfig: ['RESTIC_REPOSITORY (local path or off-site remote)', 'RESTIC_PASSWORD_FILE (0600 secret file) — password never in git'],
    resources: 'Dedup+encrypted; repo growth depends on retained snapshots (retention policy in docs/BACKUP-RESTORE.md).',
    installCommand: 'sudo apt-get install -y restic  # or static binary from github.com/restic/restic releases (ubuntu/install-runtime.sh restic)',
    securityNotes: 'Losing the password = losing the backups. Keep password in Server A secret store (0600), test restore before trusting.',
    verifyCommand: 'restic version && restic snapshots && restic check',
    rollback: 'sudo apt-get remove -y restic (repository data untouched); snapshots remain readable by any restic binary.',
    detail: 'Backup/restore API paths are implemented (snapshot + restic init/backup/snapshots/restore-to-isolated/check).',
  });

  // Podman (binary, rootless on Server A)
  const podmanBinPath = (process.env.PODMAN_BIN || 'podman').trim();
  const podmanVer = await binVersion(podmanBinPath, ['--version']);
  deps.push({
    id: 'podman', name: 'Podman (rootless skill sandbox)',
    status: podmanVer.installed ? 'installed' : 'missing',
    version: podmanVer.version,
    service: { configured: podmanVer.installed, reachable: podmanVer.installed, detail: podmanVer.installed ? `Rootless-capable binary present (${podmanVer.version}).` : `Binary '${podmanBinPath}' not found on this host.` },
    requiredConfig: ['SANDBOX_MODE=podman on Server A (fail-closed)', 'CRUCIBLE_IMAGE (default python:3.12-alpine) pulled once by owner', 'Rootless user setup (subuid/subgid) per ubuntu/security/crucible-container.md'],
    resources: 'Per-run caps enforced by BRAHMA spec: 256MB RAM, 1 CPU, 64 pids (configurable). Image ~50MB.',
    installCommand: 'sudo apt-get install -y podman  # ubuntu/install-runtime.sh podman (dry-run default)',
    securityNotes: 'BRAHMA spec: --read-only, --network none by default (explicit allowlist only), --cap-drop ALL, no-new-privileges, payload ro bind-mount, NO host docker socket, NO privileged containers — ever.',
    verifyCommand: 'podman --version && podman run --rm --read-only --network none python:3.12-alpine python3 -c "print(1)"',
    rollback: 'sudo apt-get remove -y podman; user images under ~/.local/share/containers can be pruned with podman system prune.',
    detail: podmanVer.installed ? 'Container backend available; buildPodmanArgs spec is unit-tested.' : 'Not installed here. auto mode falls back to labeled host subprocess in dev; Server A must use SANDBOX_MODE=podman.',
  });

  const summary = {
    installed: deps.filter((d) => d.status === 'installed').length,
    missing: deps.filter((d) => d.status === 'missing').length,
    configuredUnreachable: deps.filter((d) => d.status === 'configured-unreachable').length,
  };
  return {
    generatedAt: new Date().toISOString(),
    environment: process.env.BRAHMA_ENVIRONMENT || 'unknown-host',
    hostname: os.hostname(),
    note: 'This reports the host running THIS process. Server A acceptance requires the enrolled Server Agent round-trip (paired device telemetry) — never infer Server A from a sandbox/dev host.',
    dependencies: deps,
    summary,
  };
}
