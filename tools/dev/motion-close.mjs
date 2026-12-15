// Fresh headless browser: fly to a moving bus, and screenshot it a few seconds apart.
import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3], dist = +(process.argv[4] ?? 700);
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => {});
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => {});
await p.waitForTimeout(5000);
await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'Explore') b.click(); });
const info = await p.evaluate((dist) => { const { e, fleet } = window.lb; e.rig.drift = 0; const t = [...fleet.tracks.values()].filter((t) => t.kind === 'bus' && t.speed > 3)[0] ?? [...fleet.tracks.values()][0]; if (!t) return null; e.rig.snap({ x: t.x, z: t.z, dist, az: 30, tilt: 38 }); return { id: t.e.id.slice(0, 28), speed: t.speed, groundTrails: fleet.groundTrails, dotFrom: fleet.dotFrom, tracks: fleet.tracks.size }; }, dist);
console.log(JSON.stringify(info));
for (const [i, w] of [[0, 9000], [1, 7000], [2, 7000]]) { await p.waitForTimeout(w); await p.screenshot({ path: out + '-' + i + '.png', timeout: 240000 }); }
await b.close();
