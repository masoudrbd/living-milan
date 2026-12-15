import type { Entity, EntityKind } from './model.ts';

/**
 * A short window of a published timetable, small enough for the browser: what the snapshot mode of a static copy uses to
 * keep scheduled vehicles (metro, trams, buses, trains) moving between snapshots. Positions follow the server's rule for
 * scheduled vehicles: at a stop between its arrival and departure, otherwise on a straight line between two stops, or
 * along the route's line when a Placer is given (shared/routelines.ts).
 */
export interface SchedRoute { src: string; kind: EntityKind; label: string; /** add " to <headsign>" to the label */ to: boolean; route: string; name: string; color?: string; agency: string; url: string; /** replaces the usual note under a vehicle, e.g. when the timetable is out of date */ note?: string }
/** [route index, trip id, service day (epoch ms), headsign, stop indexes, arrivals, departures]; times in seconds after Schedule.t0 */
export type SchedTrip = [number, string, number, string, number[], number[], number[]];
/** Optional placement between stops a (index ai) and b (index bi) at fraction f, e.g. along the road; null keeps the straight line. */
export type Placer = (r: SchedRoute, ai: number, a: [number, number], bi: number, b: [number, number], f: number) => { lat: number; lon: number; heading: number } | null;
export interface Schedule { v: 1; /** epoch ms the times count from */ t0: number; /** window covered, epoch ms */ from: number; to: number; stops: [number, number, string][]; routes: SchedRoute[]; trips: SchedTrip[] }

const K = Math.PI / 180;
const distM = (aLat: number, aLon: number, bLat: number, bLon: number) => Math.hypot((bLon - aLon) * K * Math.cos(((aLat + bLat) / 2) * K), (bLat - aLat) * K) * 6371008.8;
const bearing = (aLat: number, aLon: number, bLat: number, bLon: number) => {
  const y = Math.sin((bLon - aLon) * K) * Math.cos(bLat * K), x = Math.cos(aLat * K) * Math.sin(bLat * K) - Math.sin(aLat * K) * Math.cos(bLat * K) * Math.cos((bLon - aLon) * K);
  return (Math.atan2(y, x) / K + 360) % 360;
};

/** Every vehicle of the schedule that runs at `now`, as the entities the server would send. */
export function scheduledAt(s: Schedule, now: number, place?: Placer): Entity[] {
  const t = (now - s.t0) / 1000, out: Entity[] = [], seen = new Set<string>();
  for (const [ri, id, day, head, st, arr, dep] of s.trips) {
    const n = st.length; if (!n || t < arr[0] || t > arr[n - 1]) continue;
    let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid] <= t) lo = mid; else hi = mid - 1; }
    const a = s.stops[st[lo]], r = s.routes[ri]; let lat: number, lon: number, heading: number | undefined, speed: number, stop: string, status: string;
    if (t <= dep[lo] || lo === n - 1) {
      const nx = s.stops[st[Math.min(lo + 1, n - 1)]];
      lat = a[0]; lon = a[1]; heading = nx !== a ? bearing(a[0], a[1], nx[0], nx[1]) : undefined; speed = 0; stop = a[2]; status = 'STOPPED_AT';
    } else {
      const b = s.stops[st[lo + 1]], span = Math.max(1, arr[lo + 1] - dep[lo]), f = Math.min(1, Math.max(0, (t - dep[lo]) / span));
      const on = place?.(r, st[lo], [a[0], a[1]], st[lo + 1], [b[0], b[1]], f);
      if (on) { lat = on.lat; lon = on.lon; heading = on.heading; } else { lat = a[0] + (b[0] - a[0]) * f; lon = a[1] + (b[1] - a[1]) * f; heading = bearing(a[0], a[1], b[0], b[1]); } speed = distM(a[0], a[1], b[0], b[1]) / span; stop = b[2]; status = 'IN_TRANSIT_TO';
    }
    const key = `${r.src}:${r.route}:${lat.toFixed(5)},${lon.toFixed(5)}:${Math.round(heading ?? 0)}`; if (seen.has(key)) continue; seen.add(key);
    out.push({
      id: `${r.src}:${id}:${day}`, kind: r.kind, source: r.src, basis: 'scheduled', label: r.to && head ? `${r.label} to ${head}` : r.label,
      lat, lon, heading, speed, t: now, expires: now + 90e3,
      props: { route: r.route, routeName: r.name, color: r.color, to: head || undefined, status, stop, agency: r.agency, note: r.note ?? 'Position from the timetable, not a live report', url: r.url },
    } as Entity);
  }
  return out;
}
