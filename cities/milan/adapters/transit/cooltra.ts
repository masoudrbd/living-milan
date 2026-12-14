import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Cooltra's shared e-mopeds and e-scooters in Milan (GBFS 3.0, CC BY 4.0). GBFS 3.0 vehicle ids rotate after each trip, so
 * no one's journey can be followed. Cooltra parks its fleet at night and in bad weather, so an empty list is a real answer.
 */
const BASE = 'https://maas.zeus.cooltra.com/gbfs/milan/3.0/en';
let types: Record<string, { name?: string; form?: string; range?: number }> | undefined, typesAt = 0;

export default defineAdapter({
  id: 'cooltra',
  intervalMs: 2 * 60e3,
  async poll(ctx) {
    if (!types || Date.now() - typesAt > 24 * 3600e3) {
      const t = await ctx.json<any>(`${BASE}/vehicle_types.json`);
      types = Object.fromEntries((t.data?.vehicle_types ?? []).map((v: any) => [v.vehicle_type_id, { name: v.name?.[0]?.text ?? v.name, form: v.form_factor, range: v.max_range_meters }])); typesAt = Date.now();
    }
    const d = await ctx.json<any>(`${BASE}/vehicle_status.json`), feed = ts(d.last_updated) ?? Date.now(), out: Entity[] = [];
    if (!Array.isArray(d.data?.vehicles)) throw new Error('Cooltra feed has no vehicle list');
    for (const v of d.data.vehicles) {
      if (v.is_disabled || v.is_reserved || !inBounds(v.lat, v.lon)) continue;
      const ty = types![v.vehicle_type_id] ?? {}, kmLeft = typeof v.current_range_meters === 'number' ? v.current_range_meters / 1000 : undefined;
      out.push({
        id: 'cooltra:' + v.vehicle_id, kind: 'bikeshare', source: 'cooltra', basis: 'observed', label: `Cooltra ${ty.form === 'scooter_seated' || ty.form === 'moped' ? 'e-moped' : ty.form === 'scooter' || ty.form === 'scooter_standing' ? 'e-scooter' : 'vehicle'}`,
        lat: v.lat, lon: v.lon, t: ts(v.last_reported) ?? feed, expires: Date.now() + 10 * 60e3,
        props: { type: ty.name, rangeKm: kmLeft === undefined ? undefined : Math.round(kmLeft), status: 'Free to rent', url: 'https://www.cooltra.com/' },
      });
    }
    ctx.setEntities(out.slice(0, 600));
  },
});
