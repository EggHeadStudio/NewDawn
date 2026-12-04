import * as THREE from 'three';
import {
  boundaryGroundIsSupported, excavatedPlacementClear, FLOOR_HEIGHT, floorBlocksBody, hatchBlocksBody,
  isBeam, isBoundaryPiece, isDoor, isEdgePiece, isFloorPiece, isLadder, isPost, isWindow, pieceBlocks, pieceLocal, replacementProblem, replacementTarget,
  snapPiece, suggestFloorEdge, type PieceKind, type PieceRotation, type StructuralPiece,
} from '../../construction';
import type { ConstructionInputState } from '../../game/construction-input';
import { buildingCosts, buildingRadius, canAfford, placementProblem, type BuildingPosition, type Inventory } from '../../gameplay';
import { ladderPassageProblem } from '../../ladder';
import { planetDistanceMeters } from '../../planet';
import type { RoadSegment } from '../../roads';
import { STATION_RADIUS } from '../../service-station';
import type { World } from '../../world';
import { isPieceKind } from '../ui/panels/build';
import { createPlacementSupportChecker, isSupportedEdge } from './support';
import { furnitureFloor, isFurniture } from './furniture';

interface BuildPlacementDependencies {
  readonly constructionInput: ConstructionInputState;
  readonly buildAim: THREE.Vector2;
  readonly buildTarget: THREE.Vector3;
  readonly structures: StructuralPiece[];
  readonly constructionRevision: number;
  readonly roads: RoadSegment[];
  readonly buildingRecords: BuildingPosition[];
  readonly world: Pick<World, 'heightAt' | 'findNearest' | 'findNearestDeposit'>;
  readonly player: THREE.Group;
  readonly npc: THREE.Group;
  readonly vehicle: THREE.Group;
  parkedRovers?(): readonly THREE.Vector3[];
  readonly resources: Inventory;
  readonly ingots: { iron: number; glass: number };
  stationDistance(position: { x: number; z: number }): number;
  workerEntries(): Array<{ actor: THREE.Group }>;
}

