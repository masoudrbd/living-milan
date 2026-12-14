import { defineAdapter, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { atmNet, place, stopName, ATM_GTFS, ATM_URL, METRO_COLOR, METRO_NAME, TRAM_COLOR, type AtmNet } from './_atm.ts';

/**
 * Milan's metro and trams where ATM's published timetable puts them. ATM has no public real-time vehicle feed, so
 * these are scheduled positions, not observed ones: a train held in a tunnel or a tram stuck in traffic is not seen.
 * Each mode reads the same daily GTFS from the Comune di Milano's open data portal.
 */
/** trams (0) and metro (1): one timetable, built once a day, shared by the three feeds */
const MODES = [0, 1];
const zip = (ctx: AdapterContext) => () => ctx.buffer(ATM_GTFS, { timeoutMs: 120e3, maxBytes: 80e6 });

function vehicles(net: AtmNet, type: number, source: string, now: number): Entity[] {
  const out: Entity[] = [], seen = new Set<string>();
  for (const trip of net.trips) {
    const r = net.routes[trip.route]; if (r.type !== type) continue;
    const p = place(net, trip, now); if (!p || !inBounds(p.lat, p.lon, 0.02)) continue;
    // the GTFS can list one run under two overlapping service ids: draw it once
    const key = `${trip.route}:${p.lat.toFixed(5)},${p.lon.toFixed(5)}:${Math.round(p.heading ?? 0)}`; if (seen.has(key)) continue; seen.add(key);
    const metro = r.type === 1, short = r.short || trip.route;
    out.push({
      id: `${source}:${trip.id}:${trip.day}`, kind: metro ? 'subway' : 'lightrail', source, basis: 'scheduled',
      label: metro ? (METRO_NAME[trip.route] ?? 'M' + short) : `Tram ${short}`,
      lat: p.lat, lon: p.lon, heading: p.heading, speed: p.speed, t: now, expires: now + 90e3,
      props: {
        route: trip.route, routeName: metro ? METRO_NAME[trip.route] : `Tram ${short}`, color: metro ? METRO_COLOR[trip.route] ?? r.color : r.color ?? TRAM_COLOR,
        to: trip.head ? stopName(trip.head) : undefined, dir: trip.dir === '' ? undefined : +trip.dir, status: p.status,
        stop: stopName((p.stop ?? p.next).name), agency: 'ATM', note: 'Position from the timetable, not a live report', url: ATM_URL,
      },
    });
  }
  return out;
}

export default defineAdapter([
  {
    id: 'atm-metro',
    intervalMs: 15e3,
    staleAfterMs: 15 * 60e3,
    async poll(ctx) {
      const net = await atmNet(zip(ctx), MODES, ctx.log);
      ctx.setEntities(vehicles(net, 1, 'atm-metro', Date.now()));
    },
  },
  {
    id: 'atm-trams',
    intervalMs: 15e3,
    staleAfterMs: 15 * 60e3,
    async poll(ctx) {
      const net = await atmNet(zip(ctx), MODES, ctx.log);
      ctx.setEntities(vehicles(net, 0, 'atm-trams', Date.now()));
    },
  },
  {
    id: 'atm-stations',
    intervalMs: 6 * 3600e3,
    async poll(ctx) {
      const net = await atmNet(zip(ctx), MODES, ctx.log), by = new Map<string, { name: string; lat: number[]; lon: number[]; lines: Set<string>; ids: string[] }>();
      const used = new Map<number, Set<string>>();
      for (const t of net.trips) if (net.routes[t.route].type === 1) for (const s of t.stops) (used.get(s) ?? used.set(s, new Set()).get(s)!).add(t.route);
      for (const [i, lines] of used) {
        const s = net.stops[i], name = stopName(s.name), e = by.get(name) ?? { name, lat: [], lon: [], lines: new Set<string>(), ids: [] };
        e.lat.push(s.lat); e.lon.push(s.lon); e.ids.push(s.id); for (const l of lines) e.lines.add(l); by.set(name, e);
      }
      const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, out: Entity[] = [];
      for (const e of by.values()) {
        const lat = mean(e.lat), lon = mean(e.lon); if (!inBounds(lat, lon)) continue;
        const lines = [...e.lines].sort();
        out.push({
          id: 'atm-stations:' + e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), kind: 'station', source: 'atm-stations', label: e.name, lat, lon, t: net.at, basis: 'observed',
          props: { lines, names: lines.map((l) => METRO_NAME[l] ?? l), colors: lines.map((l) => METRO_COLOR[l]).filter(Boolean), color: METRO_COLOR[lines[0]], modes: ['subway'], stopIds: e.ids.slice(0, 12), url: ATM_URL },
        });
      }
      if (!out.length) throw new Error('no metro stations in bounds');
      ctx.setEntities(out);
    },
  },
]);
