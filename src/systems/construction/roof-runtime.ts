import type { ConstructionStages } from '../../construction-animation';
import type { RoofStyle, StructuralPiece } from '../../construction';
import type { Inventory } from '../../gameplay';
import { reconcileRoof, type RoofAxis, type RoofRequest } from '../../roof';
import { indexResidentialShelter } from '../ownership/residential-shelter';

export function roofKey(request: RoofRequest) {
  return `${request.level}:${request.y.toFixed(4)}`;
}

interface RoofRuntimeDependencies {
  readonly structures: StructuralPiece[];
  readonly resources: Inventory;
  readonly mineralInventory: { clay: number };
  readonly pendingRoofs: Map<string, RoofRequest>;
  readonly constructionStages: Pick<ConstructionStages, 'startPiece'>;
  readonly autoRoof: boolean;
  readonly roofStyle: RoofStyle;
  readonly roofAxis: RoofAxis;
  newPieceId(): string;
  propagateNearbyOwnership(piece: StructuralPiece, indexed: ReturnType<typeof indexResidentialShelter>, inspectedFloors: Set<string>): boolean;
  refreshConstruction(): void;
  updatePlacement(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createRoofRuntime(deps: RoofRuntimeDependencies) {
  function reconcileRoofs(changed: RoofRequest) {
    const key = roofKey(changed);
    const request = deps.pendingRoofs.get(key) ?? { y: changed.y, level: changed.level, style: deps.roofStyle, axis: deps.roofAxis };
    const before = deps.structures.slice();
    const result = reconcileRoof(deps.structures, deps.resources, request, deps.autoRoof, deps.newPieceId, deps.mineralInventory);
    const previous = new Set(before);
    const current = new Set(deps.structures);
    for (const piece of before) if (!current.has(piece)) deps.constructionStages.startPiece(piece, 'remove');
    const added = deps.structures.filter(piece => !previous.has(piece));
    for (const piece of added) deps.constructionStages.startPiece(piece, 'build');
    if (added.length && deps.structures.some(piece => piece.owner !== undefined)) {
      const indexed = indexResidentialShelter(deps.structures);
      const inspectedFloors = new Set<string>();
      for (const piece of added) (0, deps.propagateNearbyOwnership)(piece, indexed, inspectedFloors);
    }
    if (result.status === 'insufficient' || result.status === 'limit') deps.pendingRoofs.set(key, request);
    else if (result.status !== 'disabled') deps.pendingRoofs.delete(key);
    if (result.status === 'too-large') return 'Room too large for automatic roofing';
    if (result.status === 'limit') return 'Structural piece limit prevents roofing';
    if (result.status === 'insufficient') return `Room enclosed; need ${result.required} wood for its roof`;
    if (result.status === 'built') return result.flatFallback ? `Room roofed · ${result.spent} wood · flat fallback (existing structures)`
      : result.fallback ? `Room roofed · ${result.spent} wood · irregular footprint uses single slope` : `Room roofed · ${result.spent} wood`;
    return null;
  }

  function retryPendingRoofs() {
    if (!deps.autoRoof || !deps.pendingRoofs.size) return;
    const pendingCount = deps.pendingRoofs.size;
    let changed = false;
    for (const request of [...deps.pendingRoofs.values()]) {
      const before = deps.structures.slice();
      const message = reconcileRoofs(request);
      if (deps.structures.length !== before.length || deps.structures.some((piece, index) => piece !== before[index])) {
        changed = true;
        if (message) (0, deps.toast)(message);
      }
    }
    if (changed) {
      (0, deps.refreshConstruction)();
      (0, deps.updatePlacement)();
    }
    if (changed || deps.pendingRoofs.size !== pendingCount) {
      void (0, deps.saveGame)(false);
    }
  }

  return { reconcileRoofs, retryPendingRoofs };
}
