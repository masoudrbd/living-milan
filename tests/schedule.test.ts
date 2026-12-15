import { describe, expect, it } from 'vitest';
import { scheduledAt, type Schedule } from '../shared/schedule.ts';
import { routePlacer } from '../shared/routelines.ts';
import { toLat, toLon, toX, toZ } from '../shared/geo.ts';

const t0 = Date.UTC(2026, 11, 15, 8, 0, 0);
const s: Schedule = {
  v: 1, t0, from: t0, to: t0 + 3600e3,
  stops: [[45.46, 9.18, 'Duomo'], [45.47, 9.19, 'Centrale'], [45.48, 9.2, 'Loreto']],
  routes: [{ src: 'atm-metro', kind: 'subway', label: 'M1 red line', to: false, route: 'M1', name: 'M1 red line', color: '#E3001B', agency: 'ATM', url: 'https://www.atm.it/' }],
  trips: [[0, 'T1', t0 - 8 * 3600e3, 'Loreto', [0, 1, 2], [0, 120, 300], [30, 150, 300]]],
};

describe('scheduledAt', () => {
  it('holds a vehicle at a stop between arrival and departure', () => {
    const [e] = scheduledAt(s, t0 + 10e3);
    expect(e).toMatchObject({ id: 'atm-metro:T1:' + (t0 - 8 * 3600e3), kind: 'subway', lat: 45.46, lon: 9.18, speed: 0, basis: 'scheduled' });
    expect(e.props.status).toBe('STOPPED_AT');
  });
  it('moves it in a straight line between stops', () => {
    const [e] = scheduledAt(s, t0 + 75e3); // halfway from departure (30 s) to arrival (120 s)
    expect(e.lat).toBeCloseTo(45.465, 6); expect(e.lon).toBeCloseTo(9.185, 6);
    expect(e.props.status).toBe('IN_TRANSIT_TO'); expect(e.props.stop).toBe('Centrale'); expect(e.speed).toBeGreaterThan(0);
  });
  it('drops it before its first and after its last stop', () => {
    expect(scheduledAt(s, t0 - 1000)).toHaveLength(0);
    expect(scheduledAt(s, t0 + 301e3)).toHaveLength(0);
  });
});

describe('scheduledAt along route lines (routePlacer)', () => {
  // an L-shaped street: east 400 m, then south 400 m; stops at both ends, so the straight line cuts across the block
  const P = (x: number, z: number): [number, number, string] => [toLat(z), toLon(x), x + ',' + z];
  const L = (pts: [number, number][]) => [0, ...pts.flatMap(([x, z]) => [x, z, -1])];
  const bus = (route: string) => ({ src: 'atm-buses', kind: 'bus' as const, label: 'Bus ' + route, to: false, route, name: 'Bus ' + route, agency: 'ATM', url: 'https://www.atm.it/' });
  const sb: Schedule = {
    v: 1, t0, from: t0, to: t0 + 3600e3,
    stops: [P(0, 0), P(400, 400), P(3000, 3000), P(3300, 3000)],
    routes: [bus('90'), bus('91'), bus('92')],
    trips: [[0, 'A', t0, '', [0, 1], [0, 100], [0, 100]], [1, 'B', t0, '', [0, 1], [0, 100], [0, 100]], [2, 'C', t0, '', [1, 2], [0, 100], [0, 100]]],
  };
  const place = routePlacer({ bus: { '90': [L([[0, 0], [400, 0], [400, 400]])] } });
  const at = (id: string) => scheduledAt(sb, t0 + 50e3, place).find((e) => e.id.includes(':' + id + ':'))!;
  it('follows its own line round the corner instead of cutting across', () => {
    const e = at('A'); expect(toX(e.lon)).toBeCloseTo(400, 0); expect(toZ(e.lat)).toBeCloseTo(0, 0);
    const s = scheduledAt(sb, t0 + 50e3).find((e) => e.id.includes(':A:'))!; expect(toX(s.lon)).toBeCloseTo(200, 0); expect(toZ(s.lat)).toBeCloseTo(200, 0);
  });
  it('uses another line through both stops when its own has none', () => {
    const e = at('B'); expect(toX(e.lon)).toBeCloseTo(400, 0); expect(toZ(e.lat)).toBeCloseTo(0, 0);
  });
  it('keeps the straight line where no line passes both stops', () => {
    const e = at('C'); expect(toX(e.lon)).toBeCloseTo(1700, 0); expect(toZ(e.lat)).toBeCloseTo(1700, 0);
  });
});
