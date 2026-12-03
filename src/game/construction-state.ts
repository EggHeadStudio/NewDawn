import type { Group } from 'three';
import type { StructuralPiece } from '../construction';
import type { SurfacePaint } from '../paint';
import type { RoadSegment } from '../roads';
import type { BuildingRecord } from '../systems/construction/build-runtime';
import type { PaintHistoryEntry } from '../systems/construction/paint-runtime';

export interface ConstructionState {
  buildings: Group[];
  buildingRecords: BuildingRecord[];
  structures: StructuralPiece[];
  roads: RoadSegment[];
  surfacePaint: SurfacePaint[];
  paintHistory: PaintHistoryEntry<BuildingRecord>[];
}

export function createConstructionState(): ConstructionState {
  return {
    buildings: [],
    buildingRecords: [],
    structures: [],
    roads: [],
    surfacePaint: [],
    paintHistory: [],
  };
}
