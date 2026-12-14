import { chromium } from 'playwright';
const O = '/workspace/site-shots/live-preview-';
const b = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const base = 'https://masoudbanafsheh.com/wp-content/preview-living-milan';
for (const [path, name, full] of [['/', 'home-en', false], ['/projects/', 'projects-en', false], ['/projects/living-milan/', 'project-en', true], ['/it/projects/living-milan/', 'project-it', false], ['/fa/projects/living-milan/', 'project-fa', false]]) {
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' }); const bad = [];
  p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await p.goto(base + path, { waitUntil: 'networkidle', timeout: 90000 });
  await p.addStyleTag({ content: '[data-reveal]{opacity:1!important;transform:none!important}' });
  if (name === 'home-en' || name === 'projects-en') { await p.evaluate((n) => { const e = document.querySelector(n === 'home-en' ? '#proj-h' : '#all-h'); scrollTo(0, e.getBoundingClientRect().top + scrollY - 120); }, name); }
  else await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } scrollTo(0, 0); });
  await p.waitForTimeout(1500); await p.screenshot({ path: O + name + '.png', fullPage: full }); console.log(name, bad.slice(0, 4)); await p.close();
}
// click Load the 3D city on the live preview page, then the app itself
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(() => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { if (x === 0x9246) return 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'; return g.call(this, x); }; } });
const bad = []; p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().replace('https://masoudbanafsheh.com', '')); });
await p.goto('https://masoudbanafsheh.com/wp-content/living-milan/', { waitUntil: 'commit' });
await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 180000 }).catch(() => console.log('no start'));
await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 150000 }).catch(() => console.log('boot stuck'));
await p.waitForTimeout(15000);
console.log(JSON.stringify(await p.evaluate(() => ({ tiles: window.lb?.e?.city?.stats?.(), status: document.querySelector('.status')?.textContent }))), [...new Set(bad)].slice(0, 12));
await p.screenshot({ path: O + 'app.png', timeout: 240000 });
await b.close();
