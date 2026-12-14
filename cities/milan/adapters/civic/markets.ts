import { defineAdapter, localDate, localOffsetMs, localTime } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

/**
 * Milan's open-air weekly street markets and farmers' markets, from the Comune di Milano's registers (CC BY), as today's
 * and tomorrow's scheduled events. The registers give the weekdays and opening hours; a market can still be cancelled
 * on a holiday or moved for works, which no feed says.
 */
const STREET = 'https://dati.comune.milano.it/dataset/f758d24c-8805-40b0-9a72-a8aac06d1e98/resource/b6c162cb-6e26-4e1c-bba0-3f1f595a19dc/download/ds291_mercati_settimanali_scoperti.geojson';
const FARMERS = 'https://dati.comune.milano.it/dataset/c4133582-5a13-44fb-854e-975d33f7aa51/resource/8f07bc30-0ee7-47e1-b6dc-f062fb5b1152/download/mercati_agricoli.geojson';
export const DAYS = ['DOMENICA', 'LUNEDI', 'MARTEDI', 'MERCOLEDI', 'GIOVEDI', 'VENERDI', 'SABATO'];
const ABBR = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

/** Opening hours text for one weekday: "7:30-14:00mar/18:00sab" on a Saturday → [450, 1080] (minutes after midnight). */
export function hoursFor(text: string | null | undefined, dow: number): [number, number] | undefined {
  const s = String(text ?? '').toLowerCase().replace(/,/g, '.'), mm = (h: string, m?: string) => +h * 60 + (m ? +m : 0);
  const m = /(\d{1,2})(?:[:.](\d{2}))?\s*-\s*(\d{1,2})(?:[:.](\d{2}))?/.exec(s); if (!m) return undefined;
  let open = mm(m[1], m[2]), close = mm(m[3], m[4]);
  // a closing time written for a named day ("…/18:00sab") overrides the general one on that day
  for (const o of s.matchAll(/(\d{1,2})[:.](\d{2})\s*([a-z]{3})/g)) if (o[3] === ABBR[dow]) close = mm(o[1], o[2]);
  return close > open ? [open, close] : undefined;
}
/** Centre of a GeoJSON Point or (Multi)Polygon, and a small outline. */
export function shape(g: any): { lat: number; lon: number; polygon?: [number, number][] } | undefined {
  if (g?.type === 'Point') return { lat: g.coordinates[1], lon: g.coordinates[0] };
  const ring: number[][] | undefined = g?.type === 'Polygon' ? g.coordinates[0] : g?.type === 'MultiPolygon' ? g.coordinates[0]?.[0] : undefined;
  if (!ring?.length) return undefined;
  const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length, lon = ring.reduce((a, p) => a + p[0], 0) / ring.length, step = Math.max(1, Math.ceil(ring.length / 40));
  return { lat, lon, polygon: ring.filter((_, i) => i % step === 0).map((p) => [+p[1].toFixed(6), +p[0].toFixed(6)] as [number, number]) };
}
const title = (s: string) => s.toLowerCase().replace(/(^|[\s'.\-(/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

interface Market { id: string; name: string; days: number[]; hours: string; lat: number; lon: number; polygon?: [number, number][]; farmers: boolean; where?: string }
let list: Market[] | undefined, at = 0;

export default defineAdapter({
  id: 'markets',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    if (!list || Date.now() - at > 24 * 3600e3) {
      const [a, b] = await Promise.all([ctx.json<any>(STREET), ctx.json<any>(FARMERS)]), out: Market[] = [];
      for (const f of a.features ?? []) {
        const p = f.properties, g = shape(f.geometry); if (!g || String(p['status mss'] ?? 'attivo').toLowerCase() !== 'attivo') continue;
        out.push({ id: 'street-' + p.ID, name: `${title(String(p.MERCATO))} market`, days: DAYS.map((d, i) => (p[d] ? i : -1)).filter((i) => i >= 0), hours: p.orari ?? '', farmers: false, where: p.NIL ? title(p.NIL) : undefined, ...g });
      }
      for (const [i, f] of (b.features ?? []).entries()) {
        const p = f.properties, g = shape(f.geometry), d = DAYS.indexOf(String(p.GIORNO ?? '').toUpperCase().replace(/Ì/g, 'I')); if (!g || d < 0) continue;
        out.push({ id: 'farmers-' + i, name: `${title(String(p.NOME_MERCATO))} (farmers' market)`, days: [d], hours: p.ORARI ?? '', farmers: true, where: p.INDIRIZZO ? title(p.INDIRIZZO) : undefined, ...g });
      }
      if (!out.length) throw new Error('no markets in the registers');
      list = out; at = Date.now();
    }
    const now = Date.now(), ev: CityEvent[] = [];
    for (const k of [0, 1]) {
      const day = localDate(now + k * 864e5), dow = new Date(day + 'T12:00:00Z').getUTCDay(), midnight = localTime(day + ' 00:00')!;
      for (const m of list!) {
        if (!m.days.includes(dow) || !inBounds(m.lat, m.lon)) continue;
        const h = hoursFor(m.hours, dow), start = h ? midnight + h[0] * 60e3 : midnight + 7.5 * 3600e3, end = h ? midnight + h[1] * 60e3 : midnight + 14 * 3600e3;
        if (end < now) continue;
        ev.push({
          id: `markets:${m.id}:${day}`, kind: 'market', source: 'markets', basis: 'scheduled', title: m.name, place: m.where, lat: m.lat, lon: m.lon, t: start, start, end, severity: 0, expires: end + 3600e3,
          detail: m.hours ? `Hours: ${m.hours}` : undefined, url: 'https://www.comune.milano.it/',
          props: { polygon: m.polygon, farmers: m.farmers || undefined, hoursKnown: !!h },
        });
      }
    }
    ctx.setEvents(ev);
  },
});
