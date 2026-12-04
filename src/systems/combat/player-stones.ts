import * as THREE from 'three';
import { defeatEnemy } from '../aliens/defeat';
import type { StructuralPiece } from '../../construction';
import type { Effects } from '../../effects';
import type { HandTool } from '../../gameplay';
import type { HandledStones } from '../../handled-stones';
import { rayIsObstructed, type SolidBuilding } from '../../physics';
import { planetDistanceMeters } from '../../planet';
import { PlanetaryProjectile } from '../../planetary-projectile';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { World } from '../../world';
import type { WorkerRuntime } from '../npc/runtime';
import type { WorkerState } from '../npc/workers';

type WorkerEntry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };
type StoneImpact = { x: number; y: number; z: number; kind: string };

export interface PlayerStoneDependencies {
  readonly scene: THREE.Scene;
  readonly player: THREE.Group;
  readonly world: Pick<World, 'heightAt' | 'group' | 'resourceLocation'>;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'tangent' | 'projectedToRender' | 'renderToProjected'>;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly SolidBuilding[];
  readonly enemies: THREE.Group[];
  readonly effects: Pick<Effects, 'burst'>;
  readonly handledStones: Pick<HandledStones, 'hand'>;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly climbing: boolean;
  readonly prone: boolean;
  readonly proneBlend: number;
  readonly carryingBody?: boolean;
  stones: number;
  selectedWeapon: HandTool;
  attackCooldown: number;
  animationAction: 'chop' | 'mine' | 'build' | 'gather' | 'attack' | 'hurt' | 'saw';
  animationActionTime: number;
  lastStoneImpact: StoneImpact | null;
  gameplayBlocked(): boolean;
  updateRuntimeFrame(): void;
  updateWeaponControl(): void;
  workerEntries(): WorkerEntry[];
  hurtWorker(entry: WorkerEntry): void;
  toast(message: string): void;
}

