import * as THREE from 'three';
import { isFloorPiece, type StructuralPiece } from '../../construction';
import type { ConstructionStages } from '../../construction-animation';
import { applyRemovalRefund, buildingRemovalProblem, planBuildingRemoval, planPieceRemoval, planRoadRemoval, type RemovableBuilding } from '../../construction-removal';
import { paintBuilding } from '../../building-paint';
import type { Inventory } from '../../gameplay';
import { surfaceColor, type SurfacePaint } from '../../paint';
import { roadSlots, type RoadSegment } from '../../roads';
import type { RoofRequest } from '../../roof';
import type { World } from '../../world';
import type { PaintHistoryEntry } from './paint-runtime';
import type { RemovalTarget } from './removal-picker';
import { roofKey } from './roof-runtime';
import { buildingMaterial, strikeStructure } from './damage';

interface DemolitionDependencies<T extends RemovableBuilding> {
  readonly structures: StructuralPiece[];
  readonly roads: RoadSegment[];
  readonly buildings: THREE.Group[];
  readonly buildingRecords: T[];
  readonly resources: Inventory;
  readonly ingots: { glass: number; iron: number };
  readonly mineralInventory: { clay: number };
  readonly surfacePaint: SurfacePaint[];
  readonly paintHistory: PaintHistoryEntry<T>[];
  readonly pendingRoofs: Map<string, RoofRequest>;
  readonly constructionStages: Pick<ConstructionStages, 'startPiece' | 'startRoad' | 'startBuilding'>;
  readonly world: Pick<World, 'setFloorCover' | 'heightAt'>;
  packRoom(): number;
  createRoadVisual(road: RoadSegment, slots: ReadonlySet<string>, structures: readonly StructuralPiece[]): THREE.Group;
  propagateNearbyOwnership(piece: StructuralPiece): boolean;
  showRemovalFeedback(target: RemovalTarget<T> | null, message: string, invalid: boolean): void;
  markStructureCollisionDirty(): void;
  refreshConstruction(): void;
  refreshRoads(): void;
  syncConstructionStages(): void;
  updateResources(retryRoof?: boolean): void;
  updateObjective(): void;
  updatePlacement(): void;
  updatePowerLines(): void;
  isStorageActive(record: T): boolean;
  closeStorage(): void;
  isSmelterActive(record: T): boolean;
  clearSmelter(): void;
  forgetFire(record: T): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createDemolitionRuntime<T extends RemovableBuilding>(deps: DemolitionDependencies<T>) {
  function finishPieceLoss(removed: Iterable<StructuralPiece>, excludedRoofs: Iterable<StructuralPiece>) {
    const pieces = [...removed];
    for (const piece of excludedRoofs) {
      if (piece.kind !== 'roof') continue;
      const key = roofKey(piece);
      const pending = deps.pendingRoofs.get(key);
      if (pending && !pending.excludedCells?.some(cell => cell.x === piece.x && cell.z === piece.z)) {
        deps.pendingRoofs.set(key, { ...pending, excludedCells: [...(pending.excludedCells ?? []), { x: piece.x, z: piece.z }] });
      }
    }
    const removedIds = new Set(pieces.map(piece => piece.id));
    deps.surfacePaint.splice(0, deps.surfacePaint.length, ...deps.surfacePaint.filter(paint => !removedIds.has(paint.pieceId)));
    for (const entry of deps.paintHistory) entry.paints = entry.paints.filter(paint => !removedIds.has(paint.pieceId));
    (0, deps.markStructureCollisionDirty)();
    (0, deps.refreshConstruction)();
    if (deps.roads.some(road => road.kind === 'paving')) (0, deps.refreshRoads)();
    if (pieces.some(piece => isFloorPiece(piece.kind))) deps.world.setFloorCover(deps.structures, deps.roads);
  }

  function damagePiece(piece: StructuralPiece, force: number) {
    const result = strikeStructure(deps.structures, piece, force, (x, z) => deps.world.heightAt(x, z));
    if (result.status === 'destroyed') {
      finishPieceLoss(result.removed, result.removed);
      (0, deps.updateObjective)();
      (0, deps.updatePlacement)();
    } else if (result.status === 'damaged') (0, deps.refreshConstruction)();
    if (result.status === 'damaged' || result.status === 'destroyed') void (0, deps.saveGame)(false);
    return result;
  }

  function dismantlePiece(piece: StructuralPiece) {
    const plan = planPieceRemoval(piece.id, deps.structures, (0, deps.packRoom)(), (x, z) => deps.world.heightAt(x, z));
    if (!plan.ok) {
      (0, deps.showRemovalFeedback)({ category: 'piece', piece }, plan.reason, true);
      return false;
    }
    (0, deps.propagateNearbyOwnership)(piece);
    deps.structures.splice(0, deps.structures.length, ...plan.remaining);
    applyRemovalRefund(plan.refund, deps.resources, deps.ingots, deps.mineralInventory);
    for (const removed of plan.removed) {
      const paint = deps.surfacePaint.find(item => item.pieceId === removed.id);
      deps.constructionStages.startPiece(removed, 'remove', surfaceColor(paint, '') || undefined);
    }
    finishPieceLoss(plan.removed, [piece]);
    (0, deps.updateResources)(false);
    (0, deps.updateObjective)();
    (0, deps.updatePlacement)();
    (0, deps.showRemovalFeedback)(null, Object.values(plan.refund).some(amount => amount > 0)
      ? 'Removed; materials returned' : 'Removed; no materials returned', false);
    void (0, deps.saveGame)(false);
    return true;
  }

  function removeBuilding(model: THREE.Group, record: T, index: number) {
    if ((0, deps.isStorageActive)(record)) (0, deps.closeStorage)();
    if ((0, deps.isSmelterActive)(record)) (0, deps.clearSmelter)();
    deps.buildings.splice(index, 1);
    deps.buildingRecords.splice(index, 1);
    (0, deps.forgetFire)(record);
    model.traverse(object => { if (object instanceof THREE.Light) object.visible = false; });
    const fire = model.getObjectByName('post-flame');
    if (fire) fire.visible = false;
    deps.constructionStages.startBuilding(record.kind, model, 'remove');
    (0, deps.markStructureCollisionDirty)();
    (0, deps.updatePowerLines)();
  }

  function damageBuilding(model: THREE.Group, force: number) {
    const recordIndex = deps.buildings.indexOf(model);
    const record = deps.buildingRecords[recordIndex];
    if (!record || !Number.isFinite(force) || force <= 0) return { status: 'missed' } as const;
    const resistance = buildingMaterial(record) === 'stone' ? 3 : 1;
    const damage = (record.damage ?? 0) + Math.max(1, Math.round(force / resistance));
    if (damage < 100) {
      record.damage = damage;
      paintBuilding(model, record.paintColor, damage);
      void (0, deps.saveGame)(false);
      return { status: 'damaged', damage } as const;
    }
    const reason = buildingRemovalProblem(record);
    if (reason) return { status: 'blocked', reason } as const;
    removeBuilding(model, record, recordIndex);
    (0, deps.updateObjective)();
    (0, deps.updatePlacement)();
    void (0, deps.saveGame)(false);
    return { status: 'destroyed' } as const;
  }

  function dismantleTarget(target: RemovalTarget<T>) {
    if (target.category === 'piece') {
      if (deps.structures.includes(target.piece)) dismantlePiece(target.piece);
      return;
    }
    if (target.category === 'road') {
      const index = deps.roads.indexOf(target.road);
      if (index < 0) return;
      const plan = planRoadRemoval(target.road, (0, deps.packRoom)());
      if (!plan.ok) { (0, deps.showRemovalFeedback)(target, plan.reason, true); return; }
      const visual = (0, deps.createRoadVisual)({ ...target.road }, roadSlots(deps.roads), deps.structures);
      deps.roads.splice(index, 1);
      deps.world.setFloorCover(deps.structures, deps.roads);
      applyRemovalRefund(plan.refund, deps.resources, deps.ingots, deps.mineralInventory);
      deps.constructionStages.startRoad(target.road, 'remove', visual);
      (0, deps.refreshRoads)();
      (0, deps.syncConstructionStages)();
      (0, deps.updateResources)(false);
      (0, deps.showRemovalFeedback)(null, 'Road removed; graded ground remains', false);
      void (0, deps.saveGame)(false);
      return;
    }
    const index = deps.buildings.indexOf(target.model);
    if (index < 0 || deps.buildingRecords[index] !== target.record) return;
    const plan = planBuildingRemoval(target.record, (0, deps.packRoom)());
    if (!plan.ok) { (0, deps.showRemovalFeedback)(target, plan.reason, true); return; }
    removeBuilding(target.model, target.record, index);
    applyRemovalRefund(plan.refund, deps.resources, deps.ingots, deps.mineralInventory);
    (0, deps.updateResources)(false);
    (0, deps.updateObjective)();
    (0, deps.showRemovalFeedback)(null, Object.values(plan.refund).some(amount => amount > 0)
      ? 'Removed; materials returned' : 'Removed; no materials returned', false);
    void (0, deps.saveGame)(false);
  }

  return { dismantleTarget, damagePiece, damageBuilding };
}
