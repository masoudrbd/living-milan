/**
 * Helpers for ARPA Lombardia's sensor networks on Regione Lombardia's open data portal (Socrata, CC0 1.0).
 * Datasets: station registers nf78-nj6b (weather and rivers) and ib47-atvt (air), readings 647i-nhxk (weather and
 * rivers, current month) and nicp-bhqi (air, current year). ARPA stamps readings in "ora solare", UTC+1 all year.
 */
export const SOCRATA = 'https://www.dati.lombardia.it/resource/';
export const ARPA_URL = 'https://www.arpalombardia.it/';
export const DS = { meteoStations: 'nf78-nj6b', meteo: '647i-nhxk', airStations: 'ib47-atvt', air: 'nicp-bhqi' } as const;
const SOLAR = 3600e3;

/** "2026-12-14T19:20:00.000" in ARPA's solar time → epoch ms */
export function solar(s: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(s ?? ''); if (!m) return undefined;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - SOLAR;
}
/** epoch ms → ARPA's solar-time stamp, for SoQL filters */
export const solarStamp = (t: number) => new Date(t + SOLAR).toISOString().slice(0, 19);

/** A SoQL query URL. */
export function soql(ds: string, p: Record<string, string | number>): string {
  return SOCRATA + ds + '.json?' + new URLSearchParams(Object.fromEntries(Object.entries(p).map(([k, v]) => ['$' + k, String(v)]))).toString();
}
export const quoteList = (ids: string[]) => ids.map((i) => `'${i.replace(/'/g, "''")}'`).join(',');

export interface Row { idsensore: string; data: string; valore: string; stato?: string }
export interface Value { t: number; v: number }
/** Valid readings per sensor, newest first. ARPA marks missing values -999 or -9999 and stato NA. */
export function bySensor(rows: Row[]): Map<string, Value[]> {
  const out = new Map<string, Value[]>();
  for (const r of rows) {
    const t = solar(r.data), v = parseFloat(r.valore); if (t === undefined || !Number.isFinite(v) || v <= -999 || r.stato === 'NA') continue;
    (out.get(r.idsensore) ?? out.set(r.idsensore, []).get(r.idsensore)!).push({ t, v });
  }
  for (const l of out.values()) l.sort((a, b) => b.t - a.t);
  return out;
}

/** Change per hour against the reading about an hour (at least 40 min) earlier. */
export function hourlyChange(vals: Value[]): number | undefined {
  const last = vals[0]; if (!last) return undefined;
  const before = vals.find((x) => last.t - x.t >= 40 * 60e3 && last.t - x.t <= 3 * 3600e3); if (!before) return undefined;
  return (last.v - before.v) / ((last.t - before.t) / 3600e3);
}
/** Sum of interval amounts (rain) over the hour ending at the newest reading. */
export function lastHourSum(vals: Value[]): number | undefined {
  const last = vals[0]; if (!last) return undefined;
  return vals.filter((x) => last.t - x.t < 3600e3).reduce((a, x) => a + x.v, 0);
}
export function riverTrend(cmPerHour: number | undefined): 'rising' | 'falling' | 'steady' | undefined {
  if (cmPerHour === undefined) return undefined;
  return Math.abs(cmPerHour) < 5 ? 'steady' : cmPerHour > 0 ? 'rising' : 'falling';
}

/** Which river each of ARPA's gauges in and around Milan is on, where that is certain from ARPA's own station names. */
export const RIVER: Record<string, string> = {
  'Milano Niguarda': 'Seveso',
  'Paderno Dugnano Palazzolo': 'Seveso',
  'Milano v.Feltre': 'Lambro',
};

export const METEO: Record<string, [name: string, unit: string]> = {
  Temperatura: ['Temperature', '°C'], 'Umidità Relativa': ['Humidity', '%'], 'Velocità Vento': ['Wind', 'm/s'], 'Direzione Vento': ['Wind from', '°'],
  'Radiazione Globale': ['Sunlight', 'W/m²'], 'Altezza Neve': ['Snow depth', 'cm'], 'Pressione Atmosferica': ['Pressure', 'hPa'],
};
/** Pollutants worth showing, in the order shown. PM is published once a day as the previous day's mean. */
export const AIR: Record<string, string> = {
  'PM10 (SM2005)': 'PM10, daily mean', 'Particelle sospese PM2.5': 'PM2.5, daily mean', 'Biossido di Azoto': 'NO₂', Ozono: 'Ozone',
  'Monossido di Carbonio': 'CO', Benzene: 'Benzene', 'Biossido di Zolfo': 'SO₂', BlackCarbon: 'Black carbon',
};
/** EU daily limit value for PM10 (Directive 2008/50/EC): 50 µg/m³, not to be exceeded more than 35 days a year. */
export const PM10_DAILY_LIMIT = 50;
