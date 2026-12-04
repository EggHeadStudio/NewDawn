import { expect, it } from 'vitest';
import { safeSpawn, World } from '../../world';
import { COASTAL_REPEAT_METERS, SEA_LEVEL, seaDisplacement } from '../terrain/sea-surface';
import { findCoastalBoats, hullFits, hullWavePose, isBoatFleet } from './boat-motion';
import { planetDistanceMeters } from '../../planet';

it('scouts real shallow and offshore starts without streaming terrain', () => {
  const world = new World(1847);
  try {
    const ground = (x: number, z: number) => world.heightAt(x, z);
    const spawn = safeSpawn(1847)!;
    const objects = [...world.group.children];
    const boats = findCoastalBoats(1847, spawn, ground);
    expect(boats.length).toBeGreaterThanOrEqual(2);
    expect(isBoatFleet(boats)).toBe(true);
    expect(findCoastalBoats(1847, spawn, ground)).toEqual(boats);
    expect(planetDistanceMeters(boats[0], boats[0].shore)).toBeLessThan(3.2);
    expect(planetDistanceMeters(boats[1], boats[1].shore)).toBeGreaterThan(20);
    for (const boat of boats) {
      expect(hullFits(boat, boat.yaw, ground)).toBe(true);
      expect(ground(boat.shore.x, boat.shore.z)).toBeGreaterThan(SEA_LEVEL);
    }
    expect(world.group.children).toEqual(objects);
  } finally { world.dispose(); }
});

it('uses the rendered depth-dependent swell to move and tilt the hull instead of only its shader', () => {
  const heights = (depth: number, storm: number) => Array.from({ length: 60 }, (_, i) =>
    seaDisplacement(15, -12, depth, i * 0.4, 1, storm));
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  expect(span(heights(2.4, 0))).toBeLessThan(0.09);
  expect(span(heights(0.6, 1))).toBeLessThan(0.11);
  expect(span(heights(2.4, 1))).toBeGreaterThan(1.4);
  expect(seaDisplacement(15, -12, 12, 0.4, 1, 1)).toBeCloseTo(
    seaDisplacement(15 + COASTAL_REPEAT_METERS, -12, 12, 0.4, 1, 1), 10);
  const boat = hullWavePose({ x: 0, z: 0 }, 0, (x, z) => 0.5 + x * 0.2 + z * 0.16);
  expect(boat.y).toBeCloseTo(0.5);
  expect(boat.pitch).toBeLessThan(-0.15);
  expect(boat.roll).toBeGreaterThan(0.19);
});
