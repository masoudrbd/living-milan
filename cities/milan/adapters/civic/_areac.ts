import { localOffsetMs } from '../../../../server/src/core/adapter.ts';

/**
 * When Area C, the congestion charge zone in the Cerchia dei Bastioni, is in force. The Comune di Milano publishes the
 * rule: Monday to Friday, 7:30 to 19:30, not on public holidays (comune.milano.it/argomenti/mobilita/area-c, checked
 * 2026-12-14). The holidays are Italy's national ones and 7 December, Sant'Ambrogio, Milan's patron saint's day.
 * The Comune can change or suspend the rule by order; such orders are not in any feed, so this is the published plan.
 */
export const AREA_C_URL = 'https://www.comune.milano.it/argomenti/mobilita/area-c';
export const OPEN = 7 * 60 + 30, CLOSE = 19 * 60 + 30;

/** Easter Sunday (Gregorian), as [month 1-12, day]. */
export function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}
const FIXED = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-07', '12-08', '12-25', '12-26'];
/** Is this local date (YYYY-MM-DD) a public holiday in Milan? */
export function holiday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number); if (FIXED.includes(date.slice(5))) return true;
  const [em, ed] = easter(y), mon = new Date(Date.UTC(y, em - 1, ed + 1));
  return mon.getUTCMonth() + 1 === m && mon.getUTCDate() === d;
}
/** Area C at a moment: in force or not, and why. */
export function areaC(t: number): { active: boolean; reason: string } {
  const local = new Date(t + localOffsetMs(t)), date = local.toISOString().slice(0, 10), dow = local.getUTCDay(), min = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (dow === 0 || dow === 6) return { active: false, reason: 'weekend' };
  if (holiday(date)) return { active: false, reason: 'public holiday' };
  if (min < OPEN) return { active: false, reason: 'before 7:30' };
  if (min >= CLOSE) return { active: false, reason: 'after 19:30' };
  return { active: true, reason: 'weekday, 7:30 to 19:30' };
}
