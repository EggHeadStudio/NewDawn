import * as THREE from 'three';
import { dampAngle } from '../../camera';
import { disposeCharacter } from '../../characters';
import { floorSurface, workerFloorBlocksMove, type StructuralPiece } from '../../construction';
import type { Effects } from '../../effects';
import { canDetectPlayer, enemySightBlocked } from '../../enemy-awareness';
import {
  movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetDistanceMeters, planetPositionToGeographic,
} from '../../planet';
import type { SolidBuilding } from '../../physics';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import { emptyStock, stockRoom, STORAGE_CAPACITY, type ResourceStock } from '../../storage';
import { createShorelineCache, distillWater } from '../../survival';
import type { WildlifeCollision } from '../../wildlife-collision';
import { seededNoise, type World } from '../../world';
import { advanceAutonomousNeeds, chooseAutonomousActivity, workerDisplayName, workerIdentity, type WorkerState } from './workers';

export type WorkerRuntime = { workTimer: number; blockedTime: number; attackCooldown: number; grudgeSaveTimer: number;
  corpseSupportTimer: number;
  senseTimer: number; threat: { actor: THREE.Group; lastSeen: THREE.Vector3 } | null;
  scoutTarget: THREE.Vector3 | null; scoutSequence: number };

export function newWorkerRuntime(): WorkerRuntime {
  return { workTimer: 0, blockedTime: 0, attackCooldown: 0, grudgeSaveTimer: 0, corpseSupportTimer: 0, senseTimer: 0, threat: null,
    scoutTarget: null, scoutSequence: 0 };
}

type WorkerBuilding = SolidBuilding & { contents?: ResourceStock };