export function createPlayerStoneProjectiles(deps: PlayerStoneDependencies) {
  const thrownStones: { mesh: THREE.Mesh; motion: PlanetaryProjectile; remaining: number }[] = [];
  const stoneGeometry = new THREE.IcosahedronGeometry(0.09, 1);
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: '#cfd4ca', roughness: 0.9 });
  const stoneRay = new THREE.Raycaster();

  function throwStone() {
    if (deps.carryingBody) { deps.toast('Drop the body first'); return; }
    if (!deps.gameStarted || deps.gameplayBlocked() || deps.driving || deps.buildMode || deps.climbing || deps.attackCooldown > 0) return;
    if (deps.prone || deps.proneBlend >= 0.05) { deps.toast('Stand up first'); return; }
    if (deps.handledStones.hand === 'right') { deps.toast('Move or put away the stone before throwing'); return; }
    if (deps.stones < 1) { deps.toast('No stones remaining'); return; }
    deps.updateRuntimeFrame();
    deps.stones--;
    deps.selectedWeapon = 'stones';
    deps.updateWeaponControl();
    deps.attackCooldown = 0.6;
    const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
    stone.castShadow = true;
    stone.position.copy(deps.player.position).add(new THREE.Vector3(0, 1.25, 0));
    const frame = deps.runtimeFrame.tangent;
    const localPlayer = frame.toLocal(deps.player.position);
    const facingX = Math.sin(deps.player.rotation.y);
    const facingZ = Math.cos(deps.player.rotation.y);
    const localFacing = frame.toLocal({ x: deps.player.position.x + facingX, z: deps.player.position.z + facingZ });
    const forward = new THREE.Vector3(localFacing.x - localPlayer.x, 0, localFacing.z - localPlayer.z);
    // Longitude has no projected eastward extent at the exact pole; use the local bearing there.
    if (forward.lengthSq() < 1e-20) forward.set(facingX, 0, facingZ);
    forward.normalize();
    const target = deps.enemies.find(enemy => {
      const distance = planetDistanceMeters(deps.player.position, enemy.position);
      if (enemy.userData.dead || distance > 12 || distance <= 0.1) return false;
      const local = frame.toLocal(enemy.position);
      const offset = new THREE.Vector3(local.x - localPlayer.x, 0, local.z - localPlayer.z);
      return offset.normalize().dot(forward) > 0.75
        && !rayIsObstructed(deps.player.position.x, deps.player.position.y + 1.25, deps.player.position.z,
          enemy.position.x, enemy.position.y + 1, enemy.position.z, deps.structures, deps.buildingRecords);
    });
    let verticalSpeed = 2.4;
    if (target) {
      const local = frame.toLocal(target.position);
      const offset = new THREE.Vector3(local.x - localPlayer.x, 0, local.z - localPlayer.z);
      const time = offset.length() / 11;
      deps.player.rotation.y = Math.atan2(target.position.x - deps.player.position.x, target.position.z - deps.player.position.z);
      forward.copy(offset.normalize());
      verticalSpeed = (target.position.y + 1 - stone.position.y) / time + 4.9 * time;
    }
    const velocity = forward.multiplyScalar(11).add(new THREE.Vector3(0, verticalSpeed, 0));
    thrownStones.push({ mesh: stone, motion: new PlanetaryProjectile(stone.position, velocity, frame), remaining: 3 });
    deps.scene.add(stone);
    deps.animationAction = 'attack';
    deps.animationActionTime = 0.45;
    deps.toast('Stone thrown');
  }

  function updateThrownStones(dt: number) {
    for (let i = thrownStones.length - 1; i >= 0; i--) {
      const projectile = thrownStones[i];
      const previous = projectile.mesh.position.clone();
      const position = projectile.motion.step(dt);
      projectile.mesh.position.set(position.x, position.y, position.z);
      projectile.remaining -= dt;
      const ground = deps.world.heightAt(projectile.mesh.position.x, projectile.mesh.position.z);
      const direction = projectile.mesh.position.clone().sub(previous);
      stoneRay.set(deps.runtimeFrame.projectedToRender(previous), direction.clone().normalize());
      stoneRay.far = direction.length();
      const naturalObjects = deps.world.group.children.filter(object => {
        if (!object.userData.resource && !object.userData.depositId) return false;
        const position = deps.world.resourceLocation(object);
        return (position.x - previous.x) ** 2 + (object.position.y - previous.y) ** 2 + (position.z - previous.z) ** 2 < 16;
      });
      const terrainHit = projectile.mesh.position.y < ground;
      const structureHit = rayIsObstructed(previous.x, previous.y, previous.z, projectile.mesh.position.x,
        projectile.mesh.position.y, projectile.mesh.position.z, deps.structures, deps.buildingRecords);
      const naturalIntersection = stoneRay.intersectObjects(naturalObjects, true)[0];
      const naturalHit = Boolean(naturalIntersection);
      const obstructed = terrainHit || structureHit || naturalHit;
      let hitEnemy: THREE.Group | undefined;
      let hitWorker: WorkerEntry | undefined;
      if (!obstructed) {
        const segment = new THREE.Line3(previous, projectile.mesh.position);
        let first = Infinity;
        const workers = deps.workerEntries().filter(entry => (entry.state.health ?? 100) > 0 && entry.actor.visible);
        const candidates = [...deps.enemies, ...workers.map(entry => entry.actor)];
        for (const candidate of candidates) {
          if (candidate.userData.dead) continue;
          const worker = workers.find(entry => entry.actor === candidate);
          const center = candidate.position.clone().add(new THREE.Vector3(0, 1, 0));
          const horizontalLength = direction.x ** 2 + direction.z ** 2;
          const t = worker && horizontalLength > 0
            ? THREE.MathUtils.clamp(((center.x - previous.x) * direction.x + (center.z - previous.z) * direction.z) / horizontalLength, 0, 1)
            : segment.closestPointToPointParameter(center, true);
          const point = segment.at(t, new THREE.Vector3());
          const hit = worker
            ? Math.hypot(point.x - center.x, point.z - center.z) < 0.45
              && point.y >= candidate.position.y + 0.1 && point.y <= candidate.position.y + 1.8
            : point.distanceToSquared(center) < 0.65 ** 2;
          if (!hit || t >= first) continue;
          first = t;
          hitWorker = worker;
          hitEnemy = worker ? undefined : candidate;
        }
      }
      if (obstructed || hitEnemy || hitWorker || projectile.remaining <= 0) {
        if (import.meta.env.DEV) {
          const { x, y, z } = projectile.mesh.position;
          deps.lastStoneImpact = { x, y, z, kind: terrainHit ? 'terrain' : structureHit ? 'structure' : naturalHit ? 'natural' : hitEnemy || hitWorker ? 'enemy' : 'expired' };
        }
        if (hitEnemy) {
          hitEnemy.userData.health = (hitEnemy.userData.health as number) - 2;
          hitEnemy.userData.hurtAnimation = 0.35;
          if (hitEnemy.userData.health <= 0) {
            defeatEnemy(deps.scene, deps.enemies, hitEnemy);
          }
          deps.toast('Stone hit!');
        }
        if (hitWorker) deps.hurtWorker(hitWorker);
        if (hitEnemy || hitWorker) deps.effects.burst(projectile.mesh.position, 'damage');
        else if (terrainHit) deps.effects.burst(new THREE.Vector3(projectile.mesh.position.x, ground, projectile.mesh.position.z), 'soil');
        else if (structureHit) deps.effects.burst(projectile.mesh.position, 'wood');
        else if (naturalIntersection) {
          let target: THREE.Object3D | null = naturalIntersection.object;
          while (target && !target.userData.resource && !target.userData.depositId) target = target.parent;
          const kind = target?.userData.resource === 'wood' ? 'wood' : target?.userData.resource === 'food' ? 'food' : 'stone';
          deps.effects.burst(deps.runtimeFrame.renderToProjected(naturalIntersection.point), kind);
        }
        deps.scene.remove(projectile.mesh);
        thrownStones.splice(i, 1);
      }
    }
  }

  function clearThrownStones() {
    thrownStones.forEach(projectile => deps.scene.remove(projectile.mesh));
    thrownStones.length = 0;
  }

  return { thrownStones, throwStone, updateThrownStones, clearThrownStones };
}
