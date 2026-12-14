import { defineAdapter, localDate } from '../../../../server/src/core/adapter.ts';
import { CENTER } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { condition } from '../../../../server/src/adapters/env/weather.ts';

/**
 * Open-Meteo (CC BY 4.0, no key) for what the engine's current-weather feed does not give: the 48-hour forecast and the
 * last ten days, and the CAMS European air-quality model with pollen and UV. Model values, so marked estimated.
 * Measured air quality is arpa-air; this fills the hours between ARPA's and adds what ARPA does not measure.
 */
const Q = `latitude=${CENTER.lat}&longitude=${CENTER.lon}&wind_speed_unit=ms&timeformat=unixtime&timezone=${encodeURIComponent(CITY.tz)}`;
const r = (v: unknown, n = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : undefined);
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;

/** European Air Quality Index bands (EEA). */
export function eaqiBand(v: number): string {
  return v <= 20 ? 'Good' : v <= 40 ? 'Fair' : v <= 60 ? 'Moderate' : v <= 80 ? 'Poor' : v <= 100 ? 'Very poor' : 'Extremely poor';
}
/** Pollen grains/m³ to a rough plain-words level (not an official scale). */
export function pollenLevel(g: number): 'none' | 'low' | 'moderate' | 'high' | 'very high' {
  return g < 1 ? 'none' : g < 10 ? 'low' : g < 50 ? 'moderate' : g < 200 ? 'high' : 'very high';
}
export function uvBand(u: number): string { return u < 3 ? 'Low' : u < 6 ? 'Moderate' : u < 8 ? 'High' : u < 11 ? 'Very high' : 'Extreme'; }

const forecast = defineAdapter({
  id: 'weather-forecast',
  intervalMs: 30 * 60e3,
  staleAfterMs: 4 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json<any>(`https://api.open-meteo.com/v1/forecast?${Q}&forecast_days=4&past_days=10&hourly=temperature_2m,cloud_cover,precipitation,snowfall,wind_speed_10m,wind_direction_10m,weather_code,precipitation_probability,uv_index&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,sunrise,sunset,uv_index_max`);
    const h = d.hourly, now = Date.now(), hourly: object[] = [];
    if (!h?.time?.length) throw new Error('forecast has no hours');
    for (let i = 0; i < h.time.length && hourly.length < 48; i++) {
      const t = h.time[i] * 1000; if (t < now - 3600e3) continue;
      const c = (h.cloud_cover[i] ?? 0) / 100;
      hourly.push(clean({ t, tempC: r(h.temperature_2m[i]), cloud: r(c, 2), precipMmH: r(h.precipitation[i], 2), snowMmH: h.snowfall[i] == null ? undefined : r(h.snowfall[i] * 10, 2), windMps: r(h.wind_speed_10m[i]), windDir: r(h.wind_direction_10m[i], 0), wx: condition(h.weather_code[i] ?? 0, c), pop: h.precipitation_probability[i] == null ? undefined : h.precipitation_probability[i] / 100, uv: r(h.uv_index[i]) }));
    }
    if (!hourly.length) throw new Error('forecast has no future hours');
    const today = localDate(now), historyDays: object[] = [], days: object[] = [];
    for (let i = 0; i < d.daily.time.length; i++) {
      const date = localDate(d.daily.time[i] * 1000 + 6 * 3600e3);
      const row = clean({ date, minC: r(d.daily.temperature_2m_min[i]), maxC: r(d.daily.temperature_2m_max[i]), precipMm: r(d.daily.precipitation_sum[i]), snowMm: r((d.daily.snowfall_sum[i] ?? 0) * 10), source: 'Open-Meteo' });
      if (date < today) historyDays.push(row);
      else days.push(clean({ ...row, sunrise: d.daily.sunrise[i] * 1000, sunset: d.daily.sunset[i] * 1000, uvMax: r(d.daily.uv_index_max[i]) }));
    }
    ctx.env('forecast', { hourly, historyDays: historyDays.slice(-10), days, sources: ['Open-Meteo'] }, now, 'estimated');
  },
});

const POLLEN = { alder_pollen: 'Alder', birch_pollen: 'Birch', grass_pollen: 'Grass', mugwort_pollen: 'Mugwort', olive_pollen: 'Olive', ragweed_pollen: 'Ragweed' } as const;
const air = defineAdapter({
  id: 'air-quality',
  intervalMs: 30 * 60e3,
  staleAfterMs: 4 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json<any>(`https://air-quality-api.open-meteo.com/v1/air-quality?${Q}&forecast_days=1&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone,dust,uv_index,uv_index_clear_sky,${Object.keys(POLLEN).join(',')}&hourly=uv_index`);
    const c = d.current; if (!c || typeof c.european_aqi !== 'number') throw new Error('no current air quality');
    const t = c.time * 1000;
    // the model sometimes publishes an hour of all zeros (a gap, not clean air): skip the air reading then, keep UV and pollen
    const gap = [c.pm10, c.pm2_5, c.nitrogen_dioxide, c.ozone].every((v) => !v);
    if (gap) ctx.log('air-quality model returned all zeros; skipping the air reading this hour');
    else ctx.env('air', clean({ aqi: c.european_aqi, scale: 'European AQI', category: eaqiBand(c.european_aqi), pm25: r(c.pm2_5), pm10: r(c.pm10), ozone: r(c.ozone), no2: r(c.nitrogen_dioxide), dust: r(c.dust), unit: 'µg/m³', sources: ['CAMS European model via Open-Meteo'] }), t, 'estimated');
    const max = Math.max(...(d.hourly?.uv_index ?? []).filter((v: unknown) => typeof v === 'number'));
    ctx.env('uv', clean({ uv: r(c.uv_index), clearSky: r(c.uv_index_clear_sky), maxToday: Number.isFinite(max) ? r(max) : undefined, category: typeof c.uv_index === 'number' ? uvBand(c.uv_index) : undefined, source: 'CAMS model via Open-Meteo' }), t, 'estimated');
    const pollen = Object.entries(POLLEN).filter(([k]) => typeof c[k] === 'number').map(([k, name]) => ({ name, grains: r(c[k]), level: pollenLevel(c[k]) }));
    if (pollen.length) ctx.env('pollen', { types: pollen, unit: 'grains/m³', top: [...pollen].sort((a, b) => (b.grains ?? 0) - (a.grains ?? 0))[0], source: 'CAMS European model via Open-Meteo' }, t, 'estimated');
  },
});

export default defineAdapter([forecast, air]);
