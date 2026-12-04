import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { AnimalState } from '../../wildlife';
import { geographicToPlanetPosition, PlanetTangentFrame } from '../../planet';
import { pieceOffset } from '../../construction';
import { enemyBodySize } from '../aliens/variants';
import { gateClearance } from './gate-clearance';

const gate: StructuralPiece = { id: 'gate', kind: 'woodGate', x: 0, z: 1, y: 0, level: 0, rotation: 0, open: false };
const sheep: AnimalState = { id: 'sheep-0', species: 'sheep', x: 0, z: 0.5, homeX: 0, homeZ: 0.5,
  heading: 0, health: 3, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };

describe('gate swing clearance', () => {
  it('keeps a door open when only the larger alien reaches its swept volume', () => {
    const door: StructuralPiece = { ...gate, kind: 'door', open: true };
    const position = { x: 0, y: 0, z: 1.63 };
    const collision = { animalBody: vi.fn() };
    expect(gateClearance(door, [{ position, ...enemyBodySize('alien', 'small') }], [], collision)).toBeNull();
    expect(gateClearance(door, [{ position, ...enemyBodySize('alien', 'giant') }], [], collision)).toBe('blocked');
  });

  it.each([0, 1] as const)('checks the rotated sweep and a rover at high latitude, rotation %i', rotation => {
    const position = geographicToPlanetPosition(80, 179.99999);
    const frame = new PlanetTangentFrame(position);
    const rotated = { ...gate, ...position, rotation };
    const point = (x: number, z: number) => frame.toPlanet(pieceOffset(rotation, x, z));
    const collision = { animalBody: vi.fn() };
    const animal = { ...sheep, ...point(0, -0.5) };
    const actor = (x: number, z: number, radius = 0.35) => ({
      position: { ...point(x, z), y: 0 }, radius, height: 1.8,
    });
    expect(gateClearance(rotated, [actor(0, -0.5)], [], collision)).toBe('blocked');
    expect(gateClearance(rotated, [actor(0, 2.5)], [], collision)).toBeNull();
    expect(gateClearance(rotated, [actor(0, 1, 1.5)], [], collision)).toBe('blocked');
    collision.animalBody.mockReturnValue({ id: 'animal:sheep-0',
      pose: { position: animal, bottomY: 0 }, radius: 0.4, height: 1 });
    expect(gateClearance(rotated, [], [animal], collision)).toBe('blocked');
  });

  it('protects actors in the swept sector while allowing the other side and upper floors', () => {
    const collision = { animalBody: vi.fn() };
    const actor = (x: number, y: number, z: number) => ({ position: { x, y, z }, radius: 0.35, height: 1.8 });
    expect(gateClearance(gate, [actor(0, 0, 0.5)], [], collision)).toBe('blocked');
    expect(gateClearance(gate, [actor(0, 0, 2.5)], [], collision)).toBeNull();
    expect(gateClearance(gate, [actor(0, 3, 0.5)], [], collision)).toBeNull();
    expect(gateClearance(gate, [actor(0, NaN, 0.5)], [], collision)).toBe('unavailable');
  });

  it('protects living animals by their actual collision body and fails closed on unknown ground', () => {
    const collision = { animalBody: vi.fn(() => ({
      id: 'animal:sheep-0', pose: { position: { x: sheep.x, z: sheep.z }, bottomY: 0 }, radius: 0.4, height: 1,
    })) };
    expect(gateClearance(gate, [], [sheep], collision)).toBe('blocked');
    collision.animalBody.mockReturnValueOnce({
      id: 'animal:sheep-0', pose: { position: { x: sheep.x, z: sheep.z }, bottomY: NaN }, radius: 0.4, height: 1,
    });
    expect(gateClearance(gate, [], [sheep], collision)).toBe('unavailable');
    expect(gateClearance(gate, [], [{ ...sheep, health: 0, carcassAge: 1 }], collision)).toBeNull();
  });

  it.each([0, 1] as const)('protects a full-height door swing at high latitude, rotation %i', rotation => {
    const position = geographicToPlanetPosition(80, 179.99999);
    const frame = new PlanetTangentFrame(position);
    const door: StructuralPiece = { ...gate, ...position, kind: 'metalDoor', rotation, open: true };
    const point = (x: number, z: number) => frame.toPlanet(pieceOffset(rotation, x, z));
    const actor = (x: number, y: number, z: number) => ({ position: { ...point(x, z), y }, radius: 0.35, height: 1.8 });
    const collision = { animalBody: vi.fn() };
    expect(gateClearance(door, [actor(0, 0, 0)], [], collision)).toBe('blocked');
    expect(gateClearance(door, [actor(-0.725, 0, -0.8)], [], collision)).toBe('blocked');
    expect(gateClearance(door, [actor(0, 0, 1)], [], collision)).toBeNull();
    expect(gateClearance(door, [actor(0, 3, 0)], [], collision)).toBeNull();
    const animal = { ...sheep, ...point(0, 0) };
    collision.animalBody.mockReturnValue({ id: 'animal:sheep-0',
      pose: { position: animal, bottomY: 0 }, radius: 0.4, height: 1 });
    expect(gateClearance(door, [], [animal], collision)).toBe('blocked');
    collision.animalBody.mockReturnValueOnce({ id: 'animal:sheep-0',
      pose: { position: animal, bottomY: NaN }, radius: 0.4, height: 1 });
    expect(gateClearance(door, [], [animal], collision)).toBe('unavailable');
    expect(gateClearance(door, [], [{ ...animal, health: 0, carcassAge: 1 }], collision)).toBeNull();
  });
});
