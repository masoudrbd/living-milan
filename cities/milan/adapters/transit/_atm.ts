import { inflateRawSync, createInflateRaw } from 'node:zlib';
import { StringDecoder } from 'node:string_decoder';
import { csv, localTime, localDate, distM, bearing } from '../../../../server/src/core/adapter.ts';

/**
 * ATM's timetable, from the static GTFS that AMAT publishes for the Comune di Milano (CC BY). ATM publishes no public
 * real-time vehicle feed, so the metro and trams are placed where the timetable says they are: between the two stops a
 * trip is scheduled between now, in a straight line. Everything drawn from this is marked basis 'scheduled'.
 *
 * The zip is 27 MB and its stop_times.txt is about 350 MB unpacked, so it is read once a day as a stream and only the
 * trips of the wanted modes that run yesterday or today are kept (yesterday for trips that run past midnight).
 */
export const ATM_GTFS = 'https://dati.comune.milano.it/gtfs.zip';
export const ATM_URL = 'https://www.atm.it/';

export interface AtmRoute { id: string; short: string; long: string; type: number; color?: string }
export interface AtmStop { id: string; name: string; lat: number; lon: number }
export interface AtmTrip {
  id: string; route: string; head: string; dir: string;
  /** epoch ms of the service day's local midnight (GTFS times count from there and can pass 24:00) */
  day: number;
  /** stop indexes into Net.stops, and seconds after `day` */
  stops: Int32Array; arr: Int32Array; dep: Int32Array;
}
export interface AtmNet {
  at: number; date: string; routes: Record<string, AtmRoute>; stops: AtmStop[]; trips: AtmTrip[];
  /** set when the feed's calendar ended before today (YYYY-MM-DD of its last day): its trips are those of the same weekday on `ref` */
  expired?: string; ref?: string;
}

/** Official line colours, for drawing; ATM's GTFS leaves route_color empty. */
export const METRO_COLOR: Record<string, string> = { M1: '#E3001B', M2: '#00A651', M3: '#FCBE00', M4: '#004F9F', M5: '#A0569D' };
export const METRO_NAME: Record<string, string> = { M1: 'M1 red line', M2: 'M2 green line', M3: 'M3 yellow line', M4: 'M4 blue line', M5: 'M5 lilac line' };
export const TRAM_COLOR = '#F08A00';

// ---- zip ------------------------------------------------------------------------------------------

interface ZipEntry { name: string; method: number; csize: number; data: number }
export function zipEntries(buf: Buffer): Map<string, ZipEntry> {
  const out = new Map<string, ZipEntry>();
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    out.set(name, { name, method, csize, data: off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28) });
    p += 46 + nl + xl + cl;
  }
  return out;
}
function body(buf: Buffer, e: ZipEntry) { return buf.subarray(e.data, e.data + e.csize); }
/** A whole (small) file from the zip as text. */
export function zipText(buf: Buffer, z: Map<string, ZipEntry>, name: string): string {
  const e = z.get(name); if (!e) return '';
  return (e.method === 8 ? inflateRawSync(body(buf, e), { maxOutputLength: 80e6 }) : body(buf, e)).toString('utf8');
}
/** Every line of a (large) file in the zip, unpacked as a stream so the whole text is never held at once. */
export function zipLines(buf: Buffer, z: Map<string, ZipEntry>, name: string, fn: (line: string) => void): Promise<void> {
  const e = z.get(name); if (!e) return Promise.reject(new Error(name + ' missing from zip'));
  if (e.method !== 8) { for (const l of body(buf, e).toString('utf8').split('\n')) fn(l); return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const inf = createInflateRaw(), dec = new StringDecoder('utf8'); let rest = '';
    inf.on('data', (c: Buffer) => { const lines = (rest + dec.write(c)).split('\n'); rest = lines.pop()!; for (const l of lines) fn(l); });
    inf.on('end', () => { const s = rest + dec.end(); if (s) fn(s); resolve(); });
    inf.on('error', reject);
    inf.end(body(buf, e));
  });
}

/** One CSV line into fields (RFC 4180 quoting, no line breaks inside fields). */
export function fields(line: string): string[] {
  if (line.endsWith('\r')) line = line.slice(0, -1);
  const out: string[] = []; let i = 0;
  while (i <= line.length) {
    if (line[i] === '"') {
      let j = i + 1, s = '';
      for (;;) { const k = line.indexOf('"', j); if (k < 0) { s += line.slice(j); j = line.length; break; } s += line.slice(j, k); if (line[k + 1] === '"') { s += '"'; j = k + 2; } else { j = k + 1; break; } }
      out.push(s); i = j + 1;
    } else { const k = line.indexOf(',', i), end = k < 0 ? line.length : k; out.push(line.slice(i, end)); i = end + 1; }
  }
  return out;
}

