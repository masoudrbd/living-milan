import opening_hours from 'opening_hours';
import { defineAdapter, localDate, localOffsetMs, localTime, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * "Open now" places: museums, monuments, churches, parks, pharmacies, supermarkets, cafés, restaurants and shops that carry
 * an OpenStreetMap opening_hours tag, fetched from the Overpass API once a day (ODbL, © OpenStreetMap contributors) and
 * re-evaluated every few minutes in Milan time with the open-source opening_hours parser (Italian public holidays
 * included), so each one says open or closed now and when that changes. The hours are what mappers entered; a place can
 * close early or for holidays the tag does not know about.
 */
/** Public instances listed on the OSM wiki; set OVERPASS_URL to use your own server first. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const MAX = 600, DAY = 24 * 3600e3;
const NOMINATIM = { lat: 45.4642, lon: 9.19, address: { country_code: 'it', state: 'Lombardia' } };

type Box = { south: number; west: number; north: number; east: number };
/**
 * Where places are fetched: the city box grew to the whole metropolitan area (Pavia to Monza, about 55 km), and asking
 * Overpass for all of it returns several times more than the list keeps. So the query covers Milan itself and the
 * centres of Pavia, Monza and Lodi only; the list stays capped at MAX either way.
 */
export const AREAS: Box[] = [
  { south: 45.3383, west: 9.0107, north: 45.5901, east: 9.3693 }, // Milan
  { south: 45.165, west: 9.13, north: 45.2, east: 9.175 }, // Pavia
  { south: 45.57, west: 9.255, north: 45.595, east: 9.29 }, // Monza
  { south: 45.305, west: 9.49, north: 45.322, east: 9.515 }, // Lodi
];
/** Overpass QL for named features with opening hours inside one box or several. */
export function query(boxes: Box | Box[]): string {
  const f = '["opening_hours"]["name"]', parts: string[] = [];
  for (const b of Array.isArray(boxes) ? boxes : [boxes]) {
    const bb = `(${b.south},${b.west},${b.north},${b.east})`;
    parts.push(
      `nwr${f}["amenity"~"^(pharmacy|restaurant|cafe|bar|ice_cream|library|cinema|theatre|place_of_worship|post_office|marketplace|townhall|arts_centre)$"]${bb};`,
      `nwr${f}["shop"~"^(supermarket|bakery|books|convenience|department_store|mall|chemist|florist|deli|pastry|wine|clothes|music)$"]${bb};`,
      `nwr${f}["tourism"~"^(museum|gallery|attraction|zoo|viewpoint)$"]${bb};`,
      `nwr${f}["leisure"~"^(park|garden|swimming_pool|sports_centre)$"]${bb};`,
      `nwr${f}["historic"]${bb};`,
    );
  }
  return `[out:json][timeout:120];(\n${parts.join('\n')}\n);out tags center qt;`;
}

export type Category = 'museum' | 'monument' | 'church' | 'park' | 'pharmacy' | 'supermarket' | 'library' | 'food' | 'shop' | 'culture' | 'civic';
const SHARE: Record<Category, number> = { museum: 120, monument: 80, church: 80, park: 60, pharmacy: 120, supermarket: 60, library: 30, culture: 40, civic: 30, food: 80, shop: 50 };
export function category(t: Record<string, string>): Category | undefined {
  if (t.tourism === 'museum' || t.tourism === 'gallery') return 'museum';
  if (t.amenity === 'place_of_worship') return 'church';
  if (t.historic || t.tourism === 'attraction' || t.tourism === 'viewpoint') return 'monument';
  if (t.leisure || t.tourism === 'zoo') return 'park';
  if (t.amenity === 'pharmacy' || t.shop === 'chemist') return t.amenity === 'pharmacy' ? 'pharmacy' : 'shop';
  if (t.shop === 'supermarket') return 'supermarket';
  if (t.amenity === 'library') return 'library';
  if (['cinema', 'theatre', 'arts_centre'].includes(t.amenity)) return 'culture';
  if (['post_office', 'townhall', 'marketplace'].includes(t.amenity)) return 'civic';
  if (['restaurant', 'cafe', 'bar', 'ice_cream'].includes(t.amenity)) return 'food';
  if (t.shop) return 'shop';
  return undefined;
}

export interface Place { id: string; name: string; lat: number; lon: number; hours: string; category: Category; wikidata?: string; website?: string; type: string }
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Overpass elements to a bounded, varied list: well-known places first (Wikidata), then an even spread per category. */
export function pick(elements: any[], max = MAX): Place[] {
  const all: Place[] = [];
  for (const e of elements) {
    const t = e.tags ?? {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, c = category(t);
    if (!c || lat == null || !inBounds(lat, lon) || !t.opening_hours || t.opening_hours.length > 255) continue;
    all.push({ id: `${e.type[0]}${e.id}`, name: t.name, lat, lon, hours: t.opening_hours, category: c, wikidata: t.wikidata, website: t.website ?? t['contact:website'], type: t.tourism ?? t.historic ?? t.leisure ?? t.amenity ?? t.shop });
  }
  const by = new Map<Category, Place[]>();
  for (const p of all.sort((a, b) => (+!a.wikidata - +!b.wikidata) || hash(a.id) - hash(b.id))) by.set(p.category, [...(by.get(p.category) ?? []), p]);
  const out: Place[] = [];
  for (const [c, ps] of by) out.push(...ps.slice(0, SHARE[c]));
  return out.slice(0, max);
}

/** Milan wall-clock time as a Date whose local fields read Milan time, whatever zone the server runs in. */
const wall = (t: number) => { const d = new Date(t + localOffsetMs(t)); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()); };
const unwall = (d: Date) => localTime(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)!;

export interface State { open: boolean; unknown: boolean; next?: number; comment?: string; partial?: boolean }
const parse = (v: string) => { try { return new opening_hours(v, NOMINATIM as any, { mode: 0 } as any); } catch { return undefined; } };
/**
 * Evaluate an opening_hours value at instant t (ms) in Milan time; undefined when it cannot be read. Mappers often write
 * holiday exceptions the strict grammar rejects ("Mo, Jan 01 off"): when only such closing rules fail, the rest is used
 * and the state is marked partial.
 */
export function evaluate(hours: string, t: number): State | undefined {
  let oh = parse(hours), partial = false;
  if (!oh) {
    const rules = hours.split(';').map((r) => r.trim()).filter(Boolean), ok = rules.filter((r) => parse(r)), bad = rules.filter((r) => !parse(r));
    if (!ok.length || !bad.every((r) => /\b(off|closed)\s*$/i.test(r))) return undefined;
    oh = parse(ok.join('; ')); partial = true; if (!oh) return undefined;
  }
  const at = wall(t), next = oh.getNextChange(at, new Date(at.getTime() + 8 * DAY));
  return { open: oh.getState(at), unknown: oh.getUnknown(at), next: next ? unwall(next) : undefined, comment: oh.getComment(at) || undefined, partial: partial || undefined };
}
const hhmm = (t: number) => new Date(t + localOffsetMs(t)).toISOString().slice(11, 16);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Closes at 19:30", "Opens tomorrow at 09:00", "Opens Thu at 10:00", "Closes at midnight". */
export function when(s: State, now: number): string {
  if (!s.next) return s.open ? 'Open, no closing time in the next week' : 'Closed for at least a week';
  const verb = s.open ? 'Closes' : 'Opens', today = localDate(now), tomorrow = localDate(now + DAY), d = localDate(s.next), h = hhmm(s.next);
  if (h === '00:00' && d === tomorrow) return VERB_MID(verb);
  const day = d === today ? '' : d === tomorrow ? 'tomorrow ' : WD[new Date(d + 'T12:00:00Z').getUTCDay()] + ' ';
  return VERB_AT(verb, day, h);
}
const VERB_MID = (v: string) => v + ' at midnight';
const VERB_AT = (v: string, day: string, h: string) => v + ' ' + day + 'at ' + h;

let places: Place[] | undefined, fetched = 0, failedAt = 0;
async function load(ctx: AdapterContext, bounds: Box | Box[]) {
  const cached = ctx.cacheGet<{ at: number; places: Place[] }>('places');
  if (!places && cached?.places?.length) { places = cached.places; fetched = cached.at; }
  if (places && Date.now() - fetched < DAY) return;
  if (Date.now() - failedAt < 30 * 60e3) { if (places) return; throw new Error('Overpass unavailable; retrying in up to 30 minutes'); }
  const urls = [ctx.secret('OVERPASS_URL'), ...OVERPASS].filter(Boolean) as string[], body = 'data=' + encodeURIComponent(query(bounds));
  let last: unknown;
  for (const [i, u] of [...urls, ...urls].entries()) {
    if (i === urls.length) await new Promise((r) => setTimeout(r, 30e3)); // busy servers: one more round after a pause
    try {
      const d = await ctx.json<any>(u, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' }, timeoutMs: 150e3 });
      const got = pick(d.elements ?? []);
      if (got.length < 20) throw new Error(`only ${got.length} places came back`);
      places = got; fetched = Date.now(); ctx.cacheSet('places', { at: fetched, places }, 7 * DAY); ctx.log(`${got.length} places with opening hours from ${new URL(u).host}`);
      return;
    } catch (e) { last = e; }
  }
  failedAt = Date.now();
  if (places) { ctx.log(`Overpass refresh failed, keeping yesterday's list: ${last}`); return; }
  throw last instanceof Error ? last : new Error(String(last));
}

const LABEL: Record<Category, string> = { museum: 'Museum', monument: 'Monument', church: 'Church', park: 'Park', pharmacy: 'Pharmacy', supermarket: 'Supermarket', library: 'Library', food: 'Café & restaurant', shop: 'Shop', culture: 'Cinema & theatre', civic: 'Public office' };

export default defineAdapter({
  id: 'osm-opening-hours',
  intervalMs: 5 * 60e3,
  staleAfterMs: 3 * DAY,
  optional: ['OVERPASS_URL'],
  async poll(ctx) {
    await load(ctx, AREAS);
    const now = Date.now(), out: Entity[] = [];
    for (const p of places!) {
      const s = evaluate(p.hours, now); if (!s) continue;
      out.push({
        id: 'osm-opening-hours:' + p.id, kind: 'venue', source: 'osm-opening-hours', basis: 'scheduled', label: p.name, lat: p.lat, lon: p.lon, t: now,
        props: {
          category: LABEL[p.category], type: p.type, state: s.unknown ? 'unknown' : s.open ? 'open' : 'closed', status: s.unknown ? 'Hours unclear right now' : (s.open ? 'Open now' : 'Closed now') + ' · ' + when(s, now),
          next: s.next, hours: p.hours, note: s.comment ?? (s.partial ? 'Some holiday exceptions in the OSM hours could not be read' : undefined), wikidata: p.wikidata, url: p.website ?? `https://www.openstreetmap.org/${({ n: 'node', w: 'way', r: 'relation' } as any)[p.id[0]]}/${p.id.slice(1)}`,
        },
      });
    }
    ctx.setEntities(out);
  },
});
