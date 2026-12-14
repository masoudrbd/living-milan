import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { AREA_C_URL, areaC } from './_areac.ts';

/**
 * The Area C entry gates, from the Comune di Milano's open data (CC BY), with whether the charge is in force now by the
 * published timetable. The gates' places are a register; the in-force flag is the plan, so it is marked scheduled.
 */
const GATES = 'https://dati.comune.milano.it/dataset/4cad1605-8225-4ecd-9b82-868b3af453e5/resource/fa8fcc31-1722-4a50-a0ae-ce7b9c0d0361/download/ingressi_areac_varchi.geojson';
const title = (s: string) => s.toLowerCase().replace(/(^|[\s'.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
let gates: { id: string; name: string; lat: number; lon: number }[] | undefined, at = 0;

export default defineAdapter({
  id: 'area-c',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    if (!gates || Date.now() - at > 24 * 3600e3) {
      const g = await ctx.json<any>(GATES);
      gates = (g.features ?? []).filter((f: any) => f.geometry?.type === 'Point').map((f: any) => ({ id: String(f.properties.id_amat), name: title(String(f.properties.label ?? '').trim()), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
      at = Date.now();
    }
    const now = Date.now(), s = areaC(now), status = s.active ? 'Area C in force until 19:30' : `Area C not in force (${s.reason})`;
    const out: Entity[] = gates!.filter((x) => inBounds(x.lat, x.lon)).map((x) => ({
      id: 'area-c:' + x.id, kind: 'sign', source: 'area-c', basis: 'scheduled', label: `Area C gate, ${x.name}`, lat: x.lat, lon: x.lon, t: now,
      props: { status, active: s.active, hours: 'Mon–Fri 7:30–19:30, not on public holidays', url: AREA_C_URL },
    }));
    if (!out.length) throw new Error('no Area C gates in the register');
    ctx.setEntities(out);
    ctx.env('areaC', { active: s.active, reason: s.reason, gates: out.length }, now, 'scheduled');
  },
});
