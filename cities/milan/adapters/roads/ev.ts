import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Public EV charging sites on the Comune di Milano's register (AMAT, CC BY): where they are, who runs them, how many
 * charge points and of what kind. A register, not live availability: no operator here publishes open live status.
 */
const URL = 'https://dati.comune.milano.it/dataset/0c7a321d-6055-4eed-bfb0-9bd2a8dabf88/resource/34ec2509-ee4e-491a-a1e4-839c1b68402f/download/ricarica_colonnine.geojson';
const title = (s: string) => s.toLowerCase().replace(/(^|[\s'.\-(/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export default defineAdapter({
  id: 'ev-chargers',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const g = await ctx.json<any>(URL), out: Entity[] = [], now = Date.now();
    for (const f of g.features ?? []) {
      const p = f.properties ?? {}, c = f.geometry?.type === 'Point' ? f.geometry.coordinates : undefined; if (!c || !inBounds(c[1], c[0])) continue;
      if (/dismess|rimoss|non attiv/i.test(String(p.note ?? ''))) continue;
      out.push({
        id: 'ev-chargers:' + p.id_amat, kind: 'ev', source: 'ev-chargers', basis: 'observed', label: `EV charging, ${title(String(p.localita || p.nome_via || 'Milan'))}`, lat: c[1], lon: c[0], t: now,
        props: { operator: p.titolare || undefined, points: +p.numero_pdr || undefined, posts: +p.numero_col || undefined, power: p.infra || undefined, status: 'On the Comune register (live availability not published)' },
      });
    }
    if (!out.length) throw new Error('no charging sites in the register');
    ctx.setEntities(out);
  },
});
