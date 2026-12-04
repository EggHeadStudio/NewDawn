import type { Vector3 } from 'three';
import { isDoor, isGate, type StructuralPiece } from '../../construction';
import type { PlayerMotionState } from '../../game/player-motion';
import { planetDistanceMeters } from '../../planet';
import { workerDisplayName, type WorkerState } from '../npc/workers';
import type { InteractionBuilding } from './interact';

type Actor = { position: Vector3 };

export interface InteractionHintDependencies {
  readonly driving: boolean;
  readonly carryingBody?: boolean;
  readonly buildMode: boolean;
  readonly toolMode: 'normal' | 'terrain' | 'road' | 'paint' | 'remove';
  readonly playerMotion: Pick<PlayerMotionState, 'climbing'>;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly InteractionBuilding[];
  readonly player: Actor;
  readonly vehicle: Actor;
  readonly npc: Actor;
  nearestPost(): { record: { kind?: string; lit: boolean }; distance: number } | undefined;
  stationDistance(position: { x: number; z: number }): number;
  nearestWorker(): { state: WorkerState } | undefined;
  worldDistance(a: Vector3, b: Vector3): number;
  setJumpLabel(): void;
  updateGatherHint(dt: number): void;
  updateCameraHint(action?: string): void;
  bodyHint?(): string | undefined;
}

export function createInteractionHint(deps: InteractionHintDependencies) {
  return function updateInteractionHint(dt: number) {
    if (!deps.driving && !deps.buildMode && deps.toolMode !== 'remove') {
      (0, deps.setJumpLabel)();
      (0, deps.updateGatherHint)(dt);
      if (deps.carryingBody && !deps.playerMotion.climbing) {
        document.querySelector('#actionB span')!.textContent = 'Drop body';
        (0, deps.updateCameraHint)('Drop body');
        return;
      }
      const post = (0, deps.nearestPost)();
      const nearestDoor = deps.structures.filter(piece => ((isDoor(piece.kind) || isGate(piece.kind)) && Math.abs(piece.y - deps.player.position.y) < 2)
        || (piece.kind === 'hatch' && Math.abs(piece.y - deps.player.position.y) < 2.7))
        .map(piece => ({ piece, distance: planetDistanceMeters(piece, deps.player.position) }))
        .sort((a, b) => a.distance - b.distance)[0];
      const closestDoor = nearestDoor?.distance ?? Infinity;
      const closestSmelter = deps.buildingRecords.filter(record => record.kind === 'smelter')
        .reduce((distance, record) => Math.min(distance, planetDistanceMeters(record, deps.player.position)), Infinity);
      const closestStorage = deps.buildingRecords.filter(record => record.kind === 'storage')
        .reduce((distance, record) => Math.min(distance, planetDistanceMeters(record, deps.player.position)), Infinity);
      const closestStation = (0, deps.stationDistance)(deps.player.position);
      const otherDistance = Math.min(closestDoor, closestSmelter, closestStation, (0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position));
      const nearby = post && post.distance < Math.min(otherDistance, closestStorage);
      const storageNearby = closestStorage < 3.2 && closestStorage < Math.min(otherDistance, post?.distance ?? Infinity);
      const stationNearby = closestStation < 2.5 && closestStation < Math.min(closestDoor, closestSmelter, closestStorage,
        post?.distance ?? Infinity, (0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position));
      const hatchNearby = nearestDoor?.piece.kind === 'hatch' && closestDoor < 2.5
        && closestDoor < Math.min(closestSmelter, closestStorage, closestStation, post?.distance ?? Infinity,
          (0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position));
      const gateNearby = nearestDoor && isGate(nearestDoor.piece.kind) && closestDoor < 2.5
        && closestDoor < Math.min(closestSmelter, closestStorage, closestStation, post?.distance ?? Infinity,
          (0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position));
      const workerNearby = (0, deps.nearestWorker)();
      const workerHint = workerNearby && (0, deps.worldDistance)(deps.npc.position, deps.player.position) >= 3 && (0, deps.worldDistance)(deps.vehicle.position, deps.player.position) >= 3.2
        && closestDoor >= 2.5 && closestSmelter >= 3.2 && closestStorage >= 3.2 && closestStation >= 2.5 && !post;
      const bodyHint = !deps.playerMotion.climbing && !workerNearby && !post
        && closestDoor >= 2.5 && closestSmelter >= 3.2 && closestStorage >= 3.2 && closestStation >= 2.5
        && (0, deps.worldDistance)(deps.npc.position, deps.player.position) >= 3
        && (0, deps.worldDistance)(deps.vehicle.position, deps.player.position) >= 3.2 ? deps.bodyHint?.() : undefined;
      const fireName = post?.record.kind === 'campfire' ? 'campfire' : 'torch';
      const hint = deps.playerMotion.climbing ? 'Climbing' : nearby ? `${post.record.lit ? 'Extinguish' : 'Light'} ${fireName}` : storageNearby ? 'Storage'
        : stationNearby ? 'Service station' : hatchNearby ? (nearestDoor.piece.open ? 'Close hatch' : 'Open hatch')
          : gateNearby ? (nearestDoor.piece.open ? 'Close gate' : 'Open gate') : workerHint ? workerDisplayName(workerNearby.state) : bodyHint ?? 'Interact';
      document.querySelector('#actionB span')!.textContent = hint;
      (0, deps.updateCameraHint)(deps.playerMotion.climbing || nearby || storageNearby || stationNearby || hatchNearby || gateNearby || workerHint || bodyHint ? hint : undefined);
    }
  };
}
