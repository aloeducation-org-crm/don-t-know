/**
 * ALO BRAHMA — Geospatial (Stage 8). Real configured sources only:
 * OpenStreetMap Nominatim (search) + OSRM (route). No fabricated flights/
 * traffic. Unreachable source → ok:false with source + timestamp.
 */
export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371; const dLat = ((bLat - aLat) * Math.PI) / 180; const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Number((2 * R * Math.asin(Math.sqrt(s))).toFixed(2));
}

async function fetchJson(url: string): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'ALO-Brahma-Geospatial/1.0 (owner dashboard)' }, signal: AbortSignal.timeout(12000) });
    const text = await r.text();
    let data: unknown = text; try { data = JSON.parse(text); } catch { /* keep */ }
    return { ok: r.ok, status: r.status, data, error: r.ok ? undefined : `HTTP ${r.status}: ${text.slice(0, 160)}` };
  } catch (e) { return { ok: false, status: 0, data: null, error: e instanceof Error ? e.message : String(e) }; }
}

export async function geocode(query: string) {
  const ts = new Date().toISOString();
  const q = encodeURIComponent(query.slice(0, 160));
  const r = await fetchJson(`https://nominatim.openstreetmap.org/search?q=${q}&format=jsonv2&limit=5&addressdetails=1`);
  if (!r.ok) return { ok: false, source: 'nominatim.openstreetmap.org', ts, error: r.error };
  const rows = Array.isArray(r.data) ? r.data : [];
  return {
    ok: true, source: 'nominatim.openstreetmap.org', ts,
    results: rows.map((x: Record<string, unknown>) => ({
      name: String(x.display_name || ''), lat: Number(x.lat), lon: Number(x.lon), type: String(x.type || ''), importance: typeof x.importance === 'number' ? x.importance : undefined,
    })),
  };
}

export async function route(from: { lat: number; lon: number }, to: { lat: number; lon: number }, profile: 'driving' | 'walking' | 'cycling' = 'driving') {
  const ts = new Date().toISOString();
  const host = profile === 'driving' ? 'router.project-osrm.org' : 'router.project-osrm.org';
  const straightKm = haversineKm(from.lat, from.lon, to.lat, to.lon);
  const r = await fetchJson(`https://${host}/route/v1/${profile}/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false&steps=false`);
  if (!r.ok) return { ok: false, source: host, ts, straightLineKm: straightKm, error: r.error };
  const route0 = ((r.data as { routes?: Array<Record<string, unknown>> }).routes || [])[0] || {};
  return {
    ok: true, source: host, ts, profile,
    distanceKm: typeof route0.distance === 'number' ? Number((route0.distance / 1000).toFixed(2)) : undefined,
    durationMin: typeof route0.duration === 'number' ? Number((route0.duration / 60).toFixed(1)) : undefined,
    straightLineKm: straightKm,
    note: 'OSRM public demo route; production should self-host OSRM/GraphHopper on Server A.',
  };
}

export const POI_NOTE = 'Hospitals/ATM/fuel POI require Overpass/Nominatim queries with real coordinates — use POST /geospatial/geocode first, then owner-configured Overpass endpoint. No invented POI data.';