// ---- time -----------------------------------------------------------------------------------------

/** "25:04:30" → seconds after the service day's midnight. */
export function gtfsSeconds(s: string): number | undefined {
  const m = /^\s*(\d{1,3}):(\d{2})(?::(\d{2}))?\s*$/.exec(s); return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] ?? 0) : undefined;
}
/** Local midnight of a service day, as GTFS defines it (noon minus 12 hours, so DST days come out right). */
export function serviceDay(date: string): number { return localTime(date + ' 12:00')! - 12 * 3600e3; }
const ymd = (d: string) => d.replace(/-/g, '');
export const shiftDate = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const prevDate = (d: string) => shiftDate(d, -1);
const isoOf = (s: string) => (s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6) : s);

/** service_ids running on a date (YYYY-MM-DD), from calendar.txt and calendar_dates.txt. */
export function servicesOn(date: string, calendar: Record<string, string>[], dates: Record<string, string>[]): Set<string> {
  const d = ymd(date), dow = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(date + 'T12:00:00Z').getUTCDay()], on = new Set<string>();
  for (const c of calendar) if (c[dow] === '1' && c.start_date <= d && c.end_date >= d) on.add(c.service_id);
  for (const x of dates) if (x.date === d) { if (x.exception_type === '1') on.add(x.service_id); else if (x.exception_type === '2') on.delete(x.service_id); }
  return on;
}

// ---- the network ----------------------------------------------------------------------------------

/**
 * For a timetable that ended before `date`: the day of its last four weeks that falls on the same weekday as `date`, to
 * borrow its trips from. A day that ran a different set of services than that weekday usually does (a public holiday on the
 * Sunday timetable, a strike) is passed over, so a Tuesday is not drawn from the Immacolata. Undefined when the calendar has no such day.
 */
export function sameWeekdayRef(calendar: Record<string, string>[], dates: Record<string, string>[], date: string, last: string): string | undefined {
  const dow = new Date(date + 'T12:00:00Z').getUTCDay(); let d = isoOf(last); while (new Date(d + 'T12:00:00Z').getUTCDay() !== dow) d = shiftDate(d, -1);
  // the services of each candidate day; the usual set for that weekday wins, newest first, so a one-off (a holiday that ran the Sunday
  // timetable, a strike day) is passed over
  const cand = [0, 1, 2, 3].map((k) => { const x = shiftDate(d, -7 * k), on = servicesOn(x, calendar, dates); return { d: x, sig: [...on].sort().join(','), n: on.size }; }).filter((c) => c.n > 0);
  if (!cand.length) return undefined;
  const votes = new Map<string, number>(); for (const c of cand) votes.set(c.sig, (votes.get(c.sig) ?? 0) + 1);
  const top = Math.max(...votes.values()); return cand.find((c) => votes.get(c.sig) === top)!.d;
}

