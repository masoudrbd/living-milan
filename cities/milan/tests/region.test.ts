import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { AREAS, query } from '../adapters/places/opening-hours.ts';

const city = JSON.parse(readFileSync(new URL('../city.json', import.meta.url), 'utf8'));
const bake = JSON.parse(readFileSync(new URL('../bake.json', import.meta.url), 'utf8'));
const inside = (b: any, lat: number, lon: number) => lat > b.south && lat < b.north && lon > b.west && lon < b.east;

describe('greater Milan', () => {
  it('the bounds reach Pavia, Monza, Lodi, Legnano and Abbiategrasso', () => {
    for (const [lat, lon] of [[45.185, 9.157], [45.584, 9.274], [45.314, 9.503], [45.595, 8.915], [45.398, 8.917]]) expect(inside(city.bounds, lat, lon)).toBe(true);
  });
  it('central Milan and Pavia are baked at full detail', () => {
    const full = bake.full.map(([south, west, north, east]: number[]) => ({ south, west, north, east }));
    expect(full.some((b: any) => inside(b, 45.4642, 9.19))).toBe(true);
    expect(full.some((b: any) => b.south <= 45.16 && b.north >= 45.21 && b.west <= 9.12 && b.east >= 9.19)).toBe(true);
  });
  it('opening hours ask Overpass for the town centres, not the whole region', () => {
    const q = query(AREAS);
    expect(q.match(/nwr\[/g)?.length).toBe(AREAS.length * 5);
    expect(q).toContain('(45.165,9.13,45.2,9.175)');
    expect(q).not.toContain(`(${city.bounds.south},${city.bounds.west}`);
  });
});
