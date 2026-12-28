/**
 * ALO BRAHMA — Spotify OAuth completion (production gap closure).
 * Security contract:
 * - Authorization flow with random `state` (CSRF), single-use, 10-min expiry.
 * - Code exchanged server-side ONLY; client secret never leaves the server.
 * - Access/refresh tokens stored in DATA_DIR/spotify-tokens.json with mode
 *   0600 (owner-only). API responses NEVER contain token values — only
 *   connection status (hasToken/expiresAt/scope).
 * - Expired access tokens are refreshed server-side when a refresh token exists.
 * - Revoke = delete stored tokens locally (Spotify has no user-token revoke
 *   API); owner also unlinks the app at spotify.com/account/apps.
 * Status without credentials is honest BLOCKED with exact env names.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './store.ts';

const TOKEN_FILE = path.join(DATA_DIR, 'spotify-tokens.json');
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-email';

export function spotifyAccountsBase(): string {
  return (process.env.SPOTIFY_ACCOUNTS_BASE_URL || 'https://accounts.spotify.com').replace(/\/$/, '');
}
export function spotifyConfig(): { clientId: string; hasSecret: boolean; redirectUri: string; configured: boolean; missing: string[] } {
  const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const hasSecret = Boolean((process.env.SPOTIFY_CLIENT_SECRET || '').trim());
  const redirectUri = (process.env.SPOTIFY_REDIRECT_URI || '').trim();
  const missing: string[] = [];
  if (!clientId) missing.push('SPOTIFY_CLIENT_ID');
  if (!hasSecret) missing.push('SPOTIFY_CLIENT_SECRET');
  if (!redirectUri) missing.push('SPOTIFY_REDIRECT_URI');
  return { clientId, hasSecret, redirectUri, configured: missing.length === 0, missing };
}

interface StoredTokens { accessToken: string; refreshToken: string; tokenType: string; scope: string; expiresAt: number; updatedAt: string }

function loadTokens(): StoredTokens | null {
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf-8');
    const j = JSON.parse(raw) as StoredTokens;
    return j && typeof j.accessToken === 'string' && j.accessToken ? j : null;
  } catch { return null; }
}
function saveTokens(t: StoredTokens): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t), { mode: 0o600 });
  try { fs.chmodSync(TOKEN_FILE, 0o600); } catch { /* best effort */ }
}
function deleteTokens(): boolean {
  try { fs.rmSync(TOKEN_FILE, { force: true }); return true; } catch { return false; }
}

// --- OAuth state (CSRF) ---
const pendingStates = new Map<string, number>();
function pruneStates(now: number): void { for (const [k, exp] of pendingStates) if (exp < now) pendingStates.delete(k); }

export function createSpotifyAuthUrl(): { ok: boolean; authUrl?: string; expiresInSec?: number; error?: string; missing?: string[] } {
  const cfg = spotifyConfig();
  if (!cfg.configured) return { ok: false, missing: cfg.missing, error: `Spotify not configured. Missing env: ${cfg.missing.join(', ')}. Create an app at developer.spotify.com (Dashboard → your app → Redirect URI must match SPOTIFY_REDIRECT_URI exactly).` };
  pruneStates(Date.now());
  const state = crypto.randomBytes(24).toString('base64url');
  pendingStates.set(state, Date.now() + 10 * 60 * 1000);
  const qs = new URLSearchParams({ client_id: cfg.clientId, response_type: 'code', redirect_uri: cfg.redirectUri, scope: SCOPES, state });
  return { ok: true, authUrl: `${spotifyAccountsBase()}/authorize?${qs.toString()}`, expiresInSec: 600 };
}

export function validateAndConsumeState(state: string): boolean {
  if (!state) return false;
  const exp = pendingStates.get(state);
  pendingStates.delete(state); // single-use regardless of outcome
  if (!exp) return false;
  return exp > Date.now();
}

