import { describe, expect, it } from 'vitest';
import { geographicToPlanetPosition, movePlanetPosition, PLANET_WIDTH, planetCoordinates, planetDistanceMeters } from '../../planet';
import { createVehicleDiscovery, vehicleRegion } from './discovery';
import { findRegionalBoats, hullFits, isBoatFleet } from './boat-motion';
import { findParkedRovers, isParkedRoverList } from './fleet';
import { World } from '../../world';
import { SEA_LEVEL } from '../terrain/sea-surface';

describe('planet-wide vehicle discovery', () => {
  it('uses stable regions at both hemispheres, the seam and poles without revisiting nearby cells every tick', () => {
    for (const [latitude, longitude] of [[0, 0], [60, 25], [-60, -120], [85, 179.999], [-85, -179.999], [90, 0], [-90, 0]]) {
      const position = geographicToPlanetPosition(latitude, longitude);
      const discovery = createVehicleDiscovery();
      const regions = Array.from({ length: 10 }, () => discovery.next(position)).filter(value => value !== undefined);
      expect(regions.length).toBeGreaterThan(0);
      expect(new Set(regions.map(region => region.key)).size).toBe(regions.length);
      expect(vehicleRegion({ x: position.x + PLANET_WIDTH, z: position.z }).key).toBe(vehicleRegion(position).key);
      expect(discovery.next(position)).toBeUndefined();
      const withinRegion = movePlanetPosition(regions[0].anchor, 0, 72);
      discovery.reset();
      for (let scan = 0; scan < 10; scan++) discovery.next(regions[0].anchor);
      expect(vehicleRegion(withinRegion).key).toBe(regions[0].key);
      expect(discovery.next(withinRegion)).toBeDefined();
      const moved = movePlanetPosition(position, 180, 4000);
      expect(discovery.next(moved)).toBeDefined();
      discovery.reset();
      expect(discovery.next(position)).toEqual(regions[0]);
    }
  });

  it('finds ocean hulls with a real distant shore rather than assuming the starting island exists everywhere', () => {
    const position = geographicToPlanetPosition(30, 80);
    const ground = (x: number, z: number) => planetDistanceMeters(position, { x, z }) > 3000 ? 1 : -2;
    const boats = findRegionalBoats(123, position, ground);
    expect(boats).toHaveLength(1);
    expect(hullFits(boats[0], boats[0].yaw, ground)).toBe(true);
    expect(ground(boats[0].shore.x, boats[0].shore.z)).toBeGreaterThan(0);
    expect(planetDistanceMeters(position, boats[0].shore)).toBeGreaterThan(2999);
    expect(findRegionalBoats(123, position, ground)).toEqual(boats);
    expect(findRegionalBoats(123, position, () => 1)).toEqual([]);
    expect(findRegionalBoats(123, position, () => -2)).toEqual([]);
  });

  it('tries a coastal cell edge when the original center candidate is on land', () => {
    const anchor = geographicToPlanetPosition(30, 80);
    const ground = (x: number, z: number) => planetDistanceMeters(anchor, { x, z }) > 220 ? -2 : 1;
    const [boat] = findRegionalBoats(123, anchor, ground);
    expect(boat).toBeDefined();
    expect(hullFits(boat, boat.yaw, ground)).toBe(true);
    expect(ground(boat.shore.x, boat.shore.z)).toBeGreaterThan(SEA_LEVEL);
  });

  it('generates real remote terrain vehicles without streaming a second world into memory', () => {
    const world = new World(1847);
    try {
      const before = [...world.group.children];
      let rovers = 0, boats = 0;
      const survey: number[] = [];
      for (const [latitude, longitude] of [[-60, -150], [60, 25], [85, 40]]) {
        const position = geographicToPlanetPosition(latitude, longitude);
        const region = vehicleRegion(position);
        survey.push(world.heightAt(region.anchor.x, region.anchor.z));
        rovers += findParkedRovers(region.seed, region.anchor, world).length;
        const spawned = findRegionalBoats(region.seed, region.anchor, (x, z) => world.heightAt(x, z));
        boats += spawned.length;
        for (const boat of spawned) {
          expect(hullFits(boat, boat.yaw, (x, z) => world.heightAt(x, z))).toBe(true);
          expect(world.heightAt(boat.shore.x, boat.shore.z)).toBeGreaterThan(SEA_LEVEL);
        }
      }
      expect(rovers).toBeGreaterThan(0);
      expect(boats, `Sampled remote terrain heights: ${survey.join(', ')}`).toBeGreaterThan(0);
      expect(world.group.children).toEqual(before);
    } finally { world.dispose(); }
  });

  it('preserves bounded worldwide fleets and rejects duplicate or malformed procedural identities', () => {
    const point = planetCoordinates(4_000_000, -7_000_000);
    const rover = { ...point, y: 1, yaw: 0, site: '125:821:0' };
    const boat = { ...point, yaw: 0, shore: { x: point.x + 5, z: point.z }, site: '126:821:0' };
    expect(isParkedRoverList(Array.from({ length: 12 }, (_, slot) => ({ ...rover, x: point.x + slot * 90, site: `125:821:${slot}` })))).toBe(true);
    expect(isBoatFleet(Array.from({ length: 12 }, (_, slot) => ({ ...boat, x: point.x + slot * 90, site: `126:821:${slot}` })))).toBe(true);
    expect(isParkedRoverList([rover, { ...rover, x: rover.x + 3 }])).toBe(false);
    expect(isParkedRoverList([{ ...rover, variant: 'pickup' }])).toBe(true);
    expect(isParkedRoverList([{ ...rover, variant: 'prototype' }])).toBe(false);
    expect(isBoatFleet([boat, { ...boat, x: boat.x + 3 }])).toBe(false);
    expect(isBoatFleet([{ ...boat, site: '../../other' }])).toBe(false);
  });
});
