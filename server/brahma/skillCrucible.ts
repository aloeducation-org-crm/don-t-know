/**
 * ALO BRAHMA — Skill Crucible (Module 02: PROJECT ULTRON 2.0)
 * AI may CREATE skills in sandbox; it may never change security policy,
 * root permissions, approval rules or audit logs. Promotion = owner approval.
 * This module: static scan, manifest + hash + SBOM, staged registry, rollback.
 * Actual isolated execution on Ubuntu: Docker/Podman non-root container
 * (see ubuntu/security/crucible-container.md) — never in production process.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { BrahmaIdentity, BrahmaSkill, SkillManifest } from './types.ts';
import { audit } from './audit.ts';

import { atomicWriteFileSync, migrateLegacyFile, readJsonFile, restrictFilePermissions, stateFilePath } from './paths.ts';

const LEGACY_FILE = '/tmp/alo-brahma-skills.json';
const FILE = process.env.BRAHMA_SKILLS_FILE?.trim() || stateFilePath('brahma-skills.json');
if (!process.env.BRAHMA_SKILLS_FILE?.trim() && !fs.existsSync(FILE) && fs.existsSync(LEGACY_FILE)) {
  const m = migrateLegacyFile(LEGACY_FILE, FILE);
  if (m.migrated) console.log(`[BRAHMA] Migrated legacy skill registry ${LEGACY_FILE} → ${FILE}.`);
}
restrictFilePermissions(FILE);
let skills: BrahmaSkill[] = [];
{
  const read = readJsonFile<BrahmaSkill[]>(FILE);
  if (read.ok && Array.isArray(read.value)) skills = read.value;
  else if (!read.ok && fs.existsSync(FILE)) console.error(`[BRAHMA] Skill registry unreadable (${read.error}); starting empty. File preserved.`);
}
function persist() {
  try {
    atomicWriteFileSync(FILE, JSON.stringify(skills, null, 2));
  } catch (e) {
    console.error(`[BRAHMA] Skill registry persist failed (${FILE}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

const DANGEROUS: { re: RegExp; reason: string }[] = [
  { re: /\beval\s*\(/, reason: 'eval() blocked' },
  { re: /\bexec\s*\(/, reason: 'exec() blocked' },
  { re: /os\.system\s*\(/, reason: 'os.system() blocked' },
  { re: /subprocess\.[^(]*\([^)]*shell\s*=\s*True/, reason: 'shell=True blocked' },
  { re: /rm\s+-rf\s+\/(?:\s|$)/, reason: 'rm -rf / blocked' },
  { re: /curl\s+[^|\n]*\|\s*(ba)?sh|wget\s+[^|\n]*\|\s*(ba)?sh/, reason: 'pipe-to-shell blocked' },
  { re: /(chmod\s+777|chown\s+root|sudo\s+su\b|id_rsa|authorized_keys|sshd_config|brahma.*policy|audit\.ts)/i, reason: 'Security-policy / credential tampering blocked' },
  { re: /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,})/, reason: 'Hardcoded secret blocked' },
];

export function scanSkill(code: string, language: string): { passed: boolean; findings: string[] } {
  const findings = DANGEROUS.filter((d) => d.re.test(code)).map((d) => d.reason);
  if (language === 'bash' && /\b(sudo|doas)\b/.test(code)) findings.push('sudo in skill code blocked');
  const imports = [...code.matchAll(/(?:from\s+|import\s+)([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
  void imports; // dependency graph input for SBOM on Ubuntu scanner (Trivy/Semgrep)
  return { passed: findings.length === 0, findings };
}

function sbomFor(code: string, language: string): string[] {
  const pkgs = new Set<string>();
  for (const m of code.matchAll(/(?:from\s+|import\s+)([a-zA-Z0-9_]+)/g)) pkgs.add(m[1]);
  for (const m of code.matchAll(/require\(['"]([^'"]+)['"]\)/g)) pkgs.add(m[1]);
  return [...pkgs].slice(0, 30).map((p) => `${p} (${language}, unverified — pin + hash on Ubuntu)`);
}

export function stageSkill(identity: BrahmaIdentity, input: { name: string; description: string; language: BrahmaSkill['manifest']['language']; code: string }): BrahmaSkill {
  const scan = scanSkill(input.code, input.language);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'custom_skill';
  const prev = skills.find((s) => s.manifest.name === slug && s.status === 'promoted');
  const version = (skills.filter((s) => s.manifest.name === slug).length || 0) + 1;
  const manifest: SkillManifest = {
    name: slug, version, language: input.language, description: input.description.slice(0, 200),
    permissions: ['sandbox:fs-tmp', 'sandbox:cpu-limited'], network: 'none', allowedHosts: [],
    cpuLimitPct: 50, ramLimitMb: 256, timeoutMs: 30000,
    hash: crypto.createHash('sha256').update(input.code).digest('hex').slice(0, 32),
    sbom: sbomFor(input.code, input.language),
  };
  const skill: BrahmaSkill = {
    id: `bsk-${crypto.randomBytes(4).toString('hex')}`, manifest, code: input.code.slice(0, 12000),
    status: scan.passed ? 'staged' : 'blocked', safetyPassed: scan.passed, safetyFindings: scan.findings,
    createdAt: new Date().toISOString(), previousVersionId: prev?.id,
  };
  skills = [skill, ...skills].slice(0, 60); persist();
  audit(identity.id, identity.role, `skill:stage:${slug}`, scan.passed ? 'allowed' : 'blocked', `Crucible scan ${scan.passed ? 'passed' : 'BLOCKED: ' + scan.findings.join('; ')} hash=${manifest.hash}`);
  return skill;
}

export function listSkills(): BrahmaSkill[] { return skills; }

export function promoteSkill(identity: BrahmaIdentity, id: string): { ok: boolean; skill?: BrahmaSkill; error?: string } {
  const skill = skills.find((s) => s.id === id);
  if (!skill) return { ok: false, error: 'Skill not found.' };
  if (!skill.safetyPassed) return { ok: false, error: 'Blocked skills cannot be promoted.' };
  if (identity.role !== 'owner') return { ok: false, error: 'Promotion requires owner approval (hot-reload is owner-gated).' };
  skill.status = 'promoted'; skill.promotedAt = new Date().toISOString(); persist();
  audit(identity.id, identity.role, `skill:promote:${skill.manifest.name}`, 'allowed', `v${skill.manifest.version} hot-reloaded into registry.`);
  return { ok: true, skill };
}

export function rollbackSkill(identity: BrahmaIdentity, id: string): { ok: boolean; skill?: BrahmaSkill; error?: string } {
  const skill = skills.find((s) => s.id === id);
  if (!skill) return { ok: false, error: 'Skill not found.' };
  skill.status = 'rolled-back'; persist();
  const prev = skill.previousVersionId ? skills.find((s) => s.id === skill.previousVersionId) : undefined;
  if (prev) { prev.status = 'promoted'; persist(); }
  audit(identity.id, identity.role, `skill:rollback:${skill.manifest.name}`, 'allowed', `Rolled back to ${prev ? `v${prev.manifest.version}` : 'no previous version'}.`);
  return { ok: true, skill };
}
