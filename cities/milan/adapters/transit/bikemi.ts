import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

const BASE = 'https://gbfs.urbansharing.com/bikemi.com';
type Info = [id: string, name: string, lat: number, lon: number, capacity: number];
let info: Info[] | undefined, infoAt = 0;

/** "19 - Italia - Santa Sofia" → "Italia - Santa Sofia": the number is BikeMi's station code, kept in the id. */
export const bikemiName = (s: string) => s.replace(/^\s*\d+\s*-\s*/, '').trim() || s;

/** BikeMi docks (GBFS 2.3, published by Urban Sharing for IGPDecaux). The feed's ttl is 15 s; a minute is plenty. */
export default defineAdapter({
  id: 'bikemi',
  intervalMs: 60e3,
  async poll(ctx) {
    if (!info || Date.now() - infoAt > 6 * 3600e3) {
      const d = await ctx.json<any>(`${BASE}/station_information.json`);
      info = d.data.stations.filter((s: any) => !s.is_virtual_station).map((s: any): Info => [s.station_id, bikemiName(s.name), s.lat, s.lon, s.capacity]); infoAt = Date.now();
    }
    const s = await ctx.json<any>(`${BASE}/station_status.json`), by = new Map<string, any>(s.data.stations.map((x: any) => [x.station_id, x])), feed = ts(s.last_updated)!;
    const out: Entity[] = [];
    for (const [id, name, lat, lon, capacity] of info!) {
      const x = by.get(id); if (!x || !x.is_installed || !lat || !inBounds(lat, lon)) continue;
      const types: { vehicle_type_id: string; count: number }[] = x.vehicle_types_available ?? [];
      const ebikes = types.filter((v) => /ebike/.test(v.vehicle_type_id)).reduce((a, v) => a + (v.count || 0), 0);
      const t = x.last_reported > 1e9 ? ts(x.last_reported)! : feed, out0 = !x.is_renting && !x.is_returning;
      out.push({
        id: 'bikemi:' + id, kind: 'bikeshare', source: 'bikemi', label: name, lat, lon, t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes: x.num_bikes_available, ebikes, docks: x.num_docks_available, capacity, status: out0 ? 'Out of service' : !x.is_renting ? 'Returns only' : !x.is_returning ? 'Rentals only' : undefined, url: 'https://bikemi.com/' },
      });
    }
    if (!out.length) throw new Error('no BikeMi stations in feed');
    ctx.setEntities(out);
  },
});
