import type { StructuralPiece, StructureOwner } from '../../construction';
import type { ResidentialMarkers } from './residential-markers';
import type { indexResidentialShelter, ResidentialPosition } from './residential-shelter';

interface MarkerRuntimeDependencies {
  readonly structures: readonly StructuralPiece[];
  readonly playerPosition: ResidentialPosition;
  readonly markers: Pick<ResidentialMarkers, 'clear' | 'refresh'>;
  currentResidenceIndex(): ReturnType<typeof indexResidentialShelter>;
  ownerName(owner: StructureOwner): string;
  toast(message: string): void;
}

export function createResidenceMarkerRuntime(deps: MarkerRuntimeDependencies) {
  let markerPosition = { x: Infinity, z: Infinity };
  let markerTimer = 0;

  function refresh() {
    markerPosition = { x: deps.playerPosition.x, z: deps.playerPosition.z };
    if (!deps.structures.some(piece => piece.owner !== undefined)) { deps.markers.clear(); return; }
    const indexed = deps.currentResidenceIndex();
    if (indexed.status !== 'ready') { deps.markers.clear(); return; }
    try {
      deps.markers.refresh(indexed.index, deps.playerPosition,
        owner => owner === 'vacant' ? 'VACANT / VAPAA' : deps.ownerName(owner));
    } catch (error) {
      console.error('Could not render home ownership markers', error);
      deps.toast('Home markers could not be displayed');
    }
  }

  function update(dt: number) {
    markerTimer -= dt;
    if (markerTimer <= 0) {
      markerTimer = 2;
      if (Math.hypot(deps.playerPosition.x - markerPosition.x, deps.playerPosition.z - markerPosition.z) >= 16) {
        refresh();
      }
    }
  }

  return { refresh, update };
}
