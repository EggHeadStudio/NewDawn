import * as THREE from 'three';
import { addPiece, isFloorPiece, isRoomWall, isWindow, replacePiece, replacementTarget, type StructuralPiece, type StructureOwner } from '../../construction';
import type { ConstructionStages } from '../../construction-animation';
import type { Effects } from '../../effects';
import type { ConstructionInputState } from '../../game/construction-input';
import { isFireFixtureKind, spend, type BuildingKind, type Inventory } from '../../gameplay';
import type { PowerNode } from '../../power';
import type { RoadSegment } from '../../roads';
import type { SmeltingJob } from '../../smelting';
import type { ResourceStock } from '../../storage';
import type { World } from '../../world';
import type { indexResidentialShelter } from '../ownership/residential-shelter';
import { catalog, isPieceKind } from '../ui/panels/build';

export type BuildingRecord = PowerNode & {
  y: number;
  rotation: number;
  smelting?: SmeltingJob;
  id?: string;
  lit?: boolean;
  contents?: ResourceStock;
  paintColor?: string;
  damage?: number;
  owner?: StructureOwner;
  storageShelves?: 1 | 2;
};

interface BuildActionDependencies {
  readonly scene: THREE.Scene;
  readonly input: ConstructionInputState;
  readonly ghost: THREE.Group | null;
  readonly buildTarget: THREE.Vector3;
  readonly structures: StructuralPiece[];
  readonly roads: RoadSegment[];
  readonly buildings: THREE.Group[];
  readonly buildingRecords: BuildingRecord[];
  readonly resources: Inventory;
  readonly ingots: { iron: number; glass: number };
  readonly constructionStages: Pick<ConstructionStages, 'startPiece' | 'startBuilding'>;
  readonly world: Pick<World, 'setFloorCover'>;
  readonly effects: Pick<Effects, 'burst'>;
  gameplayBlocked(): boolean;
  placementIssue(): string | null;
  selectedPiece(): StructuralPiece;
  newPieceId(): string;
  currentResidenceIndex(): ReturnType<typeof indexResidentialShelter>;
  propagateNearbyOwnership(piece: StructuralPiece, index?: ReturnType<typeof indexResidentialShelter>): boolean;
  markStructureCollisionDirty(): void;
  reconcileRoofs(piece: StructuralPiece): string | null;
  refreshConstruction(): void;
  refreshResidenceMarkers(): void;
  refreshRoads(): void;
  animateBuild(): void;
  updateResources(): void;
  updateObjective(): void;
  updatePlacement(): void;
  createBuilding(kind: BuildingKind): THREE.Group;
  syncConstructionStages(): void;
  invalidateFirePresentation(): void;
  updatePowerLines(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createBuildAction(deps: BuildActionDependencies) {
  function placeBuilding() {
    if (!deps.ghost || (0, deps.gameplayBlocked)()) return;
    const item = catalog.find(entry => entry.kind === deps.input.buildKind)!;
    const problem = (0, deps.placementIssue)();
    if (problem) { (0, deps.toast)(problem); return; }
    if (isPieceKind(deps.input.buildKind)) {
      const piece = { ...(0, deps.selectedPiece)(), id: (0, deps.newPieceId)() };
      const replaced = replacementTarget(piece, deps.structures);
      const replacing = Boolean(replaced);
      const previousResidenceIndex = deps.structures.some(candidate => candidate.owner !== undefined) ? (0, deps.currentResidenceIndex)() : null;
      if (!(replacing ? replacePiece(piece, deps.structures, deps.resources) : addPiece(piece, deps.structures, deps.resources, deps.ingots))) { (0, deps.toast)('Cannot place this piece'); return; }
      if (previousResidenceIndex) (0, deps.propagateNearbyOwnership)(piece, previousResidenceIndex);
      const placed = replacing ? deps.structures.find(candidate => candidate.id === replaced!.id)! : piece;
      deps.constructionStages.startPiece(placed, 'build');
      (0, deps.markStructureCollisionDirty)();
      if (isWindow(piece.kind)) deps.ingots.glass--;
      const roofMessage = isRoomWall(piece.kind) || isFloorPiece(piece.kind) ? (0, deps.reconcileRoofs)(piece) : null;
      (0, deps.refreshConstruction)();
      if ((0, deps.propagateNearbyOwnership)(piece)) (0, deps.refreshResidenceMarkers)();
      if (deps.roads.some(road => road.kind === 'paving')) (0, deps.refreshRoads)();
      if (isFloorPiece(piece.kind)) deps.world.setFloorCover(deps.structures, deps.roads);
      (0, deps.animateBuild)();
      deps.effects.burst(deps.buildTarget.clone().add(new THREE.Vector3(0, 0.3, 0)), 'build');
      (0, deps.updateResources)();
      (0, deps.updateObjective)();
      (0, deps.updatePlacement)();
      (0, deps.toast)(roofMessage ?? `${item.name} ${replacing ? 'replaced' : 'constructed'}`);
      void (0, deps.saveGame)(false);
      return;
    }
    if (!spend(deps.resources, item.cost)) { (0, deps.toast)('Not enough resources'); return; }
    const building = (0, deps.createBuilding)(deps.input.buildKind);
    (0, deps.animateBuild)();
    building.position.copy(deps.buildTarget);
    building.rotation.y = deps.input.buildRotation;
    deps.scene.add(building);
    deps.buildings.push(building);
    deps.buildingRecords.push({ kind: deps.input.buildKind, x: building.position.x, z: building.position.z, y: building.position.y, rotation: deps.input.buildRotation, charge: 0, powered: false,
      ...(deps.input.buildKind === 'storage' ? { owner: 'player' as const } : {}),
      ...(isFireFixtureKind(deps.input.buildKind) ? { id: (0, deps.newPieceId)(), lit: false } : {}) });
    deps.constructionStages.startBuilding(deps.input.buildKind, building, 'build');
    (0, deps.syncConstructionStages)();
    (0, deps.markStructureCollisionDirty)();
    (0, deps.invalidateFirePresentation)();
    deps.effects.burst(building.position.clone().add(new THREE.Vector3(0, 0.3, 0)), 'build');
    (0, deps.updatePowerLines)();
    (0, deps.updateResources)();
    (0, deps.updatePlacement)();
    (0, deps.toast)(`${item.name} constructed`);
    (0, deps.updateObjective)();
    (0, deps.saveGame)(false);
  }
  return { placeBuilding };
}