export function createBuildPlacement(deps: BuildPlacementDependencies) {
  const checkPlacementSupport = createPlacementSupportChecker();
  function updateBuildTarget(x: number, z: number) {
    deps.buildAim.set(x, z);
    if (!isPieceKind(deps.constructionInput.buildKind)) {
      x = Math.round(x);
      z = Math.round(z);
      deps.buildTarget.set(x, deps.world.heightAt(x, z), z);
      return;
    }
    if (deps.constructionInput.buildKind === 'wallLight' || deps.constructionInput.buildKind === 'ceilingLight') {
      const mount = deps.structures.filter(piece => piece.level === deps.constructionInput.buildLevel
        && Math.hypot(piece.x - x, piece.z - z) <= 1.45
        && (deps.constructionInput.buildKind === 'wallLight' ? piece.kind === 'wall' || piece.kind === 'stoneWall'
          : piece.kind === 'roof' && !piece.automatic))
        .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (mount) {
        const side = pieceLocal(mount, deps.player.position.x, deps.player.position.z).z >= 0 ? 0 : 2;
        deps.constructionInput.buildRotation = (mount.rotation + side) * Math.PI / 2;
        deps.buildTarget.set(mount.x, mount.y, mount.z);
        return;
      }
    }
    if (isEdgePiece(deps.constructionInput.buildKind) && !deps.constructionInput.manualBuildOrientation) {
      const targetKinds: PieceKind[] = isDoor(deps.constructionInput.buildKind) ? ['doorframe'] : isWindow(deps.constructionInput.buildKind) ? ['windowframe']
        : (['wall', 'doorframe', 'windowframe'] as PieceKind[]).filter(kind => kind !== deps.constructionInput.buildKind);
      // Include the furthest terrain point that can snap to the frame's two-unit grid slot.
      const targetRadius = isDoor(deps.constructionInput.buildKind) || isWindow(deps.constructionInput.buildKind) ? Math.SQRT2 + 0.01 : 0.75;
      const existing = deps.structures
        .filter(piece => targetKinds.includes(piece.kind) && piece.level === deps.constructionInput.buildLevel && Math.hypot(piece.x - x, piece.z - z) <= targetRadius)
        .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)
          || a.x - b.x || a.z - b.z || a.rotation - b.rotation)[0];
      const edge = existing ?? suggestFloorEdge(x, z, deps.constructionInput.buildLevel, deps.structures);
      if (edge) {
        deps.constructionInput.buildRotation = edge.rotation * Math.PI / 2;
        deps.buildTarget.set(edge.x, edge.y, edge.z);
        return;
      }
    }
    const rotation = (Math.round(deps.constructionInput.buildRotation / (Math.PI / 2)) % 2) as PieceRotation;
    const snapped = snapPiece(deps.constructionInput.buildKind, x, z, rotation);
    const anchor = deps.structures
      .filter(piece => Math.hypot(piece.x - snapped.x, piece.z - snapped.z) <= 3.1)
      .sort((a, b) => Math.hypot(a.x - snapped.x, a.z - snapped.z) - Math.hypot(b.x - snapped.x, b.z - snapped.z))[0];
    const base = anchor ? anchor.y - anchor.level * FLOOR_HEIGHT : Math.round(deps.world.heightAt(snapped.x, snapped.z) * 4) / 4;
    deps.buildTarget.set(snapped.x, base + deps.constructionInput.buildLevel * FLOOR_HEIGHT, snapped.z);
  }

  function selectedPiece(): StructuralPiece {
    if (!isPieceKind(deps.constructionInput.buildKind)) throw new Error('No structural piece selected');
    return {
      id: 'preview', kind: deps.constructionInput.buildKind, x: deps.buildTarget.x, z: deps.buildTarget.z, y: deps.buildTarget.y,
      level: deps.constructionInput.buildLevel, rotation: (isEdgePiece(deps.constructionInput.buildKind) || isBeam(deps.constructionInput.buildKind) ? Math.round(deps.constructionInput.buildRotation / (Math.PI / 2)) % 2
        : deps.constructionInput.buildKind === 'stairs' || deps.constructionInput.buildKind === 'hatch' || isLadder(deps.constructionInput.buildKind)
          || deps.constructionInput.buildKind === 'wallLight' || isFurniture(deps.constructionInput.buildKind)
          ? Math.round(deps.constructionInput.buildRotation / (Math.PI / 2)) % 4 : 0) as PieceRotation,
      open: false,
    };
  }

  function placementIssue() {
    if (!deps.constructionInput.targetOnTerrain) return 'Point at the terrain';
    if (isPieceKind(deps.constructionInput.buildKind)) {
      const piece = selectedPiece();
      if ((0, deps.stationDistance)(piece) < STATION_RADIUS + 1.5) return 'Too close to the service station';
      if (deps.structures.length >= 10000 && !replacementTarget(piece, deps.structures)) return 'Structural piece limit reached';
      if ((isFloorPiece(piece.kind) || piece.kind === 'stairs') && deps.roads.some(road => road.kind === 'paving'
        && road.x === piece.x && road.z === piece.z && Math.abs(road.height - piece.y) < 0.25)) {
        return 'Remove paving before building here';
      }
      const ground = deps.world.heightAt(piece.x, piece.z);
      if (ground <= 0.15) return 'Choose dry ground';
      if (!excavatedPlacementClear(piece, (x, z) => deps.world.heightAt(x, z))) return 'Clear the ground at this level first';
      if (isFurniture(piece.kind)) {
        const floor = furnitureFloor(piece, deps.structures);
        if (!floor) return 'Build a floor under the furniture';
        const problem = checkPlacementSupport(floor, deps.structures, deps.constructionRevision, (x, z) => deps.world.heightAt(x, z));
        if (problem) return problem;
      }
      if (isLadder(piece.kind) || piece.kind === 'stairs') {
        if (!Number.isFinite(ground)) return 'Cannot verify structural support';
        const lower = deps.structures.find(other => isFloorPiece(other.kind) && other.x === piece.x && other.z === piece.z
          && Math.abs(other.y - piece.y) < 0.05 && !(other.kind === 'hatch' && other.open));
        if (Math.abs(ground - piece.y) > 0.25) {
          if (!lower) return isLadder(piece.kind) ? 'Build a floor under the ladder' : 'Build a floor under the stairs';
          const supportProblem = checkPlacementSupport(lower, deps.structures, deps.constructionRevision, (x, z) => deps.world.heightAt(x, z));
          if (supportProblem) return supportProblem;
        }
      }
      if (isLadder(piece.kind)) {
        const problem = ladderPassageProblem(piece, deps.structures, false);
        if (problem) return problem;
      }
      if (isBoundaryPiece(piece.kind) && piece.level === 0) {
        const supportedByFloor = deps.structures.some(other => isFloorPiece(other.kind) && other.level === piece.level
          && Math.abs(other.y - piece.y) < 0.05 && Math.hypot(other.x - piece.x, other.z - piece.z) <= 1.05);
        if (!supportedByFloor) {
          const heights = [-0.9, 0, 0.9].map(offset => deps.world.heightAt(piece.x + (piece.rotation === 0 ? offset : 0),
            piece.z + (piece.rotation === 1 ? offset : 0)));
          if (!boundaryGroundIsSupported(piece, heights)) return 'Level the ground before building the fence';
        }
      }
      if (deps.buildingRecords.some(other => Math.hypot(piece.x - other.x, piece.z - other.z) < buildingRadius(other.kind) + 1)) return 'Too close to another building';
      if ([deps.player, deps.npc, ...(0, deps.workerEntries)().map(entry => entry.actor)].some(actor =>
        pieceBlocks(piece, actor.position.x, actor.position.y, actor.position.z)
        || hatchBlocksBody(piece, actor.position.x, actor.position.y, actor.position.z)
        || (actor.position.y < piece.y - 0.05 && floorBlocksBody(piece, actor.position)))) return 'Move away from the character';
      if ([deps.vehicle.position, ...(deps.parkedRovers?.() ?? [])].some(point =>
        Math.hypot(piece.x - point.x, piece.z - point.z) < 1.5 && Math.abs(piece.y - point.y) < 2)) return 'Move away from the rover';
      if (deps.world.findNearest(piece.x, piece.z, 1) || deps.world.findNearestDeposit(piece.x, piece.z, 1)) return 'Clear nearby resources';
      const structuralProblem = replacementProblem(piece, deps.structures, deps.resources, deps.ingots);
      if (structuralProblem) return structuralProblem;
      if (isFloorPiece(piece.kind) || isPost(piece.kind) || isBeam(piece.kind) || piece.kind === 'roof'
        || (isSupportedEdge(piece.kind) && !replacementTarget(piece, deps.structures))) {
        const supportProblem = checkPlacementSupport(piece, deps.structures, deps.constructionRevision, (x, z) => deps.world.heightAt(x, z));
        if (supportProblem) return supportProblem;
      }
      return isWindow(piece.kind) && deps.ingots.glass < 1 ? 'Need 1 glass' : null;
    }
    const problem = placementProblem(deps.buildTarget, deps.constructionInput.buildKind, deps.buildTarget.y, deps.buildingRecords, deps.player.position);
    if (problem) return problem;
    const footprint = buildingRadius(deps.constructionInput.buildKind);
    if ((0, deps.stationDistance)(deps.buildTarget) < STATION_RADIUS + footprint) return 'Too close to the service station';
    if (deps.structures.some(piece => Math.hypot(piece.x - deps.buildTarget.x, piece.z - deps.buildTarget.z) < footprint + 1)) return 'Too close to another building';
    if (Math.hypot(deps.buildTarget.x - deps.npc.position.x, deps.buildTarget.z - deps.npc.position.z) < footprint + 0.6) return 'Move away from Taru';
    if ((0, deps.workerEntries)().some(({ actor }) => planetDistanceMeters(deps.buildTarget, actor.position) < footprint + 0.6)) return 'Move away from the character';
    if ([deps.vehicle.position, ...(deps.parkedRovers?.() ?? [])].some(point =>
      Math.hypot(deps.buildTarget.x - point.x, deps.buildTarget.z - point.z) < footprint + 1.2
      && (point === deps.vehicle.position || Math.abs(deps.buildTarget.y - point.y) < 2))) return 'Move away from the rover';
    if (deps.world.findNearest(deps.buildTarget.x, deps.buildTarget.z, footprint + 0.45) || deps.world.findNearestDeposit(deps.buildTarget.x, deps.buildTarget.z, footprint + 0.45)) return 'Clear nearby resources';
    const radius = footprint * 0.7;
    const heights = [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]
      .map(([x, z]) => deps.world.heightAt(deps.buildTarget.x + x, deps.buildTarget.z + z));
    if (Math.max(...heights, deps.buildTarget.y) - Math.min(...heights, deps.buildTarget.y) > 1.5) return 'Ground is too steep';
    if (!canAfford(deps.resources, buildingCosts[deps.constructionInput.buildKind])) return 'Not enough resources';
    return null;
  }

  return { updateBuildTarget, selectedPiece, placementIssue };
}
