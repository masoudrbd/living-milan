import { defineAdapter, localDate, localOffsetMs, localTime, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/**
 * Strikes (scioperi) that can affect getting around Milan, from the official calendar of the Ministero delle
 * Infrastrutture e dei Trasporti (Osservatorio sui conflitti sindacali). Its RSS feed lists the upcoming transport
 * strikes with the ministry's own id for each; the public HTML list of the same calendar adds the "Note" column
 * (for example which companies a multi-sector strike covers). Licence: CC BY 4.0 (MIT open data catalogue).
 * Only strikes relevant to Milan are kept: national ones, Lombardy, the province of Milan, unless the staff named
 * works only somewhere else (another city's airport or operator). Upcoming strikes become transit alerts with an
 * English sector label, the time window, unions and staff, and "On strike now" while the window runs. For ATM and
 * rail strikes the guaranteed service bands are added: the record's own fasce di garanzia when it gives them,
 * otherwise the operators' published ones.
 */
export const MIT_RSS = 'https://scioperi.mit.gov.it/mit2/public/scioperi/rss';
export const MIT_LIST = 'https://scioperi.mit.gov.it/mit2/public/scioperi';
export const MIT_PAGE = 'https://scioperi.mit.gov.it/mit2/public/scioperi';

export interface Strike {
  id: string; start: string; end: string; sector: string; scope: string; region: string; province: string;
  mode: string; unions: string; staff: string; proclaimed?: string; notes?: string;
}

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const clean = (s: string) => decode(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t\u00a0]+/g, ' ').trim();
const iso = (d: string | undefined) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(d ?? ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const tag = (x: string, t: string) => new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(x)?.[1] ?? '';

/** The RSS feed: one item per strike, fields packed into title and description. */
export function parseRss(xml: string): Strike[] {
  const out: Strike[] = [];
  for (const it of xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []) {
    const title = clean(tag(it, 'title')), desc = decode(tag(it, 'description')).replace(/<!\[CDATA\[|\]\]>/g, '');
    const f: Record<string, string> = {};
    for (const line of (title + '\n' + desc.replace(/<br\s*\/?>/gi, '\n')).split('\n')) { const m = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(clean(line)); if (m) f[m[1].toLowerCase()] = m[2].trim(); }
    const guid = clean(tag(it, 'guid')), id = /(\d+)\s*$/.exec(guid)?.[1] ?? guid;
    const start = iso(f['data inizio'] ?? title); if (!start) continue;
    out.push({
      id, start, end: iso(f['data fine']) || start, sector: f['settore'] ?? '', scope: f['rilevanza'] ?? '', region: (f['regione'] ?? '').trim(), province: (f['provincia'] ?? '').trim(),
      mode: f['modalità'] ?? f['modalita'] ?? '', unions: f['sindacati'] ?? '', staff: f['categoria interessata'] ?? '', proclaimed: iso(f['data proclamazione']) || undefined,
    });
  }
  return out;
}

/** The public HTML list: the same strikes as a table, with the Note column the RSS leaves out. */
export function parseList(html: string): Omit<Strike, 'id'>[] {
  const body = /<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? '';
  const out: Omit<Strike, 'id'>[] = [];
  for (const tr of body.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? []) {
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => clean(m[1]));
    if (c.length < 12 || !iso(c[1])) continue;
    out.push({ start: iso(c[1]), end: iso(c[2]) || iso(c[1]), unions: c[3], sector: c[4], staff: c[5], mode: c[6], scope: c[7], notes: c[8] || undefined, proclaimed: iso(c[9]) || undefined, region: c[10], province: c[11] });
  }
  return out;
}
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Copy the notes from the HTML list onto the RSS strikes (matched on dates, sector, unions and staff). */
export function mergeNotes(strikes: Strike[], rows: Omit<Strike, 'id'>[]): Strike[] {
  const used = new Set<number>();
  return strikes.map((s) => {
    const i = rows.findIndex((r, k) => !used.has(k) && r.start === s.start && norm(r.sector) === norm(s.sector) && norm(r.unions) === norm(s.unions) && norm(r.staff).slice(0, 30) === norm(s.staff).slice(0, 30));
    if (i < 0) return s; used.add(i); return rows[i].notes ? { ...s, notes: rows[i].notes } : s;
  });
}

