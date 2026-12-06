import type { Group, MeshStandardMaterial, Object3D, Scene, Vector3 } from 'three';
import { pieceBlocks, type StructuralPiece } from '../../construction';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import { nearestPlanetPosition, PLANET_WIDTH, planetCoordinates, planetDistanceMeters } from '../../planet';
import type { RoadSegment } from '../../roads';
import { createServiceStation, findServiceSite, STATION_RADIUS, type ServiceStation } from '../../service-station';
import { createServiceStationModel, disposeServiceStationModel, installStationGrowth } from '../../service-station-render';
import type { World } from '../../world';

interface StationRuntimeDependencies {
  scene: Scene;
  readonly world: Pick<World, 'size' | 'setRenderDistance' | 'updateChunks' | 'heightAt'
    | 'findNearest' | 'findNearestDeposit' | 'copyGroundCoverVisual' | 'spawnPoint' | 'earthTerrain'>;
  readonly seed: number;
  readonly renderDistance: number;
  readonly player: Object3D;
  readonly npc: Object3D;
  vehicle: Object3D;
  buildingRecords: readonly { kind: BuildingKind; x: number; z: number }[];
  structures: readonly StructuralPiece[];
  roads: readonly RoadSegment[];
  cameraGlobalPosition: Vector3;
  serviceStation: ServiceStation | null;
  toast(message: string): void;
}

export function createStationRuntime(deps: StationRuntimeDependencies) {
  let stationModel: Group | null = null;

  function initializeServiceStation(saved?: ServiceStation) {
    if (saved) {
      deps.serviceStation = { ...saved };
    } else {
      const spawn = deps.world.spawnPoint();
      if (!spawn) throw new Error('Cannot place the station without a world spawn');
      deps.world.setRenderDistance(2);
      deps.world.updateChunks(spawn.x, spawn.z, true);
      const size = deps.world.size;
      const cx = Math.floor(spawn.x / size);
      const cz = Math.floor(spawn.z / size);
      const margin = STATION_RADIUS + 1;
      const nearby = [
        ...deps.buildingRecords.map(record => ({ ...record, radius: buildingRadius(record.kind) })),
        ...deps.structures.map(piece => ({ x: piece.x, z: piece.z, radius: 1.5 })),
        ...deps.roads.map(road => ({ x: road.x, z: road.z, radius: 1.5 })),
        ...[deps.player.position, deps.npc.position, deps.vehicle.position].map(position => ({ x: position.x, z: position.z, radius: 1 })),
      ].map(item => ({ ...nearestPlanetPosition(item.x, item.z, spawn.x, spawn.z), radius: item.radius }))
        .filter(item => Math.hypot(item.x - spawn.x, item.z - spawn.z) < 100 + item.radius);
      const pathBuildings = deps.buildingRecords.map(record => ({ ...record,
        ...nearestPlanetPosition(record.x, record.z, spawn.x, spawn.z) }))
        .filter(record => Math.hypot(record.x - spawn.x, record.z - spawn.z) < 100);
      const pathPieces = deps.structures.map(piece => ({ ...piece,
        ...nearestPlanetPosition(piece.x, piece.z, spawn.x, spawn.z) }))
        .filter(piece => Math.hypot(piece.x - spawn.x, piece.z - spawn.z) < 100);
      const search = (searchRadius: number, maxRadius: number) =>
        findServiceSite(deps.seed, spawn, (x, z) => deps.world.heightAt(x, z), (x, z) =>
          x - margin < (cx - searchRadius) * size || x + margin >= (cx + searchRadius + 1) * size
          || z - margin < (cz - searchRadius) * size || z + margin >= (cz + searchRadius + 1) * size
          || nearby.some(item => Math.hypot(item.x - x, item.z - z) < margin + item.radius)
          || Boolean(deps.world.findNearest(x, z, STATION_RADIUS) || deps.world.findNearestDeposit(x, z, STATION_RADIUS)), maxRadius,
        (x, z, height) => pathBuildings.some(building => Math.hypot(x - building.x, z - building.z)
          < (building.kind === 'shelter' ? 2 : building.kind === 'storage' ? 1.6 : 1))
          || pathPieces.some(piece => pieceBlocks(piece, x, height, z)),
        deps.world.earthTerrain ? PLANET_WIDTH / 2 : undefined);
      let site = search(2, 44);
      if (!site) {
        deps.world.setRenderDistance(3);
        deps.world.updateChunks(spawn.x, spawn.z, true);
        site = search(3, 84);
      }
      if (site) deps.serviceStation = createServiceStation(site);
      else {
        console.warn('No unobstructed dry service-station site found for this world');
        deps.toast('No safe service station site found in this world');
      }
      deps.world.setRenderDistance(deps.renderDistance);
      deps.world.updateChunks(deps.player.position.x, deps.player.position.z, true);
    }
    if (!deps.serviceStation) return;
    stationModel = createServiceStationModel();
    deps.scene.add(stationModel);
    projectServiceStation();
  }

  function projectServiceStation() {
    if (!deps.serviceStation || !stationModel) return;
    const point = nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, deps.player.position.x, deps.player.position.z);
    stationModel.visible = planetDistanceMeters(deps.serviceStation, deps.player.position) < deps.renderDistance * deps.world.size + 18;
    if (!stationModel.visible) return;
    stationModel.position.set(point.x, deps.world.heightAt(point.x, point.z), point.z);
    stationModel.scale.z = planetCoordinates(deps.serviceStation.x, deps.serviceStation.z).reflected
      === planetCoordinates(point.x, point.z).reflected ? 1 : -1;
    for (const kind of ['fern', 'shrub'] as const) {
      if (stationModel.getObjectByName(`station-${kind}`)) continue;
      const visual = deps.world.copyGroundCoverVisual(kind);
      if (visual) installStationGrowth(stationModel, kind, visual,
        (x, z) => deps.world.heightAt(point.x + x, point.z + z * stationModel!.scale.z) - stationModel!.position.y);
    }
    const inside = Math.abs(deps.player.position.x - point.x) < 2.5 && Math.abs(deps.player.position.z - point.z) < 2.7;
    const dx = deps.cameraGlobalPosition.x - deps.player.position.x;
    const dz = (deps.cameraGlobalPosition.z - deps.player.position.z) * stationModel.scale.z;
    const walls = stationModel.userData.stationWalls as Record<string, MeshStandardMaterial[]>;
    for (const [side, surfaces] of Object.entries(walls)) {
      const fade = inside && (side === 'front' ? dz > Math.abs(dx) * 0.5
        : side === 'back' ? -dz > Math.abs(dx) * 0.5
          : side === 'left' ? -dx > Math.abs(dz) * 0.5 : dx > Math.abs(dz) * 0.5);
      for (const material of surfaces) {
        if (material.transparent === fade) continue;
        material.transparent = fade;
        material.opacity = fade ? 0.22 : 1;
        material.depthWrite = !fade;
        material.needsUpdate = true;
      }
    }
  }

  function stationDistance(position: { x: number; z: number }) {
    return deps.serviceStation ? planetDistanceMeters(deps.serviceStation, position) : Infinity;
  }

  function reset() {
    deps.serviceStation = null;
    if (stationModel) {
      deps.scene.remove(stationModel);
      disposeServiceStationModel(stationModel);
      stationModel = null;
    }
  }

  return {
    get model() { return stationModel; },
    initializeServiceStation, projectServiceStation, stationDistance, reset,
  };
}
