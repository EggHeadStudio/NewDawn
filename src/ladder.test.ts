import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addPiece, hatchBlocksBody, hatchLidBlocks, isStructuralPiece, pieceBlocks, pieceOffset, pieceProblem, removePiece, type StructuralPiece } from './construction';
import { ladderPassageProblem, ladderPoint, ladderPointBlocked } from './ladder';
import { planPieceRemoval } from './construction-removal';
import { rayIsObstructed, structuralPieceBlocks } from './physics';
import { ConstructionRenderer } from './construction-render';
import { createStructureCollisionQuery, createWildlifeCollision } from './wildlife-collision';

const ladder: StructuralPiece = { id: 'ladder', kind: 'woodLadder', x: 0, z: 0, y: 1, level: 0, rotation: 0, open: false };
const hatch: StructuralPiece = { id: 'hatch', kind: 'hatch', x: 0, z: 0, y: 3.4, level: 1, rotation: 0, open: true };
const landing: StructuralPiece = { id: 'landing', kind: 'floor', x: 0, z: 2, y: 3.4, level: 1, rotation: 0, open: false };

describe('bounded ladder passage', () => {
  it.each([0, 1, 2, 3] as const)('uses the same orientation %i for geometry, clearance, actors and sight', rotation => {
    const oriented = { ...ladder, rotation };
    const lid = { ...hatch, rotation };
    const upper = { ...landing, ...ladderPoint(oriented, 2) };
    expect(isStructuralPiece(oriented)).toBe(true);
    expect(isStructuralPiece(lid)).toBe(true);
    expect(ladderPassageProblem(oriented, [lid, upper])).toBeNull();
    expect(ladderPassageProblem(oriented, [{ ...lid, open: false }, upper])).toBe('Open the hatch first');
    expect(ladderPassageProblem(oriented, [{ ...lid, rotation: ((rotation + 2) % 4) as typeof rotation }, upper])).toMatch(/blocked/);
    const frame = ladderPoint(oriented, 0.78);
    expect(pieceBlocks(oriented, frame.x, 1, frame.z)).toBe(true);
    expect(structuralPieceBlocks(oriented, frame.x, 1, frame.z)).toBe(true);
    // The independently computed floor and frame tops can differ by one float ulp.
    const decimalLadder = { ...oriented, y: 2.9228442903053296 };
    const floorTop = (decimalLadder.y + 2.4) + 0.18;
    expect(pieceBlocks(decimalLadder, frame.x, floorTop, frame.z)).toBe(false);
    expect(pieceBlocks(decimalLadder, frame.x, floorTop - 0.01, frame.z)).toBe(true);
    expect(hatchBlocksBody({ ...lid, y: decimalLadder.y + 2.4, open: false }, 0, floorTop, 0)).toBe(false);
    const hinge = ladderPoint(oriented, -0.98);
    expect(hatchLidBlocks(lid, hinge.x, 3.6, hinge.z)).toBe(true);
    const from = ladderPoint(oriented, -2);
    expect(rayIsObstructed(from.x, 4, from.z, oriented.x, 4, oriented.z, [lid], [])).toBe(true);
    expect(rayIsObstructed(oriented.x, 2, oriented.z, oriented.x, 5, oriented.z, [lid], [])).toBe(false);
    const renderer = new ConstructionRenderer();
    renderer.refresh([lid, oriented]);
    const direction = pieceOffset(rotation, 0, 1);
    const ray = new THREE.Raycaster(new THREE.Vector3(from.x, 4, from.z), new THREE.Vector3(direction.x, 0, direction.z), 0, 2);
    expect(renderer.raycast(ray).some(hit => hit.piece.id === lid.id)).toBe(true);
    const collision = createWildlifeCollision({
      animals: () => [], player: () => ({ body: { id: 'player', pose: { position: { x: 100, z: 100 }, bottomY: 0 },
        radius: 0.3, height: 1.65 }, driving: false }), rover: () => null, groundY: () => 0,
      obstacles: createStructureCollisionQuery([lid], []),
    });
    const moved = collision.moveBody({
      body: { id: 'test', pose: { position: from, bottomY: 3.6 }, radius: 0.35, height: 1.65 },
      to: { position: { x: oriented.x, z: oriented.z }, bottomY: 3.6 }, dt: 1,
    });
    expect(moved.blocker).toBe('structure:hatch:0');
  });

  it('requires an open hatch, a landing and a clear shaft', () => {
    expect(ladderPassageProblem(ladder, [])).toBe('Build a hatch above the ladder');
    expect(ladderPassageProblem(ladder, [{ ...hatch, open: false }, landing])).toBe('Open the hatch first');
    expect(ladderPassageProblem(ladder, [hatch])).toBe('Build a floor on the ladder exit side');
    expect(ladderPassageProblem(ladder, [hatch, landing])).toBeNull();
    expect(ladderPassageProblem(ladder, [{ ...hatch, open: false }, landing], false)).toBeNull();
    const roof: StructuralPiece = { ...hatch, id: 'roof', kind: 'roof', y: 1 };
    expect(ladderPassageProblem(ladder, [hatch, landing, roof])).toBe('Ladder passage is blocked');
    const sloped = { ...roof, automatic: true, roofShape: { style: 'gable' as const, axis: 0 as const, heights: [0, 0.9, 0] as [number, number, number] } };
    expect(ladderPassageProblem(ladder, [hatch, landing, sloped])).toBe('Ladder passage is blocked');
    const solid: StructuralPiece = { ...hatch, kind: 'stoneFloor', id: 'solid' };
    expect(ladderPassageProblem(ladder, [hatch, landing, solid])).toBe('Ladder passage is blocked');
    const stairs: StructuralPiece = { ...ladder, id: 'stairs', kind: 'stairs' };
    expect(ladderPassageProblem(ladder, [hatch, landing, stairs])).toMatch(/blocked/);
    expect(ladderPointBlocked({ x: 0, y: 3, z: -0.98 }, [hatch], ladder)).toBe(true);
  });

  it('charges real materials, blocks its frame and refunds half', () => {
    const stock = { wood: 8, stone: 0, food: 0, water: 0 };
    const iron = { iron: 4 };
    const pieces: StructuralPiece[] = [];
    expect(addPiece(ladder, pieces, { ...stock, wood: 3 }, iron)).toBe(false);
    expect(addPiece({ ...ladder, kind: 'metalLadder' }, pieces, stock, { iron: 3 })).toBe(false);
    expect(pieces).toHaveLength(0);
    expect(addPiece(ladder, pieces, stock, iron)).toBe(true);
    expect(stock.wood).toBe(4);
    expect(pieceBlocks(ladder, 0, 1, 0.78)).toBe(true);
    expect(structuralPieceBlocks(ladder, 0, 1, 0.78)).toBe(true);
    expect(pieceBlocks(ladder, 0, 1, 0.35)).toBe(false);
    expect(pieceProblem({ ...ladder, id: 'metal', kind: 'metalLadder' }, pieces, stock, iron))
      .toBe('Remove the stairs or ladder first');
    expect(planPieceRemoval(ladder.id, pieces, 1, () => 0)).toMatchObject({ ok: false });
    expect(removePiece(ladder.id, pieces, stock, iron)).toBe(true);
    expect(stock.wood).toBe(6);
    expect(addPiece({ ...ladder, id: 'metal', kind: 'metalLadder' }, pieces, stock, iron)).toBe(true);
    expect(iron.iron).toBe(0);
    expect(removePiece('metal', pieces, stock, iron)).toBe(true);
    expect(iron.iron).toBe(2);
  });
});
