import { Vector3 } from 'three';
import type { Effects } from '../../effects';
import { buildingRadius, type BuildingPosition, type Position } from '../../gameplay';
import { STATION_RADIUS } from '../../service-station';
import type { World } from '../../world';
import { terrainBrushTouchesStructures, terrainTouchesStructures } from './structure-protection';

export type TerrainOperation = 'lower' | 'raise' | 'flatten' | 'smooth' | 'slope';

export interface TerrainRuntimeDependencies {
  readonly world: Pick<World, 'heightAt' | 'editTerrain' | 'undoTerrain'>;
  readonly terrainOperation: TerrainOperation;
  readonly terrainBrush: number;
  readonly structures: readonly Position[];
  readonly buildingRecords: readonly BuildingPosition[];
  readonly roads: readonly Position[];
  readonly effects: Pick<Effects, 'burst'>;
  readonly terrainStatus: { textContent: string | null };
  terrainPoint(clientX: number, clientY: number): Position | null;
  stationDistance(point: Position): number;
  refreshDroppedStoneModels(resample: boolean): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createTerrainRuntime(deps: TerrainRuntimeDependencies) {
  let terrainTargetHeight = 0;
  const terrainHistoryLimit: Array<ReturnType<World['editTerrain']>> = [];
  let terrainApplyCooldown = 0;

  function applyTerrainAtClient(clientX: number, clientY: number) {
    if (performance.now() - terrainApplyCooldown < 180) return;
    const point = deps.terrainPoint(clientX, clientY);
    if (!point) { deps.terrainStatus.textContent = 'Point at the terrain'; return; }
    if (deps.structures.some(piece => Math.hypot(piece.x - point.x, piece.z - point.z) < Math.max(2.2, deps.terrainBrush + Math.SQRT2))
      || terrainBrushTouchesStructures(point, deps.terrainBrush, deps.structures)
      || deps.buildingRecords.some(record => Math.hypot(record.x - point.x, record.z - point.z) < buildingRadius(record.kind) + 1)
      || deps.roads.some(road => Math.hypot(road.x - point.x, road.z - point.z) < 2)
      || deps.stationDistance(point) < STATION_RADIUS + deps.terrainBrush + 1) {
      deps.terrainStatus.textContent = 'Protected construction or road';
      return;
    }
    if (deps.terrainOperation === 'flatten') terrainTargetHeight = deps.world.heightAt(point.x, point.z);
    const changes = deps.world.editTerrain(point.x, point.z, deps.terrainBrush,
      deps.terrainOperation === 'slope' ? 'smooth' : deps.terrainOperation, terrainTargetHeight);
    if (changes.length) {
      deps.refreshDroppedStoneModels(true);
      deps.effects.burst(new Vector3(point.x, deps.world.heightAt(point.x, point.z), point.z), 'soil');
      terrainHistoryLimit.push(changes);
      if (terrainHistoryLimit.length > 20) terrainHistoryLimit.shift();
      deps.terrainStatus.textContent = `${deps.terrainOperation.toUpperCase()} · ${changes.length} vertices`;
    } else {
      deps.terrainStatus.textContent = 'No terrain change at this elevation';
    }
    terrainApplyCooldown = performance.now();
    void deps.saveGame(false);
  }

  function undoTerrain() {
    const changes = terrainHistoryLimit.at(-1);
    if (!changes) { deps.toast('No terrain edit to undo'); return; }
    if (terrainTouchesStructures(new Set(changes.map(change => change.key)), deps.structures)) {
      deps.toast('Cannot undo terrain under construction');
      return;
    }
    terrainHistoryLimit.pop();
    deps.world.undoTerrain(changes);
    deps.refreshDroppedStoneModels(true);
    deps.toast('Terrain edit undone');
    void deps.saveGame(false);
  }

  return { applyTerrainAtClient, undoTerrain };
}
