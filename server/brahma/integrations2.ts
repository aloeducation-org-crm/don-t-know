/**
 * ALO BRAHMA — External integrations with REAL connection tests (Stage 8).
 * Home Assistant (REST), Spotify (OAuth status — no fake playback),
 * voice services (faster-whisper / Piper health by env URL).
 * Unconfigured → BLOCKED with the exact env needed. Secrets never returned.
 */
async function timed(url: string, init: RequestInit = {}, ms = 10000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, body: (await r.text()).slice(0, 600) };
  } catch (e) { return { ok: false, status: 0, ms: Date.now() - t0, body: e instanceof Error ? e.message : String(e) }; }
}

export async function homeAssistantTest() {
  const base = (process.env.HOMEASSISTANT_URL || '').replace(/\/$/, '');
  const token = (process.env.HOMEASSISTANT_TOKEN || '').trim();
  if (!base || !token) return { ok: false, configured: false, detail: 'Set HOMEASSISTANT_URL + HOMEASSISTANT_TOKEN (long-lived token) in server env.', error: 'not_configured' };
  const r = await timed(`${base}/api/`, { headers: { Authorization: `Bearer ${token}` } });
  let message = '';
  try { message = String((JSON.parse(r.body) as { message?: string }).message || ''); } catch { /* ignore */ }
  return { ok: r.ok, configured: true, ms: r.ms, detail: r.ok ? `Home Assistant reachable (${message || 'API up'}).` : `HA returned HTTP ${r.status}.`, error: r.ok ? undefined : r.body.slice(0, 200) };
}

