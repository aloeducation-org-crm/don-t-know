/**
 * ALO BRAHMA — GitHub Project Intelligence (real REST API).
 * Token comes only from server env GITHUB_TOKEN / GH_TOKEN — never frontend.
 * No token → BLOCKED with exact reason (never fake repo data).
 */
const API = 'https://api.github.com';
function token() { return (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim(); }
export function githubConfigured() { return Boolean(token()); }

async function gh(path: string): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const t = token();
  if (!t) return { ok: false, status: 0, data: null, error: 'GITHUB_TOKEN not configured on server. Set it in Settings > Secrets / systemd-creds (0600).' };
  try {
    const r = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ALO-Brahma-GitHub' },
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let data: unknown = text;
    try { data = JSON.parse(text); } catch { /* keep text */ }
    return { ok: r.ok, status: r.status, data, error: r.ok ? undefined : `GitHub HTTP ${r.status}: ${text.slice(0, 240)}` };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: `GitHub request failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function githubTest() {
  const r = await gh('/user');
  if (!r.ok) return { ok: false, error: r.error, detail: 'Connection test failed.' };
  const u = r.data as { login?: string; id?: number };
  return { ok: true, login: u.login, id: u.id, detail: `Authenticated as ${u.login}.` };
}

export interface RepoAnalysis {
  framework: string[]; hasTests: boolean; hasBuild: boolean; databases: string[]; envNames: string[]; license: string | null; languages: Record<string, number>;
}
export async function analyzeRepoTree(owner: string, repo: string): Promise<{ ok: boolean; analysis?: RepoAnalysis; error?: string }> {
  const r = await gh(`/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`);
  if (!r.ok) return { ok: false, error: r.error };
  const tree = ((r.data as { tree?: Array<{ path: string }> }).tree || []).map((x) => x.path);
  const has = (re: RegExp) => tree.some((p) => re.test(p));
  const framework: string[] = [];
  if (has(/package\.json$/)) framework.push('Node.js (package.json)');
  if (has(/next\.config\./)) framework.push('Next.js');
  if (has(/vite\.config\./)) framework.push('Vite');
  if (has(/requirements\.txt$|pyproject\.toml$|setup\.py$/)) framework.push('Python');
  if (has(/go\.mod$/)) framework.push('Go');
  if (has(/Cargo\.toml$/)) framework.push('Rust');
  if (has(/Dockerfile$|docker-compose\.ya?ml$/)) framework.push('Docker');
  const databases: string[] = [];
  if (has(/postgres|pgvector/i)) databases.push('PostgreSQL hint');
  if (has(/prisma\/schema\.prisma$/)) databases.push('Prisma');
  if (has(/\.sql$/)) databases.push('SQL files');
  const envNames = tree.filter((p) => /\.env\.example$/.test(p)).slice(0, 3);
  let envVars: string[] = [];
  if (envNames[0]) {
    const f = await gh(`/repos/${owner}/${repo}/contents/${envNames[0]}`);
    const content = (f.data as { content?: string })?.content;
    if (content) {
      const decoded = Buffer.from(content, 'base64').toString('utf-8');
      envVars = decoded.split('\n').map((l) => l.match(/^([A-Za-z_][A-Za-z0-9_]*)=/)?.[1]).filter(Boolean) as string[];
    }
  }
  const lic = await gh(`/repos/${owner}/${repo}/license`);
  const langR = await gh(`/repos/${owner}/${repo}/languages`);
  return {
    ok: true,
    analysis: {
      framework, databases, envNames: envVars,
      hasTests: has(/(test|spec)\.[a-z]+$|tests?\//i),
      hasBuild: has(/package\.json$|Makefile$|Dockerfile$|pom\.xml$|build\.gradle$/),
      license: lic.ok ? ((lic.data as { license?: { spdx_id?: string } }).license?.spdx_id || null) : null,
      languages: langR.ok && langR.data && typeof langR.data === 'object' ? (langR.data as Record<string, number>) : {},
    },
  };
}

export async function githubList(path: string) { return gh(path); }

// --- Repository intelligence listings (branches / commits / PRs / issues) ---
function validRepo(owner: string, repo: string): boolean {
  return /^[A-Za-z0-9_.-]{1,100}$/.test(owner) && /^[A-Za-z0-9_.-]{1,100}$/.test(repo);
}
type GhObj = Record<string, unknown>;
const asArr = (d: unknown): GhObj[] => (Array.isArray(d) ? (d as GhObj[]) : []);

export async function githubBranches(owner: string, repo: string): Promise<{ ok: boolean; branches?: Array<{ name: string; sha: string; protected: boolean }>; error?: string }> {
  if (!validRepo(owner, repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  const r = await gh(`/repos/${owner}/${repo}/branches?per_page=50`);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, branches: asArr(r.data).map((b) => ({ name: String(b.name || ''), sha: String(((b.commit as GhObj)?.sha as string) || '').slice(0, 7), protected: Boolean(b.protected) })) };
}

export async function githubCommits(owner: string, repo: string, branch?: string): Promise<{ ok: boolean; commits?: Array<{ sha: string; message: string; author: string; date: string; url: string }>; error?: string }> {
  if (!validRepo(owner, repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  if (branch && !/^[A-Za-z0-9_./-]{1,80}$/.test(branch)) return { ok: false, error: 'Invalid branch name.' };
  const r = await gh(`/repos/${owner}/${repo}/commits?per_page=20${branch ? `&sha=${encodeURIComponent(branch)}` : ''}`);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, commits: asArr(r.data).map((c) => {
    const commit = (c.commit || {}) as GhObj;
    const author = (commit.author || {}) as GhObj;
    const topAuthor = (c.author || {}) as GhObj;
    return { sha: String(c.sha || '').slice(0, 7), message: String(commit.message || '').split('\n')[0].slice(0, 140), author: String(author.name || topAuthor.login || ''), date: String(author.date || ''), url: String(c.html_url || '') };
  }) };
}

export async function githubPulls(owner: string, repo: string, state = 'open'): Promise<{ ok: boolean; pulls?: Array<{ number: number; title: string; state: string; head: string; base: string; user: string; created: string; url: string }>; error?: string }> {
  if (!validRepo(owner, repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  if (!['open', 'closed', 'all'].includes(state)) return { ok: false, error: "Invalid state — use 'open', 'closed' or 'all'." };
  const r = await gh(`/repos/${owner}/${repo}/pulls?state=${state}&per_page=20`);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, pulls: asArr(r.data).map((p) => ({ number: Number(p.number || 0), title: String(p.title || ''), state: String(p.state || ''), head: String((p.head as GhObj)?.ref || ''), base: String((p.base as GhObj)?.ref || ''), user: String((p.user as GhObj)?.login || ''), created: String(p.created_at || ''), url: String(p.html_url || '') })) };
}

async function ghJson(method: 'POST' | 'PUT' | 'PATCH', path: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const t = token();
  if (!t) return { ok: false, status: 0, data: null, error: 'GITHUB_TOKEN not configured on server. Set it in Settings > Secrets / systemd-creds (0600).' };
  try {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ALO-Brahma-GitHub', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text();
    let data: unknown = text;
    try { data = JSON.parse(text); } catch { /* keep text */ }
    return { ok: r.ok, status: r.status, data, error: r.ok ? undefined : `GitHub HTTP ${r.status}: ${text.slice(0, 300)}` };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: `GitHub request failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export interface CreatedPull { number: number; title: string; state: string; url: string; head: string; base: string }

/**
 * Create a pull request (real API write). Callers MUST gate this behind
 * owner approval (coding workspace does). Validation refuses before any
 * network call; GitHub errors (404/422/permissions) are surfaced verbatim.
 */
export async function githubCreatePull(owner: string, repo: string, input: { title: string; head: string; base: string; body?: string }): Promise<{ ok: boolean; pull?: CreatedPull; error?: string }> {
  if (!validRepo(owner, repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  const title = String(input.title || '').trim();
  const head = String(input.head || '').trim();
  const base = String(input.base || '').trim();
  if (!title) return { ok: false, error: 'PR title required.' };
  if (title.length > 256) return { ok: false, error: 'PR title too long (max 256 chars).' };
  if (!head || !base) return { ok: false, error: 'PR head and base branches required.' };
  if (head === base) return { ok: false, error: 'PR head and base must differ.' };
  if (!/^[a-zA-Z0-9._/-]{1,200}$/.test(head) || !/^[a-zA-Z0-9._/-]{1,200}$/.test(base)) return { ok: false, error: 'Invalid branch name characters.' };
  const r = await ghJson('POST', `/repos/${owner}/${repo}/pulls`, { title, head, base, body: String(input.body || '').slice(0, 8000) });
  if (!r.ok || typeof r.data !== 'object' || r.data === null) return { ok: false, error: r.error || 'GitHub PR creation failed without detail.' };
  const p = r.data as GhObj;
  return { ok: true, pull: { number: Number(p.number || 0), title: String(p.title || title), state: String(p.state || 'open'), url: String(p.html_url || ''), head: String((p.head as GhObj)?.ref || head), base: String((p.base as GhObj)?.ref || base) } };
}

export async function githubIssues(owner: string, repo: string): Promise<{ ok: boolean; issues?: Array<{ number: number; title: string; state: string; user: string; labels: string[]; isPR: boolean; created: string; url: string }>; error?: string }> {
  if (!validRepo(owner, repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  const r = await gh(`/repos/${owner}/${repo}/issues?per_page=20&sort=created&direction=desc`);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, issues: asArr(r.data).map((i) => ({ number: Number(i.number || 0), title: String(i.title || ''), state: String(i.state || ''), user: String((i.user as GhObj)?.login || ''), labels: asArr(i.labels).map((l) => String(l.name || '')), isPR: Boolean(i.pull_request), created: String(i.created_at || ''), url: String(i.html_url || '') })) };
}