/** Build the day's trips of the given GTFS route types (0 tram, 1 metro) from the zip. */
export async function buildNet(zip: Buffer, types: number[], date = localDate(), opts: { as?: string; last?: string } = {}): Promise<AtmNet> {
  const z = zipEntries(zip), want = new Set(types);
  const routes: Record<string, AtmRoute> = {};
  for (const r of csv(zipText(zip, z, 'routes.txt'))) {
    const type = +r.route_type; if (!want.has(type)) continue;
    routes[r.route_id] = { id: r.route_id, short: r.route_short_name, long: r.route_long_name, type, color: /^[0-9a-f]{6}$/i.test(r.route_color) ? '#' + r.route_color : undefined };
  }
  if (!Object.keys(routes).length) throw new Error('no routes of the wanted kinds in the GTFS');
  const calendar = csv(zipText(zip, z, 'calendar.txt')), cdates = csv(zipText(zip, z, 'calendar_dates.txt'));
  // yesterday (trips running past midnight), today, and NET_DAYS_AHEAD days after it for a timetable window that crosses midnight.
  // With opts.as the services of that other day stand in for today's (an expired timetable), the same weekday for the days after it.
  const ahead = Math.max(0, Math.min(2, +(process.env.NET_DAYS_AHEAD ?? 0) || 0)), lastD = opts.last ? isoOf(opts.last) : '';
  const svcDate = (k: number) => { if (!opts.as) return shiftDate(date, k); let s = shiftDate(opts.as, k); while (lastD && s > lastD) s = shiftDate(s, -7); return s; };
  const days = [-1, ...Array.from({ length: ahead + 1 }, (_, i) => i)].map((k) => ({ day: serviceDay(shiftDate(date, k)), on: servicesOn(svcDate(k), calendar, cdates) }));
  // trip_id → its days and description; trips.txt is 26 MB unpacked, read whole once
  const meta = new Map<string, { route: string; head: string; dir: string; days: number[] }>();
  for (const t of csv(zipText(zip, z, 'trips.txt'))) {
    if (!routes[t.route_id]) continue;
    const ds = days.filter((d) => d.on.has(t.service_id)).map((d) => d.day); if (!ds.length) continue;
    meta.set(t.trip_id, { route: t.route_id, head: t.trip_headsign, dir: t.direction_id, days: ds });
  }
  // stop_times: only rows of kept trips
  const rows = new Map<string, number[]>(), stopIx = new Map<string, number>(); let head: string[] | undefined, ix = { trip: 0, arr: 1, dep: 2, stop: 3, seq: 4 };
  await zipLines(zip, z, 'stop_times.txt', (line) => {
    if (!head) { head = fields(line.replace(/^\uFEFF/, '')); ix = { trip: head.indexOf('trip_id'), arr: head.indexOf('arrival_time'), dep: head.indexOf('departure_time'), stop: head.indexOf('stop_id'), seq: head.indexOf('stop_sequence') }; return; }
    if (!line) return;
    // cheap test on the first field before splitting the whole line
    const q = line[0] === '"', first = q ? line.slice(1, line.indexOf('"', 1)) : line.slice(0, line.indexOf(','));
    const id = ix.trip === 0 ? first : undefined, f = id !== undefined && !meta.has(id) ? undefined : fields(line);
    if (!f) return; const tid = f[ix.trip]; if (!meta.has(tid)) return;
    const a = gtfsSeconds(f[ix.arr]) ?? gtfsSeconds(f[ix.dep]), d = gtfsSeconds(f[ix.dep]) ?? a; if (a === undefined || d === undefined) return;
    let s = stopIx.get(f[ix.stop]); if (s === undefined) { s = stopIx.size; stopIx.set(f[ix.stop], s); }
    let r = rows.get(tid); if (!r) rows.set(tid, (r = []));
    r.push(+f[ix.seq], s, a, d);
  });
  const stops: AtmStop[] = new Array(stopIx.size);
  for (const s of csv(zipText(zip, z, 'stops.txt'))) { const i = stopIx.get(s.stop_id); if (i !== undefined) stops[i] = { id: s.stop_id, name: s.stop_name, lat: +s.stop_lat, lon: +s.stop_lon }; }
  const trips: AtmTrip[] = [];
  for (const [id, r] of rows) {
    const m = meta.get(id)!, n = r.length / 4, order = [...Array(n).keys()].sort((a, b) => r[a * 4] - r[b * 4]);
    if (n < 2) continue;
    const st = Int32Array.from(order, (k) => r[k * 4 + 1]), arr = Int32Array.from(order, (k) => r[k * 4 + 2]), dep = Int32Array.from(order, (k) => r[k * 4 + 3]);
    if ([...st].some((k) => !stops[k] || !Number.isFinite(stops[k].lat) || !stops[k].lat)) continue;
    for (const day of m.days) trips.push({ id, route: m.route, head: m.head, dir: m.dir, day, stops: st, arr, dep });
  }
  if (!trips.length) throw new Error('no ' + types.join('/') + ' trips scheduled for ' + (opts.as ? opts.as + ' (standing in for ' + date + ')' : date));
  return { at: Date.now(), date, routes, stops, trips, ...(opts.as ? { ref: opts.as, expired: isoOf(opts.last!) } : {}) };
}

