import { toLat, toLon, toX, toZ } from './geo.ts';
import type { Placer, SchedRoute } from './schedule.ts';

/**
 * Keeps timetable positions on the road. A straight line between two stops cuts corners and, where stops are far apart,
 * runs through blocks; this moves the vehicle along the route's baked line (city/shapes.json) between the points where
 * the two stops meet it, and gives up (straight line again) when the stops are not both near one line or the stretch
 * between them is implausible for the gap. ATM's own GTFS shapes.txt is unusable (most shapes are degenerate, near 0,-4.36).
 */
interface Line { x: Float64Array; z: Float64Array; s: Float64Array; len: number }
interface Hit { l: number; s: number; d: number }
const NEAR = 60; // a stop counts as on a line within this many metres

function line(xz: number[]): Line {
  const n = xz.length >> 1, x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = xz[i * 2]; z[i] = xz[i * 2 + 1]; if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); }
  return { x, z, s, len: n ? s[n - 1] : 0 };
}
/** Nearest points of a line to (px,pz): every local minimum below NEAR, so a line that passes a stop twice offers both. */
function hits(L: Line, li: number, px: number, pz: number, out: Hit[]) {
  const { x, z, s } = L; let run: Hit | null = null;
  for (let i = 0; i + 1 < x.length; i++) {
    const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], l2 = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((px - x[i]) * dx + (pz - z[i]) * dz) / l2));
    const d = Math.hypot(x[i] + dx * t - px, z[i] + dz * t - pz);
    if (d < NEAR) { const h = { l: li, s: s[i] + Math.sqrt(l2) * t, d }; if (!run || d < run.d) run = h; } else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
}
/** Segments of many lines bucketed by 100 m cell, to find the street lines near a stop without scanning the city. */
class Grid {
  cells = new Map<number, number[]>(); // cell -> [line, segment, line, segment, ...]
  constructor(public lines: Line[]) {
    lines.forEach((L, li) => { for (let i = 0; i + 1 < L.x.length; i++) {
      const x0 = Math.floor(Math.min(L.x[i], L.x[i + 1]) / 100), x1 = Math.floor(Math.max(L.x[i], L.x[i + 1]) / 100), z0 = Math.floor(Math.min(L.z[i], L.z[i + 1]) / 100), z1 = Math.floor(Math.max(L.z[i], L.z[i + 1]) / 100);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const k = cx * 100003 + cz, c = this.cells.get(k); if (c) c.push(li, i); else this.cells.set(k, [li, i]); }
    } });
  }
  hits(px: number, pz: number): Hit[] {
    const byLine = new Map<number, [number, Hit][]>(), cx = Math.floor(px / 100), cz = Math.floor(pz / 100), seen = new Set<number>();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const c of [this.cells.get((cx + dx) * 100003 + cz + dz)]) if (c) for (let j = 0; j < c.length; j += 2) {
      const li = c[j], i = c[j + 1], key = li * 1e6 + i; if (seen.has(key)) continue; seen.add(key);
      const L = this.lines[li], ex = L.x[i + 1] - L.x[i], ez = L.z[i + 1] - L.z[i], l2 = ex * ex + ez * ez || 1, t = Math.min(1, Math.max(0, ((px - L.x[i]) * ex + (pz - L.z[i]) * ez) / l2)), d = Math.hypot(L.x[i] + ex * t - px, L.z[i] + ez * t - pz);
      if (d < NEAR) { let a = byLine.get(li); if (!a) byLine.set(li, (a = [])); a.push([i, { l: li, s: L.s[i] + Math.sqrt(l2) * t, d }]); }
    }
    const out: Hit[] = [];
    for (const a of byLine.values()) { a.sort((p, q) => p[0] - q[0]); let run: Hit | null = null, last = -9; for (const [i, h] of a) { if (i > last + 1 && run) { out.push(run); run = null; } if (!run || h.d < run.d) run = h; last = i; } if (run) out.push(run); }
    return out;
  }
}
function at(L: Line, s: number): [number, number, number, number] {
  s = Math.min(L.len, Math.max(0, s)); let a = 0, b = L.x.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L.s[m] <= s) a = m; else b = m; }
  const seg = L.s[b] - L.s[a] || 1, t = (s - L.s[a]) / seg;
  return [L.x[a] + (L.x[b] - L.x[a]) * t, L.z[a] + (L.z[b] - L.z[a]) * t, (L.x[b] - L.x[a]) / seg, (L.z[b] - L.z[a]) / seg];
}

