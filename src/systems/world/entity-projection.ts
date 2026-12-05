import type { Group, Object3D } from 'three';
import { isLadder, type StructuralPiece } from '../../construction';
import { nearestPlanetPosition, planetCoordinates } from '../../planet';
import { connectionLayout, roadSlots, type RoadSegment } from '../../roads';
import type { World } from '../../world';

interface EntityProjectionDependencies {
  readonly player: Object3D;
  readonly npc: Object3D;
  readonly world: Pick<World, 'heightAt'>;
  readonly driving: boolean;
  vehicle: Object3D;
  buildings: readonly Object3D[];
  buildingRecords: Array<{ x: number; y: number; z: number; rotation: number }>;
  structures: StructuralPiece[];
  roads: RoadSegment[];
  roadModels: ReadonlyMap<string, Group>;
  workerEntries(): Array<{ actor: Object3D; state: { x: number; y?: number; z: number; health?: number } }>;
  projectServiceStation(): void;
  updatePowerLines(): void;
  refreshConstruction(): void;
  markStructureCollisionDirty(): void;
}

export function createEntityProjection(deps: EntityProjectionDependencies) {
  return function projectWorldEntities() {
    deps.projectServiceStation();
    const project = (object: Object3D, preserveY = false) => {
      const point = nearestPlanetPosition(object.position.x, object.position.z, deps.player.position.x, deps.player.position.z);
      const changed = point.x !== object.position.x || point.z !== object.position.z;
      if (changed) {
        if (planetCoordinates(object.position.x, object.position.z).reflected !== planetCoordinates(point.x, point.z).reflected) {
          object.rotation.y = Math.PI - object.rotation.y;
        }
        object.position.set(point.x, preserveY ? object.position.y : deps.world.heightAt(point.x, point.z), point.z);
      }
      return changed;
    };
    project(deps.npc);
    for (const { actor, state } of deps.workerEntries()) {
      if ((state.health ?? 100) <= 0) continue; // The remains runtime reprojects its own anchors.
      project(actor, true);
      state.x = actor.position.x;
      state.y = actor.position.y;
      state.z = actor.position.z;
    }
    if (!deps.driving) project(deps.vehicle);
    let powerLinesChanged = false;
    deps.buildings.forEach((building, index) => {
      if (!project(building)) return;
      deps.buildingRecords[index].x = building.position.x;
      deps.buildingRecords[index].z = building.position.z;
      deps.buildingRecords[index].y = building.position.y;
      deps.buildingRecords[index].rotation = building.rotation.y;
      powerLinesChanged = true;
    });
    if (powerLinesChanged) deps.updatePowerLines();
    let structuresChanged = false;
    for (const piece of deps.structures) {
      const point = nearestPlanetPosition(piece.x, piece.z, deps.player.position.x, deps.player.position.z);
      if (piece.x !== point.x || piece.z !== point.z) {
        if (planetCoordinates(piece.x, piece.z).reflected !== planetCoordinates(point.x, point.z).reflected) {
          if (piece.kind === 'stairs' || piece.kind === 'hatch' || piece.kind === 'wallLight' || isLadder(piece.kind)) {
            if (piece.rotation === 0) piece.rotation = 2;
            else if (piece.rotation === 2) piece.rotation = 0;
          }
          if (piece.roofShape?.axis === 1) {
            const [left, middle, right] = piece.roofShape.heights;
            piece.roofShape = { ...piece.roofShape, heights: [right, middle, left] };
          }
        }
        piece.x = point.x;
        piece.z = point.z;
        structuresChanged = true;
      }
    }
    if (structuresChanged) {
      deps.refreshConstruction();
    }
    if (powerLinesChanged || structuresChanged) deps.markStructureCollisionDirty();
    let roadsChanged = false;
    for (const road of deps.roads) {
      const point = nearestPlanetPosition(road.x, road.z, deps.player.position.x, deps.player.position.z);
      if (road.x === point.x && road.z === point.z) continue;
      road.x = point.x;
      road.z = point.z;
      roadsChanged = true;
    }
    if (roadsChanged) {
      const slots = roadSlots(deps.roads);
      for (const road of deps.roads) {
        const model = deps.roadModels.get(road.id);
        if (!model) throw new Error(`Missing road model: ${road.id}`);
        road.rotation = connectionLayout(road.x, road.z, slots).rotation;
        model.position.set(road.x, road.height + 0.035, road.z);
        model.rotation.y = road.rotation;
      }
    }
  };
}
