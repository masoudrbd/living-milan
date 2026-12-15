import { describe, expect, it } from 'vitest';
import { scheduledAt, type Schedule } from '../shared/schedule.ts';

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
