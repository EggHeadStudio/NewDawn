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
  updateResources(retryRoof: boolean): void;
  requestConfirmation(callback: (accepted: boolean) => void): boolean;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createRoofRuntime(deps: RoofRuntimeDependencies) {
  let confirmationKey: string | null = null;
  function applyRoof(request: RoofRequest, enabled: boolean) {
    const key = roofKey(request);
    const before = deps.structures.slice();
    const result = reconcileRoof(deps.structures, deps.resources, request, enabled, deps.newPieceId, deps.mineralInventory);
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
    const message = result.status === 'too-large' ? 'Room too large for automatic roofing'
      : result.status === 'limit' ? 'Structural piece limit prevents roofing'
        : result.status === 'insufficient' ? `Room enclosed; need ${result.required} wood for its roof`
          : result.status === 'built' ? result.flatFallback ? `Room roofed · ${result.spent} wood · flat fallback (existing structures)`
            : result.fallback ? `Room roofed · ${result.spent} wood · irregular footprint uses single slope` : `Room roofed · ${result.spent} wood`
            : null;
    return { result, message };
  }

  function offerRoof(request: RoofRequest) {
    if (confirmationKey) return;
    const key = roofKey(request);
    confirmationKey = key;
    const opened = (0, deps.requestConfirmation)(accepted => {
      if (accepted && deps.autoRoof) {
        const { message } = applyRoof(request, true);
        (0, deps.refreshConstruction)();
        (0, deps.updatePlacement)();
        (0, deps.updateResources)(false);
        if (message) (0, deps.toast)(message);
        void (0, deps.saveGame)(false);
      } else if (deps.pendingRoofs.delete(key)) {
        void (0, deps.saveGame)(false);
      }
      confirmationKey = null;
    });
    if (!opened) confirmationKey = null;
  }

  function reconcileRoofs(changed: RoofRequest) {
    const key = roofKey(changed);
    const request = deps.pendingRoofs.get(key) ?? { y: changed.y, level: changed.level, style: deps.roofStyle, axis: deps.roofAxis };
    const { result, message } = applyRoof(request, false);
    if (result.status === 'disabled' && deps.autoRoof) offerRoof(request);
    return message;
  }

  function retryPendingRoofs() {
    if (!deps.autoRoof || !deps.pendingRoofs.size) return;
    for (const request of [...deps.pendingRoofs.values()]) {
      const estimate = reconcileRoof([...deps.structures], { ...deps.resources }, request, false, () => 'preview', { ...deps.mineralInventory });
      if (estimate.status === 'disabled' && estimate.required <= deps.resources.wood) {
        offerRoof(request);
        break;
      }
    }
  }

  return { reconcileRoofs, retryPendingRoofs };
}
