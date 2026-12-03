import { describe, expect, it } from 'vitest';
import { addPiece, enclosedCells, excavatedPlacementClear, floorBlocksBody, floorBlocksMove, floorCeiling, floorSurface, hatchBlocksBody, hatchCeiling, isStructuralPiece, pieceBlocks, pieceProblem, pieceRemovalProblem, removePiece, replacePiece, replacementProblem, snapPiece, suggestFloorEdge, workerFloorBlocksMove, type PieceKind, type StructuralPiece } from './construction';
import type { Inventory } from './gameplay';

function piece(kind: PieceKind, x = 0, z = 1, y = 2, level = 0): StructuralPiece {
  return { id: `${kind}-${x}-${z}-${level}`, kind, x, z, y, level, rotation: 0, open: false };
}
function inventory(): Inventory { return { wood: 12, stone: 0, food: 0, water: 0 }; }

describe('modular construction', () => {
  it('requires a frame and four iron for a metal door and protects the frame', () => {
    const door = piece('metalDoor');
    const frame = piece('doorframe');
    const stock = inventory();
    const metals = { iron: 4 };
    const pieces: StructuralPiece[] = [];
    expect(pieceProblem(door, pieces, stock, metals)).toBe('Build a door frame first');
    expect(addPiece(frame, pieces, stock, metals)).toBe(true);
    expect(pieceProblem(door, pieces, stock, { iron: 3 })).toBe('Need 4 iron ingots');
    expect(addPiece(door, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(0);
    expect(pieceBlocks(door, 0, 2, 1)).toBe(true);
    expect(pieceProblem(piece('door'), pieces, stock, metals)).toBe('That slot is occupied');
    expect(removePiece(frame.id, pieces, stock, metals)).toBe(false);
    door.open = true;
    expect(pieceBlocks(door, 0, 2, 1)).toBe(false);
    expect(isStructuralPiece(JSON.parse(JSON.stringify(door)))).toBe(true);
    expect(removePiece(door.id, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(2);
  });

  it.each(['woodTable', 'woodBench'] as const)('pays for, rotates, walks through and removes a %s', kind => {
    const furniture = { ...piece(kind, 0, 0), rotation: 3 as const };
    const floor = piece('floor', 0, 0);
    const pieces = [floor];
    const stock = inventory();
    expect(isStructuralPiece(JSON.parse(JSON.stringify(furniture)))).toBe(true);
    expect(addPiece(furniture, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(kind === 'woodTable' ? 8 : 10);
    expect(pieceBlocks(furniture, 0, 2, 0)).toBe(false);
    expect(pieceProblem(piece(kind === 'woodTable' ? 'woodBench' : 'woodTable', 0, 0), pieces, stock)).toBe('That slot is occupied');
    expect(pieceProblem(piece('stairs', 0, 0), pieces, stock)).toBe('That slot is occupied');
    expect(removePiece(furniture.id, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(kind === 'woodTable' ? 10 : 11);
  });

  it.each(['woodGate', 'metalGate'] as const)('pays for, saves, opens and refunds a %s', kind => {
    const gate = piece(kind);
    const stock = inventory();
    const metals = { iron: 4 };
    const pieces: StructuralPiece[] = [];
    expect(snapPiece(kind, 0, 1, 0)).toEqual({ x: 0, z: 1 });
    expect(addPiece(gate, pieces, stock, metals)).toBe(true);
    expect(kind === 'woodGate' ? stock.wood : metals.iron).toBe(kind === 'woodGate' ? 8 : 0);
    expect(pieceBlocks(gate, 0, 2, 1)).toBe(true);
    gate.open = true;
    expect(pieceBlocks(gate, 0, 2, 1)).toBe(false);
    expect(pieceBlocks(gate, -0.98, 2, 0)).toBe(true);
    expect(isStructuralPiece(JSON.parse(JSON.stringify(gate)))).toBe(true);
    expect(pieceProblem(piece('woodFence'), pieces, stock, metals)).toBe('That slot is occupied');
    expect(pieceProblem(piece('door'), pieces, stock, metals)).toBe('Build a door frame first');
    expect(removePiece(gate.id, pieces, stock, metals)).toBe(true);
    expect(kind === 'woodGate' ? stock.wood : metals.iron).toBe(kind === 'woodGate' ? 10 : 2);
  });

  it('lets an overlapping worker escape a floor without entering or moving deeper into it', () => {
    for (const kind of ['floor', 'stoneFloor', 'hatch', 'stairs'] as const) {
      const floor = piece(kind, 0, 0, 2);
      const at = (x: number, z = 0, y = 2) => ({ x, y, z });
      expect(workerFloorBlocksMove([floor], at(0.5), at(0.6))).toBe(false);
      expect(workerFloorBlocksMove([floor], at(0.5), at(0.4))).toBe(true);
      expect(workerFloorBlocksMove([floor], at(1.5), at(1.2))).toBe(true);
      expect(workerFloorBlocksMove([floor], at(1.2), at(1.5))).toBe(false);
      expect(workerFloorBlocksMove([floor], at(0.5), at(0.5, 0.1))).toBe(false);
      expect(workerFloorBlocksMove([floor], at(1.5, 0, 5), at(1.2, 0, 5))).toBe(false);
    }
    const adjacent = [piece('floor', 0, 0, 2), piece('floor', 2, 0, 2)];
    expect(workerFloorBlocksMove(adjacent, { x: 0.6, y: 2, z: 0 }, { x: 0.8, y: 2, z: 0 })).toBe(true);
  });

  it('lets a grounded worker step onto a nearby floor while blocking an overhead slab', () => {
    for (const kind of ['floor', 'stoneFloor'] as const) {
      const floor = piece(kind, 0, 0, 2);
      const surface = floorSurface([floor], 1.3, 0, 2, 2, 0.35);
      expect(surface).toBeCloseTo(2.18);
      expect(workerFloorBlocksMove([floor], { x: 1.5, y: 2, z: 0 }, { x: 1.3, y: surface, z: 0 })).toBe(false);
      const overhead = { ...floor, y: 3 };
      expect(floorSurface([overhead], 1.3, 0, 2, 2, 0.35)).toBe(2);
      expect(workerFloorBlocksMove([overhead], { x: 1.5, y: 2, z: 0 }, { x: 1.3, y: 2, z: 0 })).toBe(true);
    }
  });

  it('only places negative-level parts when the entire footprint is clear of terrain', () => {
    const floor = piece('floor', 0, 0, 2, -1);
    expect(excavatedPlacementClear(floor, () => 2)).toBe(true);
    expect(excavatedPlacementClear(floor, (x, z) => x === 1 && z === 1 ? 2.2 : 2)).toBe(false);
    const wall = { ...piece('wall', 0, 1, 2, -1), rotation: 0 as const };
    expect(excavatedPlacementClear(wall, (x, z) => x === 1 && z === 1.1 ? 2.2 : 2)).toBe(false);
    expect(excavatedPlacementClear({ ...wall, level: 0 }, () => 99)).toBe(true);
  });

  it('snaps floors to cells and rotated walls to edges, including negative coordinates and chunk boundaries', () => {
    expect(snapPiece('floor', -1.2, 24.9, 0)).toEqual({ x: -2, z: 24 });
    expect(snapPiece('wall', 24.1, 23.8, 0)).toEqual({ x: 24, z: 23 });
    expect(snapPiece('wall', 24.1, 23.8, 1)).toEqual({ x: 25, z: 24 });
  });

  it('snaps, saves, pays for and refunds posts and beams', () => {
    expect(snapPiece('woodPost', -0.8, 24.9, 0)).toEqual({ x: -1, z: 25 });
    expect(snapPiece('woodBeam', 24.1, 23.8, 0)).toEqual({ x: 24, z: 23 });
    expect(snapPiece('woodBeam', 24.1, 23.8, 1)).toEqual({ x: 25, z: 24 });
    const post = piece('woodPost', 1, 1);
    const beam = { ...piece('woodBeam', 1, 0), rotation: 1 as const };
    const pieces: StructuralPiece[] = [];
    const stock = inventory();
    expect(isStructuralPiece(JSON.parse(JSON.stringify(post)))).toBe(true);
    expect(isStructuralPiece(JSON.parse(JSON.stringify(beam)))).toBe(true);
    expect(isStructuralPiece({ ...beam, rotation: 2 })).toBe(false);
    expect(addPiece(post, pieces, stock)).toBe(true);
    expect(addPiece(beam, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(8);
    expect(removePiece(post.id, pieces, stock)).toBe(true);
    expect(removePiece(beam.id, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(10);
  });

  it('stops upward movement at either rotated beam underside without blocking nearby jumps', () => {
    const beam = piece('woodBeam', 0, 0, 2);
    expect(floorCeiling([beam], 0.8, 0, 2, 4)).toBeCloseTo(2.51);
    expect(floorCeiling([beam], 0, 0.6, 2, 4)).toBeUndefined();
    expect(floorCeiling([{ ...beam, rotation: 1 }], 0, 0.8, 2, 4)).toBeCloseTo(2.51);
    expect(floorCeiling([{ ...beam, rotation: 1 }], 0.6, 0, 2, 4)).toBeUndefined();
    expect(floorCeiling([beam], 0, 0, 3, 2)).toBeUndefined();
  });

  it('uses iron for metal posts and beams and prevents mixed-material duplicates', () => {
    const stock = inventory();
    const metals = { iron: 4 };
    const post = piece('metalPost', 1, 1);
    const beam = { ...piece('metalBeam', 1, 0), rotation: 1 as const };
    const pieces: StructuralPiece[] = [];
    expect(snapPiece('metalPost', -0.8, 24.9, 0)).toEqual({ x: -1, z: 25 });
    expect(snapPiece('metalBeam', 24.1, 23.8, 1)).toEqual({ x: 25, z: 24 });
    expect(isStructuralPiece(JSON.parse(JSON.stringify(beam)))).toBe(true);
    expect(addPiece(post, pieces, stock)).toBe(false);
    expect(addPiece(post, pieces, stock, metals)).toBe(true);
    expect(addPiece(beam, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(0);
    expect(stock.wood).toBe(12);
    expect(pieceProblem({ ...post, kind: 'woodPost' }, pieces, stock)).toBe('That slot is occupied');
    expect(pieceProblem({ ...beam, kind: 'woodBeam' }, pieces, stock)).toBe('That slot is occupied');
    expect(removePiece(post.id, pieces, stock, metals)).toBe(true);
    expect(removePiece(beam.id, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(2);
    expect(floorCeiling([beam], 1, 0.8, 2, 4)).toBeCloseTo(2.51);
  });

  it('suggests the nearest exposed floor edge on irregular footprints and the selected level', () => {
    const floors = [piece('floor', 0, 0), piece('floor', 2, 0), piece('floor', 0, 2), piece('floor', 0, 0, 4.4, 1)];
    expect(suggestFloorEdge(0.1, -0.9, 0, floors)).toMatchObject({ x: 0, z: -1, rotation: 0, y: 2 });
    expect(suggestFloorEdge(-0.9, 0.1, 0, floors)).toMatchObject({ x: -1, z: 0, rotation: 1, y: 2 });
    expect(suggestFloorEdge(2.9, 0.1, 0, floors)).toMatchObject({ x: 3, z: 0, rotation: 1, y: 2 });
    expect(suggestFloorEdge(0, -1, 1, floors)).toMatchObject({ x: 0, z: -1, y: 4.4 });
    expect(suggestFloorEdge(50, 50, 0, floors)).toBeUndefined();
    const interior = suggestFloorEdge(1, 0, 0, floors);
    expect(interior && `${interior.x},${interior.z},${interior.rotation}`).not.toBe('1,0,1');
    const occupied = piece('wall', 0, -1);
    expect(suggestFloorEdge(0, 0, 0, [...floors, occupied])).toMatchObject({ x: -1, z: 0 });
  });

  it('replaces a wall atomically with a frame while preserving identity and guarding installed doors', () => {
    const wall = piece('wall');
    const pieces = [wall];
    const stock = { ...inventory(), wood: 1 };
    const frame = piece('doorframe');
    expect(replacementProblem(frame, pieces, stock)).toBeNull();
    expect(replacePiece(frame, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(0);
    expect(pieces).toEqual([{ ...frame, id: wall.id }]);
    expect(replacePiece(frame, pieces, stock)).toBe(false);
    expect(pieces).toHaveLength(1);
    expect(replacePiece(wall, pieces, stock)).toBe(false);
    expect(stock.wood).toBe(0);
    stock.wood = 5;
    expect(addPiece(piece('door'), pieces, stock)).toBe(true);
    const before = pieces.map(value => ({ ...value }));
    const beforeWood = stock.wood;
    expect(replacementProblem(wall, pieces, stock)).toBe('Remove the door before replacing its frame');
    expect(replacePiece(wall, pieces, stock)).toBe(false);
    expect(pieces).toEqual(before);
    expect(stock.wood).toBe(beforeWood);
  });

  it('replaces a wall with a window frame and protects installed glass', () => {
    const wall = piece('wall');
    const pieces = [wall];
    const stock = inventory();
    const frame = piece('windowframe');
    const glass = piece('window');
    expect(pieceProblem(glass, pieces, stock)).toBe('Build a window frame first');
    expect(replacePiece(frame, pieces, stock)).toBe(true);
    expect(addPiece(glass, pieces, stock)).toBe(true);
    expect(pieceBlocks(frame, 0, 2, 1)).toBe(true);
    expect(pieceBlocks(glass, 0, 2, 1)).toBe(true);
    expect(removePiece(wall.id, pieces, stock)).toBe(false);
    expect(replacementProblem(wall, pieces, stock)).toBe('Remove the glass before replacing its frame');
    expect(replacePiece(wall, pieces, stock)).toBe(false);
    expect(pieces).toHaveLength(2);
    expect(removePiece(glass.id, pieces, stock)).toBe(true);
    expect(replacePiece(wall, pieces, stock)).toBe(true);
    expect(pieces[0]).toMatchObject({ id: wall.id, kind: 'wall' });
  });

  it('charges iron for reinforced glazing and protects its frame and slot', () => {
    const frame = piece('windowframe');
    const glass = piece('reinforcedWindow');
    const stock = inventory();
    const metals = { iron: 2 };
    expect(pieceProblem(glass, [], stock, metals)).toBe('Build a window frame first');
    expect(pieceProblem(glass, [frame], stock, { iron: 1 })).toBe('Need 2 iron ingots');
    const pieces = [frame];
    expect(addPiece(glass, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(0);
    expect(pieceProblem(piece('window'), pieces, stock, metals)).toBe('That slot is occupied');
    expect(pieceRemovalProblem(frame, pieces)).toBe('Remove the glass before its frame');
    expect(removePiece(glass.id, pieces, stock, metals)).toBe(true);
    expect(metals.iron).toBe(1);
  });

  it('charges only for valid slots, permits vertical stacking, and refunds once', () => {
    const stock = inventory();
    const pieces: StructuralPiece[] = [];
    const wall = piece('wall');
    expect(addPiece(wall, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(10);
    expect(addPiece({ ...wall, id: 'duplicate' }, pieces, stock)).toBe(false);
    expect(stock.wood).toBe(10);
    expect(addPiece(piece('wall', 0, 1, 4.4, 1), pieces, stock)).toBe(true);
    expect(removePiece(wall.id, pieces, stock)).toBe(true);
    expect(removePiece(wall.id, pieces, stock)).toBe(false);
    expect(stock.wood).toBe(9);
    expect(addPiece(piece('wall', 2, 1), pieces, { ...stock, wood: 0 })).toBe(false);
  });

  it('allows an upper floor after removing a pitched roof without duplicating its refund', () => {
    const stock = inventory();
    const roof: StructuralPiece = {
      ...piece('roof', 0, 0), automatic: true,
      roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] },
    };
    const pieces = [roof];
    const upper = piece('floor', 0, 0, 4.4, 1);
    expect(pieceProblem(upper, pieces, stock)).toBe('Remove the pitched roof before building above it');
    expect(addPiece(upper, pieces, stock)).toBe(false);
    expect(stock.wood).toBe(12);
    expect(removePiece(roof.id, pieces, stock)).toBe(true);
    expect(removePiece(roof.id, pieces, stock)).toBe(false);
    expect(addPiece(upper, pieces, stock)).toBe(true);
    expect(stock.wood).toBe(11);
  });

  it('requires a frame, rejects overlapping walls, and protects a frame with a door', () => {
    const pieces: StructuralPiece[] = [];
    const stock = inventory();
    const door = piece('door');
    expect(pieceProblem(door, pieces, stock)).toBe('Build a door frame first');
    expect(addPiece(piece('doorframe'), pieces, stock)).toBe(true);
    expect(addPiece(piece('wall'), pieces, stock)).toBe(false);
    expect(addPiece(door, pieces, stock)).toBe(true);
    expect(removePiece('doorframe-0-1-0', pieces, stock)).toBe(false);
    expect(removePiece(door.id, pieces, stock)).toBe(true);
    expect(removePiece('doorframe-0-1-0', pieces, stock)).toBe(true);
  });

  it('blocks walls and closed doors but allows the opening and different elevations', () => {
    const wall = piece('wall');
    expect(pieceBlocks(wall, 0, 2, 1)).toBe(true);
    expect(pieceBlocks(wall, 0, 5, 1)).toBe(false);
    const frame = piece('doorframe');
    expect(pieceBlocks(frame, 0, 2, 1)).toBe(false);
    expect(pieceBlocks(frame, 0.8, 2, 1)).toBe(true);
    expect(pieceBlocks(piece('door'), 0, 2, 1)).toBe(true);
    expect(pieceBlocks({ ...piece('door'), open: true }, 0, 2, 1)).toBe(false);
  });

  it('supports walking on nearby floor surfaces without teleporting to higher floors', () => {
    const floor = piece('floor', 0, 0, 2);
    const upper = piece('floor', 0, 0, 4.4, 1);
    expect(floorSurface([floor, upper], 0, 0, 2, 1.8)).toBeCloseTo(2.18);
    expect(floorSurface([floor, upper], 0, 0, 4.58, 1.8)).toBeCloseTo(4.58);
    expect(floorSurface([floor], 3, 0, 2, 1.8)).toBe(1.8);
  });

  it('treats a saved hatch as a closed support and ceiling or an open passage', () => {
    const hatch = piece('hatch', 0, 0, 4.4, 1);
    const opened = { ...hatch, open: true };
    expect(isStructuralPiece(JSON.parse(JSON.stringify(opened)))).toBe(true);
    expect(floorSurface([hatch], 0, 0, 4.58, 2)).toBeCloseTo(4.58);
    expect(floorSurface([opened], 0, 0, 4.58, 2)).toBe(2);
    expect(hatchBlocksBody(hatch, 0, 3.2, 0)).toBe(true);
    expect(hatchBlocksBody(opened, 0, 3.2, 0)).toBe(false);
    expect(hatchBlocksBody(hatch, 0, 4.58, 0)).toBe(false);
    expect(pieceBlocks(opened, 0, 4.58, -0.98)).toBe(true);
    expect(pieceBlocks(opened, 0, 4.58, 0)).toBe(false);
    expect(hatchCeiling([hatch], 0, 0, 2.7, 2.8)).toBeCloseTo(2.75);
    expect(hatchCeiling([opened], 0, 0, 2.7, 2.8)).toBeUndefined();
    expect(hatchCeiling([hatch], 1.5, 0, 2.7, 2.8)).toBeUndefined();
    expect(pieceProblem(hatch, [piece('floor', 0, 0, 4.4, 1)], { wood: 10, stone: 0, food: 0, water: 0 }))
      .toBe('A floor or roof already occupies this height');
  });

  it.each(['floor', 'stoneFloor'] as const)('blocks ascent and side entry into a %s slab', kind => {
    const floor = piece(kind, 0, 0, 4.4, 1);
    expect(floorCeiling([floor], 0, 0, 2.7, 3.2)).toBeCloseTo(2.75);
    expect(floorCeiling([floor], 1.2, 0, 2.7, 3.2)).toBeCloseTo(2.75);
    expect(floorCeiling([floor], 1.4, 0, 2.7, 3.2)).toBeUndefined();
    expect(floorCeiling([floor], 0, 0, 4.58, 4.7)).toBeUndefined();
    expect(floorBlocksMove([floor], { x: 1.4, y: 3.2, z: 0 }, { x: 1.2, y: 3.2, z: 0 })).toBe(true);
    expect(floorBlocksMove([floor], { x: 1.4, y: 4.3, z: 0 }, { x: 1.2, y: 4.3, z: 0 }, true)).toBe(false);
    expect(floorBlocksMove([floor], { x: 1.4, y: 4.3, z: 0 }, { x: 1.2, y: 4.3, z: 0 }, false)).toBe(true);
    expect(floorBlocksMove([floor], { x: 1.4, y: 2, z: 0 }, { x: 1.2, y: 2, z: 0 })).toBe(false);
    expect(floorBlocksMove([floor], { x: 1.4, y: 4.58, z: 0 }, { x: 1.2, y: 4.58, z: 0 })).toBe(false);
    expect(floorBlocksMove([floor], { x: 0.98, y: 4.58, z: 0 }, { x: 1.05, y: 4.3, z: 0 })).toBe(false);
    expect(floorBlocksMove([floor], { x: 0, y: 2.7, z: 0 }, { x: 0, y: 4.7, z: 0 })).toBe(true);
    expect(floorBlocksBody(floor, { x: 0, y: 3.2, z: 0 })).toBe(true);
    // Legacy overlap can be relieved without allowing deeper movement.
    expect(floorBlocksMove([floor], { x: 0.5, y: 3.2, z: 0 }, { x: 0.7, y: 3.2, z: 0 })).toBe(false);
    expect(floorBlocksMove([floor], { x: 0.5, y: 3.2, z: 0 }, { x: 0.3, y: 3.2, z: 0 })).toBe(true);
  });

  it('keeps hatches and adjacent stair landings distinct from an overhead floor', () => {
    const hatch = piece('hatch', 0, 0, 4.4, 1);
    expect(floorCeiling([hatch], 0, 0, 2.7, 2.8)).toBeCloseTo(2.75);
    expect(floorCeiling([{ ...hatch, open: true }], 0, 0, 2.7, 2.8)).toBeUndefined();
    const stairs = piece('stairs', 0, 0, 2);
    const landing = piece('floor', 0, 2, 4.4, 1);
    const onStair = (z: number) => ({ x: 0, z, y: 2.18 + (z + 1) * 1.2 });
    expect(floorBlocksMove([stairs, landing], onStair(0.7), onStair(0.8))).toBe(false);
    expect(floorBlocksMove([stairs, landing], onStair(0.8), onStair(0.7))).toBe(false);
    const overhead = piece('floor', 0, 0, 4.4, 1);
    expect(floorBlocksMove([stairs, overhead], onStair(-0.4), onStair(-0.3))).toBe(true);
    const rotated = { ...stairs, rotation: 1 as const };
    const rotatedLanding = piece('stoneFloor', 2, 0, 4.4, 1);
    expect(floorBlocksMove([rotated, rotatedLanding], { x: 0.7, y: 4.22, z: 0 },
      { x: 0.8, y: 4.34, z: 0 })).toBe(false);
  });

  it('charges and refunds the new pieces, blocks shared slots and respects their actual height', () => {
    const stock: Inventory = { wood: 8, stone: 8, food: 0, water: 0 };
    const floor = piece('stoneFloor', 0, 0);
    const wall = piece('stoneWall', 0, 1);
    const half = piece('halfWall', 2, 1);
    const railing = piece('porchRailing', 4, 1);
    const pieces: StructuralPiece[] = [];
    for (const target of [floor, wall, half, railing]) expect(addPiece(target, pieces, stock)).toBe(true);
    expect(stock).toMatchObject({ wood: 4, stone: 0 });
    expect(addPiece(piece('floor', 0, 0), pieces, stock)).toBe(false);
    expect(addPiece(piece('wall', 2, 1), pieces, stock)).toBe(false);
    expect(floorSurface(pieces, 0, 0, 2, 1)).toBeCloseTo(2.18);
    expect(pieceBlocks(wall, 0, 2, 1)).toBe(true);
    expect(pieceBlocks(half, 2, 2, 1)).toBe(true);
    expect(pieceBlocks(half, 2, 3.2, 1)).toBe(false);
    expect(pieceBlocks(railing, 4, 2, 1)).toBe(true);
    expect(pieceBlocks(railing, 4, 3.2, 1)).toBe(false);
    for (const target of [floor, wall, half, railing]) expect(removePiece(target.id, pieces, stock)).toBe(true);
    expect(stock).toMatchObject({ wood: 6, stone: 4 });
    expect(pieces).toEqual([]);
  });

  it('uses stone walls for room enclosure but not half walls or railings', () => {
    const walls = [piece('stoneWall', 0, -1), piece('stoneWall', 0, 1),
      { ...piece('stoneWall', -1, 0), rotation: 1 as const },
      { ...piece('stoneWall', 1, 0), rotation: 1 as const }];
    expect(enclosedCells(walls, 2)).toEqual([{ x: 0, z: 0 }]);
    expect(enclosedCells([{ ...walls[0], kind: 'halfWall' }, ...walls.slice(1)], 2)).toEqual([]);
  });

  it('raises a walker along rotated stairs and reaches an upper floor', () => {
    const stairs = piece('stairs', 0, 0, 2);
    const upper = piece('floor', 0, 2, 4.4, 1);
    let height = 2.18;
    for (let z = -0.9; z <= 1; z += 0.1) height = floorSurface([stairs, upper], 0, z, height, 1.8);
    height = floorSurface([stairs, upper], 0, 1.1, height, 1.8);
    expect(height).toBeCloseTo(4.58);
    const rotated = { ...stairs, rotation: 1 as const };
    expect(floorSurface([rotated], -0.5, 0, 2.7, 1.8)).toBeCloseTo(2.78);
    expect(floorSurface([stairs], 0, 0.9, 2.18, 1.8)).toBe(1.8);
  });

  it('detects an irregular enclosure and preserves rooms when a framed door opens', () => {
    const horizontal = (x: number, z: number, kind: PieceKind = 'wall') => piece(kind, x, z);
    const vertical = (x: number, z: number) => ({ ...piece('wall', x, z), rotation: 1 as const });
    const walls = [
      horizontal(0, -1), horizontal(2, -1), horizontal(0, 3),
      horizontal(2, 1, 'doorframe'), horizontal(0, 1),
      vertical(-1, 0), vertical(-1, 2), vertical(1, 2), vertical(3, 0),
    ];
    const withDoor = [...walls, { ...piece('door', 2, 1), open: true }];
    expect(enclosedCells(withDoor, 2)).toEqual([{ x: 0, z: 0 }, { x: 0, z: 2 }, { x: 2, z: 0 }]);
    expect(enclosedCells(walls.slice(0, -1), 2)).toEqual([{ x: 0, z: 2 }]);
    expect(enclosedCells(walls, 4.4)).toEqual([]);
  });

  it('detects adjacent rooms separated by a shared wall', () => {
    const horizontal = (x: number, z: number) => piece('wall', x, z);
    const vertical = (x: number) => ({ ...piece('wall', x, 0), rotation: 1 as const });
    expect(enclosedCells([horizontal(0, -1), horizontal(2, -1), horizontal(0, 1), horizontal(2, 1),
      vertical(-1), vertical(1), vertical(3)], 2)).toEqual([{ x: 0, z: 0 }, { x: 2, z: 0 }]);
  });
});
