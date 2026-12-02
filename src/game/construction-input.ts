import type { PieceKind } from '../construction';
import type { BuildingKind } from '../gameplay';
import type { PaintPreset } from '../paint';
import type { RoadKind } from '../roads';
import type { TerrainOperation } from '../systems/terrain/runtime';

export type ToolMode = 'normal' | 'terrain' | 'road' | 'paint' | 'remove';

export interface ConstructionInputState {
  buildMode: boolean;
  buildKind: BuildingKind | PieceKind;
  buildRotation: number;
  manualBuildOrientation: boolean;
  buildLevel: number;
  targetOnTerrain: boolean;
  toolMode: ToolMode;
  terrainOperation: TerrainOperation;
  terrainBrush: number;
  roadKind: RoadKind;
  paintPreset: PaintPreset;
  paintErase: boolean;
}

export function createConstructionInputState(): ConstructionInputState {
  return {
    buildMode: false,
    buildKind: 'shelter',
    buildRotation: 0,
    manualBuildOrientation: false,
    buildLevel: 0,
    targetOnTerrain: true,
    toolMode: 'normal',
    terrainOperation: 'lower',
    terrainBrush: 3,
    roadKind: 'dirt',
    paintPreset: 'natural',
    paintErase: false,
  };
}
