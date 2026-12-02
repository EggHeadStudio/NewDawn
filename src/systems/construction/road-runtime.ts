import * as THREE from 'three';
import type { ConstructionStages } from '../../construction-animation';
import type { StructuralPiece } from '../../construction';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import { pavingBoundary, roadCosts, roadSlots, type RoadKind, type RoadSegment } from '../../roads';
import { STATION_RADIUS } from '../../service-station';
import type { World } from '../../world';
import { roadMesh } from './road-renderer';

interface RoadRuntimeDependencies {
  readonly roadMeshes: THREE.Group;
  readonly roadModels: Map<string, THREE.Group>;
  readonly roads: RoadSegment[];
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly { x: number; z: number; kind: BuildingKind }[];
  readonly constructionStages: Pick<ConstructionStages, 'roadHidden' | 'startRoad'>;
  readonly world: Pick<World, 'heightAt' | 'collisionObstacles' | 'editTerrain' | 'undoTerrain' | 'setFloorCover'>;
  readonly roadKind: RoadKind;
  readonly resources: { stone: number };
  terrainPoint(clientX: number, clientY: number): { x: number; z: number } | null;
  stationDistance(position: { x: number; z: number }): number;
  refreshDroppedStoneModels(force: boolean): void;
  syncConstructionStages(): void;
  updateResources(): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createRoadRuntime(deps: RoadRuntimeDependencies) {
  function refreshRoads() {
    for (const model of deps.roadModels.values()) {
      deps.roadMeshes.remove(model);
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
      });
    }
    deps.roadModels.clear();
    const slots = roadSlots(deps.roads);
    for (const segment of deps.roads) {
      const model = roadMesh(segment, slots, deps.structures);
      model.visible = !deps.constructionStages.roadHidden(segment.id);
      deps.roadModels.set(segment.id, model);
      deps.roadMeshes.add(model);
    }
  }

  function placeRoadAtClient(clientX: number, clientY: number) {
    const point = deps.terrainPoint(clientX, clientY);
    if (!point) { document.querySelector('#roadStatus')!.textContent = 'Point at the terrain'; return; }
    const x = Math.round(point.x / 2) * 2;
    const z = Math.round(point.z / 2) * 2;
    if (deps.roads.some(segment => segment.x === x && segment.z === z)) { document.querySelector('#roadStatus')!.textContent = 'Road already placed here'; return; }
    const touching = deps.roadKind === 'paving' ? pavingBoundary(x, z, deps.structures) : null;
    if ((deps.roadKind === 'paving' ? touching === null : deps.structures.some(piece => Math.hypot(piece.x - x, piece.z - z) < 2))
      || deps.buildingRecords.some(record => Math.hypot(record.x - x, record.z - z) < buildingRadius(record.kind) + 0.5)
      || deps.stationDistance({ x, z }) < STATION_RADIUS + 2) {
      document.querySelector('#roadStatus')!.textContent = 'Keep roads away from buildings';
      return;
    }
    if (deps.roadKind === 'paving') {
      const point = { x, z };
      const obstacles = deps.world.collisionObstacles({ from: point, to: point, radius: Math.SQRT2, limit: 64 });
      if (!obstacles.complete) {
        console.warn(`Paving placement stopped: collision data ${obstacles.reason}`);
        document.querySelector('#roadStatus')!.textContent = 'Paving collision area unavailable';
        return;
      }
      if (obstacles.obstacles.length) {
        document.querySelector('#roadStatus')!.textContent = 'Clear natural obstacles before paving';
        return;
      }
    }
    let targetHeight = deps.world.heightAt(x, z);
    if (touching?.length) {
      targetHeight = touching[0].y;
      const heights = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => deps.world.heightAt(x + dx, z + dz)));
      if (touching.some(piece => Math.abs(piece.y - targetHeight) > 0.05)
        || heights.some(height => height <= 0.15 || Math.abs(height - targetHeight) > 0.25)) {
        document.querySelector('#roadStatus')!.textContent = 'Level the ground beside the wall first';
        return;
      }
    }
    const cost = roadCosts[deps.roadKind];
    if (deps.resources.stone < cost.stone) { document.querySelector('#roadStatus')!.textContent = 'Not enough stone'; return; }
    const changes = deps.world.editTerrain(x, z, deps.roadKind === 'paving' ? 1.5 : 1.4, 'flatten', targetHeight);
    if (touching?.length && [-1, 0, 1].some(dx => [-1, 0, 1].some(dz =>
      Math.abs(deps.world.heightAt(x + dx, z + dz) - targetHeight) > 0.01))) {
      deps.world.undoTerrain(changes);
      document.querySelector('#roadStatus')!.textContent = 'Level the ground beside the wall first';
      return;
    }
    if (cost.stone) deps.resources.stone -= cost.stone;
    deps.refreshDroppedStoneModels(true);
    const segment: RoadSegment = { id: `road-${x}-${z}-${deps.roads.length}`, kind: deps.roadKind, x, z, height: deps.world.heightAt(x, z), rotation: 0, width: 2 };
    deps.roads.push(segment);
    deps.world.setFloorCover(deps.structures, deps.roads);
    deps.constructionStages.startRoad(segment, 'build');
    refreshRoads();
    deps.syncConstructionStages();
    deps.updateResources();
    document.querySelector('#roadStatus')!.textContent = `${deps.roadKind} road placed`;
    void deps.saveGame(false);
  }

  return { refreshRoads, placeRoadAtClient };
}
