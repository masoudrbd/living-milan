import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';

// What is true of Milan in particular. The tests every city must pass are in tests/.
describe('milan', () => {
  const b = CITY.bounds;
  it('is Milan, in metric and on Rome time', () => {
    expect(CITY.id).toBe('milan');
    expect(CITY.units).toBe('metric');
    expect(CITY.tz).toBe('Europe/Rome');
  });
  it('holds Linate inside its bounds, with its runway ends', () => {
    const a = CITY.airport!;
    expect(a.iata).toBe('LIN');
    expect(a.lat).toBeGreaterThan(b.south); expect(a.lat).toBeLessThan(b.north);
    expect(a.lon).toBeGreaterThan(b.west); expect(a.lon).toBeLessThan(b.east);
    for (const [, la, lo, , lb, lob] of a.runways ?? []) for (const [y, x] of [[la, lo], [lb, lob]]) expect(Math.hypot((y - a.lat) * 111.2, (x - a.lon) * 78)).toBeLessThan(3);
  });
  it('puts every saved view inside the city', () => {
    const xs = [toX(b.west), toX(b.east)], zs = [toZ(b.north), toZ(b.south)];
    for (const [name, p] of CITY.places ?? []) {
      expect(p.x, name).toBeGreaterThan(Math.min(...xs)); expect(p.x, name).toBeLessThan(Math.max(...xs));
      expect(p.z, name).toBeGreaterThan(Math.min(...zs)); expect(p.z, name).toBeLessThan(Math.max(...zs));
    }
  });
  it('puts the Duomo near the centre of its frame', () => {
    expect(Math.abs(toX(9.1919) - 150)).toBeLessThan(60);
    expect(Math.abs(toZ(45.4641))).toBeLessThan(60);
  });
});
