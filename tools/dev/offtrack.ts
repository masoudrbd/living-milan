// How far scheduled buses and trams are from their route lines, as the static client would draw them.
// npx tsx tools/dev/offtrack.ts [base url or local data dir] [shapes.json url or path] [sample time ms]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { scheduledAt } from '../../shared/schedule.ts';
import { toX, toZ } from '../../shared/geo.ts';
import { routePlacer } from '../../shared/routelines.ts';
const base = process.argv[2] ?? 'https://masoudbanafsheh.com/wp-content/living-milan/';
const get = async (p: string) => p.startsWith('http') ? (await fetch(p)).json() : JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString());
const sched = await get(base.startsWith('http') ? base + 'data/schedule.json' : base + '/schedule.json.gz');
const shapes = await get(process.argv[3] ?? (base.startsWith('http') ? base + 'city/shapes.json' : 'web/public/city/shapes.json'));
const at = +(process.argv[4] ?? Date.now());
type Line = number[]; // x,z pairs
const lines: Record<string, Line[]> = {};
for (const [id, ls] of Object.entries<any>(shapes.bus)) lines['bus:' + id] = ls.map((l: number[]) => { const o: number[] = []; for (let i = 1; i + 2 < l.length + 1; i += 3) o.push(l[i], l[i + 1]); return o; });
for (const [id, r] of Object.entries<any>(shapes.rail)) lines['rail:' + id] = r.lines.map((l: number[]) => { const o: number[] = []; for (let i = 0; i + 3 < l.length + 1; i += 4) o.push(l[i], l[i + 1]); return o; });
const allBus = Object.entries(lines).filter(([k]) => k.startsWith('bus:') || /^rail:T/.test(k)).flatMap(([, v]) => v);
const dist = (x: number, z: number, ls: Line[]) => { let best = Infinity; for (const l of ls) for (let i = 0; i + 3 < l.length; i += 2) { const ax = l[i], az = l[i + 1], bx = l[i + 2], bz = l[i + 3], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L ? ((x - ax) * dx + (z - az) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x - ax - t * dx, z - az - t * dz); if (d < best) best = d; } return best; };
const useLines = process.env.ALONG !== '0';
const v = scheduledAt(sched, at, useLines ? routePlacer(shapes) : undefined).filter((e) => e.kind === 'bus' || e.kind === 'lightrail');
const out: Record<string, { n: number; noLine: number; off30: number; off42: number; offAnyBus30: number; offStreet42: number; med: number[] }> = {};
const samples: string[] = [];
for (const e of v) {
  const k = e.kind, o = (out[k] ??= { n: 0, noLine: 0, off30: 0, off42: 0, offAnyBus30: 0, offStreet42: 0, med: [] }); o.n++;
  const key = (k === 'bus' ? 'bus:' : 'rail:') + e.props.route, ls = lines[key], x = toX(e.lon), z = toZ(e.lat);
  if (!ls) { o.noLine++; if (k === 'bus' && dist(x, z, allBus) > 30) o.offAnyBus30++; continue; }
  const d = dist(x, z, ls); o.med.push(d); if (d > 30) o.off30++; if (d > 42) { o.off42++; if (dist(x, z, allBus) > 42) o.offStreet42++; }
  if (d > 30 && samples.length < 8) samples.push(`${e.label} @${e.lat.toFixed(5)},${e.lon.toFixed(5)} ${Math.round(d)} m off, status ${e.props.status}`);
}
for (const [k, o] of Object.entries(out)) { o.med.sort((a, b) => a - b); console.log(k, JSON.stringify({ active: o.n, noRouteLine: o.noLine, withLine: o.med.length, over30m: o.off30, over42m_drawnOffLine: o.off42, over42m_fromAnyBusTramLine: o.offStreet42, median_m: Math.round(o.med[o.med.length >> 1] ?? 0), p90_m: Math.round(o.med[Math.floor(o.med.length * 0.9)] ?? 0) })); }
console.log(useLines ? 'along route lines' : 'straight lines (old)', new Date(at).toISOString(), 'samples:\n  ' + samples.join('\n  '));
