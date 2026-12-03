import { describe, expect, it } from 'vitest';
import { geographicDistanceMeters } from '../../geography';
import { formatAtlasDistance, measureAtlasRoute } from './measurement';

describe('Atlas route measurement', () => {
  it('sums the actual segments, including the dateline and poles', () => {
    const points = [
      { latitude: 0, longitude: 179.9 }, { latitude: 0, longitude: -179.9 },
      { latitude: 90, longitude: -179.9 },
    ];
    const route = measureAtlasRoute(points);
    expect(route.segments).toHaveLength(2);
    expect(route.segments[0]).toBeCloseTo(geographicDistanceMeters(points[0], points[1]));
    expect(route.total).toBeCloseTo(route.segments[0] + route.segments[1]);
    expect(route.segments[0]).toBeLessThan(25000);
  });

  it('handles short and empty routes', () => {
    expect(measureAtlasRoute([])).toEqual({ segments: [], total: 0 });
    expect(measureAtlasRoute([{ latitude: 0, longitude: 0 }])).toEqual({ segments: [], total: 0 });
    expect(formatAtlasDistance(23.4)).toBe('23 m');
    expect(formatAtlasDistance(1234)).toBe('1.23 km');
  });
});
