import { describe, expect, it } from 'vitest';
import { rayIsObstructed, resolveActorMove, resolvePlanetActorMove, structuralPieceBlocks } from './physics';
import type { StructuralPiece } from './construction';
import { geographicToPlanetPosition, movePlanetPosition, PlanetTangentFrame } from './planet';

const wall: StructuralPiece = { id: 'wall', kind: 'wall', x: 0, z: 2, y: 1, level: 0, rotation: 0, open: false };
const door: StructuralPiece = { id: 'door', kind: 'door', x: 0, z: 2, y: 1, level: 0, rotation: 0, open: false };

describe('unified collision', () => {
  it('transmits only vision through glazed apertures, never physical rays or opaque surrounds', () => {
    const frame: StructuralPiece = { ...wall, kind: 'windowframe' };
    const pane: StructuralPiece = { ...wall, id: 'pane', kind: 'window' };
    const ray = (x: number, y: number, pieces: StructuralPiece[], vision = false) =>
      rayIsObstructed(x, y, 0, x, y, 4, pieces, [], { purpose: vision ? 'vision' : 'physical' });
    expect(ray(0.2, 2.3, [frame, pane], true)).toBe(false);
    expect(ray(0.2, 2.3, [frame, pane])).toBe(true);
    for (const [x, y] of [[0.8, 2.3], [0.2, 1.5], [0.2, 3.1]]) {
      expect(ray(x, y, [frame, pane], true)).toBe(true);
    }
    const reinforced: StructuralPiece = { ...pane, kind: 'reinforcedWindow' };
    expect(ray(0.2, 2.3, [frame, reinforced], true)).toBe(false);
    expect(ray(0, 2.3, [frame, reinforced], true)).toBe(true);
    expect(ray(0.2, 2.43, [frame, reinforced], true)).toBe(true);
    expect(ray(0.2, 2.3, [frame, reinforced])).toBe(true);
    for (const kind of ['wall', 'stoneWall', 'metalDoor'] as const) {
      expect(ray(0.2, 2.3, [{ ...wall, kind }], true)).toBe(true);
      expect(ray(0.2, 2.3, [frame, pane, { ...wall, kind, z: 3 }], true)).toBe(true);
    }
  });
  it.each(['woodGate', 'metalGate'] as const)('blocks living bodies and sight at the actual %s leaf position', kind => {
    const gate = { ...wall, kind };
    expect(structuralPieceBlocks(gate, 0, 1, 2)).toBe(true);
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [gate], [])).toBe(true);
    gate.open = true;
    expect(structuralPieceBlocks(gate, 0, 1, 2)).toBe(false);
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [gate], [])).toBe(false);
    expect(structuralPieceBlocks(gate, -0.98, 1, 1)).toBe(true);
    expect(rayIsObstructed(-2, 1.5, 1, 0, 1.5, 1, [gate], [])).toBe(true);
  });

  it('detects an open gate leaf at high latitude across the broad phase', () => {
    const position = geographicToPlanetPosition(80, 179.99999);
    const frame = new PlanetTangentFrame(position);
    const gate: StructuralPiece = { ...wall, ...position, kind: 'woodGate', open: true };
    const from = frame.toPlanet({ x: -2.2, z: -1 });
    const to = frame.toPlanet({ x: -1.05, z: -1 });
    expect(resolvePlanetActorMove(from.x, from.z, to.x, to.z, gate.y, [gate], []).blocked).toBe(true);
  });

  it('blocks solid walls and actors but allows open doors', () => {
    expect(structuralPieceBlocks(wall, 0, 2, 2, 0.35)).toBe(true);
    expect(resolveActorMove(0, 0, 0, 1.8, 1, [wall], []).blocked).toBe(true);
    expect(structuralPieceBlocks({ ...door, open: true }, 0, 2, 2, 0.35)).toBe(false);
  });

  it.each(['door', 'metalDoor'] as const)('blocks the swung %s leaf while leaving its doorway clear', kind => {
    const opened: StructuralPiece = { ...door, kind, open: true };
    expect(structuralPieceBlocks(opened, 0, 1, 2)).toBe(false);
    expect(structuralPieceBlocks(opened, -0.725, 1, 1.3)).toBe(true);
    expect(rayIsObstructed(-2, 1.5, 1.3, 0, 1.5, 1.3, [opened], [])).toBe(true);
    const position = geographicToPlanetPosition(80, 179.99999);
    const frame = new PlanetTangentFrame(position);
    const high = { ...opened, ...position };
    const from = frame.toPlanet({ x: -2, z: -0.7 });
    const to = frame.toPlanet({ x: -0.8, z: -0.7 });
    expect(resolvePlanetActorMove(from.x, from.z, to.x, to.z, high.y, [high], []).blocked).toBe(true);
  });

  it('uses line of sight and building obstructions consistently', () => {
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [wall], [])).toBe(true);
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [{ ...door, open: true }], [])).toBe(false);
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [], [{ kind: 'storage', x: 0, z: 2, y: 0 }])).toBe(true);
  });

  it('blocks posts and elevated beams at their actual height', () => {
    const post: StructuralPiece = { ...wall, kind: 'woodPost', x: 1, z: 1 };
    const beam: StructuralPiece = { ...wall, kind: 'woodBeam', x: 0, z: 1 };
    expect(resolveActorMove(0, 0, 1, 1, 1, [post], []).blocked).toBe(true);
    expect(resolveActorMove(0, 0, 0, 1, 1, [beam], []).blocked).toBe(false);
    expect(resolveActorMove(0, 0, 0, 1, 2, [beam], []).blocked).toBe(true);
    expect(rayIsObstructed(0, 2, 1, 2, 2, 1, [post], [])).toBe(true);
    expect(rayIsObstructed(0, 2, 0, 0, 2, 2, [beam], [])).toBe(false);
    expect(rayIsObstructed(0, 3.3, 0, 0, 3.3, 2, [beam], [])).toBe(true);
    expect(rayIsObstructed(0, 0, 1, 2, 4, 1, [post], [])).toBe(true);
    expect(rayIsObstructed(0, 0, 1, 2, 1, 1, [post], [])).toBe(false);
    expect(resolveActorMove(0, 0, 1, 1, 1, [{ ...post, kind: 'metalPost' }], []).blocked).toBe(true);
    expect(rayIsObstructed(0, 3.3, 0, 0, 3.3, 2, [{ ...beam, kind: 'metalBeam' }], [])).toBe(true);
  });

  it('blocks sight and projectiles through a closed hatch, not through its open hole', () => {
    const hatch: StructuralPiece = { ...wall, kind: 'hatch', y: 2, x: 0, z: 0, level: 1 };
    expect(rayIsObstructed(0, 1, 0, 0, 3, 0, [hatch], [])).toBe(true);
    expect(rayIsObstructed(0, 1, 0, 0, 3, 0, [{ ...hatch, open: true }], [])).toBe(false);
    expect(rayIsObstructed(2, 1, 0, 2, 3, 0, [hatch], [])).toBe(false);
    const open = { ...hatch, open: true };
    expect(rayIsObstructed(0, 3, -2, 0, 3, 0, [open], [])).toBe(true);
    expect(structuralPieceBlocks(open, 0, 2.5, -0.98)).toBe(true);
    expect(structuralPieceBlocks(open, 0, 2.5, 0)).toBe(false);
  });
  it.each([
    ['woodFenceLow', 'woodFence'], ['metalFenceLow', 'metalFence'], ['stoneBarrierLow', 'stoneBarrier'],
  ] as const)('uses the actual height of %s and %s for collision and sight', (low, tall) => {
    const short = { ...wall, kind: low };
    const full = { ...wall, kind: tall };
    expect(resolveActorMove(0, 0, 0, 1.8, 1, [short], []).blocked).toBe(true);
    expect(rayIsObstructed(0, 1.5, 0, 0, 1.5, 4, [short], [])).toBe(true);
    expect(rayIsObstructed(0, 2.5, 0, 0, 2.5, 4, [short], [])).toBe(false);
    expect(rayIsObstructed(0, 2.5, 0, 0, 2.5, 4, [full], [])).toBe(true);
  });

  it('detects wall crossings away from the segment midpoint and permits clear paths and doorframes', () => {
    expect(rayIsObstructed(0.8, 2, 1, 0.8, 2, 10, [wall], [])).toBe(true);
    expect(rayIsObstructed(0, 2, 0, 0, 2, 1, [wall], [])).toBe(false);
    const frame: StructuralPiece = { ...wall, kind: 'doorframe' };
    expect(rayIsObstructed(0, 2, 1, 0, 2, 3, [frame], [])).toBe(false);
    expect(rayIsObstructed(0.85, 2, 1, 0.85, 2, 3, [frame], [])).toBe(true);
    expect(rayIsObstructed(0, 2, 2.8, 4, 2, 2.8, [{ ...wall, rotation: 1 }], [])).toBe(true);
    expect(structuralPieceBlocks(wall, 0.8, 2, 2)).toBe(true);
    expect(structuralPieceBlocks(wall, 0, 2, 0.8)).toBe(false);
  });

  it('resolves actor collision in local tangent meters at high latitude', () => {
    const origin = geographicToPlanetPosition(60, 0);
    const obstacle = movePlanetPosition(origin, 90, 1.5);
    const target = movePlanetPosition(origin, 90, 3);
    const building = { kind: 'lamp', x: obstacle.x, z: obstacle.z, y: 0 };
    expect(resolveActorMove(origin.x, origin.z, target.x, target.z, 0, [], [building]).blocked).toBe(false);
    expect(resolvePlanetActorMove(origin.x, origin.z, target.x, target.z, 0, [], [building])).toEqual({
      x: origin.x, z: origin.z, blocked: true,
    });

    const wallPosition = movePlanetPosition(origin, 90, 2);
    const wallTarget = movePlanetPosition(origin, 90, 2.4);
    const highLatitudeWall = { ...wall, x: wallPosition.x, z: wallPosition.z, y: 0, rotation: 1 as const };
    expect(resolveActorMove(origin.x, origin.z, wallTarget.x, wallTarget.z, 0, [highLatitudeWall], []).blocked).toBe(false);
    expect(resolvePlanetActorMove(origin.x, origin.z, wallTarget.x, wallTarget.z, 0, [highLatitudeWall], []).blocked).toBe(true);
  });

  it('does not project antipodal structures or buildings onto the actor', () => {
    const origin = geographicToPlanetPosition(0, 0);
    const opposite = geographicToPlanetPosition(0, -180);
    const target = movePlanetPosition(origin, 90, 0.1);
    const farWall: StructuralPiece = { ...wall, ...opposite, y: 0 };
    const farBuilding = { kind: 'lamp', ...opposite, y: 0 };
    expect(resolvePlanetActorMove(origin.x, origin.z, target.x, target.z, 0, [farWall], []).blocked).toBe(false);
    expect(resolvePlanetActorMove(origin.x, origin.z, target.x, target.z, 0, [], [farBuilding]).blocked).toBe(false);
  });

});
