import { chromium } from 'playwright';
const url = process.argv[2], out = process.argv[3];
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
const errs = [], bad = [];
p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 160)); });
p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
await p.goto(url, { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => errs.push('no start'));
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => errs.push('boot stuck'));
await p.waitForTimeout(12000);
const st = await p.evaluate(() => ({ tiles: window.lb?.e?.city?.stats?.(), status: document.querySelector('.status')?.textContent }));
if (process.env.HIDE_UI) { await p.addStyleTag({ content: 'body *:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' }); await p.evaluate(() => { let e = document.querySelector('canvas'); while (e) { e.style.visibility = 'visible'; e = e.parentElement; } }); await p.waitForTimeout(800); }
await p.screenshot({ path: out, timeout: 240000 });
console.log(JSON.stringify({ st, errs: errs.slice(0, 15), bad: [...new Set(bad)].slice(0, 25) }, null, 1));
await b.close();