export interface Placed { trip: AtmTrip; lat: number; lon: number; heading?: number; speed: number; stop?: AtmStop; next: AtmStop; status: 'STOPPED_AT' | 'IN_TRANSIT_TO' }
/** Where the timetable puts a trip at `t`, or undefined if it is not running then. */
export function place(net: AtmNet, trip: AtmTrip, t: number): Placed | undefined {
  const s = (t - trip.day) / 1000, n = trip.stops.length;
  if (s < trip.arr[0] || s > trip.arr[n - 1]) return undefined;
  // last stop whose arrival is at or before now
  let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (trip.arr[mid] <= s) lo = mid; else hi = mid - 1; }
  const a = net.stops[trip.stops[lo]];
  if (s <= trip.dep[lo] || lo === n - 1) {
    const nx = net.stops[trip.stops[Math.min(lo + 1, n - 1)]];
    return { trip, lat: a.lat, lon: a.lon, heading: nx !== a ? bearing(a.lat, a.lon, nx.lat, nx.lon) : undefined, speed: 0, stop: a, next: nx, status: 'STOPPED_AT' };
  }
  const b = net.stops[trip.stops[lo + 1]], span = Math.max(1, trip.arr[lo + 1] - trip.dep[lo]), f = Math.min(1, Math.max(0, (s - trip.dep[lo]) / span));
  return { trip, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, heading: bearing(a.lat, a.lon, b.lat, b.lon), speed: distM(a.lat, a.lon, b.lat, b.lon) / span, next: b, status: 'IN_TRANSIT_TO' };
}

/** "sesto 1° maggio fs m1" → "Sesto 1° Maggio FS"; "P.TA GENOVA F.S." → "Porta Genova FS" */
export function stopName(s: string): string {
  const small = new Set(['di', 'de', 'del', 'della', 'dei', 'delle', 'e', 'al', 'alla']), caps = new Set(['fs', 'fn', 'mm', 'atm']);
  const t = s.toLowerCase().replace(/(\s+m\d)+\s*$/, '').replace(/\bp\.ta\b\.?/g, 'porta').replace(/\bf\.\s?s\.?/g, 'fs').replace(/\bs\.\s*/g, 's. ').trim();
  return t.split(/\s+/).map((w, i) => caps.has(w) ? w.toUpperCase() : i && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// one network per timetable and mode set, shared by the feeds that use it, rebuilt once a day
const nets = new Map<string, { date: string; tried: number; net?: AtmNet; error?: Error; building?: Promise<AtmNet> }>();
/**
 * A timetable's network for today, built at most once a day. A failed build keeps the previous network if there is one;
 * either way it is not tried again for an hour, so an expired or broken feed costs one download an hour, not one a poll.
 */
export async function sharedNet(name: string, fetchZip: () => Promise<Buffer>, types: number[], log: (m: string) => void, build: (zip: Buffer, types: number[], date: string) => Promise<AtmNet> = buildNet): Promise<AtmNet> {
  const key = name + ':' + types.join(','), date = localDate(), now = Date.now();
  let e = nets.get(key); if (!e) nets.set(key, (e = { date: '', tried: 0 }));
  // a network built from an expired timetable is looked at again every hour: a valid one takes over as soon as it is published
  if (e.net && e.date === date && (!e.net.expired || now - e.tried < 3600e3)) return e.net;
  if (e.building) return e.building;
  if (now - e.tried < 3600e3) { if (e.net) return e.net; if (e.error) throw e.error; }
  e.tried = now;
  e.building = fetchZip().then((zip) => build(zip, types, date)).then((net) => { e!.net = net; e!.date = date; e!.error = undefined; log(`${name} timetable for ${date}: ${net.trips.length} trips`); return net; })
    .catch((err) => { e!.error = err; if (e!.net) { log(`${name} timetable refresh failed: ${err.message}`); return e!.net; } throw err; })
    .finally(() => { e!.building = undefined; });
  return e.building;
}
export const atmNet = (fetchZip: () => Promise<Buffer>, types: number[], log: (m: string) => void) => sharedNet('ATM', fetchZip, types, log);

/** calendar.txt and calendar_dates.txt of a zip as rows. */
export function csvRows(zip: Buffer): { calendar: Record<string, string>[]; dates: Record<string, string>[] } {
  const z = zipEntries(zip); return { calendar: csv(zipText(zip, z, 'calendar.txt')), dates: csv(zipText(zip, z, 'calendar_dates.txt')) };
}
/** First and last service dates (YYYYMMDD) a GTFS zip covers, from calendar.txt and calendar_dates.txt. */
export function calendarRange(zip: Buffer): { first?: string; last?: string } {
  const z = zipEntries(zip), ds: string[] = [];
  for (const c of csv(zipText(zip, z, 'calendar.txt'))) ds.push(c.start_date, c.end_date);
  for (const c of csv(zipText(zip, z, 'calendar_dates.txt'))) if (c.exception_type === '1') ds.push(c.date);
  const ok = ds.filter((d) => /^\d{8}$/.test(d)).sort();
  return { first: ok[0], last: ok.at(-1) };
}
