import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { buildNet, fields, gtfsSeconds, place, serviceDay, servicesOn, stopName, zipEntries, zipText } from '../adapters/transit/_atm.ts';
import { bikemiName } from '../adapters/transit/bikemi.ts';
import { bySensor, hourlyChange, lastHourSum, riverTrend, solar, solarStamp, soql } from '../adapters/env/_arpa.ts';
import { areaC, easter, holiday } from '../adapters/civic/_areac.ts';

// Milan's own feeds: the parts that can be checked without the network.

/** A zip of text files, enough for the reader in _atm.ts (deflated, central directory, no zip64). */
function zip(files: Record<string, string>): Buffer {
  const local: Buffer[] = [], central: Buffer[] = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), n = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, n, data); central.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, end]);
}

const GTFS = {
  'routes.txt': '"route_id","agency_id","route_short_name","route_long_name","route_type","route_color"\n"M1","A","1","m1 - linea rossa","1",""\n"T9","A","9","p.ta genova - centrale","0",""\n"B90","A","90","circle","3",""\n',
  'calendar.txt': '"service_id","monday","tuesday","wednesday","thursday","friday","saturday","sunday","start_date","end_date"\n',
  'calendar_dates.txt': '"service_id","date","exception_type"\n"WK","20261214","1"\n"SUN","20261213","1"\n',
  'trips.txt': '"route_id","service_id","trip_id","trip_headsign","direction_id"\n"M1","WK","m1, early","sesto 1° maggio fs m1","0"\n"M1","SUN","m1-late","rho fiera m1","1"\n"T9","WK","t9-a","stazione centrale m2 m3","0"\n"B90","WK","bus","x","0"\n',
  'stops.txt': '"stop_id","stop_name","stop_lat","stop_lon"\n"1","duomo m1 m3","45.4640","9.1890"\n"2","san babila m1 m4","45.4660","9.1980"\n"3","porta venezia m1","45.4740","9.2050"\n"9","bus stop","45.40","9.10"\n',
  // trip ids with a comma and a quote mark, times past midnight, and rows out of order
  'stop_times.txt': '"trip_id","arrival_time","departure_time","stop_id","stop_sequence"\n"m1, early","08:01:00","08:01:30","2","2"\n"m1, early","08:00:00","08:00:30","1","1"\n"m1, early","08:03:00","08:03:00","3","3"\n"m1-late","24:10:00","24:10:00","3","1"\n"m1-late","24:14:00","24:14:00","1","2"\n"t9-a","09:00:00","09:00:00","1","1"\n"t9-a","09:10:00","09:10:00","2","2"\n"bus","08:00:00","08:00:00","9","1"\n"bus","08:10:00","08:10:00","9","2"\n',
};

describe('ATM timetable', () => {
  it('splits quoted CSV lines', () => {
    expect(fields('"a, b","c ""d""",,e')).toEqual(['a, b', 'c "d"', '', 'e']);
    expect(fields('x,"y"\r')).toEqual(['x', 'y']);
    expect(fields('one,')).toEqual(['one', '']);
  });
  it('reads GTFS times past midnight and service days across DST', () => {
    expect(gtfsSeconds('25:04:30')).toBe(90270); expect(gtfsSeconds('7:05:00')).toBe(25500); expect(gtfsSeconds('')).toBeUndefined();
    expect(serviceDay('2026-12-14')).toBe(Date.parse('2026-12-14T00:00:00+01:00'));
    expect(serviceDay('2026-07-14')).toBe(Date.parse('2026-07-14T00:00:00+02:00'));
    expect(serviceDay('2026-03-29')).toBe(Date.parse('2026-03-29T12:00:00+02:00') - 12 * 3600e3);
  });
  it('knows which services run on a date', () => {
    const cal = [{ service_id: 'A', monday: '1', tuesday: '0', wednesday: '0', thursday: '0', friday: '0', saturday: '0', sunday: '0', start_date: '20261201', end_date: '20261231' }];
    expect([...servicesOn('2026-12-14', cal, [])]).toEqual(['A']);
    expect([...servicesOn('2026-12-14', cal, [{ service_id: 'A', date: '20261214', exception_type: '2' }])]).toEqual([]);
    expect([...servicesOn('2026-12-15', cal, [{ service_id: 'B', date: '20261215', exception_type: '1' }])]).toEqual(['B']);
  });
  it('reads files back out of a zip', () => { const z = zip({ 'a.txt': 'hello' }), e = zipEntries(z); expect(zipText(z, e, 'a.txt')).toBe('hello'); expect(zipText(z, e, 'b.txt')).toBe(''); });
  it('builds the day of metro trips and places trains by the timetable', async () => {
    const net = await buildNet(zip(GTFS), [1], '2026-12-14');
    // today's weekday trip, and last night's Sunday trip that runs past midnight; trams and buses are left out
    expect(net.trips.map((t) => t.id).sort()).toEqual(['m1, early', 'm1-late']);
    const early = net.trips.find((t) => t.id === 'm1, early')!, day = Date.parse('2026-12-14T00:00:00+01:00'), at = (h: number, m: number, s = 0) => day + (h * 3600 + m * 60 + s) * 1000;
    expect(early.day).toBe(day); expect([...early.stops].map((i) => net.stops[i].id)).toEqual(['1', '2', '3']);
    expect(place(net, early, at(7, 59))).toBeUndefined();
    expect(place(net, early, at(8, 0, 10))).toMatchObject({ status: 'STOPPED_AT', lat: 45.464, speed: 0 });
    const mid = place(net, early, at(8, 0, 45))!; expect(mid.status).toBe('IN_TRANSIT_TO'); expect(mid.next.id).toBe('2'); expect(mid.lat).toBeCloseTo(45.465, 4); expect(mid.lon).toBeCloseTo(9.1935, 4); expect(mid.heading).toBeGreaterThan(60); expect(mid.heading).toBeLessThan(80); expect(mid.speed).toBeGreaterThan(10);
    expect(place(net, early, at(8, 3))).toMatchObject({ status: 'STOPPED_AT', lat: 45.474 });
    expect(place(net, early, at(8, 4))).toBeUndefined();
    const late = net.trips.find((t) => t.id === 'm1-late')!; expect(late.day).toBe(Date.parse('2026-12-13T00:00:00+01:00'));
    expect(place(net, late, at(0, 12))?.status).toBe('IN_TRANSIT_TO');
    const trams = await buildNet(zip(GTFS), [0], '2026-12-14'); expect(trams.trips.map((t) => t.route)).toEqual(['T9']);
  });
  it('refuses a timetable with nothing running', async () => { await expect(buildNet(zip(GTFS), [1], '2027-02-01')).rejects.toThrow(/no 1 trips/); });
  it('tidies stop names', () => {
    expect(stopName('sesto 1° maggio fs m1')).toBe('Sesto 1° Maggio FS'); expect(stopName('duomo m1 m3')).toBe('Duomo'); expect(stopName('porta di roma')).toBe('Porta di Roma'); expect(stopName('P.TA GENOVA F.S.')).toBe('Porta Genova FS'); expect(stopName('S.AGOSTINO')).toBe('S. Agostino'); expect(stopName('CADORNA FN')).toBe('Cadorna FN');
    expect(bikemiName('19 - Italia - Santa Sofia')).toBe('Italia - Santa Sofia'); expect(bikemiName('Duomo')).toBe('Duomo');
  });
});