export type Service = 'atm' | 'rail' | 'air' | 'taxi' | 'ferry' | 'freight' | 'roads' | 'general' | 'other';
const MILAN_AIR = /LINATE|MALPENSA|MILANO|MILAN\b|\bSEA\b|SEA ?HANDLING|MALPENSA LOGISTICA|BERGAMO|ORIO/i;
const OTHER_PLACES = /\b(ROMA|FIUMICINO|CIAMPINO|BOLOGNA|NAPOLI|BARI|PADOVA|TORINO|VENEZIA|GENOVA|PALERMO|CATANIA|PISA|FIRENZE|CAGLIARI|OLBIA|BRINDISI|LAMEZIA|VERONA|TRIESTE|ANCONA|PESCARA|ALGHERO|RIMINI|TREVISO)\b/i;
const ATM = /\bATM\b|AZIENDA TRASPORTI MILANESI|ATMOSFERA|NET \b|NORD ?EST TRASPORTI|MOVIBUS|ATM SERVIZI/i;

/** Which services a strike touches, and whether it is relevant to Milan. */
export function classify(s: Strike): { services: Service[]; relevant: boolean; why: string } {
  const text = `${s.staff} ${s.mode} ${s.notes ?? ''}`, sector = s.sector.toLowerCase(), services = new Set<Service>();
  if (/general/.test(sector)) services.add('general');
  const plur = /plur/.test(sector);
  if (/pubblico locale/.test(sector) || (plur && /TPL|PUBBLICO LOCALE|TRASPORTO LOCALE/i.test(text))) services.add('atm');
  if (/ferroviar/.test(sector) || (plur && /FERROVIAR/i.test(text))) services.add('rail');
  if (/aereo/.test(sector) || (plur && /AEREO/i.test(text))) services.add('air');
  if (/taxi|ncc|autonoleggio/.test(sector) || /TAXI|N\.?C\.?C\b|AUTONOLEGG/.test(text)) services.add('taxi');
  if (/marittim|navigazione/.test(sector) && !/plur/.test(sector)) services.add('ferry');
  if (/merci/.test(sector) && !/plur/.test(sector)) services.add('freight');
  if (/stradale|autostrad|soccorso/.test(sector)) services.add('roads');
  if (!services.size) services.add('other');
  // geography
  const reg = s.region.trim().toLowerCase(), prov = s.province.trim().toLowerCase(), national = /nazionale|generale/.test(s.scope.toLowerCase()) || reg === 'italia' || !reg;
  const local = /lombardia/.test(reg) || /milano/.test(prov) || /milano|lombard/i.test(text);
  if (!national && !local) return { services: [...services], relevant: false, why: `${s.scope} strike in ${s.region || s.province}` };
  // national strikes of staff who work only somewhere else
  if (!local && OTHER_PLACES.test(text) && !MILAN_AIR.test(text)) return { services: [...services], relevant: false, why: 'staff at airports or sites outside Lombardy' };
  if (services.has('atm') && !ATM.test(text) && !local && /SOC\.|SOCIET|AZIENDA/.test(s.staff) && !/AZIENDE DEL SETTORE|IMPRESE|AZIENDE/.test(s.staff.replace(/SOC\. /g, '')))
    return { services: [...services], relevant: false, why: 'local transport operator outside Milan' };
  if (!local && services.has('roads') && /AUTOSTRAD|TRATTA|TANGENZIAL|\bA\d{1,2}\b/i.test(text) && !/MILANO|LOMBARD|LAGHI|A4\b|A7\b|A8\b|A9\b|A50|A51|A52/i.test(text)) services.delete('roads');
  if ([...services].every((x) => x === 'freight' || x === 'other' || x === 'ferry')) return { services: [...services], relevant: false, why: 'freight or other sector without passenger service in Milan' };
  // a multi-sector strike whose local-transport part names companies, none of them Milan's
  const tplNote = /TPL|PUBBLICO LOCALE/i.test(s.notes ?? '') && /SOCC?\.|SOC\.|SOCIET/i.test(s.notes ?? '') && !ATM.test(s.notes ?? '');
  if (services.has('atm') && tplNote) services.delete('atm');
  return { services: [...services], relevant: true, why: local ? 'Lombardy / Milan' : 'national' };
}

const hm = (h: string, m?: string) => +h * 60 + (m ? +m : 0);
const pad = (n: number) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const addDays = (d: string, k: number) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
const dmy = (d: string, y: string, ref: string) => { let yy = +ref.slice(0, 4); const s = `${yy}-${d.padStart(2, '0')}-${y.padStart(2, '0')}`; return s < addDays(ref, -60) ? `${yy + 1}${s.slice(4)}` : s; };

