import { scheduledAt } from '../../shared/schedule.ts';
const m = await (await fetch('https://masoudbanafsheh.com/wp-content/living-milan/data/manifest.json')).json();
const s = await (await fetch('https://masoudbanafsheh.com/wp-content/living-milan/data/schedule.json')).json();
console.log('generated', m.generatedIso, 'trips', s.trips.length, 'from', new Date(s.from).toISOString(), 'to', new Date(s.to).toISOString());
const by: Record<string, number> = {}; for (const t of s.trips) { const r = s.routes[t[0]].src; by[r] = (by[r] ?? 0) + 1; } console.log('trips by source', by);
const now = Date.now();
for (const dt of [0, 60e3, 300e3, 1800e3, 3600e3, 7200e3]) { const e = scheduledAt(s, now + dt); const c: Record<string, number> = {}; for (const x of e) c[x.source] = (c[x.source] ?? 0) + 1; console.log('+' + dt / 60000 + ' min', e.length, JSON.stringify(c)); }
// movement over 10 s
const a = scheduledAt(s, now), b = scheduledAt(s, now + 10e3), ma = new Map(a.map((e) => [e.id, e]));
let moved = 0, still = 0, gone = 0, stopped = 0; for (const e of b) { const o = ma.get(e.id); if (!o) { gone++; continue; } if (o.lat !== e.lat || o.lon !== e.lon) moved++; else still++; } 
for (const e of a) if ((e.speed ?? 0) === 0) stopped++;
console.log('10 s: moved', moved, 'same place', still, 'new', gone, 'of which at a stop now', stopped, 'of', a.length);
// a few durations of dwell
const dw = s.trips.slice(0, 3).map((t: any) => t[4].slice(0, 4).map((_: any, i: number) => [t[5][i], t[6][i]]));
console.log(JSON.stringify(dw));
