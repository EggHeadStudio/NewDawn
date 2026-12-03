import type { Vector3 } from 'three';
import { isDoor, isGate, type StructuralPiece } from '../../construction';
import type { Effects } from '../../effects';
import type { PlayerMotionState } from '../../game/player-motion';
import { planetDistanceMeters } from '../../planet';
import { STATION_RADIUS } from '../../service-station';
import type { World } from '../../world';
import type { CharacterAction } from '../character/animation';
import { togglePostFlame, type TorchState } from '../fire/torch';
import type { WorkerId } from '../npc/workers';
import { terrainTouchesStructures, terrainVertexKey } from '../terrain/structure-protection';

export interface InteractionBuilding {
  kind: string;
  x: number;
  z: number;
}

type Actor = { position: Vector3 };

export interface InteractDependencies<T extends InteractionBuilding> {
  readonly gameStarted: boolean;
  readonly buildMode: boolean;
  readonly playerMotion: Pick<PlayerMotionState, 'climbing' | 'prone' | 'proneBlend'>;
  readonly driving: boolean;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly T[];
  readonly player: Actor;
  readonly vehicle: Actor;
  readonly npc: Actor;
  readonly torch: TorchState;
  readonly world: Pick<World, 'dig'>;
  readonly effects: Pick<Effects, 'burst'>;
  readonly roverInteraction: { enter(): void; exit(): void };
  readonly firePresentation: { invalidate(): void };
  readonly stationPanel: { open(): void };
  readonly storagePanel: { open(record: T): void };
  readonly smelterPanel: { select(record: T): void; show(): void };
  selectedWorker: WorkerId;
  animationAction: CharacterAction;
  animationActionTime: number;
  gameplayBlocked(): boolean;
  nearestPost(): { record: T & { lit: boolean }; distance: number } | undefined;
  stationDistance(position: { x: number; z: number }): number;
  nearestWorker(): { state: { id: WorkerId } } | undefined;
  worldDistance(a: Vector3, b: Vector3): number;
  releasePointerLock(): void;
  clearMovement(): void;
  interactWithDoor(piece: StructuralPiece): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
  refreshNpcPanel(): void;
  refreshAinoPanel(): void;
  currentResidence(): { status: string } | null | undefined;
  openResidencePanel(): void;
}

// The comma expressions retain the original unbound calls to local functions.
export function runInteract<T extends InteractionBuilding>(deps: InteractDependencies<T>) {
  if (!deps.gameStarted || (0, deps.gameplayBlocked)() || deps.buildMode || deps.playerMotion.climbing) return;
  if (deps.playerMotion.prone || deps.playerMotion.proneBlend >= 0.05) { (0, deps.toast)('Stand up first'); return; }
  if (deps.driving) {
    deps.roverInteraction.exit();
    return;
  }
  const door = deps.structures.filter(piece => ((isDoor(piece.kind) || isGate(piece.kind)) && Math.abs(piece.y - deps.player.position.y) < 2)
    || (piece.kind === 'hatch' && Math.abs(piece.y - deps.player.position.y) < 2.7))
    .map(piece => ({ piece, distance: planetDistanceMeters(piece, deps.player.position) }))
    .filter(candidate => candidate.distance < 2.5)
    .sort((a, b) => a.distance - b.distance)[0];
  const smelter = deps.buildingRecords.filter(record => record.kind === 'smelter')
    .map(record => ({ record, distance: planetDistanceMeters(record, deps.player.position) }))
    .filter(candidate => candidate.distance < 3.2).sort((a, b) => a.distance - b.distance)[0];
  const storage = deps.buildingRecords.filter(record => record.kind === 'storage')
    .map(record => ({ record, distance: planetDistanceMeters(record, deps.player.position) }))
    .filter(candidate => candidate.distance < 3.2).sort((a, b) => a.distance - b.distance)[0];
  const post = (0, deps.nearestPost)();
  const stationRange = (0, deps.stationDistance)(deps.player.position);
  const worker = (0, deps.nearestWorker)();
  if (stationRange < 2.5 && stationRange <= Math.min((0, deps.worldDistance)(deps.vehicle.position, deps.player.position),
    (0, deps.worldDistance)(deps.npc.position, deps.player.position), smelter?.distance ?? Infinity, post?.distance ?? Infinity,
    storage?.distance ?? Infinity, door?.distance ?? Infinity)) {
    (0, deps.releasePointerLock)();
    (0, deps.clearMovement)();
    deps.stationPanel.open();
    return;
  }
  if (door && door.distance <= Math.min((0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position), smelter?.distance ?? Infinity, post?.distance ?? Infinity, storage?.distance ?? Infinity)) {
    (0, deps.interactWithDoor)(door.piece);
    return;
  }
  if (post && post.distance <= Math.min((0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position), smelter?.distance ?? Infinity, storage?.distance ?? Infinity)) {
    if (!togglePostFlame(post.record, deps.torch)) { (0, deps.toast)('Equip and ignite your torch first'); return; }
    deps.firePresentation.invalidate();
    (0, deps.toast)(post.record.lit ? 'Torch post lit' : 'Torch post extinguished');
    void (0, deps.saveGame)(false);
    return;
  }
  if (storage && storage.distance <= Math.min((0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position), smelter?.distance ?? Infinity)) {
    (0, deps.releasePointerLock)();
    (0, deps.clearMovement)();
    deps.storagePanel.open(storage.record);
  } else if (smelter && smelter.distance <= Math.min((0, deps.worldDistance)(deps.vehicle.position, deps.player.position), (0, deps.worldDistance)(deps.npc.position, deps.player.position))) {
    (0, deps.releasePointerLock)();
    deps.smelterPanel.select(smelter.record);
    (0, deps.clearMovement)();
    deps.smelterPanel.show();
  } else if ((0, deps.worldDistance)(deps.vehicle.position, deps.player.position) < 3.2) {
    deps.roverInteraction.enter();
  } else if ((0, deps.worldDistance)(deps.npc.position, deps.player.position) < 3) {
    (0, deps.releasePointerLock)();
    (0, deps.refreshNpcPanel)();
    (0, deps.clearMovement)();
    document.querySelector('#npcPanel')!.classList.remove('hidden');
  } else if (worker) {
    (0, deps.releasePointerLock)();
    (0, deps.clearMovement)();
    deps.selectedWorker = worker.state.id;
    (0, deps.refreshAinoPanel)();
    document.querySelector('#ainoPanel')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeAino')!.focus();
  } else if ((0, deps.currentResidence)()?.status === 'complete') {
    (0, deps.openResidencePanel)();
  } else {
    if (stationRange < STATION_RADIUS + 1) { (0, deps.toast)('The service station ground is protected'); return; }
    const vertex = terrainVertexKey(Math.round(deps.player.position.x), Math.round(deps.player.position.z));
    if (terrainTouchesStructures(new Set([vertex]), deps.structures)) {
      (0, deps.toast)('Cannot dig under construction');
      return;
    }
    deps.world.dig(deps.player.position.x, deps.player.position.z);
    deps.animationAction = 'mine';
    deps.animationActionTime = 0.6;
    deps.effects.burst(deps.player.position, 'soil');
    (0, deps.toast)('Excavated terrain');
  }
}