export interface Window { start: number; end: number; allDay: boolean }
/**
 * The strike window in Milan time from the dates and the "modalità" text:
 * "24 ORE: DALLE 00.00 ALLE 24.00", "8 ORE: DALLE 9.01 ALLE 16.59", "23 ORE: DALLE 3.00 DEL 16/12 ALLE 2.00 DEL 17/12",
 * "DALLE 21.00 DEL 19/1 ALLE 20.59 DEL 20/1"; without times, the whole days from start to end.
 */
export function windowOf(s: Pick<Strike, 'start' | 'end' | 'mode'>): Window {
  const t = s.mode.toUpperCase();
  const m = /(?:DALLE|DELLE)\s*(?:ORE\s*)?(\d{1,2})[.:](\d{2})\s*(?:DEL\s*(\d{1,2})\/(\d{1,2}))?\s*ALLE\s*(?:ORE\s*)?(\d{1,2})[.:](\d{2})\s*(?:DEL\s*(\d{1,2})\/(\d{1,2}))?/.exec(t);
  const at = (d: string, mins: number) => localTime(`${d} 00:00`)! + mins * 60e3;
  if (m) {
    const d1 = m[3] ? dmy(m[4], m[3], s.start) : s.start, a = hm(m[1], m[2]), b = hm(m[5], m[6]);
    let d2 = m[7] ? dmy(m[8], m[7], d1) : m[3] && b <= a ? addDays(d1, 1) : !m[3] && b <= a && s.end > s.start ? s.end : d1;
    if (d2 < d1) d2 = d1;
    return { start: at(d1, a), end: at(d2, b >= 1440 ? 1440 : b), allDay: a === 0 && b >= 1440 };
  }
  return { start: at(s.start, 0), end: at(s.end >= s.start ? s.end : s.start, 1440), allDay: true };
}

/** Guaranteed service bands written in the record itself ("fasce di garanzia 6.00-9.00 ..."), if any. */
export function ownBands(s: Strike): string | undefined {
  const t = `${s.mode} ${s.notes ?? ''}`, m = /FASC[IE]\s+(?:ORARIE\s+)?(?:DI\s+)?GARANZI[AE][:\s]*([^;]*?)(?:\.(?!\d)|;|$)/i.exec(t);
  return m ? m[1].trim().replace(/\s+/g, ' ') || undefined : undefined;
}
export const ATM_BANDS = 'from the start of service until 08:45 and 15:00–18:00';
export const ATM_BANDS_SOURCE = 'ATM Carta della Mobilità 2026';
const weekend = (d: string) => [0].includes(new Date(d + 'T12:00:00Z').getUTCDay());
/** Trenord: minimum guaranteed trains 06:00–09:00 and 18:00–21:00 on weekdays and Saturdays, 07:00–10:00 and 18:00–21:00 on Sundays and holidays. */
export function railBands(day: string, holiday = false): string { return weekend(day) || holiday ? '07:00–10:00 and 18:00–21:00 (Sundays and holidays)' : '06:00–09:00 and 18:00–21:00 (weekdays and Saturdays)'; }

