import { describe, expect, it } from 'vitest';
import { defaultAppearance } from './appearance';
import { addPiece, boundaryGroundIsSupported, edgeHeight, enclosedCells, pieceBlocks, pieceCosts, pieceIronCost, type PieceKind, type StructuralPiece } from './construction';
import { applyRemovalRefund, planBuildingRemoval, planPieceRemoval as planRemoval, planRoadRemoval } from './construction-removal';
import { emptyMinerals } from './economy';
import { buildingCosts, type BuildingKind, type Inventory } from './gameplay';
import { translate } from './language';
import { roadCosts, type RoadKind, type RoadSegment } from './roads';
import { isSaveData } from './save';
import { emptyStock, stockRoom, stockTotal } from './storage';

const planPieceRemoval = (id: string, pieces: readonly StructuralPiece[], room: number) =>
  planRemoval(id, pieces, room, () => 0);

function piece(id: string, kind: PieceKind, x = 0, z = 1, rotation: 0 | 1 = 0): StructuralPiece {
  return { id, kind, x, z, y: 2, level: 0, rotation, open: false };
}

function room() {
  return [piece('north', 'wall', 0, -1), piece('south', 'wall', 0, 1),
    piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 1, 0, 1)];
}

function road(kind: RoadKind): RoadSegment {
  return { id: kind, kind, x: 0, z: 0, height: 2, rotation: 0, width: 2 };
}

