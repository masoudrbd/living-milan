import { defineAdapter, distM } from '../../../../server/src/core/adapter.ts';
import { CENTER, type CityEvent } from '../../../../shared/model.ts';

/**
 * Earthquakes in northern Italy from INGV, Italy's national seismic network (FDSN web service, CC BY 4.0). INGV locates
 * small Italian quakes that the engine's worldwide USGS feed does not list. Within 300 km of Milan, last seven days, M2+.
 */
const R_DEG = 2.7, MIN_MAG = 2;
/** One line of INGV's FDSN text format. Times are UTC. */
export function parseLine(l: string) {
  const f = l.split('|'); if (f.length < 14 || l.startsWith('#')) return undefined;
  const t = Date.parse(f[1].replace(/(\.\d{3})\d*$/, '$1') + 'Z'), lat = +f[2], lon = +f[3], depth = +f[4], mag = +f[10];
  if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(mag)) return undefined;
  return { id: f[0], t, lat, lon, depth, magType: f[9], mag, place: f[12], type: f[13] };
}

export default defineAdapter({
  id: 'ingv-earthquakes',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const start = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19);
    const txt = await ctx.text(`https://webservices.ingv.it/fdsnws/event/1/query?lat=${CENTER.lat}&lon=${CENTER.lon}&maxradius=${R_DEG}&minmag=${MIN_MAG}&starttime=${start}&format=text&orderby=time&limit=200`);
    const out: CityEvent[] = [];
    for (const l of txt.split('\n')) {
      const q = parseLine(l); if (!q) continue;
      const km = Math.round(distM(CENTER.lat, CENTER.lon, q.lat, q.lon) / 1000);
      out.push({
        id: 'ingv-earthquakes:' + q.id, kind: 'earthquake', source: 'ingv-earthquakes', basis: 'observed', t: q.t, start: q.t, lat: q.lat, lon: q.lon,
        title: `Magnitude ${q.mag.toFixed(1)} ${q.type === 'earthquake' ? 'earthquake' : q.type}, ${q.place}`, detail: `${km} km from Milan, ${Math.round(q.depth)} km deep (${q.magType})`,
        severity: q.mag >= 4.5 ? 2 : q.mag >= 3.5 ? 1 : 0, url: `https://terremoti.ingv.it/event/${q.id}`, expires: q.t + 7 * 864e5, props: { mag: q.mag, depthKm: q.depth, distanceKm: km },
      });
    }
    ctx.setEvents(out);
  },
});