const SECTOR_EN: [RegExp, string][] = [
  [/general/i, 'General strike'], [/pubblico locale/i, 'Local public transport strike'], [/ferroviar/i, 'Rail strike'], [/aereo/i, 'Air transport strike'],
  [/plurisettoriale/i, 'Multi-sector transport strike'], [/marittim/i, 'Maritime transport strike'], [/merci/i, 'Freight strike'], [/taxi/i, 'Taxi strike'], [/stradale/i, 'Road services strike'],
];
export const sectorEn = (sector: string) => SECTOR_EN.find(([re]) => re.test(sector))?.[1] ?? `${sector} strike`;
const SCOPE_EN: Record<string, string> = { nazionale: 'national', regionale: 'regional', interregionale: 'interregional', territoriale: 'local', locale: 'local', provinciale: 'provincial', generale: 'general' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
/** "PERSONALE SOC. ENAV APT LINATE" → "Staff of ENAV APT Linate". */
export function staffEn(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim();
  const body = t.replace(/^PERSONALE\s+(DIPENDENTE\s+)?/i, '').replace(/^OPERATIV[OI]\s+/i, '').replace(/\b(SOC\.?C?\.|SOCIETA'|SOCIETÀ|SOCC\.)\s*/gi, '');
  const cased = body === body.toUpperCase() ? body.toLowerCase().replace(/(^|[\s(\-/'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(Atm|Enav|Sea|Rfi|Trenord|Trenitalia|Ntv|Apt|Acc|Fs|Tper|Fnma|Fnm|Atb|Anm|Eav|Cub|Usb|Spa|Srl|Milano|Linate|Malpensa)\b/g, (w) => (['Milano', 'Linate', 'Malpensa'].includes(w) ? w : w.toUpperCase()))
    .replace(/\b(Di|Del|Della|Dei|Delle|E|Da|In|Presso|Per)\b/g, (w) => w.toLowerCase()) : body;
  return (/^PERSONALE/i.test(t) ? 'Staff: ' : '') + cased;
}
const hhmm = (t: number) => new Date(t + localOffsetMs(t)).toISOString().slice(11, 16);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d: string) => { const x = new Date(d + 'T12:00:00Z'); return `${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
export function windowText(w: Window): string {
  const a = localDate(w.start), b = localDate(w.end - 60e3);
  if (w.allDay) return a === b ? `${dayLabel(a)}, all day` : `${dayLabel(a)} – ${dayLabel(b)}`;
  return a === b ? `${dayLabel(a)}, ${hhmm(w.start)}–${hhmm(w.end)}` : `${dayLabel(a)} ${hhmm(w.start)} – ${dayLabel(b)} ${hhmm(w.end) === '00:00' ? '24:00' : hhmm(w.end)}`;
}

export interface StrikeInfo { id: string; title: string; start: number; end: number; services: Service[]; atm: boolean; rail: boolean; today: boolean; active: boolean; bands?: string }
const HORIZON = 45 * 864e5;

/** Milan-relevant strikes as events, plus a summary other adapters and the page can read (env "strikes"). */
export function build(strikes: Strike[], now: number, holidays: Set<string> = new Set()): { events: CityEvent[]; info: StrikeInfo[]; skipped: number } {
  const events: CityEvent[] = [], info: StrikeInfo[] = [], today = localDate(now); let skipped = 0;
  for (const s of strikes) {
    const c = classify(s); if (!c.relevant) { skipped++; continue; }
    const w = windowOf(s); if (w.end < now - 6 * 3600e3 || w.start > now + HORIZON) continue;
    const day = localDate(w.start), active = now >= w.start && now < w.end, isToday = day === today || (localDate(w.end - 60e3) >= today && day <= today);
    const atm = c.services.includes('atm');
    const rail = c.services.includes('rail'), italoOnly = /ITALO|\bNTV\b/i.test(s.staff) && !/TRENORD|TRENITALIA|RFI/i.test(s.staff);
    const own = ownBands(s);
    const bands = own ? `Guaranteed service bands: ${own} (as listed by MIT)` : atm ? `ATM guaranteed service: ${ATM_BANDS}` : rail && !italoOnly ? `Guaranteed trains: ${railBands(day, holidays.has(day))}` : undefined;
    const scope = SCOPE_EN[s.scope.toLowerCase()] ?? s.scope.toLowerCase(), who = ATM.test(s.staff) ? 'ATM' : italoOnly ? 'Italo' : /TRENORD/i.test(s.staff) ? 'Trenord' : /TRENITALIA/i.test(s.staff) ? 'Trenitalia' : /LINATE/i.test(s.staff) ? 'Linate' : /MALPENSA/i.test(s.staff) ? 'Malpensa' : '';
    const when = isToday ? (active ? 'on strike now' : w.end <= now ? 'ended' : 'today') : day === localDate(now + 864e5) ? 'tomorrow' : dayLabel(day);
    const title = `${sectorEn(s.sector)}${who ? ' (' + who + ')' : ''}, ${when}`;
    const detail = [
      active ? 'On strike now.' : undefined, windowText(w) + '.', bands ? bands + '.' : undefined,
      s.unions ? `Unions: ${s.unions}.` : undefined, s.staff ? staffEn(s.staff) + '.' : undefined, s.notes ? `Notes: ${s.notes}` : undefined,
      'Announced strikes can be called off; check the operator before travelling.',
    ].filter(Boolean).join(' ');
    const sev: 0 | 1 | 2 | 3 = active ? 3 : atm || rail || c.services.includes("general") ? 2 : 1;
    events.push({
      id: 'strikes:' + s.id, kind: 'transit-alert', source: 'strikes', basis: 'scheduled', title, detail, t: s.proclaimed ? localTime(s.proclaimed + ' 00:00') ?? now : now, start: w.start, end: w.end, severity: sev, expires: w.end + 3600e3,
      url: MIT_PAGE, place: scope === 'national' ? 'Italy (national)' : [cap(s.province) !== 'Tutte' ? cap(s.province) : '', cap(s.region)].filter(Boolean).join(', '),
      props: {
        status: active ? 'On strike now' : w.end <= now ? 'Ended' : isToday ? 'Strike today' : 'Upcoming strike', sector: sectorEn(s.sector), 'sector (Italian)': s.sector, scope, region: s.region || undefined, province: s.province || undefined,
        window: windowText(w), unions: s.unions || undefined, staff: s.staff || undefined, relevance: s.scope || undefined, notes: s.notes, guaranteed: bands, affects: c.services.join(', '),
      },
    });
    info.push({ id: s.id, title, start: w.start, end: w.end, services: c.services, atm, rail: rail && !italoOnly, today: isToday, active, bands });
  }
  events.sort((a, b) => a.start! - b.start!); info.sort((a, b) => a.start - b.start);
  return { events, info, skipped };
}

/** Short status for a service's vehicles, e.g. "Strike today, service may be reduced outside guaranteed bands". */
export function layerNote(info: StrikeInfo[], service: 'atm' | 'rail', now: number): string | undefined {
  const today = localDate(now), hits = info.filter((i) => (service === 'atm' ? i.atm : i.rail) && i.end > now && (localDate(i.start) === today || (i.start <= now && i.end > now)));
  if (!hits.length) return undefined;
  const active = hits.some((i) => i.active), bands = hits.find((i) => i.bands)?.bands;
  return `${active ? 'Strike under way now' : 'Strike today'}: service may be reduced${bands ? '; ' + bands.charAt(0).toLowerCase() + bands.slice(1) : ' outside guaranteed bands'}`;
}

let notes: { at: number; rows: Omit<Strike, 'id'>[] } | undefined;
export default defineAdapter({
  id: 'strikes',
  intervalMs: 30 * 60e3,
  staleAfterMs: 6 * 3600e3,
  async poll(ctx) {
    const xml = await ctx.text(MIT_RSS, { timeoutMs: 30e3 });
    if (!/<rss[\s>]/.test(xml)) throw new Error('MIT strike feed did not return RSS');
    let strikes = parseRss(xml);
    // the notes column comes from the same calendar's public list; if that fails the strikes are still shown
    if (!notes || Date.now() - notes.at > 2 * 3600e3) {
      try { notes = { at: Date.now(), rows: parseList(await ctx.text(MIT_LIST, { timeoutMs: 30e3, maxBytes: 4e6 })) }; } catch (e) { ctx.log(`MIT strike list unavailable, continuing without notes: ${e}`); notes ??= { at: 0, rows: [] }; }
    }
    strikes = mergeNotes(strikes, notes.rows);
    const hol = ctx.getEnv('holiday')?.value as { next?: { date: string }[] } | undefined, holidays = new Set((hol?.next ?? []).map((h) => h.date));
    const now = Date.now(), b = build(strikes, now, holidays);
    ctx.setEvents(b.events);
    const today = localDate(now);
    ctx.env('strikes', {
      today: localDate(now), listed: strikes.length, relevant: b.info.length, onStrikeNow: b.info.filter((i) => i.active).map((i) => i.title),
      todayStrikes: b.info.filter((i) => i.today).map((i) => i.title), next: b.info.filter((i) => i.end > now).slice(0, 5).map((i) => ({ title: i.title, start: i.start, end: i.end, affects: i.services })),
      atm: layerNote(b.info, 'atm', now) ?? null, rail: layerNote(b.info, 'rail', now) ?? null, source: 'Ministero delle Infrastrutture e dei Trasporti, strike calendar', date: today,
    }, now, 'scheduled');
  },
});

/**
 * For the transport adapters: the strike note for ATM (metro, trams, buses, stations) or suburban/regional rail today, if any.
 * Reads the summary the strikes adapter publishes; nothing is fetched here.
 */
export function strikeNote(ctx: Pick<AdapterContext, 'getEnv'>, service: 'atm' | 'rail', now: number): string | undefined {
  const v = ctx.getEnv('strikes')?.value as { atm?: string | null; rail?: string | null } | undefined;
  return (service === 'atm' ? v?.atm : v?.rail) ?? undefined;
}
