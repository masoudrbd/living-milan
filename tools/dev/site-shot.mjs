import { chromium } from 'playwright';
import { existsSync, readFileSync, statSync } from 'node:fs';
const ST = '/workspace/site-publish/stage', OUT = '/workspace/site-shots';
const MIME = { html: 'text/html; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', xml: 'application/xml' };
const b = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const shots = [
  ['https://masoudbanafsheh.com/projects/living-milan/', 'project-page-en.png', null, true],
  ['https://masoudbanafsheh.com/', 'homepage-projects-en.png', '#proj-h', false],
  ['https://masoudbanafsheh.com/projects/', 'projects-list-en.png', '#all-h', false],
  ['https://masoudbanafsheh.com/fa/projects/living-milan/', 'project-page-fa.png', null, false],
  ['https://masoudbanafsheh.com/it/', 'homepage-projects-it.png', '#proj-h', false],
];
for (const [url, name, sel, full] of shots) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(); const bad = [];
  p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await p.route('https://masoudbanafsheh.com/**', async (route) => {
    const u = new URL(route.request().url()); let f = ST + decodeURIComponent(u.pathname); if (f.endsWith('/')) f += 'index.html';
    if (existsSync(f) && statSync(f).isFile()) return route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[f.split('.').pop()] ?? 'application/octet-stream' } });
    return route.continue();
  });
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in', 'is-in', 'revealed')));
  await p.addStyleTag({ content: '[data-reveal]{opacity:1!important;transform:none!important}' });
  if (sel) { await p.locator(sel).scrollIntoViewIfNeeded(); await p.evaluate((s) => { const e = document.querySelector(s); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 120); }, sel); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + '/' + name }); }
  else { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); }); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + '/' + name, fullPage: full }); }
  console.log(name, bad.slice(0, 5));
  await ctx.close();
}
await b.close();
