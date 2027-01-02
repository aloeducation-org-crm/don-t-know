/**
 * ALO AI Ecosystem — Server-Side AES-256-GCM Credential Vault.
 *
 * Security guarantees:
 *  - Uses AES-256-GCM authenticated encryption (random 12-byte IV, 16-byte tag).
 *  - Encryption key comes strictly from `process.env.ALO_VAULT_KEY` (or ephemeral
 *    in-memory key in development only; never persisted or written to disk).
 *  - Production refuses vault writes if `ALO_VAULT_KEY` is missing.
 *  - Public list/inspect helpers return ONLY masked metadata (never ciphertext or plaintext).
 */
import crypto from 'node:crypto';
import { audit } from '../brahma/audit.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import type { CredentialVaultEntry } from './types.ts';

let ephemeralDevKey: Buffer | null = null;

function resolveVaultKey(): { key: Buffer; mode: 'configured' | 'ephemeral-dev' } | { key: null; mode: 'missing-production' } {
  const envKey = process.env.ALO_VAULT_KEY?.trim();
  if (envKey && envKey.length >= 16) {
    return { key: crypto.createHash('sha256').update(envKey).digest(), mode: 'configured' };
  }
  if (process.env.NODE_ENV === 'production') {
    return { key: null, mode: 'missing-production' };
  }
  if (!ephemeralDevKey) {
    ephemeralDevKey = crypto.randomBytes(32);
  }
  return { key: ephemeralDevKey, mode: 'ephemeral-dev' };
}

export function vaultKeyStatus(): { mode: 'configured' | 'ephemeral-dev' | 'missing-production'; configured: boolean } {
  const r = resolveVaultKey();
  return { mode: r.mode, configured: r.mode === 'configured' };
}

export interface SafeVaultMetadata {
  id: string;
  label: string;
  providerId: string;
  algorithm: 'aes-256-gcm';
  fingerprint: string;
  last4: string;
  status: 'active' | 'rotated' | 'revoked';
  createdAt: string;
  rotatedAt: string;
}

function toSafeMetadata(e: CredentialVaultEntry): SafeVaultMetadata {
  return {
    id: e.id,
    label: e.label,
    providerId: e.providerId,
    algorithm: e.algorithm,
    fingerprint: e.fingerprint,
    last4: e.last4,
    status: e.status,
    createdAt: e.createdAt,
    rotatedAt: e.rotatedAt,
  };
}

export function storeVaultSecret(
  identity: BrahmaIdentity,
  input: { providerId: string; label: string; secret: string },
): { ok: true; entry: SafeVaultMetadata } | { ok: false; error: string } {
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'vault:store', 'denied', 'Only owner can store vault credentials.');
    return { ok: false, error: 'Owner role required.' };
  }
  const keyInfo = resolveVaultKey();
  if (!keyInfo.key) {
    return { ok: false, error: 'ALO_VAULT_KEY (>= 16 chars) must be configured in production before storing encrypted credentials.' };
  }
  const raw = String(input.secret || '').trim();
  const providerId = String(input.providerId || '').trim().slice(0, 64);
  const label = String(input.label || `${providerId} key`).trim().slice(0, 80);
  if (!providerId || !raw) return { ok: false, error: 'providerId and secret are required.' };

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyInfo.key, iv);
  const encrypted = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const now = new Date().toISOString();
  const entry: CredentialVaultEntry = {
    id: ecoId('cred'),
    label,
    providerId,
    algorithm: 'aes-256-gcm',
    ivBase64: iv.toString('base64'),
    tagBase64: tag.toString('base64'),
    ciphertextBase64: encrypted.toString('base64'),
    fingerprint: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16),
    last4: raw.length >= 4 ? raw.slice(-4) : '****',
    createdAt: now,
    rotatedAt: now,
    createdBy: identity.id,
    status: 'active',
  };
  transactEcosystem((s) => {
    s.vault.unshift(entry);
  });
  audit(identity.id, identity.role, 'vault:store', 'allowed', `Stored ${entry.id} for ${providerId} (fp=${entry.fingerprint})`);
  return { ok: true, entry: toSafeMetadata(entry) };
}

/** Internal server-only decryptor — NEVER wired directly to any HTTP response! */
export function resolveVaultSecretInternal(credentialRef: string | null): string | null {
  if (!credentialRef) return null;
  if (credentialRef.startsWith('env:')) {
    const varName = credentialRef.slice(4).trim();
    return process.env[varName]?.trim() || null;
  }
  const keyInfo = resolveVaultKey();
  if (!keyInfo.key) return null;
  const entry = readEcosystem().vault.find((v) => v.id === credentialRef && v.status === 'active');
  if (!entry) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      keyInfo.key,
      Buffer.from(entry.ivBase64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(entry.tagBase64, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(entry.ciphertextBase64, 'base64')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export function listVaultMetadata(): SafeVaultMetadata[] {
  return readEcosystem().vault.map(toSafeMetadata);
}

export function revokeVaultSecret(identity: BrahmaIdentity, id: string): { ok: boolean; error?: string } {
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'vault:revoke', 'denied', 'Only owner can revoke credentials.');
    return { ok: false, error: 'Owner role required.' };
  }
  const changed = transactEcosystem((s) => {
    const hit = s.vault.find((v) => v.id === id);
    if (!hit) return false;
    hit.status = 'revoked';
    hit.ciphertextBase64 = '';
    hit.rotatedAt = new Date().toISOString();
    return true;
  });
  audit(identity.id, identity.role, 'vault:revoke', changed ? 'allowed' : 'failed', id);
  return changed ? { ok: true } : { ok: false, error: 'Credential entry not found.' };
}
