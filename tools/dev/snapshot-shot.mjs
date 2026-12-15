// Headless check of a snapshot-mode static copy: screenshots plus what the client holds, by kind.
// node tools/dev/snapshot-shot.mjs <url> <out-prefix>
import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3];
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
const bad = [];
p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => {});
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => {});
await p.waitForTimeout(10000);
const pos1 = await p.evaluate(() => [...window.lb.fleet.tracks.values()].filter((t) => t.e.basis === 'scheduled').slice(0, 5).map((t) => [t.e.id, t.e.lat, t.e.lon]));
await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'Explore') b.click(); });
await p.waitForTimeout(1500);
await p.screenshot({ path: out + '-overview.png', timeout: 240000 });
const info = await p.evaluate(() => {
  const L = window.lb.live, c = (m, f) => { const o = {}; for (const v of m.values()) { const k = f(v); o[k] = (o[k] ?? 0) + 1; } return o; };
  return { status: document.querySelector('.status')?.textContent, mode: L.mode, updated: new Date(L.updated).toISOString(), entitiesByKind: c(L.entities, (e) => e.kind), entitiesBySource: c(L.entities, (e) => e.source), eventsByKind: c(L.events, (e) => e.kind + ' (' + e.source + ')'), env: [...L.env.keys()], moving: window.lb.fleet.tracks.size, health: c(L.health, (h) => h.state) };
});
await p.waitForTimeout(6000);
const pos2 = await p.evaluate((ids) => ids.map(([id]) => { const e = window.lb.live.entities.get(id); return e ? [id, e.lat, e.lon] : [id, null, null]; }), pos1);
// closer: the centre, a quarter of the distance, to show bikes, stations, venues
await p.evaluate(() => { const r = window.lb.e.rig, q = r.pose; r.snap({ x: q.x, z: q.z, dist: q.dist * 0.22, az: q.az, tilt: q.tilt }); });
await p.waitForTimeout(9000);
await p.screenshot({ path: out + '-close.png', timeout: 240000 });
console.log(JSON.stringify({ info, moved: pos1.map((a, i) => ({ id: a[0], moved: pos2[i][1] !== null && (a[1] !== pos2[i][1] || a[2] !== pos2[i][2]) })), bad: [...new Set(bad)].slice(0, 20) }, null, 1));
await b.close();
