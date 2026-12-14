import { describe as group, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { calendarRange } from '../adapters/transit/_atm.ts';
import { pickZip } from '../adapters/transit/trenord.ts';
import { describe, BUS_COLOR } from '../adapters/transit/atm.ts';
import { sentence } from '../adapters/transit/rfi-notices.ts';
import { parseLine } from '../adapters/science/ingv.ts';
import { eaqiBand, pollenLevel, uvBand } from '../adapters/env/weather.ts';
import { hoursFor, shape } from '../adapters/civic/markets.ts';
import { SANT_AMBROGIO } from '../adapters/civic/holidays.ts';
import { category, evaluate, pick, query, when } from '../adapters/places/opening-hours.ts';
import { localTime } from '../../../server/src/core/adapter.ts';

// Milan's second round of feeds: the parts that can be checked without the network.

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
const cal = (dates: string[]) => zip({ 'calendar_dates.txt': 'service_id,date,exception_type\n' + dates.map((d) => `S,${d},1`).join('\n') + '\n' });

group('Trenord timetable choice', () => {
  it('reads the span of calendar_dates', () => {
    expect(calendarRange(cal(['20261212', '20260726', '20261001']))).toEqual({ first: '20260726', last: '20261212' });
  });
  it('takes the first zip that covers the day and says when the timetable ran out', async () => {
    const old = cal(['20260726', '20261212']), fresh = cal(['20261213', '20270612']);
    const get = async (u: string) => (u === 'https://a/' ? old : u === 'https://b/' ? fresh : Promise.reject(new Error('down')));
    expect(await pickZip(['https://a/', 'https://b/'], get, '2026-12-14')).toBe(fresh);
    expect(await pickZip(['https://x/', 'https://b/'], get, '2026-12-14')).toBe(fresh);
    await expect(pickZip(['https://a/'], get, '2026-12-14')).rejects.toThrow(/expired on 2026-12-12/);
  });
});

group('ATM vehicles', () => {
  it('names metro, trams and buses the way riders do', () => {
    expect(describe(1, 'M1', '1')).toMatchObject({ kind: 'subway', route: 'M1' });
    expect(describe(0, 'T9', '9')).toMatchObject({ kind: 'lightrail', label: 'Tram 9' });
    expect(describe(3, 'B90', '90')).toMatchObject({ kind: 'bus', label: 'Bus 90', route: '90', color: BUS_COLOR });
  });
});

group('RFI notices', () => {
  it('turns capitals into readable titles and keeps line codes', () => {
    expect(sentence('LINEE S7 MILANO-MONZA-MOLTENO-LECCO, SEREGNO-CARNATE')).toBe('Linee S7 Milano-Monza-Molteno-Lecco, Seregno-Carnate');
    expect(sentence('RE80 E S11: MODIFICHE ALLA CIRCOLAZIONE')).toBe('RE80 e S11: modifiche alla circolazione');
    expect(sentence('Linea Brescia – Iseo – Breno')).toBe('Linea Brescia – Iseo – Breno');
  });
});

group('INGV earthquakes', () => {
  it('parses an FDSN text line with UTC time', () => {
    const q = parseLine('48332032|2026-12-13T21:37:59.160000|44.8842|9.932|2.4|SURVEY-INGV||||ML|2.3|--|3 km W Alseno (PC)|earthquake')!;
    expect(q).toMatchObject({ id: '48332032', lat: 44.8842, lon: 9.932, mag: 2.3, magType: 'ML', place: '3 km W Alseno (PC)' });
    expect(q.t).toBe(Date.UTC(2026, 11, 13, 21, 37, 59, 160));
  });
});

group('Open-Meteo air, UV and pollen', () => {
  it('bands values', () => {
    expect([0, 45, 70, 90, 120].map(eaqiBand)).toEqual(['Good', 'Moderate', 'Poor', 'Very poor', 'Extremely poor']);
    expect([0, 5, 30, 100, 500].map((g) => pollenLevel(g))).toEqual(['none', 'low', 'moderate', 'high', 'very high']);
    expect([0, 3, 6, 8, 11].map(uvBand)).toEqual(['Low', 'Moderate', 'High', 'Very high', 'Extreme']);
  });
});

group('Markets', () => {
  it('reads opening hours with per-day closing times', () => {
    expect(hoursFor('7:30-14:00mar/18:00sab', 6)).toEqual([450, 1080]);
    expect(hoursFor('7:30-14:00mar/18:00sab', 2)).toEqual([450, 840]);
    expect(hoursFor('8,30 - 19,30', 4)).toEqual([510, 1170]);
    expect(hoursFor('8 - 17', 4)).toEqual([480, 1020]);
    expect(hoursFor('', 1)).toBeUndefined();
  });
  it('finds the middle of a market area', () => {
    const s = shape({ type: 'MultiPolygon', coordinates: [[[[9, 45], [9.002, 45], [9.002, 45.002], [9, 45.002], [9, 45]]]] })!;
    expect(s.lat).toBeCloseTo(45.0008, 3); expect(s.polygon!.length).toBe(5);
    expect(shape({ type: 'Point', coordinates: [9.19, 45.46] })).toEqual({ lat: 45.46, lon: 9.19 });
  });
  it("adds Milan's own holiday", () => { expect(SANT_AMBROGIO.date).toBe('-12-07'); });
});

group('Open now (OSM opening hours)', () => {
  const at = (s: string) => localTime(s)!;
  it('evaluates in Milan time, with Italian public holidays', () => {
    const mon = evaluate('Tu-Su 10:00-17:30; Mo off', at('2026-12-14 22:30'))!;
    expect(mon.open).toBe(false);
    expect(mon.next).toBe(at('2026-12-15 10:00'));
    expect(when(mon, at('2026-12-14 22:30'))).toBe('Opens tomorrow at 10:00');
    const tue = evaluate('Tu-Su 10:00-17:30; Mo off', at('2026-12-15 12:00'))!;
    expect(tue.open).toBe(true); expect(when(tue, at('2026-12-15 12:00'))).toBe('Closes at 17:30');
    expect(evaluate('Mo-Su 09:00-19:00; PH off', at('2026-12-25 12:00'))!.open).toBe(false);
    const late = evaluate('Mo-Su 08:00-24:00', at('2026-12-14 22:30'))!;
    expect(when(late, at('2026-12-14 22:30'))).toBe('Closes at midnight');
  });
  it('drops only closing rules the grammar rejects, and gives up on the rest', () => {
    const s = evaluate('Tu-Su 10:00-17:30; Mo, Jan 01, May 01, Dec 25 off', at('2026-12-15 12:00'))!;
    expect(s.open).toBe(true); expect(s.partial).toBe(true);
    expect(evaluate('ask the porter', at('2026-12-15 12:00'))).toBeUndefined();
  });
  it('classifies and bounds the list, well-known places first', () => {
    expect(category({ tourism: 'museum' })).toBe('museum');
    expect(category({ amenity: 'place_of_worship', historic: 'church' })).toBe('church');
    expect(category({ amenity: 'pharmacy' })).toBe('pharmacy');
    expect(category({ highway: 'bus_stop' })).toBeUndefined();
    const el = Array.from({ length: 300 }, (_, i) => ({ type: 'node', id: i, lat: 45.46, lon: 9.19, tags: { name: 'P' + i, amenity: 'pharmacy', opening_hours: 'Mo-Sa 09:00-19:00', ...(i === 299 ? { wikidata: 'Q1' } : {}) } }));
    el.push({ type: 'node', id: 999, lat: 40, lon: 9, tags: { name: 'Far', amenity: 'pharmacy', opening_hours: '24/7' } });
    const ps = pick(el);
    expect(ps.length).toBe(120); expect(ps[0].wikidata).toBe('Q1'); expect(ps.some((p) => p.name === 'Far')).toBe(false);
    expect(query({ south: 1, west: 2, north: 3, east: 4 })).toContain('(1,2,3,4)');
  });
});
