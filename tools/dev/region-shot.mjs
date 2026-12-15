// Greater Milan check: load time, frame rate and screenshots of the default view, the region, and Pavia and Monza.
// node tools/dev/region-shot.mjs <url> <out-prefix>
import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3];
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
const errs = [], bad = []; let bytes = 0;
p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
p.on('response', async (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); const l = +(r.headers()['content-length'] || 0); bytes += l; });
const t0 = Date.now();
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => errs.push('no start'));
const tStart = Date.now() - t0;
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 180000 }).catch(() => errs.push('boot stuck'));
const tOpen = Date.now() - t0;
await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 120000 }).catch(() => errs.push('tiles still pending'));
const tSettled = Date.now() - t0;
const fps = () => p.evaluate(() => new Promise((ok) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 4000) requestAnimationFrame(f); else ok(+(n / ((performance.now() - s) / 1000)).toFixed(1)); }; requestAnimationFrame(f); }));
const hide = async (on) => p.evaluate((on) => { for (const e of document.querySelectorAll('.boot,.toast')) e.style.display = on ? 'none' : ''; }, on);
const shots = [];
const at = async (name, pose, wait = 14000) => {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
  if (pose) await p.evaluate((q) => { lb.e.rig.snap(q); }, pose);
  await p.waitForTimeout(6000);
  await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: wait * 12, polling: 1000 }).catch(() => errs.push(name + ': tiles still pending'));
  await p.waitForTimeout(1500);
  const f = await fps(), st = await p.evaluate(() => ({ ...lb.e.city.stats(), frameMs: +(lb.e.frameMs ?? 0).toFixed(1), calls: lb.e.r.info.render.calls, tris: +(lb.e.r.info.render.triangles / 1e6).toFixed(2) }));
  await p.screenshot({ path: out + '-' + name + '.png', timeout: 240000 }); shots.push({ name, fps: f, ...st });
};
await at('default');
await at('region', { x: 1500, z: 10500, dist: 150000, az: 0, tilt: 72 });
await at('pavia', { x: -2700, z: 30900, dist: 2600, az: 20, tilt: 34 });
await at('monza', { x: 6600, z: -13400, dist: 3200, az: 0, tilt: 34 });
console.log(JSON.stringify({ tStart, tOpen, tSettled, mbFetched: +(bytes / 1e6).toFixed(1), shots, errs: errs.slice(0, 15), bad: [...new Set(bad)].slice(0, 25) }, null, 1));
await b.close();
