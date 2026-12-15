import { localDate } from '../../server/src/core/adapter.ts';
import type { Schedule, SchedRoute, SchedTrip } from '../../shared/schedule.ts';
import { inBounds } from '../../shared/model.ts';
import { sharedNet, stopName, ATM_URL, type AtmNet } from './adapters/transit/_atm.ts';
import { describe } from './adapters/transit/atm.ts';
import { TRENORD_URL } from './adapters/transit/trenord.ts';

/**
 * The timetable window for a static copy's snapshot mode (see server/src/snapshot.ts): ATM's metro, trams and buses and
 * Trenord's trains that run between `from` and `to`. It reads the networks the feeds already built in this process
 * (sharedNet keeps one a day), so it downloads nothing itself; a network that was not built is left out.
 */
export async function SCHEDULE(from: number, to: number): Promise<Schedule> {
  const s: Schedule = { v: 1, t0: Math.floor(from / 1000) * 1000, from, to, stops: [], routes: [], trips: [] };
  const stopIx = new Map<string, number>(), routeIx = new Map<string, number>();
  const none = () => Promise.reject(new Error('not built in this run'));
  const add = (net: AtmNet, routeOf: (rid: string) => SchedRoute | undefined, pad: number) => {
    for (const trip of net.trips) {
      const n = trip.stops.length; if (n < 2) continue;
      const a0 = (from - trip.day) / 1000, a1 = (to - trip.day) / 1000;
      if (trip.arr[n - 1] < a0 || trip.arr[0] > a1) continue;
      let lo = 0; while (lo < n - 1 && trip.arr[lo + 1] <= a0) lo++;
      let hi = n - 1; while (hi > lo + 1 && trip.arr[hi - 1] >= a1) hi--;
      const pick = [] as number[]; for (let i = lo; i <= hi; i++) pick.push(i);
      if (!pick.some((i) => { const p = net.stops[trip.stops[i]]; return inBounds(p.lat, p.lon, pad); })) continue;
      const r = routeOf(trip.route); if (!r) continue;
      const rk = r.src + '|' + r.route + '|' + r.label; let ri = routeIx.get(rk); if (ri === undefined) { ri = s.routes.length; s.routes.push(r); routeIx.set(rk, ri); }
      const off = (trip.day - s.t0) / 1000, st: number[] = [], arr: number[] = [], dep: number[] = [];
      for (const i of pick) {
        const p = net.stops[trip.stops[i]], k = p.lat.toFixed(5) + ',' + p.lon.toFixed(5) + ',' + p.name; let x = stopIx.get(k);
        if (x === undefined) { x = s.stops.length; s.stops.push([+p.lat.toFixed(5), +p.lon.toFixed(5), stopName(p.name)]); stopIx.set(k, x); }
        st.push(x); arr.push(Math.round(trip.arr[i] + off)); dep.push(Math.round(trip.dep[i] + off));
      }
      s.trips.push([ri, trip.id, trip.day, trip.head ? stopName(trip.head) : '', st, arr, dep] as SchedTrip);
    }
  };
  const date = localDate();
  try {
    const atm = await sharedNet('ATM', none, [0, 1, 3], () => {});
    if (atm.date === date || atm.trips.length) add(atm, (rid) => {
      const r = atm.routes[rid]; if (!r) return undefined; const d = describe(r.type, rid, r.short || rid, r.color);
      const src = r.type === 1 ? 'atm-metro' : r.type === 0 ? 'atm-trams' : 'atm-buses';
      return { src, kind: d.kind, label: d.label, to: false, route: d.route, name: d.label, color: d.color, agency: 'ATM', url: ATM_URL };
    }, 0.02);
  } catch { /* the ATM feeds did not build a network in this run */ }
  try {
    const tn = await sharedNet('Trenord', none, [2], () => {});
    add(tn, (rid) => { const r = tn.routes[rid]; if (!r) return undefined; const short = r.short || rid; return { src: 'trenord-trains', kind: 'commuter', label: short, to: true, route: rid, name: `${short} ${r.long}`.trim(), color: r.color, agency: 'Trenord', url: TRENORD_URL, ...(tn.expired ? { note: `Position from an out-of-date timetable (expired ${tn.expired}) mapped onto today's weekday, not a live report` } : {}) }; }, 0.03);
  } catch { /* no Trenord network in this run */ }
  return s;
}
