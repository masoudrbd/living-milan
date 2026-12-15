import { scheduledAt } from '../../shared/schedule.ts';
const base = process.argv[2] ?? 'https://masoudbanafsheh.com/wp-content/living-milan/data/';
const m = await (await fetch(base + 'manifest.json')).json();
const s = await (await fetch(base + 'schedule.json')).json();
console.log('generated', m.generatedIso, 'trips', s.trips.length, 'window', new Date(s.from).toISOString(), '->', new Date(s.to).toISOString());
const by: Record<string, number> = {}; for (const t of s.trips) { const r = s.routes[t[0]].src; by[r] = (by[r] ?? 0) + 1; } console.log('trips by source', by);
const now = Date.now();
for (const dt of [0, 30, 60, 120, 180, 240, 300, 350]) { const e = scheduledAt(s, now + dt * 60e3); const c: Record<string, number> = {}; for (const x of e) c[x.source] = (c[x.source] ?? 0) + 1; console.log('+' + dt + ' min ' + new Date(now + dt * 60e3).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }), e.length, JSON.stringify(c)); }
const a = scheduledAt(s, now), b = scheduledAt(s, now + 10e3), ma = new Map(a.map((e) => [e.id, e]));
let moved = 0; for (const e of b) { const o = ma.get(e.id); if (o && (o.lat !== e.lat || o.lon !== e.lon)) moved++; }
console.log('moved in 10 s:', moved, 'of', a.length);
const tn = scheduledAt(s, now + 300 * 60e3).find((e) => e.source === 'trenord-trains'); console.log('sample Trenord train at +300 min:', tn ? tn.label + ' | ' + tn.props.note : 'none');
