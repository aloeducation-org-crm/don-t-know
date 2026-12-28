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
