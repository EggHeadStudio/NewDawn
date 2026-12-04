import { describe, expect, it } from 'vitest';
import { createNpcRouteSearch } from './navigation';
import { geographicToPlanetPosition, PlanetTangentFrame, planetDistanceMeters } from '../../planet';

describe('bounded incremental NPC route search', () => {
  const walls = [
    { x: 2, min: -6, max: 2 }, { x: 4, min: -2, max: 6 }, { x: 6, min: -6, max: 2 },
  ];
  const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    for (let t = 0; t <= 1; t += 0.02) {
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      if (x < -1 || x > 9 || Math.abs(z) > 3.5) return false;
      if (walls.some(wall => Math.abs(x - wall.x) < 0.36 && z > wall.min - 0.35 && z < wall.max + 0.35)) return false;
    }
    return true;
  };
  it('finds an entire forced multi-turn route, not a local partial detour, over bounded ticks', () => {
    let queries = 0;
    const from = { x: 0, z: 0 }, goal = { x: 8, z: 0 };
    const search = createNpcRouteSearch(from, goal, (a, b) => { queries++; return clear(a, b); });
    expect(search.status).toBe('pending');
    let ticks = 0;
    while (search.status === 'pending' && ticks++ < 150) {
      const before = queries;
      search.advance(12);
      expect(queries - before).toBeLessThanOrEqual(108);
    }
    expect(search.status).toBe('found');
    expect(search.path.length).toBeGreaterThan(8);
    let previous = from;
    for (const point of search.path) { expect(clear(previous, point)).toBe(true); previous = point; }
    expect(planetDistanceMeters(previous, goal)).toBeLessThan(0.36);
    expect(search.visited).toBeLessThanOrEqual(1536);
  });

  it('does not publish an explored partial path when sealed in or over budget', () => {
    const blocked = createNpcRouteSearch({ x: 0, z: 0 }, { x: 10, z: 0 }, () => false);
    blocked.advance();
    expect(blocked.status).toBe('unreachable');
    expect(blocked.path).toEqual([]);
    const exhausted = createNpcRouteSearch({ x: 0, z: 0 }, { x: 10, z: 0 }, () => true, { maxNodes: 3 });
    exhausted.advance();
    expect(exhausted.status).toBe('budget-exhausted');
    expect(exhausted.path).toEqual([]);
    expect(exhausted.visited).toBeLessThanOrEqual(3);
    const distant = createNpcRouteSearch({ x: 0, z: 0 }, { x: 100, z: 0 }, () => true);
    expect(distant.status).toBe('budget-exhausted');
  });

  it('does not confuse proximity through a barrier with usable access to a goal', () => {
    const sweep = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      for (let t = 0; t <= 1; t += 0.02) {
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (Math.abs(x) < 1.3 && z > 0.35 && z < 0.65) return false;
      }
      return true;
    };
    const goal = { x: 0, z: 1 };
    const search = createNpcRouteSearch({ x: 0, z: 0 }, goal, sweep,
      { arrivalDistance: 1.2, canFinish: point => sweep(point, goal) });
    for (let i = 0; i < 80 && search.status === 'pending'; i++) search.advance();
    expect(search.status).toBe('found');
    expect(search.path.length).toBeGreaterThan(2);
    expect(sweep(search.path.at(-1)!, goal)).toBe(true);
  });

  it('uses physical metre-sized steps near the seam and poles', () => {
    for (const latitude of [0, 85, 89.999, -89.999]) {
      const from = geographicToPlanetPosition(latitude, 179.99999);
      const frame = new PlanetTangentFrame(from);
      const goal = frame.toPlanet({ x: 6, z: 2 });
      const search = createNpcRouteSearch(from, goal, (a, b) => planetDistanceMeters(a, b) < 1.21);
      for (let i = 0; i < 50 && search.status === 'pending'; i++) search.advance();
      expect(search.status).toBe('found');
      expect(planetDistanceMeters(search.path.at(-1)!, goal)).toBeLessThan(0.36);
    }
  });
});