describe('conserving demolition plans', () => {
  it('refuses demolition that would strand a manual roof or its overhang, without changing pieces or refunds', () => {
    const north = piece('north', 'wall', 0, -1), south = piece('south', 'wall', 0, 1);
    const roof = piece('roof', 'roof', 0, 0), near = piece('near', 'roof', 2, 0);
    const pieces = [north, south, roof, near];
    const before = structuredClone(pieces);
    expect(planRemoval(north.id, pieces, 100, () => 2))
      .toEqual({ ok: false, reason: 'Remove supported roofs before this piece' });
    expect(planRemoval(roof.id, pieces, 100, () => 2))
      .toEqual({ ok: false, reason: 'Remove supported roofs before this piece' });
    expect(pieces).toEqual(before);
    // Already unsupported legacy roof pieces are retained, never silently torn down.
    const legacy = planRemoval(north.id, pieces, 100, () => 0);
    expect(legacy.ok && legacy.remaining).toEqual([south, roof, near]);
  });

  it('does not cascade an automatic-roof refund through a supported manual overhang', () => {
    const floor = piece('floor', 'floor', 0, 0);
    const roof = { ...piece('automatic', 'roof', 0, 0), automatic: true };
    const near = piece('near', 'roof', 2, 0);
    const pieces = [floor, roof, near, piece('north', 'wall', 0, -1), piece('south', 'wall', 0, 1)];
    expect(planRemoval(floor.id, pieces, 100, () => 2))
      .toEqual({ ok: false, reason: 'Remove supported roofs before this piece' });
    expect(pieces).toHaveLength(5);
  });
  it('removes and refunds only automatic roofs above the last removed floor, subject to capacity', () => {
    const floor = piece('floor', 'floor', 0, 0);
    const automatic = { ...piece('automatic', 'roof', 0, 0), automatic: true, roofCover: 'clay' as const };
    const manual = piece('manual', 'roof', 2, 0);
    const otherLevel = { ...piece('upper', 'roof', 0, 0), y: 4.4, automatic: true };
    const legacy = { ...piece('legacy', 'roof', 4, 0), automatic: true };
    const pieces = [floor, automatic, manual, otherLevel, legacy];
    expect(planPieceRemoval(floor.id, pieces, 2)).toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
    expect(pieces).toEqual([floor, automatic, manual, otherLevel, legacy]);
    const plan = planPieceRemoval(floor.id, pieces, 3);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.removed.map(item => item.id)).toEqual(['floor', 'automatic']);
    expect(plan.remaining).toEqual([manual, otherLevel, legacy]);
    expect(plan.refund).toMatchObject({ wood: 2, clay: 1 });
    const manualSameCell = piece('manual-same-cell', 'roof', 0, 0);
    const manualPlan = planPieceRemoval(floor.id, [floor, manualSameCell], 1);
    expect(manualPlan.ok && manualPlan.remaining).toEqual([manualSameCell]);
    const otherFloor = piece('other-floor', 'stoneFloor', 0, 0);
    const redundantPlan = planPieceRemoval(floor.id, [floor, otherFloor, automatic], 1);
    expect(redundantPlan.ok && redundantPlan.remaining).toEqual([otherFloor, automatic]);
  });

  it('prevents refunding an elevated floor until its ladder is removed', () => {
    const floor = piece('floor', 'floor', 0, 0);
    const ladder = piece('ladder', 'woodLadder', 0, 0);
    const pieces = [floor, ladder];
    expect(planPieceRemoval(floor.id, pieces, 20))
      .toEqual({ ok: false, reason: 'Remove the ladder before its supporting floor' });
    expect(pieces).toEqual([floor, ladder]);
    const removal = planPieceRemoval(ladder.id, pieces, 20);
    expect(removal.ok).toBe(true);
    if (!removal.ok) return;
    expect(removal.refund.wood).toBe(2);
    const floorRemoval = planPieceRemoval(floor.id, removal.remaining, 20);
    expect(floorRemoval.ok).toBe(true);
    if (floorRemoval.ok) expect(floorRemoval.refund.wood).toBe(1);
  });

  it('includes tiled roof clay in capacity checks and the returned resources', () => {
    const roof = { ...piece('auto', 'roof', 0, 0), automatic: true, roofCover: 'clay' as const };
    expect(planPieceRemoval('north', [...room(), roof], 2)).toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
    const plan = planPieceRemoval('north', [...room(), roof], 3);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund).toMatchObject({ wood: 2, clay: 1 });
    const inventory = { wood: 0, stone: 0, food: 0, water: 0 };
    const minerals = { clay: 0 };
    expect(() => applyRemovalRefund(plan.refund, inventory, { glass: 0, iron: 0 })).toThrow();
    expect(inventory.wood).toBe(0);
    applyRemovalRefund(plan.refund, inventory, { glass: 0, iron: 0 }, minerals);
    expect(minerals.clay).toBe(1);
    expect(inventory.wood).toBe(2);
  });
  it.each([
    ['woodFenceLow', 'wood', 2, 1.15], ['woodFence', 'wood', 4, 2.3],
    ['metalFenceLow', 'iron', 2, 1.15], ['metalFence', 'iron', 4, 2.3],
    ['stoneBarrierLow', 'stone', 2, 1.15], ['stoneBarrier', 'stone', 4, 2.3],
  ] as const)('builds and refunds the %s from real %s stock without enclosing a roof', (kind, material, cost, height) => {
    const inventory: Inventory = { wood: 10, stone: 10, food: 0, water: 0 };
    const ingots = { iron: 10, glass: 0 };
    const pieces: StructuralPiece[] = [];
    const target = piece('fence', kind);
    if (material === 'iron') {
      expect(pieceIronCost(kind)).toBe(cost);
      expect(addPiece(target, pieces, inventory)).toBe(false);
      expect(addPiece(target, pieces, inventory, { iron: cost - 1 })).toBe(false);
    }
    expect(addPiece(target, pieces, inventory, ingots)).toBe(true);
    expect(material === 'iron' ? ingots.iron : inventory[material]).toBe(10 - cost);
    expect(edgeHeight(kind)).toBe(height);
    expect(boundaryGroundIsSupported(target, [1.8, 2, 2.2])).toBe(true);
    expect(boundaryGroundIsSupported(target, [1.7, 2, 2.1])).toBe(false);
    expect(pieceBlocks(target, target.x, target.y, target.z)).toBe(true);
    expect(pieceBlocks(target, target.x, target.y + height + 0.01, target.z)).toBe(false);
    const boundary = room().map(wall => ({ ...wall, kind }));
    expect(enclosedCells(boundary, 2)).toEqual([]);
    expect(planPieceRemoval(target.id, pieces, cost / 2 - 1).ok).toBe(false);
    const plan = planPieceRemoval(target.id, pieces, cost / 2);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund[material]).toBe(cost / 2);
    applyRemovalRefund(plan.refund, inventory, ingots);
    expect(material === 'iron' ? ingots.iron : inventory[material]).toBe(10 - cost / 2);
  });

  it('includes the orphaned roof when demolishing a stone wall and refunds both materials', () => {
    const walls = room().map(wall => ({ ...wall, kind: 'stoneWall' as const }));
    const roof = { ...piece('auto', 'roof', 0, 0), automatic: true };
    const plan = planPieceRemoval('north', [...walls, roof], 3);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.removed.map(item => item.id)).toEqual(['north', 'auto']);
    expect(plan.refund).toMatchObject({ wood: 1, stone: 2 });
    expect(planPieceRemoval('north', [...walls, roof], 2)).toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
  });

  it('preflights door and window dependencies without mutating either array or inventory', () => {
    const doorFrame = piece('door-frame', 'doorframe');
    const door = piece('door', 'door');
    const windowFrame = piece('window-frame', 'windowframe', 2, 1);
    const window = piece('window', 'window', 2, 1);
    const pieces = [doorFrame, door, windowFrame, window];
    const before = structuredClone(pieces);
    expect(planPieceRemoval(doorFrame.id, pieces, 99))
      .toEqual({ ok: false, reason: 'Remove the door before its frame' });
    expect(planPieceRemoval(windowFrame.id, pieces, 99))
      .toEqual({ ok: false, reason: 'Remove the glass before its frame' });
    expect(planPieceRemoval('missing', pieces, 99))
      .toEqual({ ok: false, reason: 'Construction no longer exists' });
    expect(pieces).toEqual(before);
  });

  it('returns an installed glass pane intact and only refunds each piece once', () => {
    const frame = piece('frame', 'windowframe');
    const glass = piece('pane', 'window');
    const pieces = [frame, glass];
    const inventory: Inventory = { wood: 3, stone: 0, food: 0, water: 0 };
    const ingots = { glass: 0, iron: 0 };
    expect(planPieceRemoval(glass.id, pieces, 0))
      .toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
    const pane = planPieceRemoval(glass.id, pieces, 1);
    expect(pane.ok).toBe(true);
    if (!pane.ok) return;
    expect(pane.refund).toMatchObject({ wood: 0, glass: 1 });
    expect(pane.remaining).toEqual([frame]);
    applyRemovalRefund(pane.refund, inventory, ingots);
    expect(ingots.glass).toBe(1);
    expect(planPieceRemoval(glass.id, pane.remaining, 99).ok).toBe(false);
    const next = planPieceRemoval(frame.id, pane.remaining, 1);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    applyRemovalRefund(next.refund, inventory, ingots);
    expect(inventory.wood).toBe(4);
    expect(next.remaining).toEqual([]);
    expect(pieces).toEqual([frame, glass]);
  });

  it('returns reinforced glass and half the iron without removing its frame', () => {
    const frame = piece('frame', 'windowframe');
    const glass = piece('reinforced', 'reinforcedWindow');
    const result = planPieceRemoval(glass.id, [frame, glass], 2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.refund).toMatchObject({ glass: 1, iron: 1 });
    expect(result.remaining).toEqual([frame]);
    expect(planPieceRemoval(glass.id, [frame, glass], 1)).toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
  });

  it.each(['floor', 'wall', 'doorframe', 'door', 'windowframe', 'window', 'roof', 'stairs'] as PieceKind[])(
    'returns the established half-cost for a %s, subject to capacity', kind => {
      const target = piece('target', kind);
      const cost = pieceCosts[kind];
      const plan = planPieceRemoval(target.id, [target], 100);
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.refund.wood).toBe(Math.floor((cost.wood ?? 0) / 2));
      expect(plan.refund.glass).toBe(kind === 'window' ? 1 : 0);
      expect(plan.removed).toEqual([target]);
      expect(plan.remaining).toEqual([]);
      expect(planPieceRemoval(target.id, [target], 0).ok).toBe(false);
    });

  it('atomically includes orphaned automatic roofs but retains other rooms, levels and manual roofs', () => {
    const walls = [...room(), piece('north-2', 'wall', 2, -1), piece('south-2', 'wall', 2, 1),
      piece('east-2', 'wall', 3, 0, 1)];
    const roofA = { ...piece('auto-a', 'roof', 0, 0), automatic: true };
    const roofB = { ...piece('auto-b', 'roof', 2, 0), automatic: true };
    const manual = piece('manual', 'roof', 10, 0);
    const upper = { ...piece('upper', 'roof', 0, 0), y: 4.4, level: 1, automatic: true };
    const oldOrphan = { ...piece('old-orphan', 'roof', 20, 0), automatic: true };
    const pieces = [...walls, roofA, roofB, manual, upper, oldOrphan];
    const before = structuredClone(pieces);
    expect(planPieceRemoval('north', pieces, 1))
      .toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
    expect(pieces).toEqual(before);
    const plan = planPieceRemoval('north', pieces, 2);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund.wood).toBe(2);
    expect(plan.removed.map(item => item.id)).toEqual(['north', 'auto-a']);
    expect(plan.remaining.map(item => item.id)).toEqual(expect.arrayContaining(['auto-b', 'manual', 'upper', 'old-orphan']));
    expect(pieces).toEqual(before);
    expect(pieceBlocks(walls[0], 0, 2, -1)).toBe(true);
    expect(plan.remaining.some(item => pieceBlocks(item, 0, 2, -1))).toBe(false);
  });

  it('does not buy an unfinished roof as a side effect of demolition', () => {
    const pieces = [...room(), piece('unrelated', 'wall', 10, 1)];
    const plan = planPieceRemoval('unrelated', pieces, 100);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund.wood).toBe(1);
    expect(plan.remaining).toEqual(room());
    expect(plan.remaining.some(item => item.kind === 'roof')).toBe(false);
  });

  it('does not dismantle unrelated automatic roofs already unsupported in a legacy save', () => {
    const wall = piece('wall', 'wall');
    const oldRoof = { ...piece('old-roof', 'roof', 0, 0), automatic: true };
    const plan = planPieceRemoval(wall.id, [wall, oldRoof], 1);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund.wood).toBe(1);
    expect(plan.removed).toEqual([wall]);
    expect(plan.remaining).toEqual([oldRoof]);
  });

  it('refuses oversized automatic-roof dependency checks rather than deleting uncertain pieces', () => {
    const automatic = { ...piece('auto', 'roof', 0, 0), automatic: true };
    const farWall = piece('far', 'wall', 2000, 1);
    const pieces = [...room(), farWall, automatic];
    const before = structuredClone(pieces);
    expect(planPieceRemoval('north', pieces, 100))
      .toEqual({ ok: false, reason: 'Room is too large to check its automatic roofs' });
    expect(pieces).toEqual(before);
    const withoutAutomatic = pieces.filter(item => item !== automatic);
    expect(planPieceRemoval('north', withoutAutomatic, 100).ok).toBe(true);
  });

  it('keeps every kind of stored cargo, a running smelting job and battery energy safe', () => {
    const contents = { ...emptyStock(), copperOre: 2, glass: 1, food: 0.5 };
    const storage = { kind: 'storage' as const, contents };
    expect(planBuildingRemoval(storage, 100))
      .toEqual({ ok: false, reason: 'Empty Storage before removing it' });
    expect(stockTotal(contents)).toBe(3.5);
    expect(planBuildingRemoval({ kind: 'smelter', smelting: { ore: 'sand', remaining: 1 } }, 100))
      .toEqual({ ok: false, reason: 'Wait for smelting to finish before removal' });
    expect(planBuildingRemoval({ kind: 'battery', charge: 0.0001 }, 100))
      .toEqual({ ok: false, reason: 'Drain the battery before removing it' });
    expect(planBuildingRemoval({ kind: 'battery', charge: 0 }, 3).ok).toBe(true);
    expect(planBuildingRemoval({ kind: 'storage', contents: emptyStock() }, 3).ok).toBe(true);
  });

  it('reserves pack space for the carried service-station part', () => {
    const stock = { ...emptyStock(), wood: 119 };
    const available = stockRoom(stock, 120 - 1);
    expect(available).toBe(0);
    expect(planPieceRemoval('wall', [piece('wall', 'wall')], available))
      .toEqual({ ok: false, reason: 'Free space in Pack for returned materials' });
    stock.wood--;
    expect(planPieceRemoval('wall', [piece('wall', 'wall')], stockRoom(stock, 119)).ok).toBe(true);
  });

  it.each(Object.keys(buildingCosts) as BuildingKind[])('returns half the paid %s cost and checks the whole refund', kind => {
    const plan = planBuildingRemoval({ kind }, 100);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const wood = Math.floor((buildingCosts[kind].wood ?? 0) / 2);
    const stone = Math.floor((buildingCosts[kind].stone ?? 0) / 2);
    expect(plan.refund).toMatchObject({ wood, stone, food: 0, water: 0, glass: 0 });
    expect(planBuildingRemoval({ kind }, Math.max(0, wood + stone - 1)).ok).toBe(wood + stone === 0);
  });

  it.each(['dirt', 'gravel', 'stone', 'paving'] as RoadKind[])('refunds the paid %s road surface without changing its record', kind => {
    const segment = road(kind);
    const before = structuredClone(segment);
    const stone = Math.floor(roadCosts[kind].stone / 2);
    const plan = planRoadRemoval(segment, stone);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.refund).toMatchObject({ wood: 0, stone, glass: 0 });
    if (stone) expect(planRoadRemoval(segment, stone - 1).ok).toBe(false);
    expect(segment).toEqual(before);
  });

  it('keeps a valid old save and valid authoritative state after window demolition', () => {
    const frame = piece('frame', 'windowframe');
    const pane = piece('pane', 'window');
    const save = {
      version: 9, seed: 1847, outfit: 'ember', appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 2, z: 0 }, npc: { x: -4, z: 2 },
      vehicle: { x: 8, z: 4 }, resources: { wood: 3, stone: 2, food: 3, water: 3 },
      buildings: [], structures: [frame, pane], terrain: {}, calendar: { minute: 360, day: 1 },
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
    };
    expect(isSaveData(save)).toBe(true);
    const plan = planPieceRemoval(pane.id, save.structures, 10);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    applyRemovalRefund(plan.refund, save.resources, save.ingots);
    save.structures = plan.remaining;
    const reloaded = JSON.parse(JSON.stringify(save));
    expect(isSaveData(reloaded)).toBe(true);
    expect(reloaded.structures).toEqual([frame]);
    expect(reloaded.ingots.glass).toBe(1);
  });

  it.each([
    ['REMOVE MODE', 'PURKUTILA'],
    ['Exit removal mode', 'Poistu purkutilasta'],
    ['Remove the door before its frame', 'Pura ovi ennen sen karmia'],
    ['Remove the glass before its frame', 'Pura lasi ennen sen karmia'],
    ['Empty Storage before removing it', 'Tyhjennä varasto ennen purkamista'],
    ['Free space in Pack for returned materials', 'Tee reppuun tilaa palautettaville materiaaleille'],
    ['Road removed; graded ground remains', 'Tie purettu; tasattu maasto jää paikalleen'],
  ])('translates removal feedback and controls: %s', (english, finnish) => {
    expect(translate(english, 'fi')).toBe(finnish);
    expect(translate(english, 'en')).toBe(english);
  });
});
