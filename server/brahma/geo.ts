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

export const POI_NOTE = 'POI via Overpass API (real OSM data). No invented POI data.';

/** Real POI search via Overpass (OSM). kind: hospital|pharmacy|atm|fuel */
export async function poiSearch(lat: number, lon: number, kind: string, radiusM = 3000) {
  const ts = new Date().toISOString();
  const amenity: Record<string, string> = { hospital: 'hospital', pharmacy: 'pharmacy', atm: 'atm', fuel: 'fuel', restaurant: 'restaurant', cafe: 'cafe' };
  const a = amenity[kind];
  if (!a) return { ok: false, source: 'overpass-api.de', ts, error: `Unsupported POI kind '${kind}'. Supported: ${Object.keys(amenity).join(', ')}.` };
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { ok: false, source: 'overpass-api.de', ts, error: 'Valid lat/lon required (geocode first).' };
  const r = Math.min(Math.max(radiusM, 100), 25000);
  const query = `[out:json][timeout:20];(node["amenity"="${a}"](around:${r},${lat},${lon});way["amenity"="${a}"](around:${r},${lat},${lon}););out center 15;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ALO-Brahma-Geospatial/1.0' },
      body: `data=${encodeURIComponent(query)}`, signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, source: 'overpass-api.de', ts, error: `Overpass HTTP ${res.status}: ${text.slice(0, 160)}` };
    const j = JSON.parse(text);
    const els = (Array.isArray(j.elements) ? j.elements : []).map((e: Record<string, unknown>) => {
      const tags = (e.tags || {}) as Record<string, string>;
      const elat = typeof e.lat === 'number' ? e.lat : ((e.center as Record<string, unknown>)?.lat as number);
      const elon = typeof e.lon === 'number' ? e.lon : ((e.center as Record<string, unknown>)?.lon as number);
      return { name: tags.name || '(unnamed)', lat: elat, lon: elon, distanceKm: typeof elat === 'number' ? haversineKm(lat, lon, elat, elon) : null, tags: { amenity: tags.amenity, healthcare: tags.healthcare, opening_hours: tags.opening_hours } };
    }).filter((x: { lat: number }) => Number.isFinite(x.lat)).sort((x: { distanceKm: number }, y: { distanceKm: number }) => x.distanceKm - y.distanceKm);
    return { ok: true, source: 'overpass-api.de (OpenStreetMap)', ts, kind, radiusM: r, count: els.length, pois: els };
  } catch (e) {
    return { ok: false, source: 'overpass-api.de', ts, error: e instanceof Error ? e.message : String(e) };
  }
}
