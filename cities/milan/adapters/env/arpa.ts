import { defineAdapter, localDate, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';
import { AIR, ARPA_URL, DS, METEO, PM10_DAILY_LIMIT, RIVER, bySensor, hourlyChange, lastHourSum, quoteList, riverTrend, solarStamp, soql, type Row } from './_arpa.ts';

/**
 * ARPA Lombardia's own sensors in Milan: weather stations, river gauges on the Seveso and the Lambro, and the air
 * quality network. Readings arrive on the open data portal one to three hours after they are taken.
 * Socrata serves these without a key; an app token (free, optional) only raises the rate limit.
 */
const opts = (ctx: AdapterContext) => { const k = ctx.secret('SOCRATA_APP_TOKEN'); return { timeoutMs: 45e3, headers: k ? { 'X-App-Token': k } : undefined }; };
const B = CITY.bounds, box = `lat > ${B.south} AND lat < ${B.north} AND lng > ${B.west} AND lng < ${B.east}`;

interface Sensor { id: string; type: string; unit: string; station: string; stationId: string; lat: number; lon: number }
/** The register of live sensors in bounds, cached for a week. */
async function register(ctx: AdapterContext, ds: string, typeField: string, unitField: string): Promise<Sensor[]> {
  const hit = ctx.cacheGet<Sensor[]>('register'); if (hit?.length) return hit;
  const rows = await ctx.json<any[]>(soql(ds, { where: `storico = 'N' AND ${box}`, limit: 2000 }), opts(ctx));
  const out = rows.map((r): Sensor => ({ id: r.idsensore, type: r[typeField], unit: r[unitField], station: r.nomestazione, stationId: r.idstazione, lat: +r.lat, lon: +r.lng })).filter((s) => inBounds(s.lat, s.lon));
  if (!out.length) throw new Error('no ARPA sensors in bounds');
  ctx.cacheSet('register', out, 7 * 864e5);
  return out;
}
async function values(ctx: AdapterContext, ds: string, ids: string[], hours: number) {
  const rows = await ctx.json<Row[]>(soql(ds, { where: `idsensore in(${quoteList(ids)}) AND data >= '${solarStamp(Date.now() - hours * 3600e3)}'`, order: 'data DESC', limit: 20000 }), opts(ctx));
  return bySensor(rows);
}
const fresh = (t: number, h: number) => Date.now() - t < h * 3600e3;
const stationKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const meteo = defineAdapter({
  id: 'arpa-meteo',
  intervalMs: 10 * 60e3,
  staleAfterMs: 4 * 3600e3,
  optional: ['SOCRATA_APP_TOKEN'],
  async poll(ctx) {
    const sensors = (await register(ctx, DS.meteoStations, 'tipologia', 'unit_dimisura')).filter((s) => s.type === 'Precipitazione' || METEO[s.type]);
    const v = await values(ctx, DS.meteo, sensors.map((s) => s.id), 6), st = new Map<string, { s: Sensor; t: number; rows: [string, number | undefined, string][] }>();
    for (const s of sensors) {
      const l = v.get(s.id); if (!l?.length || !fresh(l[0].t, 6)) continue;
      const e = st.get(s.stationId) ?? { s, t: 0, rows: [] }; e.t = Math.max(e.t, l[0].t);
      if (s.type === 'Precipitazione') e.rows.push(['Rain, last hour', lastHourSum(l), 'mm']);
      else e.rows.push([METEO[s.type][0], l[0].v, METEO[s.type][1]]);
      st.set(s.stationId, e);
    }
    const order = ['Temperature', 'Humidity', 'Wind', 'Wind from', 'Rain, last hour', 'Sunlight', 'Snow depth', 'Pressure'], out: Entity[] = [];
    for (const [id, e] of st) {
      e.rows.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
      out.push({ id: 'arpa-meteo:' + id, kind: 'sensor', source: 'arpa-meteo', basis: 'observed', label: `ARPA weather station, ${e.s.station}`, lat: e.s.lat, lon: e.s.lon, t: e.t, props: { readings: readings(e.rows), status: 'ARPA Lombardia', url: ARPA_URL } });
    }
    if (!out.length) throw new Error('no recent ARPA weather readings');
    ctx.setEntities(out);
  },
});

const rivers = defineAdapter({
  id: 'arpa-rivers',
  intervalMs: 10 * 60e3,
  staleAfterMs: 4 * 3600e3,
  optional: ['SOCRATA_APP_TOKEN'],
  async poll(ctx) {
    const sensors = (await register(ctx, DS.meteoStations, 'tipologia', 'unit_dimisura')).filter((s) => s.type === 'Livello Idrometrico' || s.type === 'Portata fiume');
    const v = await values(ctx, DS.meteo, sensors.map((s) => s.id), 6), out: Entity[] = [], gauges: object[] = [];
    for (const s of sensors.filter((x) => x.type === 'Livello Idrometrico')) {
      const l = v.get(s.id); if (!l?.length || !fresh(l[0].t, 6)) continue;
      const flowS = sensors.find((x) => x.type === 'Portata fiume' && x.stationId === s.stationId), flow = flowS ? v.get(flowS.id)?.[0] : undefined;
      const rate = hourlyChange(l), trend = riverTrend(rate), river = RIVER[s.station], name = river ? `${river} at ${s.station}` : `River gauge, ${s.station}`;
      out.push({
        id: 'arpa-rivers:' + s.stationId, kind: 'gauge', source: 'arpa-rivers', basis: 'observed', label: name, lat: s.lat, lon: s.lon, t: l[0].t,
        props: { readings: readings([['Water level', l[0].v / 100, 'm above gauge zero'], ['Change', rate === undefined ? undefined : rate / 100, 'm an hour'], ['Flow', flow && fresh(flow.t, 6) ? flow.v : undefined, 'm³/s']]), status: trend, river, url: ARPA_URL },
      });
      gauges.push(JSON.parse(JSON.stringify({ id: s.stationId, name, river, lat: s.lat, lon: s.lon, levelM: Math.round(l[0].v) / 100, trend, t: l[0].t })));
    }
    if (!out.length) throw new Error('no recent ARPA river levels');
    ctx.setEntities(out);
    ctx.env('rivers', { gauges }, Math.max(...out.map((e) => e.t)));
  },
});

const air = defineAdapter({
  id: 'arpa-air',
  intervalMs: 30 * 60e3,
  staleAfterMs: 6 * 3600e3,
  optional: ['SOCRATA_APP_TOKEN'],
  async poll(ctx) {
    const sensors = (await register(ctx, DS.airStations, 'nometiposensore', 'unitamisura')).filter((s) => AIR[s.type]);
    const v = await values(ctx, DS.air, sensors.map((s) => s.id), 72), st = new Map<string, { s: Sensor; t: number; rows: [string, number, string][] }>();
    const pm10: { station: string; v: number; t: number; lat: number; lon: number }[] = [];
    for (const s of sensors) {
      const l = v.get(s.id), daily = /PM/.test(s.type); if (!l?.length || !fresh(l[0].t, daily ? 72 : 6)) continue;
      const e = st.get(s.station) ?? { s, t: 0, rows: [] }; e.t = Math.max(e.t, l[0].t); e.rows.push([AIR[s.type], l[0].v, s.unit]); st.set(s.station, e);
      if (s.type === 'PM10 (SM2005)') pm10.push({ station: s.station, v: l[0].v, t: l[0].t, lat: s.lat, lon: s.lon });
    }
    const order = Object.values(AIR), out: Entity[] = [];
    for (const [name, e] of st) {
      e.rows.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
      out.push({ id: 'arpa-air:' + stationKey(name), kind: 'sensor', source: 'arpa-air', basis: 'observed', label: `ARPA air monitor, ${name}`, lat: e.s.lat, lon: e.s.lon, t: e.t, props: { readings: readings(e.rows), status: 'ARPA Lombardia', url: ARPA_URL } });
    }
    if (!out.length) throw new Error('no recent ARPA air readings');
    ctx.setEntities(out);
    // the newest day's PM10 means, against the EU daily limit
    const day = Math.max(0, ...pm10.map((p) => p.t)), today = pm10.filter((p) => p.t === day), over = today.filter((p) => p.v > PM10_DAILY_LIMIT), ev: CityEvent[] = [];
    if (today.length) {
      const date = localDate(day + 12 * 3600e3), max = Math.max(...today.map((p) => p.v));
      ctx.env('airQuality', { pm10DailyMax: max, pm10Date: date, stationsOverLimit: over.length, stations: today.length, limit: PM10_DAILY_LIMIT, source: 'ARPA Lombardia' }, day);
      if (over.length) ev.push({
        id: 'arpa-air:pm10-' + date, kind: 'air-quality', source: 'arpa-air', basis: 'observed', severity: 1, t: day, start: day, end: day + 864e5, expires: day + 3 * 864e5, url: ARPA_URL,
        title: `PM10 above the EU daily limit at ${over.length} of ${today.length} stations in the Milan area`,
        detail: `Daily means for ${date}: ${today.map((p) => `${p.station} ${p.v} µg/m³`).join(', ')}. The limit is ${PM10_DAILY_LIMIT} µg/m³.`,
        props: { pm10Max: max },
      });
    }
    ctx.setEvents(ev);
  },
});

export default defineAdapter([meteo, rivers, air]);