async function tokenPost(form: URLSearchParams): Promise<{ ok: boolean; status: number; json: Record<string, unknown> | null; error?: string }> {
  const cfg = spotifyConfig();
  const basic = Buffer.from(`${cfg.clientId}:${(process.env.SPOTIFY_CLIENT_SECRET || '').trim()}`).toString('base64');
  try {
    const r = await fetch(`${spotifyAccountsBase()}/api/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(), signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let json: Record<string, unknown> | null = null;
    try { json = JSON.parse(text) as Record<string, unknown>; } catch { /* keep null */ }
    return { ok: r.ok, status: r.status, json, error: r.ok ? undefined : text.slice(0, 240) };
  } catch (e) { return { ok: false, status: 0, json: null, error: e instanceof Error ? e.message : String(e) }; }
}

export async function exchangeSpotifyCode(code: string, state: string): Promise<{ ok: boolean; detail: string; error?: string }> {
  if (!validateAndConsumeState(state)) return { ok: false, detail: 'Invalid or expired OAuth state (CSRF protection). Restart the connect flow from BRAHMA — do not reuse old callback URLs.', error: 'state_invalid' };
  const cfg = spotifyConfig();
  if (!cfg.configured) return { ok: false, detail: `Spotify not configured. Missing env: ${cfg.missing.join(', ')}.`, error: 'not_configured' };
  if (!code) return { ok: false, detail: 'Authorization code missing from callback.', error: 'code_missing' };
  const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri });
  const r = await tokenPost(form);
  if (!r.ok || !r.json?.access_token) return { ok: false, detail: `Token exchange failed (HTTP ${r.status}). ${r.error || ''}`.trim(), error: 'exchange_failed' };
  const expiresIn = Number(r.json.expires_in || 3600);
  saveTokens({
    accessToken: String(r.json.access_token),
    refreshToken: String(r.json.refresh_token || ''),
    tokenType: String(r.json.token_type || 'Bearer'),
    scope: String(r.json.scope || SCOPES),
    expiresAt: Date.now() + expiresIn * 1000,
    updatedAt: new Date().toISOString(),
  });
  return { ok: true, detail: `Spotify connected. Tokens stored server-side only (0600 file); nothing sent to the browser. Access expires in ~${expiresIn}s; ${r.json.refresh_token ? 'refresh token stored for silent renewal.' : 'no refresh token issued — reconnect when expired.'}` };
}

/** Returns a valid access token, refreshing server-side when needed. Never expose to browser. */
export async function getSpotifyAccessToken(): Promise<{ ok: boolean; token?: string; error?: string }> {
  const t = loadTokens();
  if (!t) return { ok: false, error: 'No stored Spotify token. Owner must complete the connect flow (GET /integrations/spotify/auth-url → browser consent → callback).' };
  if (t.expiresAt > Date.now() + 60000) return { ok: true, token: t.accessToken };
  if (!t.refreshToken) return { ok: false, error: 'Stored access token expired and no refresh token exists. Reconnect the account.' };
  const form = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refreshToken });
  const r = await tokenPost(form);
  if (!r.ok || !r.json?.access_token) return { ok: false, error: `Token refresh failed (HTTP ${r.status}): ${r.error || 'unknown'}. Reconnect may be required.` };
  const expiresIn = Number(r.json.expires_in || 3600);
  saveTokens({
    accessToken: String(r.json.access_token),
    refreshToken: String(r.json.refresh_token || t.refreshToken),
    tokenType: String(r.json.token_type || t.tokenType),
    scope: String(r.json.scope || t.scope),
    expiresAt: Date.now() + expiresIn * 1000,
    updatedAt: new Date().toISOString(),
  });
  return { ok: true, token: String(r.json.access_token) };
}

/** Status only — NEVER includes token values. */
export function spotifyConnectionStatus(): { configured: boolean; missing: string[]; connected: boolean; hasAccessToken: boolean; hasRefreshToken: boolean; expiresAt?: string; scope?: string; detail: string } {
  const cfg = spotifyConfig();
  const t = loadTokens();
  return {
    configured: cfg.configured,
    missing: cfg.missing,
    connected: Boolean(t),
    hasAccessToken: Boolean(t?.accessToken),
    hasRefreshToken: Boolean(t?.refreshToken),
    expiresAt: t ? new Date(t.expiresAt).toISOString() : undefined,
    scope: t?.scope,
    detail: !cfg.configured
      ? `Not configured — set ${cfg.missing.join(', ')} in server env, create the Spotify app, then connect.`
      : t
        ? 'Connected (server-side token store). Owner can revoke any time; unsets locally + unlink at spotify.com/account/apps.'
        : 'Configured but not connected. Owner: open the auth URL, consent in browser, callback stores tokens server-side.',
  };
}

export function revokeSpotifyConnection(): { ok: boolean; detail: string } {
  const had = Boolean(loadTokens());
  const removed = deleteTokens();
  return {
    ok: removed,
    detail: had
      ? 'Stored Spotify tokens deleted server-side. For full revocation also remove BRAHMA under spotify.com/account/apps (Spotify offers no user-token revoke API).'
      : 'No stored Spotify tokens existed — nothing to revoke locally.',
  };
}
