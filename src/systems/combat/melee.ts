import * as THREE from 'three';
import { defeatEnemy } from '../aliens/defeat';
import type { StructuralPiece } from '../../construction';
import type { Effects } from '../../effects';
import type { HandTool, Inventory } from '../../gameplay';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { rayIsObstructed, type SolidBuilding } from '../../physics';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { makeCarcass } from '../wildlife/carcass';
import type { World } from '../../world';
import type { CharacterAction } from '../character/animation';
import type { WorkerRuntime } from '../npc/runtime';
import type { WorkerState } from '../npc/workers';

type WorkerEntry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };
type PendingMelee =
  | { target: THREE.Group; kind: 'enemy'; damage: number; time: number }
  | { target: THREE.Group; kind: 'worker'; damage: number; time: number }
  | { target: StructuralPiece; kind: 'structure'; time: number }
  | { target: THREE.Group; kind: 'building'; time: number }
  | { target: AnimalState; kind: 'animal'; damage: number; time: number };

export interface MeleeDependencies {
  readonly scene: THREE.Scene;
  readonly player: THREE.Group;
  readonly playerGeographic: GeographicPosition;
  readonly world: Pick<World, 'heightAt'>;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly SolidBuilding[];
  readonly enemies: THREE.Group[];
  readonly wildlife: AnimalState[];
  readonly resources: Inventory;
  readonly effects: Pick<Effects, 'burst'>;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly climbing: boolean;
  readonly prone: boolean;
  readonly proneBlend: number;
  readonly selectedWeapon: HandTool;
  readonly carryingBody?: boolean;
  attackCooldown: number;
  animationAction: CharacterAction;
  animationActionTime: number;
  gameplayBlocked(): boolean;
  hostileWorkerInReach(): WorkerEntry | undefined;
  workerEntries(): WorkerEntry[];
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  hurtWorker(entry: WorkerEntry): void;
  aimedStructure(): { piece: StructuralPiece; point: THREE.Vector3 } | undefined;
  damageStructure(piece: StructuralPiece, point: THREE.Vector3): void;
  aimedBuilding(): { model: THREE.Group; point: THREE.Vector3 } | undefined;
  damageBuilding(model: THREE.Group, point: THREE.Vector3): void;
  updateResources(): void;
  toast(message: string): void;
}