export interface AutonomousNpcRuntimeDependencies {
  readonly world: World;
  readonly player: THREE.Group;
  readonly vehicle: THREE.Group;
  readonly seed: number;
  readonly gameMinutes: number;
  readonly driving: boolean;
  readonly serviceStation: ServiceStation | null;
  readonly buildingRecords: readonly WorkerBuilding[];
  readonly structures: readonly StructuralPiece[];
  readonly enemies: THREE.Group[];
  readonly scene: THREE.Scene;
  readonly effects: Pick<Effects, 'burst'>;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  nearWaterAt(position: { x: number; z: number }): boolean;
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  workerSurface(x: number, z: number, fromY: number, ground?: number): number;
  reportCollisionUnavailable(reason: string): void;
  damagePlayer(damage: number, message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
  animateCharacter(character: THREE.Group, dt: number, movement: number, running: boolean,
    action: 'attack' | undefined, carrying: boolean, actionTime: number): void;
}

export function createAutonomousNpcRuntime(deps: AutonomousNpcRuntimeDependencies) {
  const storageNearWater = createShorelineCache<WorkerBuilding>(deps.nearWaterAt);

  function useWorkerStorage(state: WorkerState, runtime: WorkerRuntime, storage: WorkerBuilding, position: THREE.Vector3) {
    const contents = storage.contents ??= emptyStock();
    if (state.activity === 'delivering' && state.carrying && stockRoom(contents, STORAGE_CAPACITY) >= state.carrying) {
      contents.stone += state.carrying;
      state.carrying = 0;
      void deps.saveGame(false);
    } else if (state.activity === 'eating' && contents.food >= 1 && runtime.workTimer === 0) {
      contents.food -= 1;
      state.hunger = Math.min(100, state.hunger + 30);
      runtime.workTimer = 1;
      void deps.saveGame(false);
    } else if (state.activity === 'drinking' && runtime.workTimer === 0
      && (contents.water >= 1 || distillWater(contents, deps.nearWaterAt(position)))) {
      contents.water -= 1;
      state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
      runtime.workTimer = 1;
      void deps.saveGame(false);
    }
  }

  function useWorkerStationWater(state: WorkerState, runtime: WorkerRuntime, station: ServiceStation) {
    if (runtime.workTimer !== 0) return false;
    if (station.suppliesWater > 0) station.suppliesWater--;
    else if (station.part === 'installed' && station.water > 0) station.water--;
    else return false;
    state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
    runtime.workTimer = 1;
    void deps.saveGame(false);
    return true;
  }

  function useWorkerOwnFood(state: WorkerState, runtime: WorkerRuntime) {
    if (!state.inventory?.food || runtime.workTimer !== 0) return false;
    state.inventory.food--;
    state.hunger = Math.min(100, state.hunger + 30);
    runtime.workTimer = 1;
    void deps.saveGame(false);
    return true;
  }

  function useWorkerOwnWater(state: WorkerState, runtime: WorkerRuntime) {
    if (!state.inventory?.water || runtime.workTimer !== 0) return false;
    state.inventory.water--;
    state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
    runtime.workTimer = 1;
    void deps.saveGame(false);
    return true;
  }

  function updateAutonomousNpc(dt: number, daylight: number, actor: THREE.Group, state: WorkerState, runtime: WorkerRuntime) {
    const active = planetDistanceMeters(actor.position, deps.player.position) < 60;
    actor.visible = active;
    advanceAutonomousNeeds(state, dt);
    if ((state.health ?? 100) > 0 && (state.grudgeSeconds ?? 0) > 0) {
      state.grudgeSeconds = Math.max(0, state.grudgeSeconds! - dt);
      runtime.grudgeSaveTimer += dt;
      if (state.grudgeSeconds === 0 || runtime.grudgeSaveTimer >= 5) {
        runtime.grudgeSaveTimer = 0;
        void deps.saveGame(false);
      }
    }
    if (active) {
      const cargo = actor.getObjectByName('cargo');
      if (state.carrying && !cargo) {
        const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: '#777d77' }));
        parcel.position.set(0, 1.05, 0.45);
        parcel.name = 'cargo';
        actor.add(parcel);
      } else if (!state.carrying && cargo) { actor.remove(cargo); disposeCharacter(cargo); }
    }
    if ((state.health ?? 100) <= 0) {
      if (!active) return;
      actor.rotation.order = 'YXZ';
      actor.rotation.x = -Math.PI / 2;
      runtime.corpseSupportTimer = Math.max(0, runtime.corpseSupportTimer - dt);
      if (runtime.corpseSupportTimer > 0) return;
      runtime.corpseSupportTimer = 0.5;
      const dx = Math.sin(actor.rotation.y), dz = Math.cos(actor.rotation.y);
      actor.position.y = Math.max(...[0, 0.6, 1.2, 1.8].map(distance => {
        const x = actor.position.x + dx * distance, z = actor.position.z + dz * distance;
        return floorSurface(deps.structures, x, z, actor.position.y, deps.world.heightAt(x, z));
      })) + 0.1;
      state.y = actor.position.y;
      return;
    }
    runtime.workTimer = Math.max(0, runtime.workTimer - dt);
    runtime.attackCooldown = Math.max(0, runtime.attackCooldown - dt);
    if (!active && (state.grudgeSeconds ?? 0) > 0) {
      state.activity = 'waiting';
      return;
    }
    if (!active && !(state.inventory?.food && state.hunger < 60) && !(state.inventory?.water && (state.thirst ?? 100) < 60)
      && !deps.buildingRecords.some(record => record.kind === 'storage'
      && planetDistanceMeters(actor.position, record) < 2.5)
      && !(deps.serviceStation && planetDistanceMeters(actor.position, deps.serviceStation) < 2.5)) return;
    const storages = deps.buildingRecords.filter(record => record.kind === 'storage');
    const closest = (items: WorkerBuilding[]) => items.sort((a, b) =>
      planetDistanceMeters(a, actor.position) - planetDistanceMeters(b, actor.position))[0];
    const cargoStorage = closest(storages.filter(record => stockRoom(record.contents ?? emptyStock(), STORAGE_CAPACITY) >= 2));
    const foodStorage = closest(storages.filter(record => (record.contents?.food ?? 0) >= 1));
    const waterStorages = storages.filter(record => (record.contents?.water ?? 0) >= 1
      || ((state.thirst ?? 100) < 60 && (record.contents?.wood ?? 0) >= 1 && storageNearWater(record, performance.now())));
    let waterStorage = closest([...waterStorages]);
    const wildFood = active && state.hunger < 60 && !(state.inventory?.food)
      ? deps.world.findNearest(actor.position.x, actor.position.z, 40, 'food') : undefined;
    const useWildFood = Boolean(wildFood && (!foodStorage
      || planetDistanceMeters(actor.position, deps.world.resourcePosition(wildFood)) < planetDistanceMeters(actor.position, foodStorage)));
    const stationWater = deps.serviceStation && (deps.serviceStation.suppliesWater > 0
      || (deps.serviceStation.part === 'installed' && deps.serviceStation.water > 0)) ? deps.serviceStation : null;
    let useStationWater = Boolean(stationWater && (!waterStorage
      || planetDistanceMeters(actor.position, stationWater) < planetDistanceMeters(actor.position, waterStorage)));
    state.activity = chooseAutonomousActivity(state, deps.gameMinutes, Boolean(cargoStorage),
      Boolean(state.inventory?.food || foodStorage || wildFood), storages.length > 0,
      Boolean(state.inventory?.water || waterStorage || stationWater));
    let destination: THREE.Vector3 | undefined;
    const visible = (target: { x: number; y: number; z: number }, excluded?: WorkerBuilding) => {
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, actor.position.x, actor.position.z);
      const stationY = station ? deps.world.heightAt(station.x, station.z) : 0;
      return !enemySightBlocked({ x: actor.position.x, y: actor.position.y + 0.9, z: actor.position.z },
        { x: target.x, y: target.y + 0.9, z: target.z }, deps.structures, deps.buildingRecords.filter(record => record !== excluded),
        (x, z) => deps.world.heightAt(x, z),
        (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)));
    };
    if (state.activity === 'drinking' && !state.inventory?.water) {
      const preferred = useStationWater ? stationWater : waterStorage;
      const nearbyAlternatives = waterStorages.filter(record => record !== preferred
        && planetDistanceMeters(actor.position, record) < 2.5);
      const alternateStation = !useStationWater && stationWater
        && planetDistanceMeters(actor.position, stationWater) < 2.5 ? stationWater : null;
      if (preferred && planetDistanceMeters(actor.position, preferred) < 2.5
        && (nearbyAlternatives.length || alternateStation)) {
        let onShore: boolean | undefined;
        const usableStorage = (record: WorkerBuilding) => ((record.contents?.water ?? 0) >= 1
          || (onShore ??= deps.nearWaterAt(actor.position))) && visible(record, record);
        const stationTarget = (station: ServiceStation) =>
          ({ x: station.x, y: deps.world.heightAt(station.x, station.z), z: station.z });
        const preferredUsable = useStationWater && stationWater
          ? visible(stationTarget(stationWater))
          : waterStorage && usableStorage(waterStorage);
        if (!preferredUsable) {
          const alternative = closest(nearbyAlternatives.filter(usableStorage));
          const stationUsable = alternateStation && visible(stationTarget(alternateStation));
          if (alternative || stationUsable) {
            useStationWater = Boolean(alternateStation && stationUsable && (!alternative
              || planetDistanceMeters(actor.position, alternateStation) < planetDistanceMeters(actor.position, alternative)));
            waterStorage = alternative;
          }
        }
      }
    }
    const storage = state.activity === 'delivering' ? cargoStorage : state.activity === 'eating' && !useWildFood ? foodStorage
      : state.activity === 'drinking' && !useStationWater ? waterStorage : undefined;
    const angry = (state.grudgeSeconds ?? 0) > 0;
    if (!active) {
      if (state.activity === 'eating' && (state.inventory?.food ?? 0) > 0) {
        useWorkerOwnFood(state, runtime);
      } else if (state.activity === 'drinking' && (state.inventory?.water ?? 0) > 0) {
        useWorkerOwnWater(state, runtime);
      } else if (state.activity === 'drinking' && useStationWater && stationWater
        && planetDistanceMeters(actor.position, stationWater) < 2.5) {
        const target = { x: stationWater.x, y: deps.world.heightAt(stationWater.x, stationWater.z), z: stationWater.z };
        if (visible(target)) useWorkerStationWater(state, runtime, stationWater);
      } else if (storage && planetDistanceMeters(actor.position, storage) < 2.5 && visible(storage, storage)) {
        useWorkerStorage(state, runtime, storage, actor.position);
      }
      return;
    }
    runtime.senseTimer -= dt;
    if (runtime.senseTimer <= 0) {
      runtime.senseTimer = 0.2;
      const alien = deps.enemies.filter(enemy => enemy.userData.enemyKind === 'alien'
        && deps.worldDistance(actor.position, enemy.position) < 8
        && canDetectPlayer(deps.worldDistance(actor.position, enemy.position),
          THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, enemy.position)) - actor.rotation.y,
          daylight, false, false) && visible(enemy.position))
        .sort((a, b) => deps.worldDistance(actor.position, a.position) - deps.worldDistance(actor.position, b.position))[0];
      runtime.threat = alien ? { actor: alien, lastSeen: alien.position.clone() } : null;
    }
    if (runtime.threat && !deps.enemies.includes(runtime.threat.actor)) runtime.threat = null;
    if (runtime.threat) {
      state.activity = 'waiting';
      const { actor: alien, lastSeen } = runtime.threat;
      const distance = deps.worldDistance(actor.position, lastSeen);
      if (distance > 1.4) destination = lastSeen;
      else if (runtime.attackCooldown === 0 && deps.worldDistance(actor.position, alien.position) <= 1.4 && visible(alien.position)) {
        actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, alien.position));
        runtime.attackCooldown = 2;
        alien.userData.health = (alien.userData.health as number) - 1;
        alien.userData.hurtAnimation = 0.35;
        deps.effects.burst(alien.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 'damage');
        if (alien.userData.health <= 0) {
          deps.scene.remove(alien);
          disposeCharacter(alien);
          deps.enemies.splice(deps.enemies.indexOf(alien), 1);
          runtime.threat = null;
        }
      }
    } else if (angry) {
      state.activity = 'waiting';
      const distance = planetDistanceMeters(actor.position, deps.player.position);
      if (!deps.driving && distance < 8 && visible(deps.player.position)) {
        if (distance > 1.5) destination = deps.player.position;
        else if (runtime.attackCooldown === 0) {
          actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, deps.player.position));
          runtime.attackCooldown = 2;
          const fixedFemale = !workerIdentity(state)
            && (state.id === 'aino' || state.id === 'leena' || state.id === 'sini' || state.id === 'kaisa');
          deps.damagePlayer(8, `${workerDisplayName(state)} is defending ${fixedFemale ? 'herself' : 'themself'}`);
          void deps.saveGame(false);
        }
      }
    } else if (state.activity === 'drinking' && (state.inventory?.water ?? 0) > 0) {
      useWorkerOwnWater(state, runtime);
    } else if (state.activity === 'drinking' && useStationWater && stationWater) {
      destination = new THREE.Vector3(stationWater.x, deps.world.heightAt(stationWater.x, stationWater.z), stationWater.z);
      if (planetDistanceMeters(actor.position, stationWater) < 2.5 && visible(destination) && runtime.workTimer === 0) {
        useWorkerStationWater(state, runtime, stationWater);
        destination = undefined;
      }
    } else if (state.activity === 'eating' && (state.inventory?.food ?? 0) > 0) {
      useWorkerOwnFood(state, runtime);
    } else if (storage) {
      destination = new THREE.Vector3(storage.x, storage.y, storage.z);
      if (planetDistanceMeters(actor.position, storage) < 2.5 && visible(destination, storage)
        && (state.activity !== 'drinking' || (storage.contents?.water ?? 0) >= 1 || deps.nearWaterAt(actor.position))) {
        useWorkerStorage(state, runtime, storage, actor.position);
        destination = undefined;
      }
    } else if (state.activity === 'eating' && wildFood && useWildFood) {
      destination = deps.world.resourcePosition(wildFood);
      if (planetDistanceMeters(actor.position, destination) < 1.35 && visible(destination) && runtime.workTimer === 0) {
        const found = deps.world.gatherNearest(actor.position.x, actor.position.z, 1.4, 'food');
        if (found) {
          state.inventory ??= { food: 0 };
          state.inventory.food = 1;
          state.hunger = Math.min(100, state.hunger + 30);
          runtime.workTimer = 1;
          destination = undefined;
          void deps.saveGame(false);
        }
      }
    } else if (state.activity === 'following' && planetDistanceMeters(actor.position, deps.player.position) > 2.2) {
      destination = deps.player.position;
    } else if (state.activity === 'gathering') {
      const target = deps.world.findNearest(actor.position.x, actor.position.z, 40, 'stone');
      if (target) {
        destination = deps.world.resourcePosition(target);
        if (planetDistanceMeters(actor.position, destination) < 1.35 && visible(destination) && runtime.workTimer === 0) {
          const found = deps.world.gatherNearest(actor.position.x, actor.position.z, 1.4, 'stone');
          if (found) {
            state.carrying = 2;
            runtime.workTimer = 1;
            destination = undefined;
            void deps.saveGame(false);
          }
        }
      } else state.activity = storages.length === 0 ? 'scouting' : 'waiting';
    }
    if (!destination && state.activity === 'scouting' && !runtime.threat && !angry) {
      if (!runtime.scoutTarget || planetDistanceMeters(actor.position, runtime.scoutTarget) < 0.6) {
        const bearing = seededNoise(state.appearanceSeed, runtime.scoutSequence++, deps.seed) * 360;
        const point = planetDistanceMeters(actor.position, deps.player.position) > 20
          ? deps.player.position : movePlanetPosition(actor.position, bearing, 5);
        runtime.scoutTarget = new THREE.Vector3(point.x, deps.world.heightAt(point.x, point.z), point.z);
      }
      destination = runtime.scoutTarget;
    } else if (state.activity !== 'scouting') {
      runtime.scoutTarget = null;
    }
    let movement = 0;
    if (destination && runtime.blockedTime < 2) {
      const bearing = planetBearingDegrees(actor.position, destination);
      const geographic = planetPositionToGeographic(actor.position.x, actor.position.z, actor.position.y);
      const next = deps.runtimeFrame.move(actor.position, geographic, bearing, Math.min(1.4 * dt, planetDistanceMeters(actor.position, destination)));
      const body = { id: state.id, pose: { position: { x: actor.position.x, z: actor.position.z, geographic }, bottomY: actor.position.y },
        radius: 0.35, height: 1.8 };
      const result = deps.wildlifeCollision.moveBody({ body, to: { position: next, bottomY: deps.workerSurface(next.x, next.z, actor.position.y) },
        dt, detour: true, canOccupy: point => {
          const ground = deps.world.heightAt(point.x, point.z);
          const surface = deps.workerSurface(point.x, point.z, actor.position.y, ground);
          const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
          return ground > 0.1 && Math.abs(surface - actor.position.y) < 0.5
            && planetDistanceMeters(point, deps.vehicle.position) > 2
            && !workerFloorBlocksMove(deps.structures, actor.position, { x: point.x, y: surface, z: point.z })
            && !(station && serviceStationWall(point.x, point.z, station, 0.35));
        } });
      if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
      if (result.travelledM > 0.001) {
        actor.position.x = result.pose.position.x;
        actor.position.z = result.pose.position.z;
        actor.position.y = deps.workerSurface(actor.position.x, actor.position.z, actor.position.y);
        state.x = actor.position.x;
        state.y = actor.position.y;
        state.z = actor.position.z;
        actor.rotation.y = dampAngle(actor.rotation.y, THREE.MathUtils.degToRad(bearing), 8, dt);
        runtime.blockedTime = 0;
        movement = 1;
      } else runtime.blockedTime += dt;
    } else if (destination) {
      state.activity = 'waiting';
      runtime.blockedTime += dt;
      if (runtime.blockedTime >= 7) {
        runtime.blockedTime = 0;
        runtime.scoutTarget = null;
      }
    } else runtime.blockedTime = 0;
    deps.animateCharacter(actor, dt, movement, false, runtime.attackCooldown > 1.55 ? 'attack' : undefined,
      Boolean(state.carrying), runtime.attackCooldown - 1.55);
  }

  return { updateAutonomousNpc };
}
