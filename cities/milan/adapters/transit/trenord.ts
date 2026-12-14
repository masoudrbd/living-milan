import { strikeNote } from '../civic/strikes.ts';
import { defineAdapter, localDate, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { buildNet, calendarRange, place, sharedNet, stopName } from './_atm.ts';

/**
 * Trenord's suburban (S), regional, RegioExpress and Malpensa Express trains where the published timetable puts them.
 * There is no public real-time feed for them, so positions are scheduled, drawn straight between stations.
 *
 * Trenord's GTFS is published on Regione Lombardia's portal and mirrored by the Mobility Database. Each day the feed tries
 * them in turn and uses the first whose calendar covers today. When none does (the timetable changes every December and
 * the new file can be late), it says so plainly and draws nothing rather than yesterday's or an invented service.
 */
export const TRENORD_GTFS = ['https://www.dati.lombardia.it/download/3z4k-mxz9/application%2Fzip', 'https://files.mobilitydatabase.org/mdb-855/latest.zip'];
export const TRENORD_URL = 'https://www.trenord.it/';
const RAIL = [2];

/** Pick the first zip whose calendar covers `date`; otherwise throw naming the newest end date seen. */
export async function pickZip(urls: string[], get: (u: string) => Promise<Buffer>, date: string): Promise<Buffer> {
  const d = date.replace(/-/g, ''); let newest = '', errors: string[] = [];
  for (const u of urls) {
    try {
      const z = await get(u), r = calendarRange(z);
      if (r.first && r.last && r.first <= d && r.last >= d) return z;
      if ((r.last ?? '') > newest) newest = r.last ?? '';
    } catch (e: any) { errors.push(`${new URL(u).host}: ${e.message}`); }
  }
  const nice = newest ? `${newest.slice(0, 4)}-${newest.slice(4, 6)}-${newest.slice(6)}` : '';
  throw new Error(newest ? `Trenord timetable expired on ${nice}; waiting for the new one to be published` : 'no Trenord timetable could be read: ' + errors.join('; '));
}
/** Today's timetable from the first source that has one. */
const zips = (ctx: AdapterContext) => () => pickZip(TRENORD_GTFS, (u) => ctx.buffer(u, { timeoutMs: 90e3, maxBytes: 40e6 }), localDate());

export default defineAdapter({
  id: 'trenord-trains',
  intervalMs: 20e3,
  staleAfterMs: 15 * 60e3,
  async poll(ctx) {
    const net = await sharedNet('Trenord', zips(ctx), RAIL, ctx.log, buildNet), now = Date.now(), out: Entity[] = [], seen = new Set<string>();
    for (const trip of net.trips) {
      const p = place(net, trip, now); if (!p || !inBounds(p.lat, p.lon, 0.03)) continue;
      const r = net.routes[trip.route], short = r.short || trip.route, key = `${trip.route}:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; if (seen.has(key)) continue; seen.add(key);
      out.push({
        id: `trenord-trains:${trip.id}:${trip.day}`, kind: 'commuter', source: 'trenord-trains', basis: 'scheduled', label: `${short}${trip.head ? ' to ' + stopName(trip.head) : ''}`,
        lat: p.lat, lon: p.lon, heading: p.heading, speed: p.speed, t: now, expires: now + 120e3,
        props: { route: trip.route, routeName: `${short} ${r.long}`.trim(), color: r.color, to: trip.head ? stopName(trip.head) : undefined, status: p.status, stop: stopName((p.stop ?? p.next).name), agency: 'Trenord', note: 'Position from the timetable, not a live report', url: TRENORD_URL },
      });
    }
    const note = strikeNote(ctx, 'rail', now);
    ctx.setEntities(note ? out.map((e) => ({ ...e, label: e.label + ' \u00b7 ' + (note.startsWith('Strike under way') ? 'Strike now' : 'Strike today') })) : out);
  },
});
