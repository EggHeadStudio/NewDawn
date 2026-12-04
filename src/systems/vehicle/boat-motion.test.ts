import { expect, it } from 'vitest';
import { safeSpawn, World } from '../../world';
import { COASTAL_REPEAT_METERS, SEA_LEVEL, seaDisplacement } from '../terrain/sea-surface';
import { advanceBoatMotion, createBoatMotion, findCoastalBoats, hullFits, hullWavePose, isBoatDeck, isBoatFleet } from './boat-motion';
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

it('turns the +Z bow right for right input, banks into the turn and retains recoverable sideways momentum', () => {
  const input = { throttle: 1, steer: 1, powered: true, pitch: 0, waveRoll: 0, driftSpeed: 0.36 };
  let right = { ...createBoatMotion(), speed: 8 };
  let left = { ...right };
  let rightTurn = 0, leftTurn = 0;
  for (let frame = 0; frame < 60; frame++) {
    const r = advanceBoatMotion(right, input, 1 / 30);
    const l = advanceBoatMotion(left, { ...input, steer: -1 }, 1 / 30);
    rightTurn += r.turn; leftTurn += l.turn;
    right = r; left = l;
  }
  expect(rightTurn).toBeLessThan(-1);
  expect(leftTurn).toBeCloseTo(-rightTurn);
  expect(right.bank).toBeGreaterThan(0.3);
  expect(left.bank).toBeCloseTo(-right.bank);
  expect(right.slipYaw).toBeGreaterThan(0.2);
  expect(right.capsized).toBe(false);
  for (let frame = 0; frame < 120; frame++) right = advanceBoatMotion(right, { ...input, steer: 0 }, 1 / 30);
  expect(Math.abs(right.slipYaw)).toBeLessThan(0.02);
  expect(Math.abs(right.bank)).toBeLessThan(0.12);
  expect(right.capsized).toBe(false);
  const reverse = advanceBoatMotion({ ...createBoatMotion(), speed: -2 }, { ...input, throttle: -1 }, 1 / 30);
  expect(reverse.turn).toBeGreaterThan(0);
});

it('can capsize from repeated fast weaving but not stationary steering or one sustained hard turn', () => {
  const input = { throttle: 1, steer: 1, powered: true, pitch: 0, waveRoll: 0, driftSpeed: 0.36 };
  let weaving = { ...createBoatMotion(), speed: 8 };
  let turning = { ...weaving };
  let stationary = createBoatMotion();
  for (let frame = 0; frame < 360; frame++) {
    weaving = advanceBoatMotion(weaving, { ...input, steer: Math.floor(frame / 24) % 2 ? -1 : 1 }, 1 / 30);
    turning = advanceBoatMotion(turning, input, 1 / 30);
    stationary = advanceBoatMotion(stationary, { ...input, throttle: 0 }, 1 / 30);
  }
  expect(weaving.capsized).toBe(true);
  expect(Math.abs(weaving.bank)).toBeCloseTo(Math.PI);
  expect(weaving.speed).toBeLessThan(0.3);
  expect(turning.capsized).toBe(false);
  expect(stationary.capsized).toBe(false);
  expect(stationary.bank).toBe(0);
  const record = { x: 0, z: 0, yaw: 0, shore: { x: 0, z: 30 }, capsized: true };
  expect(isBoatFleet([record])).toBe(true);
  expect(isBoatDeck({ slot: 0, side: 0, along: 0 }, [record])).toBe(false);
  expect(isBoatFleet([{ ...record, capsized: 'yes' }])).toBe(false);
});
