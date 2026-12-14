import { defineAdapter, localDate, localTime } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/**
 * Italy's public holidays from Nager.Date (open source, MIT, no key), plus 7 December, Sant'Ambrogio, Milan's own.
 * Sets env 'holiday' for today (shops, markets, Area C and timetables follow holiday rules) and lists the next ones.
 */
export const SANT_AMBROGIO = { date: '-12-07', localName: "Sant'Ambrogio", name: "Saint Ambrose (Milan's patron saint)" };

export default defineAdapter({
  id: 'holidays',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const now = Date.now(), y = +localDate(now).slice(0, 4), rows: { date: string; localName: string; name: string }[] = [];
    for (const year of [y, y + 1]) {
      const d = await ctx.json<any[]>(`https://date.nager.at/api/v3/PublicHolidays/${year}/IT`);
      for (const h of d) if (h.global !== false || (h.counties ?? []).some((c: string) => /IT-(25|LOM|MI)/.test(c))) rows.push({ date: h.date, localName: h.localName, name: h.name });
      rows.push({ ...SANT_AMBROGIO, date: year + SANT_AMBROGIO.date });
    }
    if (!rows.length) throw new Error('no holidays returned');
    const seen = new Set<string>(); const uniq = rows.filter((x) => !seen.has(x.date) && seen.add(x.date));
    const today = localDate(now), next = uniq.filter((h) => h.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)), h = next.find((x) => x.date === today);
    ctx.env('holiday', { today: h ? { name: h.name, localName: h.localName } : null, next: next.slice(0, 5) }, now, 'scheduled');
    const ev: CityEvent[] = next.filter((x) => x.date <= localDate(now + 14 * 864e5)).map((x) => {
      const start = localTime(x.date + ' 00:00')!, end = start + 864e5;
      return { id: 'holidays:' + x.date, kind: 'community', source: 'holidays', basis: 'scheduled', title: `Public holiday: ${x.name}`, detail: `${x.localName}. Shops, markets and offices may close; transit runs a holiday timetable.`, t: start, start, end, severity: 0, expires: end, props: { localName: x.localName } };
    });
    ctx.setEvents(ev);
  },
});
