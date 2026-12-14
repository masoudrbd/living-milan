import { defineAdapter, plain, ts, xmlAll, xmlText } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/**
 * RFI's rail network notices (infomobilità: works, closures, replacement buses), from its public RSS feed, kept to those
 * RFI tags with Lombardy. They are line-wide, so they carry no point on the map.
 */
const RSS = 'https://www.rfi.it/it/news-e-media/infomobilita.rss.xml';
/**
 * RFI titles are often in capitals: "LINEE S7 MILANO-MONZA-MOLTENO-LECCO" → "Linee S7 Milano-Monza-Molteno-Lecco". Station
 * names sit between dashes and commas, so those words keep a capital; line codes (S7, RE80) stay upper case. Titles
 * already in mixed case are left as written.
 */
export function sentence(s: string): string {
  const t = plain(s, 160), letters = t.replace(/[^\p{L}]/gu, ''), upper = letters.replace(/[^\p{Lu}]/gu, '');
  if (letters.length && upper.length / letters.length < 0.6) return t.charAt(0).toUpperCase() + t.slice(1);
  return t.toLowerCase()
    .replace(/(^|[-–,/(]\s*)(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(linea|linee)\s+((?:[a-z]{1,3}\d+\s+(?:e\s+)?)*)(\p{L})/giu, (_, a, codes, b) => a + ' ' + codes + b.toUpperCase())
    .replace(/\b(s|r|re|rv|ic|fs|rfi)(\d*)\b/gi, (m, a, n) => (n || a.length > 1 ? a.toUpperCase() + n : m));
}

export default defineAdapter({
  id: 'rfi-notices',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const x = await ctx.text(RSS), out: CityEvent[] = [], now = Date.now();
    const items = xmlAll(x, 'item'); if (!items.length) throw new Error('RFI feed has no items');
    for (const it of items) {
      const region = xmlText(it.inner, 'rfi:region'); if (!/Lombardia/.test(region)) continue;
      const link = xmlText(it.inner, 'link'), t = ts(xmlText(it.inner, 'pubDate')) ?? now, title = sentence(xmlText(it.inner, 'title'));
      if (now - t > 120 * 864e5) continue;
      out.push({
        id: 'rfi-notices:' + (link.split('/').pop() ?? title).replace(/\.html$/, '').slice(0, 120), kind: 'transit-alert', source: 'rfi-notices', title: `Rail notice: ${title}`,
        detail: region.includes(',') ? `Regions: ${region}` : undefined, t, start: t, severity: 1, basis: 'observed', url: link || 'https://www.rfi.it/it/news-e-media/infomobilita.html',
        expires: now + 3 * 864e5, props: { region, agency: 'RFI' },
      });
    }
    ctx.setEvents(out);
  },
});
