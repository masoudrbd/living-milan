// Render the still fallbacks from the live module: node tools/hero/still.mjs <base url> <out dir>
import { chromium } from 'playwright';
const [base, out] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (const [name, path, w, h] of [['hero-3d', 'projects/living-milan/', 1600, 978], ['hero-3d-rtl', 'fa/projects/living-milan/', 1600, 978], ['hero-3d-p', 'projects/living-milan/', 700, 1100]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  const p = await ctx.newPage(); await p.goto(base + path + '?hero=3d&herot=40', { waitUntil: 'load' }); await p.waitForTimeout(3500);
  await p.addStyleTag({ content: '.lm-hero-copy,.lm-hero-lab,[data-header],header[data-header],body>header{visibility:hidden!important} section.lm-hero-stage>div.pointer-events-none{display:none!important} .lm-hero-cv{transition:none!important}' });
  await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const s = document.querySelector('section.lm-hero-stage').getBoundingClientRect(); return { x: s.x, y: s.y + scrollY, w: s.width, h: s.height }; });
  await p.screenshot({ path: out + '/' + name + '.png', clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
  console.log(name, JSON.stringify(r)); await ctx.close();
}
await b.close();