export async function homeAssistantStates(limit = 20) {
  const base = (process.env.HOMEASSISTANT_URL || '').replace(/\/$/, '');
  const token = (process.env.HOMEASSISTANT_TOKEN || '').trim();
  if (!base || !token) return { ok: false, error: 'HOMEASSISTANT_URL/TOKEN not configured.' };
  const r = await timed(`${base}/api/states`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return { ok: false, error: `HA states HTTP ${r.status}: ${r.body.slice(0, 160)}` };
  try {
    const arr = JSON.parse(r.body) as Array<{ entity_id: string; state: string }>;
    return { ok: true, count: arr.length, entities: arr.slice(0, limit).map((e) => ({ entity: e.entity_id, state: e.state })) };
  } catch { return { ok: false, error: 'HA returned invalid JSON.' }; }
}

export function spotifyStatus() {
  const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const hasAccess = Boolean((process.env.SPOTIFY_ACCESS_TOKEN || '').trim());
  const redirect = process.env.SPOTIFY_REDIRECT_URI || '(set SPOTIFY_REDIRECT_URI, e.g. https://alo.example/api/brahma/integrations/spotify/callback)';
  const scope = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
  const authUrl = clientId ? `https://accounts.spotify.com/authorize?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirect)}&scope=${encodeURIComponent(scope)}` : null;
  return {
    configured: Boolean(clientId), hasAccessToken: hasAccess, authUrl, redirect,
    detail: clientId ? 'Owner: complete Spotify OAuth in browser, then exchange code server-side. Playback control only where Spotify API/account permits.' : 'Set SPOTIFY_CLIENT_ID (+ SECRET server-side) and create app at developer.spotify.com.',
    restrictions: 'Spotify Web API: playback requires Spotify Premium + an active device; some endpoints restricted for new apps. BRAHMA never promises playback it cannot verify.',
  };
}

/** Home Assistant service call. Router gates disruptive domains behind approval. */
export async function homeAssistantCall(domain: string, service: string, entityId: string, data: Record<string, unknown> = {}) {
  const base = (process.env.HOMEASSISTANT_URL || '').replace(/\/$/, '');
  const token = (process.env.HOMEASSISTANT_TOKEN || '').trim();
  if (!base || !token) return { ok: false, error: 'HOMEASSISTANT_URL/TOKEN not configured.' };
  if (!/^[a-z_]+\.[a-z_]+$/.test(`${domain}.${service}`)) return { ok: false, error: 'Invalid domain/service format.' };
  const entityDomain = entityId.split('.')[0];
  if (entityDomain && domain !== entityDomain && domain !== 'homeassistant') return { ok: false, error: `Domain '${domain}' does not match entity '${entityId}'.` };
  const r = await timed(`${base}/api/services/${domain}/${service}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity_id: entityId, ...data }),
  }, 15000);
  return { ok: r.ok, status: r.status, detail: r.ok ? `HA ${domain}.${service} → ${entityId} accepted (HTTP ${r.status}). Verify state via /states.` : `HA HTTP ${r.status}: ${r.body.slice(0, 200)}`, error: r.ok ? undefined : r.body.slice(0, 200) };
}
export const HA_DISRUPTIVE_DOMAINS = ['lock', 'alarm_control_panel', 'climate', 'cover', 'fan'];

/** Spotify: exchange OAuth code server-side (secrets never leave server). */
export async function spotifyExchangeCode(code: string): Promise<{ ok: boolean; hasToken: boolean; error?: string; detail: string }> {
  const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
  const redirect = (process.env.SPOTIFY_REDIRECT_URI || '').trim();
  if (!clientId || !clientSecret || !redirect) return { ok: false, hasToken: false, detail: 'Set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REDIRECT_URI in server env first.' };
  if (!code) return { ok: false, hasToken: false, detail: 'Authorization code required (from Spotify redirect URL ?code=…).' };
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect });
  const r = await timed('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(),
  });
  if (!r.ok) return { ok: false, hasToken: false, error: r.body.slice(0, 200), detail: `Token exchange HTTP ${r.status}.` };
  let expiresIn = 0; try { expiresIn = Number((JSON.parse(r.body) as { expires_in?: number }).expires_in || 0); } catch { /* ignore */ }
  // NOTE: access token is NOT returned to browser. Production stores it in vault (systemd-creds) — here we only prove exchange works; owner sets SPOTIFY_ACCESS_TOKEN from vault flow.
  return { ok: true, hasToken: true, detail: `Spotify token obtained (expires ~${expiresIn}s). Store refresh/access token in server vault (SPOTIFY_ACCESS_TOKEN env) — BRAHMA does not expose tokens to the frontend.` };
}

export async function spotifyApi(path: string): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const token = (process.env.SPOTIFY_ACCESS_TOKEN || '').trim();
  if (!token) return { ok: false, status: 0, data: null, error: 'SPOTIFY_ACCESS_TOKEN not set (complete OAuth exchange, store token server-side).' };
  if (!path.startsWith('/v1/')) return { ok: false, status: 400, data: null, error: 'Only /v1/... Spotify API paths allowed.' };
  const r = await timed(`https://api.spotify.com${path}`, { headers: { Authorization: `Bearer ${token}` } }, 15000);
  let data: unknown = r.body;
  try { data = JSON.parse(r.body); } catch { /* keep text */ }
  return { ok: r.ok, status: r.status, data, error: r.ok ? undefined : `Spotify HTTP ${r.status}: ${r.body.slice(0, 200)}` };
}

export async function voiceServicesStatus() {
  const whisper = (process.env.FASTER_WHISPER_URL || '').replace(/\/$/, '');
  const piper = (process.env.PIPER_TTS_URL || '').replace(/\/$/, '');
  const out: Array<Record<string, unknown>> = [];
  if (whisper) { const r = await timed(`${whisper}/health`, {}, 4000); out.push({ id: 'faster-whisper', url: whisper, ok: r.ok, ms: r.ms, detail: r.ok ? 'Health endpoint responded.' : `Health check failed: ${r.body.slice(0, 120)}` }); }
  else out.push({ id: 'faster-whisper', configured: false, detail: 'Set FASTER_WHISPER_URL to your Ubuntu faster-whisper service; browser STT is the fallback.' });
  if (piper) { const r = await timed(`${piper}/health`, {}, 4000); out.push({ id: 'piper-tts', url: piper, ok: r.ok, ms: r.ms, detail: r.ok ? 'Health endpoint responded.' : `Health check failed: ${r.body.slice(0, 120)}` }); }
  else out.push({ id: 'piper-tts', configured: false, detail: 'Set PIPER_TTS_URL to your Ubuntu Piper service; Gemini/browser TTS is the fallback.' });
  out.push({ id: 'browser-speech', configured: true, detail: 'Browser Web Speech API used by VoiceAgent; wake-word needs native app/service — not claimed in browser.' });
  return out;
}
