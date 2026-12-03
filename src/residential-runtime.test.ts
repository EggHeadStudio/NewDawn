import { describe, expect, it } from 'vitest';
import { FLOOR_HEIGHT, type StructuralPiece } from './construction';
import { createRoofRuntime } from './systems/construction/roof-runtime';
import { createResidenceRuntime } from './systems/ownership/runtime';
import { indexResidentialShelter } from './systems/ownership/residential-shelter';
import type { RoofRequest } from './roof';

function piece(id: string, kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 0): StructuralPiece {
  return { id, kind, x, z, y: 2, level: 0, rotation, open: false };
}

function extension() {
  return [
    { ...piece('floor-a', 'floor', 0, 0), owner: 'player' as const }, piece('roof-a', 'roof', 0, 0),
    piece('floor-b', 'floor', 2, 0),
    piece('north-a', 'wall', 0, -1), piece('north-b', 'wall', 2, -1),
    piece('south-a', 'wall', 0, 1), piece('south-b', 'wall', 2, 1),
    piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 3, 0, 1),
  ];
}

type Runtime = {
  reconcileRoofs(request: RoofRequest): string | null;
  confirmRoof(): string;
  propagateNearbyOwnership(piece: StructuralPiece, indexed?: ReturnType<typeof indexResidentialShelter>): boolean;
};

function runtime(structures: StructuralPiece[], wood: number) {
  const ownership = createResidenceRuntime({ structures, revision: 0, playerPosition: { x: 0, y: 2.18, z: 0 } });
  let roofId = 0;
  let answer: ((accepted: boolean) => void) | null = null;
  let lastMessage = '';
  const roof = createRoofRuntime({
    structures, resources: { wood, stone: 0, food: 0, water: 0 }, mineralInventory: { clay: 0 },
    pendingRoofs: new Map(), autoRoof: true, roofStyle: 'flat', roofAxis: 'auto',
    constructionStages: { startPiece() {} }, newPieceId: () => `automatic-${++roofId}`,
    propagateNearbyOwnership: ownership.propagateNearbyOwnership,
    refreshConstruction() {}, updatePlacement() {}, updateResources() {},
    requestConfirmation(callback) { answer = callback; return true; },
    toast(message) { lastMessage = message; }, async saveGame() { return true; },
  });
  return { reconcileRoofs: roof.reconcileRoofs, confirmRoof() {
    if (!answer) throw new Error('No roof confirmation');
    const callback = answer;
    answer = null;
    callback(true);
    return lastMessage;
  }, propagateNearbyOwnership: ownership.propagateNearbyOwnership } satisfies Runtime;
}

describe('residential ownership after structural completion', () => {
  it('discards the cached index after a world reset even if the revision is reused', () => {
    let structures: StructuralPiece[] = [];
    const runtime = createResidenceRuntime({
      get structures() { return structures; }, revision: 0, playerPosition: { x: 0, y: 2.18, z: 0 },
    });
    const initial = runtime.currentResidenceIndex();
    structures = extension();
    expect(runtime.currentResidenceIndex()).not.toBe(initial);
    const second = runtime.currentResidenceIndex();
    structures.push(piece('roof-b', 'roof', 2, 0));
    expect(runtime.currentResidenceIndex()).not.toBe(second);
    expect(runtime.currentResidence()).toMatchObject({ status: 'complete', owner: 'player' });
  });
  it('refreshes its cached index on construction revision and inspects the live player position', () => {
    const pieces = [
      { ...piece('floor', 'floor', 0, 0), owner: 'player' as const }, piece('roof', 'roof', 0, 0),
      piece('north', 'wall', 0, -1), piece('south', 'wall', 0, 1),
      piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 1, 0, 1),
    ];
    let revision = 0;
    let playerPosition = { x: 0, y: 2.18, z: 0 };
    const ownership = createResidenceRuntime({
      structures: pieces,
      get revision() { return revision; },
      get playerPosition() { return playerPosition; },
    });
    const initial = ownership.currentResidenceIndex();
    expect(ownership.currentResidenceIndex()).toBe(initial);
    expect(ownership.currentResidence()).toMatchObject({ status: 'complete', owner: 'player' });
    playerPosition = { x: 100, y: 2.18, z: 0 };
    expect(ownership.currentResidence().status).toBe('not-residence');
    pieces.splice(1, 1);
    revision++;
    playerPosition = { x: 0, y: 2.18, z: 0 };
    expect(ownership.currentResidenceIndex()).not.toBe(initial);
    expect(ownership.currentResidence().status).toBe('not-residence');
  });

  it('propagates ownership when a deferred automatic roof completes an extension', () => {
    const pieces = extension();
    const game = runtime(pieces, 2);
    game.reconcileRoofs({ y: 2, level: 0 });
    expect(game.confirmRoof()).toContain('Room roofed');
    expect(pieces.find(item => item.id === 'floor-b')?.owner).toBe('player');
  });

  it('propagates for a completed room even when another room still needs roof materials', () => {
    const pieces = extension();
    pieces.push(piece('shared-frame', 'doorframe', 1, 0, 1), piece('shared-door', 'door', 1, 0, 1),
      piece('floor-c', 'floor', 4, 0), piece('north-c', 'wall', 4, -1), piece('south-c', 'wall', 4, 1),
      piece('east-c', 'wall', 5, 0, 1));
    const game = runtime(pieces, 2);
    game.reconcileRoofs({ y: 2, level: 0 });
    expect(game.confirmRoof()).toContain('need 2 wood');
    expect(pieces.find(item => item.id === 'floor-b')?.owner).toBe('player');
    expect(pieces.find(item => item.id === 'floor-c')?.owner).toBeUndefined();
  });

  it('does not overwrite conflicting owners when automatic roofing completes', () => {
    const pieces = extension();
    pieces.find(item => item.id === 'floor-b')!.owner = 'leena';
    const game = runtime(pieces, 2);
    game.reconcileRoofs({ y: 2, level: 0 });
    expect(game.confirmRoof()).toContain('Room roofed');
    expect(pieces.find(item => item.id === 'floor-a')?.owner).toBe('player');
    expect(pieces.find(item => item.id === 'floor-b')?.owner).toBe('leena');
  });

  it('propagates when an upper floor provides the missing cover below', () => {
    const pieces = extension();
    const upper = { ...piece('upper', 'floor', 2, 0), y: 2 + FLOOR_HEIGHT, level: 1 };
    pieces.push(upper);
    const game = runtime(pieces, 0);
    expect(game.propagateNearbyOwnership(upper, indexResidentialShelter(pieces))).toBe(true);
    expect(pieces.find(item => item.id === 'floor-b')?.owner).toBe('player');
  });
});
