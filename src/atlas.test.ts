import { describe, expect, it } from 'vitest';
import { atlasBiomeAtCell, atlasBiomeColors } from './atlas';
import { ATLAS_TILE_SIZE, AtlasDetailCache, MAX_ATLAS_DETAIL_TILES, MAX_ATLAS_ZOOM,
  atlasDetailLevel, atlasPointAt, atlasTileSamplePosition, sampleAtlasTile, visibleAtlasTiles } from './atlas-detail';
import { AtlasGesture } from './atlas-gesture';
import { findAtlasLanding } from './atlas-landing';
import { geographicDistanceMeters, isAtlasState } from './geography';
import { geographicToPlanetPosition, planetPositionToGeographic } from './planet';
import { biomeAt } from './world';

describe('shared Atlas geography', () => {
  it('uses the world generator biome at each geographic cell and refreshes for another seed', () => {
    const projected = geographicToPlanetPosition(0.5, 0.5);
    expect(atlasBiomeAtCell(0, 0, 1847)).toBe(biomeAt(projected.x, projected.z, 1847));

    const otherSeedBiome = biomeAt(projected.x, projected.z, 42);
    expect(atlasBiomeAtCell(0, 0, 42)).toBe(otherSeedBiome);
  });

  describe('progressive Atlas', () => {
    it('resolves increasingly fine tiles and wraps the dateline without extending past the poles', () => {
      const tiles = visibleAtlasTiles(0, 179.9, 8);
      const columns = new Set(tiles.map(tile => tile.x));
      expect(columns.has(0)).toBe(true);
      expect(columns.has(2 ** tiles[0].level - 1)).toBe(true);
      expect(atlasPointAt(0, 179.9, 8, 1, 0.5)!.longitude).toBeCloseTo(-157.6, 6);
      expect(atlasPointAt(90, 0, 8, 0.5, 0)).toBeNull();
      expect(atlasPointAt(91, 0, 8, 0.5, 0.6)).toBeNull();
      expect(visibleAtlasTiles(91, 0, 8)).toEqual([]);
      expect(atlasDetailLevel(1024)).toBeGreaterThan(atlasDetailLevel(1));
      for (const zoom of [1, 1.99, 2, 4, 1024, MAX_ATLAS_ZOOM]) {
        expect(visibleAtlasTiles(20.123, 140.456, zoom).length).toBeLessThan(MAX_ATLAS_DETAIL_TILES);
      }
    });

    it('samples edited terrain incrementally and fails on unavailable heights', () => {
      const tile = new AtlasDetailCache().get(1, 0, 0, 1847);
      const calls: { x: number; z: number }[] = [];
      expect(sampleAtlasTile(tile, 1847, 1, (x, z) => { calls.push({ x, z }); return -2; })).toBe(1);
      const point = atlasTileSamplePosition(tile, 0);
      expect(calls).toEqual([geographicToPlanetPosition(point.latitude, point.longitude)]);
      const ocean = atlasBiomeColors.ocean.match(/[0-9a-f]{2}/gi)!.map(value => Number.parseInt(value, 16));
      expect([...tile.pixels.slice(0, 4)]).toEqual([...ocean.map(value => Math.round(value - 2.4)), 255]);
      expect(tile.pixels[7]).toBe(0);
      expect(() => sampleAtlasTile(tile, 1847, 1, () => Number.NaN)).toThrow('Atlas terrain sample is unavailable');
      expect(tile.completed).toBe(1);
      expect(sampleAtlasTile(tile, 1847, ATLAS_TILE_SIZE ** 2, () => 1)).toBe(ATLAS_TILE_SIZE ** 2 - 1);
    });

    it('bounds the tile cache, retains recently used tiles, and separates seeds', () => {
      const cache = new AtlasDetailCache();
      const first = cache.get(10, 0, 0, 1);
      const retained = cache.get(10, 1, 0, 1);
      for (let x = 2; x < MAX_ATLAS_DETAIL_TILES; x++) cache.get(10, x, 0, 1);
      expect(cache.get(10, 1, 0, 1)).toBe(retained);
      cache.get(10, MAX_ATLAS_DETAIL_TILES, 0, 1);
      expect(cache.size).toBe(MAX_ATLAS_DETAIL_TILES);
      expect(cache.get(10, 0, 0, 1)).not.toBe(first);
      expect(cache.get(10, 1, 0, 2)).not.toBe(retained);
      expect(cache.size).toBe(1);
    });

    it('distinguishes a destination tap from dragging, pinching and cancelled extra contacts', () => {
      const gesture = new AtlasGesture();
      gesture.start(1, 100, 100);
      gesture.move(1, 103, 104);
      expect(gesture.end(1)).toEqual({ kind: 'select', point: { x: 103, y: 104 } });
      gesture.start(1, 100, 100);
      expect(gesture.move(1, 110, 100)).toEqual({ kind: 'pan', dx: 10, dy: 0 });
      expect(gesture.end(1)).toBeNull();
      gesture.start(1, 80, 100);
      gesture.start(2, 120, 100);
      expect(gesture.move(2, 140, 100)).toEqual({
        kind: 'pinch', from: { x: 100, y: 100 }, to: { x: 110, y: 100 }, scale: 1.5,
      });
      gesture.start(3, 150, 100);
      expect(gesture.end(1)).toBeNull();
      expect(gesture.end(2)).toBeNull();
      expect(gesture.end(3, true)).toBeNull();
    });

    it('finds the nearest checked landing and refuses incomplete collision data', () => {
      const destination = planetPositionToGeographic(20000, 30000);
      const landing = findAtlasLanding(destination, point =>
        geographicDistanceMeters(point, destination) < 1.5 ? { status: 'blocked' }
          : { status: 'clear', surface: { altitude: -0.26, water: true } });
      expect(landing.status).toBe('clear');
      if (landing.status !== 'clear') throw new Error('Expected landing');
      expect(geographicDistanceMeters(landing.position, destination)).toBeCloseTo(2, 3);
      expect(landing.water).toBe(true);
      expect(findAtlasLanding(destination, () => ({ status: 'unavailable' }))).toEqual({ status: 'unavailable' });
      expect(findAtlasLanding(destination, () => ({ status: 'blocked' }))).toEqual({ status: 'blocked' });
      expect(findAtlasLanding({ ...destination, latitude: Number.NaN }, () => {
        throw new Error('Invalid destinations must not be probed');
      })).toEqual({ status: 'unavailable' });
    });

    it('preserves legacy Atlas state and validates optional zoom and return metadata', () => {
      const legacy = { explored: ['4/8/8'], markers: [], zoom: 12, centerLatitude: 4, centerLongitude: -179, level: 'region' };
      const returnPosition = planetPositionToGeographic(20000, -30000, 4.8);
      expect(isAtlasState(legacy)).toBe(true);
      expect(isAtlasState({ ...legacy, detailZoom: MAX_ATLAS_ZOOM, returnPosition })).toBe(true);
      for (const detailZoom of [0, MAX_ATLAS_ZOOM + 1, Infinity, NaN, '4']) {
        expect(isAtlasState({ ...legacy, detailZoom })).toBe(false);
      }
      expect(isAtlasState({ ...legacy, returnPosition: { ...returnPosition, latitude: 91 } })).toBe(false);
    });
  });
});
