// Fresh headless browser, no cache: how many vehicles visibly move at the default view over ~30 s.
// node tools/dev/motion-shot.mjs <url> <out-prefix>
import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3];
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disk-cache-size=1', '--disable-application-cache'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => {});
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => {});
await p.waitForTimeout(6000);
await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'Explore') b.click(); });
const sample = () => p.evaluate(() => {
  const { e, fleet, live } = window.lb, cam = e.rig?.cam ?? e.camera, W = innerWidth, H = innerHeight, out = {};
  let proj = null; try { const V = cam.position.constructor; proj = (x, y, z) => { const v = new V(x, y, z).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H, v.z]; }; } catch { /* no camera */ }
  for (const [id, t] of fleet.tracks) { const s = proj ? proj(t.x, t.y, t.z) : [0, 0, 0]; out[id] = { x: t.x, z: t.z, sx: s[0], sy: s[1], vis: s[0] > 0 && s[0] < W && s[1] > 0 && s[1] < H && s[2] < 1, kind: t.kind, shown: fleet.show ? !!fleet.show(t) : true }; }
  return { out, status: document.querySelector('.status')?.textContent, n: live.entities.size, mode: live.mode, updated: live.updated, hasCam: !!proj };
});
const shots = [];
const s0 = await sample(); await p.screenshot({ path: out + '-t0.png', timeout: 240000 });
await p.waitForTimeout(8000); const s1 = await sample(); await p.screenshot({ path: out + '-t8.png', timeout: 240000 });
await p.waitForTimeout(22000); const s2 = await sample(); await p.screenshot({ path: out + '-t30.png', timeout: 240000 });
const vis0 = Object.entries(s0.out).filter(([, v]) => v.vis && v.shown).slice(0, 12).map(([id, v]) => [id.slice(0, 22), Math.round(v.sx), Math.round(v.sy), v.kind]); console.error('VIS0', JSON.stringify(vis0));
const cmp = (a, c) => { let moved = 0, movedVis = 0, vis = 0, maxPx = 0, both = 0; const kinds = {}; for (const id in c.out) { const x = a.out[id], y = c.out[id]; if (y.vis && y.shown) vis++; if (!x) continue; both++; const m = Math.hypot(y.x - x.x, y.z - x.z); const px = Math.hypot(y.sx - x.sx, y.sy - x.sy); if (m > 1) { moved++; kinds[y.kind] = (kinds[y.kind] ?? 0) + 1; } if (m > 1 && y.vis && y.shown && px >= 1) movedVis++; maxPx = Math.max(maxPx, px); } return { tracks: Object.keys(c.out).length, both, visibleOnScreen: vis, movedMetres: moved, movedVisiblePx1: movedVis, maxPx: +maxPx.toFixed(1), movedByKind: kinds }; };
const look = await p.evaluate(() => { const { e, fleet } = window.lb; return { mpp: e.mpp, pose: e.rig.pose, sample: [...fleet.tracks.values()].slice(0, 6).map((t) => ({ id: t.e.id.slice(0, 30), kind: t.kind, path: !!t.path, T: Math.round(t.T), speed: t.speed, vis: fleet.visible?.length })) }; });
console.log(JSON.stringify({ look, status: s2.status, mode: s2.mode, updated: new Date(s2.updated).toISOString(), entities: s2.n, hasCam: s2.hasCam, t0_t8: cmp(s0, s1), t8_t30: cmp(s1, s2), t0_t30: cmp(s0, s2) }, null, 1));
await b.close();