/** A Placer for shared/schedule.ts scheduledAt from the parsed city/shapes.json ({ rail: {id: {lines}}, bus: {id: [[dir, x,z,y, ...]]} }). */
export function routePlacer(shapes: { rail?: Record<string, { lines: number[][] }>; bus?: Record<string, number[][]> }): Placer {
  const rail: Record<string, Line[]> = {}, bus: Record<string, Line[]> = {};
  for (const [id, r] of Object.entries(shapes.rail ?? {})) rail[id] = r.lines.map((l) => { const o: number[] = []; for (let i = 0; i + 3 < l.length; i += 4) o.push(l[i], l[i + 1]); return line(o); });
  for (const [id, ls] of Object.entries(shapes.bus ?? {})) bus[id] = ls.map((l) => { const o: number[] = []; for (let i = 1; i + 2 < l.length; i += 3) o.push(l[i], l[i + 1]); return line(o); });
  const cache = new Map<string, Hit[]>();
  // where a route's own line does not cover a stretch (a variant, the other direction on other streets), any bus or tram line
  // through both stops is the street the bus is on
  const street = [...Object.values(bus).flat(), ...Object.entries(shapes.rail ?? {}).filter(([, r]: [string, any]) => r.type === 'lightrail' || r.type === 'tram').flatMap(([id]) => rail[id])];
  let grid: Grid | null = null;
  const anyHits = (si: number, lat: number, lon: number) => { const key = '*:' + si; let h = cache.get(key); if (!h) { grid ??= new Grid(street); h = grid.hits(toX(lon), toZ(lat)); cache.set(key, h); } return h; };
  const stopHits = (key: string, ls: Line[], lat: number, lon: number) => {
    let h = cache.get(key); if (h) return h; h = []; const px = toX(lon), pz = toZ(lat); ls.forEach((L, i) => hits(L, i, px, pz, h!)); cache.set(key, h); return h;
  };
  const pick = (ha: Hit[], hb: Hit[], chord: number) => {
    let best: [Hit, Hit] | null = null, bc = Infinity;
    for (const p of ha) for (const q of hb) {
      if (p.l !== q.l) continue; const run = Math.abs(q.s - p.s);
      // the way along the line has to be about as long as the gap between the stops, or longer where the road winds
      if (run < chord * 0.7 - 30 || run > Math.max(chord * 2.5, chord + 500)) continue;
      const c = p.d + q.d + Math.abs(run - chord) * 0.05; if (c < bc) { bc = c; best = [p, q]; }
    }
    return best;
  };
  const put = (L: Line, p: Hit, q: Hit, f: number) => {
    const sg = Math.sign(q.s - p.s) || 1, [x, z, tx, tz] = at(L, p.s + (q.s - p.s) * f);
    return { lat: toLat(z), lon: toLon(x), heading: ((Math.atan2(tx * sg, -tz * sg) * 180) / Math.PI + 360) % 360 };
  };
  return (r: SchedRoute, ai: number, a: [number, number], bi: number, b: [number, number], f: number) => {
    const ls = r.kind === 'bus' ? bus[r.route] : rail[r.route], chord = Math.hypot(toX(b[1]) - toX(a[1]), toZ(b[0]) - toZ(a[0]));
    if (ls?.length) { const k = r.kind + ':' + r.route + ':', own = pick(stopHits(k + ai, ls, a[0], a[1]), stopHits(k + bi, ls, b[0], b[1]), chord); if (own) return put(ls[own[0].l], own[0], own[1], f); }
    if (r.kind !== 'bus' && r.kind !== 'lightrail') return null;
    const other = pick(anyHits(ai, a[0], a[1]), anyHits(bi, b[0], b[1]), chord);
    return other ? put(street[other[0].l], other[0], other[1], f) : null;
  };
}
