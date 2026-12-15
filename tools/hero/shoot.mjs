// Screenshots of the hero: node tools/hero/shoot.mjs <base url> <out dir>
import { chromium } from 'playwright';
const [base, out] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const shots = [
  ['en-desktop', 'projects/living-milan/?hero=3d&herot=40', 1440, 900, false],
  ['en-desktop-light', 'projects/living-milan/?hero=3d&herot=40', 1440, 900, false, 'light'],
  ['it-desktop', 'it/projects/living-milan/?hero=3d&herot=40', 1440, 900, false],
  ['fa-desktop', 'fa/projects/living-milan/?hero=3d&herot=40', 1440, 900, false],
  ['en-mobile', 'projects/living-milan/?hero=3d&herot=40', 390, 844, true],
  ['fa-mobile', 'fa/projects/living-milan/?hero=3d&herot=40', 390, 844, true],
  ['en-static', 'projects/living-milan/?hero=static', 1440, 900, false],
  ['en-mobile-static', 'projects/living-milan/?hero=static', 390, 844, true],
];
const errs = [];
for (const [name, path, w, h, mob, scheme] of shots) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob, colorScheme: scheme || 'dark' });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errs.push(name + ': ' + m.text()); });
  p.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  await p.goto(base + path, { waitUntil: 'load' });
  await p.waitForTimeout(3500);
  const st = await p.evaluate(() => { const r = document.querySelector('[data-lm-hero]'); return { ready: r.getAttribute('data-lm-hero-ready'), err: r.getAttribute('data-lm-hero-error'), mode: r.getAttribute('data-lm-hero-mode'), us: getComputedStyle(document.querySelector('.lm-hero-copy')).userSelect, pe: getComputedStyle(document.querySelector('.lm-hero-copy')).pointerEvents, cam: window.__lmHero && window.__lmHero.getCamera() }; });
  console.log(name, JSON.stringify(st));
  await p.screenshot({ path: out + '/hero-' + name + '.png' });
  if (name === 'en-desktop') {
    // drag test on the canvas area: no text selection, camera turns
    const y0 = (await p.evaluate(() => window.__lmHero.getCamera().yaw));
    await p.mouse.move(1000, 420); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(1000 - i * 30, 420 + i * 6); await p.mouse.up();
    // also drag across the title text
    await p.mouse.move(260, 560); await p.mouse.down(); await p.mouse.move(700, 600, { steps: 10 }); await p.mouse.up();
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ cam: window.__lmHero.getCamera(), sel: String(getSelection()) }));
    console.log('drag', y0.toFixed(3), '->', after.cam.yaw.toFixed(3), 'userYaw', after.cam.userYaw.toFixed(3), 'selection', JSON.stringify(after.sel));
    await p.screenshot({ path: out + '/hero-en-desktop-after-drag.png' });
    // link still works
    const href = await p.evaluate(() => { const a = document.querySelector('.lm-hero-copy a'); const r = a.getBoundingClientRect(); const el = document.elementFromPoint(r.x + 5, r.y + r.height / 2); return a.contains(el) || el === a; });
    console.log('back link hit-testable', href);
  }
  await ctx.close();
}
console.log('errors', errs.length ? errs.join('\n') : 'none');
await b.close();
