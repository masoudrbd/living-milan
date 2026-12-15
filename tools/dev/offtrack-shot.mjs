// Fresh headless browser: how far the drawn buses and trams are from their route lines, then a close shot of the worst bus.
// node tools/dev/offtrack-shot.mjs <url> <out prefix> [lat,lon to look at instead]
import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3], look = process.argv[4];
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => {});
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => {});
await p.waitForFunction(() => Object.keys(window.lb.fleet.bus).length > 0 && [...window.lb.fleet.tracks.values()].some((t) => t.kind === 'bus'), null, { timeout: 120000 }).catch(() => {});
await p.waitForTimeout(8000);
await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'Explore') b.click(); });
const r = await p.evaluate(() => {
  const { fleet } = window.lb, street = [...Object.values(fleet.bus).flat(), ...Object.entries(fleet.rail).filter(([, r]) => r.type === 'lightrail').flatMap(([, r]) => r.lines)];
  const near = (ls, x, z) => { let d = Infinity; for (const l of ls ?? []) d = Math.min(d, l.project(x, z)[1]); return d; };
  const st = {}, worst = [];
  for (const t of fleet.tracks.values()) {
    if (t.kind !== 'bus' && t.kind !== 'lightrail') continue; const route = String(t.e.props.route ?? ''), o = (st[t.kind] ??= { drawn: 0, offOwnLine30: 0, offOwnLine42: 0, offAnyStreetLine30: 0 }); o.drawn++;
    const own = t.kind === 'bus' ? fleet.bus[route] : fleet.rail[route]?.lines, d = near(own, t.x1, t.z1); if (d > 30) o.offOwnLine30++; if (d > 42) o.offOwnLine42++;
    const ds = Math.min(d, near(street, t.x1, t.z1)); if (ds > 30) { o.offAnyStreetLine30++; if (t.kind === 'bus') worst.push({ id: t.e.id, label: t.e.label, d: Math.round(ds), x: t.x1, z: t.z1, lat: t.e.lat, lon: t.e.lon }); }
  }
  worst.sort((a, b) => a.d - b.d); const pick = worst.find((w) => w.d > 60 && w.d < 300) ?? worst[0] ?? null;
  return { st, pick, placer: !!window.lb.live.place };
});
console.log(JSON.stringify(r));
if (look) { const [la, lo] = look.split(',').map(Number); await p.evaluate(([la, lo]) => { const { e } = window.lb; const M_LAT = 111132.954 - 559.822 * Math.cos(2 * 45.4642 * Math.PI / 180), M_LON = 111412.84 * Math.cos(45.4642 * Math.PI / 180); e.rig.drift = 0; e.rig.snap({ x: (lo - 9.19) * M_LON, z: -(la - 45.4642) * M_LAT, dist: 900, az: 0, tilt: 60 }); }, [la, lo]); }
else if (r.pick) await p.evaluate((w) => { const { e } = window.lb; e.rig.drift = 0; e.rig.snap({ x: w.x, z: w.z, dist: 900, az: 0, tilt: 60 }); }, r.pick);
await p.waitForTimeout(12000); await p.screenshot({ path: out + '.png', timeout: 240000 });
await b.close();