export function createMeleeRuntime(deps: MeleeDependencies) {
  let pendingMelee: PendingMelee | null = null;

  function meleeAttack() {
    if (!deps.gameStarted || deps.gameplayBlocked() || deps.driving || deps.buildMode || deps.climbing) return;
    if (deps.carryingBody) { deps.toast('Drop the body first'); return; }
    if (deps.prone || deps.proneBlend >= 0.05) { deps.toast('Stand up first'); return; }
    if (deps.attackCooldown > 0) return;
    const structure = deps.selectedWeapon === 'axe' ? deps.aimedStructure() : undefined;
    const building = !structure && deps.selectedWeapon === 'axe' ? deps.aimedBuilding() : undefined;
    const construction = structure ? { target: structure.piece, kind: 'structure' as const }
      : building ? { target: building.model, kind: 'building' as const } : undefined;
    if (construction) {
      deps.attackCooldown = 0.6;
      deps.animationAction = 'attack';
      deps.animationActionTime = 0.5;
      pendingMelee = { ...construction, time: 0.28 };
      return;
    }
    const enemy = deps.enemies.find(item => !item.userData.dead && deps.worldDistance(item.position, deps.player.position) < 2.8);
    if (enemy) {
      const toEnemy = enemy.position.clone().sub(deps.player.position).setY(0);
      if (toEnemy.lengthSq() === 0) return;
      const heading = Math.atan2(toEnemy.x, toEnemy.z);
      deps.player.rotation.y = heading;
      if (rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
        enemy.position.x, enemy.position.y + 1, enemy.position.z, deps.structures, deps.buildingRecords)) {
        deps.toast('Attack blocked');
        return;
      }
      deps.attackCooldown = 0.6;
      deps.animationAction = 'attack';
      deps.animationActionTime = 0.5;
      pendingMelee = { target: enemy, kind: 'enemy', damage: deps.selectedWeapon === 'axe' ? 2 : deps.selectedWeapon === 'stick' ? 1 : 1, time: 0.28 };
      return;
    }
    const hostile = deps.hostileWorkerInReach();
    if (hostile) {
      const target = hostile.actor;
      if (rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
        target.position.x, target.position.y + 1, target.position.z, deps.structures, deps.buildingRecords)) {
        deps.toast('Attack blocked');
        return;
      }
      deps.player.rotation.y = Math.atan2(target.position.x - deps.player.position.x, target.position.z - deps.player.position.z);
      deps.attackCooldown = 0.6;
      deps.animationAction = 'attack';
      deps.animationActionTime = 0.5;
      pendingMelee = { target, kind: 'worker', damage: 1, time: 0.28 };
      return;
    }
    const animal = deps.wildlife.find(item => item.health > 0 && geographicDistanceMeters(
      item.geographic ?? planetPositionToGeographic(item.x, item.z), deps.playerGeographic) < 2);
    if (animal) {
      if (rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
        animal.x, deps.world.heightAt(animal.x, animal.z) + 1, animal.z, deps.structures, deps.buildingRecords)) {
        deps.toast('Attack blocked');
        return;
      }
      deps.attackCooldown = 0.6;
      deps.player.rotation.y = Math.atan2(animal.x - deps.player.position.x, animal.z - deps.player.position.z);
      deps.animationAction = 'attack';
      deps.animationActionTime = 0.5;
      pendingMelee = { target: animal, kind: 'animal', damage: deps.selectedWeapon === 'axe' ? 2 : deps.selectedWeapon === 'stick' ? 1 : 1, time: 0.28 };
      return;
    }
    deps.attackCooldown = 0.6;
    deps.animationAction = 'attack';
    deps.animationActionTime = 0.5;
  }

  function updateMelee(dt: number) {
    if (deps.carryingBody) { pendingMelee = null; return; }
    if (pendingMelee) {
      pendingMelee.time -= dt;
      if (pendingMelee.time <= 0) {
        const pending = pendingMelee;
        pendingMelee = null;
        if (pending.kind === 'structure') {
          const hit = deps.aimedStructure();
          if (hit?.piece === pending.target) deps.damageStructure(hit.piece, hit.point);
        } else if (pending.kind === 'building') {
          const hit = deps.aimedBuilding();
          if (hit?.model === pending.target) deps.damageBuilding(hit.model, hit.point);
        } else if (pending.kind === 'enemy') {
          const enemy = pending.target;
          if (deps.enemies.includes(enemy) && !enemy.userData.dead) {
            const blocked = rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
              enemy.position.x, enemy.position.y + 1, enemy.position.z, deps.structures, deps.buildingRecords);
            if (!blocked && deps.worldDistance(enemy.position, deps.player.position) <= 2.8) {
              enemy.userData.health = (enemy.userData.health as number) - pending.damage;
              enemy.userData.hurtAnimation = 0.35;
              deps.effects.burst(enemy.position.clone().add(new THREE.Vector3(0, 1, 0)), 'damage');
              if (enemy.userData.health <= 0) {
                defeatEnemy(deps.scene, deps.enemies, enemy);
                deps.toast(`${enemy.userData.enemyKind as string} defeated`);
              } else deps.toast('Hit!');
            }
          }
        } else if (pending.kind === 'worker') {
          const entry = deps.workerEntries().find(item => item.actor === pending.target);
          const actor = entry?.actor;
          if (entry && actor && (entry.state.health ?? 100) > 0 && (entry.state.grudgeSeconds ?? 0) > 0
            && deps.worldDistance(actor.position, deps.player.position) < 2.8
            && !rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
              actor.position.x, actor.position.y + 1, actor.position.z, deps.structures, deps.buildingRecords)) {
            deps.effects.burst(actor.position.clone().add(new THREE.Vector3(0, 1, 0)), 'damage');
            deps.hurtWorker(entry);
          }
        } else {
          const animal = pending.target;
          if (animal.health > 0 && deps.wildlife.includes(animal)) {
            const blocked = rayIsObstructed(deps.player.position.x, deps.player.position.y + 1, deps.player.position.z,
              animal.x, deps.world.heightAt(animal.x, animal.z) + 1, animal.z, deps.structures, deps.buildingRecords);
            if (!blocked && geographicDistanceMeters(
              animal.geographic ?? planetPositionToGeographic(animal.x, animal.z), deps.playerGeographic) <= 2.2) {
              animal.health -= pending.damage;
              deps.effects.burst(new THREE.Vector3(animal.x, deps.world.heightAt(animal.x, animal.z) + 0.6, animal.z), 'blood');
              if (animal.health <= 0) {
                makeCarcass(animal);
                deps.toast(`${animal.species} defeated — interact with the fresh carcass to harvest`);
              } else deps.toast(`${animal.species} hit`);
            }
          }
        }
      }
    }
  }

  function clearMelee() {
    pendingMelee = null;
  }

  return { meleeAttack, updateMelee, clearMelee };
}
