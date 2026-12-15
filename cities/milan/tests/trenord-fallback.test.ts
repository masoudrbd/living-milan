import { describe, expect, it, vi } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { csvRows, place, sameWeekdayRef, serviceDay, sharedNet } from '../adapters/transit/_atm.ts';
import { buildTrenord, outOfDate, pickZipOrExpired } from '../adapters/transit/trenord.ts';
import { localDate } from '../../../server/src/core/adapter.ts';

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
/** A Trenord-like feed: weekday service WK (Mon-Fri) and Sunday service SUN; calendar from `from` to `to`. */
const feed = (from: string, to: string, extraDates = '') => zip({
  'routes.txt': 'route_id,agency_id,route_short_name,route_long_name,route_type,route_color\nS5,T,S5,Varese - Milano,2,\n',
  'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,' + from + ',' + to + '\nSUN,0,0,0,0,0,0,1,' + from + ',' + to + '\n',
  'calendar_dates.txt': 'service_id,date,exception_type\n' + extraDates,
  'trips.txt': 'route_id,service_id,trip_id,trip_headsign,direction_id\nS5,WK,wk1,Milano Passante,0\nS5,SUN,sun1,Milano Passante,0\n',
  'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\n1,Rho Fiera,45.5180,9.0890\n2,Milano Certosa,45.5000,9.1300\n3,Milano Porta Garibaldi,45.4870,9.1870\n',
  'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nwk1,07:00:00,07:00:30,1,1\nwk1,07:10:00,07:10:30,2,2\nwk1,07:20:00,07:20:00,3,3\nsun1,07:00:00,07:00:30,1,1\nsun1,07:10:00,07:10:30,2,2\nsun1,07:20:00,07:20:00,3,3\n',
});
// 8 December 2026 (a Tuesday) is a public holiday: no weekday service that day
const OLD = () => feed('20260726', '20261212', 'WK,20261208,2\nSUN,20261208,1\n');

describe('Trenord timetable that has expired', () => {
  it('borrows the same weekday of its last weeks, passing over a holiday', () => {
    const { calendar, dates } = csvRows(OLD());
    // today is a Tuesday: the last Tuesday, 8 December, ran the Sunday timetable, so 1 December is used
    expect(sameWeekdayRef(calendar, dates, '2026-12-15', '20261212')).toBe('2026-12-01');
    // a Wednesday: the last one in the feed, 9 December
    expect(sameWeekdayRef(calendar, dates, '2026-12-16', '20261212')).toBe('2026-12-09');
    // a Sunday runs the Sunday service
    expect(sameWeekdayRef(calendar, dates, '2026-12-20', '20261212')).toBe('2026-12-06');
  });
  it('builds today from that day, and says the timetable is out of date', async () => {
    const net = await buildTrenord(OLD(), [2], '2026-12-15');
    expect(net.expired).toBe('2026-12-12'); expect(net.ref).toBe('2026-12-01');
    expect(outOfDate(net)).toBe('timetable out of date (expired 2026-12-12)');
    expect(net.trips.map((t) => t.id)).toContain('wk1'); expect(net.trips.map((t) => t.id)).not.toContain('sun1');
    // the trip runs at 07:00-07:20 on TODAY's service day, not on the day it was borrowed from
    const trip = net.trips.find((t) => t.id === 'wk1' && t.day === serviceDay('2026-12-15'))!; expect(trip).toBeTruthy();
    const p = place(net, trip, serviceDay('2026-12-15') + 7 * 3600e3 + 5 * 60e3)!; expect(p.status).toBe('IN_TRANSIT_TO'); expect(p.lat).toBeLessThan(45.518); expect(p.lat).toBeGreaterThan(45.5);
  });
  it('can include the next service day for a window that crosses midnight', async () => {
    process.env.NET_DAYS_AHEAD = '1';
    try { const net = await buildTrenord(OLD(), [2], '2026-12-15'); expect(new Set(net.trips.filter((t) => t.id === 'wk1').map((t) => t.day))).toEqual(new Set([serviceDay('2026-12-14'), serviceDay('2026-12-15'), serviceDay('2026-12-16')])); }
    finally { delete process.env.NET_DAYS_AHEAD; }
  });
  it('uses a current timetable as it is, with no out-of-date mark', async () => {
    const net = await buildTrenord(feed('20261213', '20270612'), [2], '2026-12-15');
    expect(net.expired).toBeUndefined(); expect(outOfDate(net)).toBeUndefined(); expect(new Set(net.trips.map((t) => t.id))).toEqual(new Set(['wk1']));
  });
  it('picks the newest expired feed when none covers the day, and a current one over it', async () => {
    const a = feed('20260101', '20260601'), b = OLD(), cur = feed('20261213', '20270612');
    const get = async (u: string) => (u === 'https://a/' ? a : u === 'https://b/' ? b : u === 'https://c/' ? cur : Promise.reject(new Error('down')));
    expect(await pickZipOrExpired(['https://a/', 'https://b/'], get, '2026-12-15')).toEqual({ zip: b, expired: '20261212' });
    expect((await pickZipOrExpired(['https://a/', 'https://b/', 'https://c/'], get, '2026-12-15')).expired).toBeUndefined();
    await expect(pickZipOrExpired(['https://x/'], get, '2026-12-15')).rejects.toThrow(/could be read/);
  });
  it('is replaced by a valid timetable within the hour it is published', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
      let pub = false; const log = () => {};
      const fetchZip = async () => (pub ? feed('20261213', '20270612') : OLD());
      const first = await sharedNet('TN-takeover', fetchZip, [2], log, buildTrenord); expect(first.expired).toBe('2026-12-12');
      pub = true;
      vi.setSystemTime(new Date('2026-12-15T09:20:00Z')); expect((await sharedNet('TN-takeover', fetchZip, [2], log, buildTrenord)).expired).toBe('2026-12-12'); // not asked again within the hour
      vi.setSystemTime(new Date('2026-12-15T10:05:00Z')); expect((await sharedNet('TN-takeover', fetchZip, [2], log, buildTrenord)).expired).toBeUndefined();
      expect(localDate()).toBe('2026-12-15');
    } finally { vi.useRealTimers(); }
  });
});
