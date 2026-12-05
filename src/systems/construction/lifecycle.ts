import type { Group } from 'three';
import type { ConstructionStages } from '../../construction-animation';
import type { ConstructionRenderer } from '../../construction-render';
import type { StructuralPiece } from '../../construction';
import type { SurfacePaint } from '../../paint';
import type { WorkerState } from '../npc/workers';

interface ConstructionLifecycleDependencies {
  readonly constructionStages: Pick<ConstructionStages, 'hiddenPieceIds' | 'hiddenRoadIds' | 'update'>;
  readonly constructionRenderer: Pick<ConstructionRenderer, 'setHiddenPieceIds' | 'refresh'>;
  readonly structures: readonly StructuralPiece[];
  readonly surfacePaint: readonly SurfacePaint[];
  readonly roadModels: ReadonlyMap<string, Group>;
  invalidateCollision(): void;
  refreshDroppedStoneModels(force: boolean): void;
  workerEntries(): Array<{ actor: Group; state: WorkerState }>;
  placeWorkerOnSurface(actor: Group, state: WorkerState): void;
  refreshResidenceMarkers(): void;
}

export function createConstructionLifecycle(deps: ConstructionLifecycleDependencies) {
  const {
    constructionStages, constructionRenderer, structures, surfacePaint, roadModels,
    refreshDroppedStoneModels, workerEntries, placeWorkerOnSurface, refreshResidenceMarkers,
  } = deps;
  let hiddenConstructionPieces = new Set<string>();
  let hiddenConstructionRoads = new Set<string>();
  let constructionRevision = 0;

  function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>) {
    return a.size === b.size && [...a].every(id => b.has(id));
  }

  function refreshConstruction() {
    deps.invalidateCollision();
    constructionRevision++;
    hiddenConstructionPieces = constructionStages.hiddenPieceIds();
    constructionRenderer.setHiddenPieceIds(hiddenConstructionPieces);
    refreshDroppedStoneModels(true);
    constructionRenderer.refresh(structures, surfacePaint);
    for (const { actor, state } of workerEntries()) {
      if ((state.health ?? 100) > 0) placeWorkerOnSurface(actor, state);
    }
    refreshResidenceMarkers();
  }

  function syncConstructionStages(dt = 0) {
    constructionStages.update(dt);
    const hidden = constructionStages.hiddenPieceIds();
    if (!sameIds(hiddenConstructionPieces, hidden)) refreshConstruction();
    const hiddenRoads = constructionStages.hiddenRoadIds();
    if (!sameIds(hiddenConstructionRoads, hiddenRoads)) {
      for (const id of new Set([...hiddenConstructionRoads, ...hiddenRoads])) {
        const model = roadModels.get(id);
        if (model) model.visible = !hiddenRoads.has(id);
      }
      hiddenConstructionRoads = hiddenRoads;
    }
  }

  return { get revision() { return constructionRevision; }, refreshConstruction, syncConstructionStages };
}