describe('ARPA Lombardia', () => {
  it('reads ora solare as UTC+1 all year', () => {
    expect(solar('2026-12-14T19:20:00.000')).toBe(Date.parse('2026-12-14T18:20:00Z'));
    expect(solar('2026-07-01T12:00:00.000')).toBe(Date.parse('2026-07-01T11:00:00Z'));
    expect(solarStamp(Date.parse('2026-07-01T11:00:00Z'))).toBe('2026-07-01T12:00:00');
    expect(soql('abcd-1234', { where: "a = 'b'", limit: 5 })).toBe('https://www.dati.lombardia.it/resource/abcd-1234.json?%24where=a+%3D+%27b%27&%24limit=5');
  });
  it('drops missing readings and orders the rest newest first', () => {
    const m = bySensor([
      { idsensore: '1', data: '2026-12-14T18:00:00.000', valore: '59', stato: 'VA' }, { idsensore: '1', data: '2026-12-14T18:20:00.000', valore: '57', stato: 'VA' },
      { idsensore: '1', data: '2026-12-14T18:30:00.000', valore: '-999', stato: 'NA' }, { idsensore: '2', data: '2026-12-14T18:00:00.000', valore: '-9999', stato: 'VA' },
    ]);
    expect(m.get('1')!.map((x) => x.v)).toEqual([57, 59]); expect(m.has('2')).toBe(false);
  });
  it('measures a river rising and adds up an hour of rain', () => {
    const t = Date.parse('2026-12-14T18:00:00Z'), v = (min: number, x: number) => ({ t: t - min * 60e3, v: x });
    expect(hourlyChange([v(0, 120), v(10, 110), v(60, 80)])).toBeCloseTo(40); expect(hourlyChange([v(0, 120), v(10, 110)])).toBeUndefined();
    expect(riverTrend(40)).toBe('rising'); expect(riverTrend(-12)).toBe('falling'); expect(riverTrend(2)).toBe('steady'); expect(riverTrend(undefined)).toBeUndefined();
    expect(lastHourSum([v(0, 0.4), v(10, 1.2), v(50, 0.2), v(60, 5)])).toBeCloseTo(1.8);
  });
});

describe('Area C', () => {
  const at = (s: string) => Date.parse(s);
  it('knows Easter and Milan holidays', () => {
    expect(easter(2026)).toEqual([4, 5]); expect(easter(2027)).toEqual([3, 28]); expect(easter(2025)).toEqual([4, 20]);
    expect(holiday('2026-12-07')).toBe(true); expect(holiday('2026-12-08')).toBe(true); expect(holiday('2027-03-29')).toBe(true); expect(holiday('2026-12-14')).toBe(false);
  });
  it('is in force on weekdays from 7:30 to 19:30, Milan time', () => {
    expect(areaC(at('2026-12-14T07:29:00+01:00')).active).toBe(false);
    expect(areaC(at('2026-12-14T07:30:00+01:00')).active).toBe(true);
    expect(areaC(at('2026-12-14T19:29:00+01:00')).active).toBe(true);
    expect(areaC(at('2026-12-14T19:30:00+01:00'))).toEqual({ active: false, reason: 'after 19:30' });
    expect(areaC(at('2026-07-15T08:00:00+02:00')).active).toBe(true);
    expect(areaC(at('2026-12-12T12:00:00+01:00')).reason).toBe('weekend');
    expect(areaC(at('2026-12-07T12:00:00+01:00')).reason).toBe('public holiday');
  });
});
