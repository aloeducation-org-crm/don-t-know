/**
 * BRAHMA local load probe (read-only endpoints only).
 * Measures real latency under modest concurrency against a running server.
 * This is evidence for THIS sandbox host only — never a production capacity claim.
 *
 * Usage: node scripts/load-probe.mjs [baseUrl] [concurrency] [requestsPerEndpoint]
 * Defaults: http://127.0.0.1:3000, 20 concurrent, 20 requests per endpoint.
 */
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const CONCURRENCY = Math.max(1, Math.min(100, Number(process.argv[3] || 20)));
const PER_ENDPOINT = Math.max(1, Math.min(200, Number(process.argv[4] || 20)));

const ENDPOINTS = ['/api/brahma/ready', '/api/brahma/evolution/metrics', '/api/brahma/agent-card'];

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function probe(path) {
  const latencies = [];
  let errors = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < PER_ENDPOINT) {
      cursor++;
      const t0 = performance.now();
      try {
        const r = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
        await r.text();
        if (!r.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  latencies.sort((a, b) => a - b);
  return {
    path,
    requests: PER_ENDPOINT,
    errors,
    p50ms: Math.round(pct(latencies, 50)),
    p95ms: Math.round(pct(latencies, 95)),
    maxMs: Math.round(latencies[latencies.length - 1] || 0),
  };
}

const started = Date.now();
const results = [];
for (const ep of ENDPOINTS) results.push(await probe(ep));
console.log(JSON.stringify({
  base,
  concurrency: CONCURRENCY,
  requestsPerEndpoint: PER_ENDPOINT,
  totalRequests: PER_ENDPOINT * ENDPOINTS.length,
  wallMs: Date.now() - started,
  note: 'Sandbox container measurement only (local CPU-shared host). NOT a production capacity claim; no 500-user claim is made from this.',
  results,
}, null, 1));
