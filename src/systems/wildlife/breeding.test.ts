import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { isWildlifeState, type AnimalState } from '../../wildlife';
import { createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import { LIVESTOCK_BREEDING_SECONDS, LIVESTOCK_MATURITY_SECONDS, updateLivestockBreeding } from './breeding';

function pen() {
  const piece = (x: number, z: number, rotation: 0 | 1): StructuralPiece =>
    ({ id: `${x},${z}`, x, z, rotation, kind: 'woodFence', y: 1, level: 0, open: false });
  return [
    ...[-2, 0, 2].flatMap(x => [piece(x, -3, 0), piece(x, 3, 0)]),
    ...[-2, 0, 2].flatMap(z => [piece(-3, z, 1), piece(3, z, 1)]),
  ];
}

function sheep(index: number, x: number): AnimalState {
  return { id: `sheep-${index}`, species: 'sheep', x, z: 0, homeX: x, homeZ: 0,
    heading: 0, health: 3, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
}

function fixture() {
  const pieces = pen();
  const animals = [sheep(0, -2), sheep(1, 2)];
  const structures = createStructureCollisionQuery(pieces, []);
  const collision = createWildlifeCollision({
    animals: () => animals,
    player: () => ({ body: { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.3, height: 1.8 }, driving: false }),
    rover: () => null,
    groundY: () => 1,
    obstacles: structures,
  });
  const rover = { x: 100, z: 100 };
  const warnings: string[] = [];
  const update = (dt: number, hidden = new Set<string>()) => updateLivestockBreeding(animals, pieces, hidden,
    () => 1, collision, rover, reason => warnings.push(reason), dt);
  return { pieces, animals, collision, rover, warnings, update };
}

describe('enclosed livestock breeding', () => {
  it('creates one collision-free juvenile after two adults have waited, preserves state and grows it', () => {
    const f = fixture();
    expect(f.update(LIVESTOCK_BREEDING_SECONDS - 1)).toBe(false);
    expect(f.animals).toHaveLength(2);
    expect(f.update(1)).toBe(true);
    expect(f.animals).toHaveLength(3);
    const child = f.animals[2];
    expect(child).toMatchObject({ species: 'sheep', juvenileAge: 0, breedingProgress: 0 });
    expect(f.collision.moveBody({ body: f.collision.animalBody(child), to: f.collision.animalBody(child).pose, dt: 0 }).status).toBe('clear');
    expect(isWildlifeState(JSON.parse(JSON.stringify(f.animals)))).toBe(true);
    expect(f.animals.slice(0, 2).map(animal => animal.breedingProgress)).toEqual([0, 0]);
    f.update(LIVESTOCK_MATURITY_SECONDS);
    expect(child.juvenileAge).toBeUndefined();
    expect(f.animals).toHaveLength(3);
  });

  it('requires a closed finished fence and resets progress when the pen opens', () => {
    const f = fixture();
    f.pieces[0].kind = 'woodGate';
    f.update(400);
    expect(f.animals[0].breedingProgress).toBe(400);
    f.pieces[0].open = true;
    expect(f.update(300)).toBe(false);
    expect(f.animals.map(animal => animal.breedingProgress)).toEqual([0, 0]);
    f.pieces[0].open = false;
    expect(f.update(600, new Set([f.pieces[0].id]))).toBe(false);
    expect(f.animals).toHaveLength(2);
  });

  it('also breeds cows using their larger collision footprint', () => {
    const f = fixture();
    for (const [index, animal] of f.animals.entries()) {
      Object.assign(animal, { id: `cow-${index}`, species: 'cow', health: 4 });
    }
    expect(f.update(600)).toBe(true);
    expect(f.animals[2]).toMatchObject({ species: 'cow', health: 4, juvenileAge: 0 });
  });

  it('requires space, two adults of the same species and an available collision query', () => {
    const f = fixture();
    f.animals[1].juvenileAge = 0;
    f.update(599);
    expect(f.animals).toHaveLength(2);
    f.animals[1].species = 'cow';
    f.animals[1].id = 'cow-0';
    f.animals[1].juvenileAge = undefined;
    f.update(600);
    expect(f.animals).toHaveLength(2);
    f.animals[1] = sheep(1, 2);
    f.animals.push(sheep(2, 0));
    f.update(600);
    expect(f.animals).toHaveLength(3);
    f.animals.pop();
    f.collision.moveBody = request => ({ pose: request.body.pose, travelledM: 0, status: 'incomplete', reason: 'unavailable' });
    expect(f.update(600)).toBe(false);
    expect(f.animals).toHaveLength(2);
    expect(f.warnings).toContain('unavailable');
  });

  it('does not create offspring inside the rover and reports an invalid rover position', () => {
    const f = fixture();
    Object.assign(f.rover, { x: 0, z: 0 });
    expect(f.update(600)).toBe(false);
    expect(f.animals).toHaveLength(2);
    f.rover.x = NaN;
    expect(f.update(2)).toBe(false);
    expect(f.warnings).toContain('unavailable');
  });

  it('respects the global wildlife save limit, including carcasses', () => {
    const f = fixture();
    for (let i = 2; i < 40; i++) f.animals.push({ ...sheep(i, 100 + i * 2), health: 0, carcassAge: 1 });
    expect(f.update(600)).toBe(false);
    expect(f.animals).toHaveLength(40);
    expect(isWildlifeState(f.animals)).toBe(true);
  });

  it('rejects malformed or out-of-range new save fields and accepts old records', () => {
    const old = sheep(0, 0);
    expect(isWildlifeState([old])).toBe(true);
    expect(isWildlifeState([{ ...old, juvenileAge: NaN }])).toBe(false);
    expect(isWildlifeState([{ ...old, juvenileAge: LIVESTOCK_MATURITY_SECONDS }])).toBe(false);
    expect(isWildlifeState([{ ...old, breedingProgress: LIVESTOCK_BREEDING_SECONDS + 1 }])).toBe(false);
    expect(isWildlifeState([{ ...old, id: 'wolf-0', species: 'wolf', juvenileAge: 0 }])).toBe(false);
  });
});
