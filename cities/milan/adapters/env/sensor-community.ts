import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { CENTER, inBounds, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

/**
 * Sensor.Community's volunteer air sensors (Open Database License). Milan has a few dozen. The provider already rounds
 * each location; indoor sensors are left out. The 5-minute averages API covers the last few minutes only.
 */
const NAME: Record<string, [string, string, number]> = { P1: ['PM10', 'µg/m³', 1], P2: ['PM2.5', 'µg/m³', 1], temperature: ['Temperature', '°C', 1], humidity: ['Humidity', '%', 1], pressure_at_sealevel: ['Pressure', 'hPa', 0.01], noise_LAeq: ['Noise', 'dB(A)', 1] };

export default defineAdapter({
  id: 'sensor-community',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any[]>(`https://data.sensor.community/airrohr/v1/filter/area=${CENTER.lat},${CENTER.lon},40`, { timeoutMs: 30000 });
    const by = new Map<string, { lat: number; lon: number; t: number; rows: Map<string, [string, number, string]> }>();
    for (const s of d.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))) {
      const lat = +s.location.latitude, lon = +s.location.longitude, t = Date.parse(s.timestamp.replace(' ', 'T') + 'Z'); if (+s.location.indoor || !inBounds(lat, lon)) continue;
      const e = by.get(s.location.id) ?? { lat, lon, t, rows: new Map() }; e.t = Math.max(e.t, t);
      for (const v of s.sensordatavalues) { const n = NAME[v.value_type]; if (n && Number.isFinite(+v.value)) e.rows.set(n[0], [n[0], +v.value * n[2], n[1]]); }
      by.set(s.location.id, e);
    }
    ctx.setEntities([...by].filter(([, e]) => e.rows.size).slice(0, 300).map(([id, e]): Entity => ({ id: 'sensor-community:' + id, kind: 'sensor', source: 'sensor-community', basis: 'observed', label: 'Community air sensor', lat: e.lat, lon: e.lon, t: e.t, props: { readings: readings([...e.rows.values()]), status: 'Sensor.Community (location rounded by provider)', url: 'https://sensor.community/' } })));
  },
});
