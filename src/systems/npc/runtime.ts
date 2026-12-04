import * as THREE from 'three';
import { dampAngle } from '../../camera';
import { disposeCharacter } from '../../characters';
import { defeatEnemy } from '../aliens/defeat';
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
import { emptyStock, stockRoom, type ResourceStock } from '../../storage';
import { storageCapacity, storageUseTarget, type StorageStockRecord } from '../storage/stock-use';
import { createShorelineCache, distillWater } from '../../survival';
import type { WildlifeCollision } from '../../wildlife-collision';
import { isPredator, type AnimalState } from '../../wildlife';
import { seededNoise, type World } from '../../world';
import { makeCarcass } from '../wildlife/carcass';
import { advanceAutonomousNeeds, chooseAutonomousActivity, workerDisplayName, workerIdentity, type AutonomousActivity, type WorkerState } from './workers';
import { createNpcRouteSearch, navigationDistance, type NavigationPoint, type NpcNavigationLink, type NpcRouteSearch } from './navigation';
import { createNpcVerticalLinks } from './vertical-links';
import { advanceNpcTransit, type NpcTransit } from './travel-motion';
import { npcDoorLinks, type NpcPassageOperations } from './passages';
import { createNpcProduction } from './production';
import { npcHomeStorage } from './home-storage';
import { stockTotal } from '../../storage';
import { npcBuilderCargo, type createNpcHomeBuilder, type NpcShelterDestination } from './home-builder';

export type WorkerRuntime = { workTimer: number; blockedTime: number; attackCooldown: number; grudgeSaveTimer: number;
  corpseSupportTimer: number;
  senseTimer: number; threatMemory: number; threat: { actor: THREE.Group; lastSeen: THREE.Vector3 } | null;
  predatorThreat: { animal: AnimalState; lastSeen: THREE.Vector3 } | null; predatorMemory: number;
  navigationGoal: THREE.Vector3 | null; navigationActivity: AutonomousActivity | null;
  navigationDistance: number; navigationTimer: number; navigationRetry: number;
  route?: { search: NpcRouteSearch; revision: number; path: NavigationPoint[]; distance: number; progress: number;
    vertical: ReturnType<typeof createNpcVerticalLinks>; links: NpcNavigationLink[] };
  transit?: NpcTransit & { vertical: ReturnType<typeof createNpcVerticalLinks>; closingSeconds?: number };
  scoutTarget: THREE.Vector3 | null; scoutSequence: number };

function isGiantThreat(enemy: THREE.Group) {
  return enemy.userData.enemyKind === 'alien' && enemy.userData.alienVariant === 'giant';
}

export function newWorkerRuntime(): WorkerRuntime {
  return { workTimer: 0, blockedTime: 0, attackCooldown: 0, grudgeSaveTimer: 0, corpseSupportTimer: 0, senseTimer: 0, threatMemory: 0, threat: null,
    predatorThreat: null, predatorMemory: 0, navigationGoal: null, navigationActivity: null,
    navigationDistance: 0, navigationTimer: 0, navigationRetry: 0,
    scoutTarget: null, scoutSequence: 0 };
}

type WorkerBuilding = SolidBuilding & StorageStockRecord & { contents?: ResourceStock };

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
  readonly wildlife: readonly AnimalState[];
  readonly scene: THREE.Scene;
  readonly effects: Pick<Effects, 'burst'>;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody' | 'animalBody' | 'canAttack'>;
  readonly homeBuilder?: Pick<ReturnType<typeof createNpcHomeBuilder>, 'update'>;
  readonly shelterDestination?: NpcShelterDestination;
  /** Shared construction lifecycle, including door mutations; live after load. */
  readonly navigationRevision?: number;
  readonly passages?: NpcPassageOperations;
  goalWaypoint?(worker: WorkerState, goal: { x: number; y: number; z: number }): { x: number; y: number; z: number } | null;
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
  let searchTick = NaN, searchBudget = 0;
  const searchActors = new Set<string>();
  const production = createNpcProduction({
    stores: () => deps.buildingRecords,
    homeStore: worker => npcHomeStorage(worker, deps.structures, deps.buildingRecords),
    nearWater: point => deps.nearWaterAt(point),
    surface: (x, z, y) => deps.workerSurface(x, z, y),
    reached: (_worker, from, target) => planetDistanceMeters(from, target) < 0.65 && Math.abs(from.y - target.y) < 0.4
      && !enemySightBlocked({ ...from, y: from.y + 0.9 }, { ...target, y: target.y + 0.9 },
        deps.structures, [], (x, z) => deps.world.heightAt(x, z)),
    changed: () => { void deps.saveGame(false); },
  });
  function updateTransit(dt: number, actor: THREE.Group, state: WorkerState, runtime: WorkerRuntime) {
    const transit = runtime.transit!;
    // A lid may have been closed after planning. Try the same live operator
    // before retreating; neither cached collision nor permission is bypassed.
    if (!transit.recovering && (transit.blockedSeconds ?? 0) >= 0.5
      && (transit.link.valid?.() ?? true) && transit.link.prepare?.()) transit.blockedSeconds = 0;
    const result = advanceNpcTransit(transit, actor.position, dt, (from, to, link) =>
      link.clearStep ? link.clearStep(from, to, transit.recovering)
        : transit.vertical.clearStep(link, from, to, transit.recovering));
    state.x = actor.position.x; state.y = actor.position.y; state.z = actor.position.z;
    if (result.finished) transit.closingSeconds = (transit.closingSeconds ?? 0) + dt;
    if (result.finished && ((transit.link.finish?.() ?? true) || transit.recovering || (transit.closingSeconds ?? 0) >= 2)) {
      delete state.navigationAnchor; runtime.transit = undefined; runtime.route = undefined; runtime.navigationGoal = null;
      runtime.blockedTime = 0;
      void deps.saveGame(false);
    }
    deps.animateCharacter(actor, dt, result.moved ? 1 : 0, false, undefined, false, 0);
  }

  function useWorkerStorage(state: WorkerState, runtime: WorkerRuntime, storage: WorkerBuilding, position: THREE.Vector3) {
    const contents = storage.contents ??= emptyStock();
    if (state.activity === 'delivering' && state.carrying && stockRoom(contents, storageCapacity(storage)) >= state.carrying) {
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
    // Also supports a deliberately frozen calendar: a repeated actor starts
    // the next simulation sweep rather than permanently starving searches.
    if (searchTick !== deps.gameMinutes || searchActors.has(state.id)) {
      searchTick = deps.gameMinutes; searchBudget = 36; searchActors.clear();
    }
    searchActors.add(state.id);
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
      if ((state.carrying || npcBuilderCargo(state) || (state.production && stockTotal(state.production.cargo))) && !cargo) {
        const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, 0.3),
          new THREE.MeshStandardMaterial({ color: (state.inventory?.wood ?? 0) > 0 ? '#826046' : '#777d77' }));
        parcel.position.set(0, 1.05, 0.45);
        parcel.name = 'cargo';
        actor.add(parcel);
      } else if (!state.carrying && !npcBuilderCargo(state) && !(state.production && stockTotal(state.production.cargo)) && cargo) { actor.remove(cargo); disposeCharacter(cargo); }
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
    if (runtime.transit) { if (active) updateTransit(dt, actor, state, runtime); return; }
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
    const cargoStorage = closest(storages.filter(record => stockRoom(record.contents ?? emptyStock(), storageCapacity(record)) >= 2));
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
    const visible = (target: { x: number; y: number; z: number }, excluded?: WorkerBuilding, origin = actor.position) => {
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, origin.x, origin.z);
      const stationY = station ? deps.world.heightAt(station.x, station.z) : 0;
      return !enemySightBlocked({ x: origin.x, y: origin.y + 0.9, z: origin.z },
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
      } else if (storage && planetDistanceMeters(actor.position, storage) < 2.5
        && Math.abs(actor.position.y - storage.y) < 0.5 && visible(storage)) {
        useWorkerStorage(state, runtime, storage, actor.position);
      }
      return;
    }
    runtime.senseTimer -= dt;
    if (runtime.threat?.actor.userData.dead) runtime.threat = null;
    runtime.threatMemory = Math.max(0, runtime.threatMemory - dt);
    runtime.predatorMemory = Math.max(0, runtime.predatorMemory - dt);
    if (runtime.senseTimer <= 0) {
      runtime.senseTimer = 0.2;
      let enemy: THREE.Group | undefined;
      let nearest = 8;
      for (const candidate of deps.enemies) {
        const distance = deps.worldDistance(actor.position, candidate.position);
        if (candidate.userData.dead || distance >= nearest || !canDetectPlayer(distance,
          THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, candidate.position)) - actor.rotation.y,
          daylight, false, false) || !visible(candidate.position)) continue;
        enemy = candidate;
        nearest = distance;
      }
      if (enemy) {
        if (runtime.threat?.actor !== enemy) runtime.blockedTime = 0;
        runtime.threat = { actor: enemy, lastSeen: enemy.position.clone() };
        runtime.threatMemory = 3;
      } else if (runtime.threatMemory === 0
        || ((state.health ?? 100) > 30 && runtime.threat && !isGiantThreat(runtime.threat.actor))) runtime.threat = null;
      let predator: AnimalState | undefined;
      let predatorDistance = 8;
      for (const animal of deps.wildlife) {
        if (animal.health <= 0 || !isPredator(animal.species) || animal.behavior !== 'chase') continue;
        const distance = planetDistanceMeters(actor.position, animal);
        const threatensPlayer = state.order === 'follow' && planetDistanceMeters(deps.player.position, animal) < 4;
        if (distance >= predatorDistance || (distance >= 4 && !threatensPlayer)
          || !canDetectPlayer(distance, THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, animal)) - actor.rotation.y,
            daylight, false, false)) continue;
        const position = new THREE.Vector3(animal.x, deps.world.heightAt(animal.x, animal.z), animal.z);
        if (!visible(position)) continue;
        predator = animal;
        predatorDistance = distance;
      }
      if (predator) {
        if (runtime.predatorThreat?.animal !== predator) runtime.blockedTime = 0;
        runtime.predatorThreat = { animal: predator,
          lastSeen: new THREE.Vector3(predator.x, deps.world.heightAt(predator.x, predator.z), predator.z) };
        runtime.predatorMemory = 3;
      } else if (runtime.predatorMemory === 0) runtime.predatorThreat = null;
    }
    if (runtime.threat && !deps.enemies.includes(runtime.threat.actor)) runtime.threat = null;
    if (runtime.predatorThreat && (!deps.wildlife.includes(runtime.predatorThreat.animal)
      || runtime.predatorThreat.animal.health <= 0)) runtime.predatorThreat = null;
    const day = deps.gameMinutes >= 360 && deps.gameMinutes < 1320;
    const workSafe = active && state.order === 'work' && !runtime.threat && !runtime.predatorThreat && !angry
      && state.hunger >= 60 && (state.thirst ?? 100) >= 60;
    const homeSupplyIntent = !day && workSafe ? production.deliverHome(state, actor.position) : null;
    const homeIntent = homeSupplyIntent ? null : deps.homeBuilder?.update(state, dt, {
      position: actor.position, active, gameMinutes: deps.gameMinutes,
      danger: Boolean(runtime.threat || runtime.predatorThreat || angry),
    });
    const productionIntent = workSafe && state.production && !homeIntent && day
      ? production.update(state, actor.position, dt) : null;
    let refugeRetreat = false;
    const retreat = (lastSeen: THREE.Vector3) => {
      const refuge = deps.shelterDestination?.(state, 'danger');
      if (refuge && Number.isFinite(refuge.x) && Number.isFinite(refuge.y) && Number.isFinite(refuge.z)
        && planetDistanceMeters(refuge, lastSeen) >= planetDistanceMeters(actor.position, lastSeen) - 0.05) {
        refugeRetreat = true;
        return new THREE.Vector3(refuge.x, refuge.y, refuge.z);
      }
      const away = movePlanetPosition(actor.position, planetBearingDegrees(lastSeen, actor.position), 5);
      return new THREE.Vector3(away.x, deps.world.heightAt(away.x, away.z), away.z);
    };
    if (runtime.threat) {
      state.activity = 'waiting';
      const { actor: enemy, lastSeen } = runtime.threat;
      const distance = deps.worldDistance(actor.position, lastSeen);
      if (isGiantThreat(enemy) || ((state.health ?? 100) <= 30 && distance > 1.4)) {
        state.activity = 'fleeing';
        destination = retreat(lastSeen);
      } else if (distance > 1.4) destination = lastSeen;
      else if (runtime.attackCooldown === 0 && deps.worldDistance(actor.position, enemy.position) <= 1.4 && visible(enemy.position)) {
        actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, enemy.position));
        runtime.attackCooldown = 2;
        enemy.userData.health = (enemy.userData.health as number) - 1;
        enemy.userData.hurtAnimation = 0.35;
        deps.effects.burst(enemy.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 'damage');
        if (enemy.userData.health <= 0) {
          defeatEnemy(deps.scene, deps.enemies, enemy);
          runtime.threat = null;
        }
      }
    } else if (runtime.predatorThreat) {
      state.activity = 'waiting';
      const { animal, lastSeen } = runtime.predatorThreat;
      const distance = deps.worldDistance(actor.position, lastSeen);
      if ((state.health ?? 100) <= 30 && distance > 1.4) {
        state.activity = 'fleeing';
        destination = retreat(lastSeen);
      } else if (distance > 1.4) destination = lastSeen;
      else if (runtime.attackCooldown === 0 && visible(lastSeen)) {
        const body = { id: `worker:${state.id}`, pose: { position: actor.position, bottomY: actor.position.y }, radius: 0.35, height: 1.8 };
        if (deps.wildlifeCollision.canAttack(body, deps.wildlifeCollision.animalBody(animal), 1.4).allowed) {
          actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, animal));
          runtime.attackCooldown = 2;
          animal.health = Math.max(0, animal.health - 1);
          deps.effects.burst(lastSeen.clone().add(new THREE.Vector3(0, 0.6, 0)), 'blood');
          if (animal.health === 0) {
            makeCarcass(animal);
            runtime.predatorThreat = null;
          }
          void deps.saveGame(false);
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
    } else if (homeSupplyIntent) {
      state.activity = homeSupplyIntent.activity;
      destination = homeSupplyIntent.destination
        ? new THREE.Vector3(homeSupplyIntent.destination.x, homeSupplyIntent.destination.y, homeSupplyIntent.destination.z) : undefined;
    } else if (homeIntent) {
      state.activity = homeIntent.activity;
      if (homeIntent.destination) destination = new THREE.Vector3(homeIntent.destination.x, homeIntent.destination.y, homeIntent.destination.z);
    } else if (productionIntent) {
      state.activity = productionIntent.activity;
      destination = productionIntent.destination
        ? new THREE.Vector3(productionIntent.destination.x, productionIntent.destination.y, productionIntent.destination.z) : undefined;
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
      const target = storageUseTarget(storage, actor.position);
      destination = new THREE.Vector3(target.x, target.y, target.z);
      if (planetDistanceMeters(actor.position, storage) < 2.5 && Math.abs(actor.position.y - storage.y) < 0.5 && visible(storage)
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
    } else if (state.activity === 'following' && (planetDistanceMeters(actor.position, deps.player.position) > 2.2
      || Math.abs(actor.position.y - deps.player.position.y) > 0.5)) {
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
    let routingDoor = false;
    if (destination && state.activity !== 'sheltering' && !refugeRetreat && !angry && state.activity !== 'fleeing') {
      const waypoint = deps.goalWaypoint?.(state, destination);
      if (waypoint) { destination = new THREE.Vector3(waypoint.x, waypoint.y, waypoint.z); routingDoor = true; }
    }
    const preciseTask = state.activity === 'building' || state.activity === 'sheltering' || refugeRetreat
      || routingDoor || Boolean(storage) || Boolean(homeSupplyIntent || productionIntent?.destination);
    if (preciseTask && destination && planetDistanceMeters(actor.position, destination) < 0.1
      && Math.abs(actor.position.y - destination.y) < 0.5) destination = undefined;
    const movementSpeed = state.activity === 'fleeing' ? 2.2 : 1.4;
    const canOccupyFrom = (from: { x: number; y: number; z: number }) => (point: { x: number; z: number }) => {
      const ground = deps.world.heightAt(point.x, point.z);
      const surface = deps.workerSurface(point.x, point.z, from.y, ground);
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
      return Number.isFinite(ground) && Number.isFinite(surface) && ground > 0.1 && Math.abs(surface - from.y) < 0.5
        && planetDistanceMeters(point, deps.vehicle.position) > 2
        && !workerFloorBlocksMove(deps.structures, from, { x: point.x, y: surface, z: point.z })
        && !(station && serviceStationWall(point.x, point.z, station, 0.35));
    };
    const canOccupy = canOccupyFrom(actor.position);
    if (runtime.navigationActivity && runtime.navigationActivity !== state.activity) runtime.blockedTime = 0;
    runtime.navigationRetry = Math.max(0, runtime.navigationRetry - dt);
    if (!destination) {
      runtime.route = undefined;
      runtime.navigationGoal = null;
      runtime.navigationActivity = state.activity;
      runtime.navigationTimer = 0;
      runtime.navigationRetry = 0;
    } else {
      if (!runtime.navigationGoal || runtime.navigationActivity !== state.activity
        || navigationDistance(runtime.navigationGoal, destination) > (preciseTask ? 0.25 : 1.5)
        || (runtime.route && runtime.route.revision !== (deps.navigationRevision ?? 0))) {
        runtime.route = undefined;
        runtime.navigationGoal = destination.clone();
        runtime.navigationActivity = state.activity;
        runtime.navigationDistance = navigationDistance(actor.position, destination);
        runtime.navigationTimer = 0;
        runtime.navigationRetry = 0;
      }
      if (runtime.route?.search.status === 'pending') {
        // A shared per-simulation-tick budget prevents N simultaneous workers
        // each running a whole search in a single mobile frame.
        const expansions = Math.min(12, searchBudget);
        searchBudget -= expansions;
        runtime.route.search.advance(expansions);
        const status = runtime.route.search.status as NpcRouteSearch['status'];
        if (status === 'found') {
          runtime.route.path = [...runtime.route.search.path];
          runtime.blockedTime = 0;
        }
      }
      if (runtime.route && runtime.route.search.status !== 'pending' && runtime.route.search.status !== 'found') {
        runtime.route = undefined;
        runtime.navigationRetry = 3;
      }
      if (runtime.route?.path.length) {
        while (runtime.route.path.length && navigationDistance(actor.position, runtime.route.path[0]) < (runtime.route.path[0].linkId ? 0.001 : 0.1)) {
          runtime.route.path.shift(); runtime.route.distance = Infinity; runtime.route.progress = 0;
        }
        const point = runtime.route.path[0];
        if (point?.linkId) {
          const link = runtime.route.links.find(link => link.id === point.linkId);
          if (link && (link.valid?.() ?? true)) {
            if (!(link.prepare?.() ?? true)) {
              runtime.route = undefined; runtime.navigationRetry = 0.5;
              deps.animateCharacter(actor, dt, 0, false, undefined, Boolean(state.carrying || npcBuilderCargo(state)), 0);
              return;
            }
            const points = [];
            while (runtime.route.path[0]?.linkId === link.id) {
              const next = runtime.route.path.shift()!;
              points.push({ x: next.x, y: next.y!, z: next.z });
            }
            state.navigationAnchor = { x: actor.position.x, y: actor.position.y, z: actor.position.z };
            runtime.transit = { link, points, vertical: runtime.route.vertical };
            void deps.saveGame(false);
            updateTransit(dt, actor, state, runtime);
            return;
          }
          runtime.route = undefined; runtime.navigationRetry = 0.5;
        }
        if (point) destination = new THREE.Vector3(point.x, point.y ?? deps.workerSurface(point.x, point.z, actor.position.y), point.z);
        else runtime.route = undefined;
        let stalled = false;
        if (runtime.route && point) {
          const remaining = navigationDistance(actor.position, point);
          if (!Number.isFinite(runtime.route.distance)) runtime.route.distance = remaining;
          runtime.route.progress += dt;
          if (runtime.route.progress >= 1.2) {
            stalled = runtime.route.distance - remaining < 0.15;
            runtime.route.distance = remaining; runtime.route.progress = 0;
          }
        }
        if (runtime.blockedTime >= 0.6 || stalled) {
          // Actors and terrain can change without a construction revision.
          runtime.route = undefined;
          runtime.navigationRetry = 0.5;
          runtime.blockedTime = 0;
        }
      } else if (!runtime.route && runtime.navigationRetry === 0) {
        runtime.navigationTimer += dt;
        if (Math.abs(actor.position.y - destination.y) > 0.5) runtime.navigationTimer = Math.max(1.2, runtime.navigationTimer);
        if (runtime.navigationTimer >= (state.activity === 'fleeing' ? 0.3 : 1.2)) {
          const currentDistance = navigationDistance(actor.position, runtime.navigationGoal);
          if (runtime.navigationDistance - currentDistance < 0.3 && currentDistance > 0.15) {
            const clear = (from: NavigationPoint, to: NavigationPoint) => {
              const danger = runtime.threat?.lastSeen ?? runtime.predatorThreat?.lastSeen;
              if (state.activity === 'fleeing' && danger
                && planetDistanceMeters(to, danger) + 0.05 < planetDistanceMeters(from, danger)) return false;
              const fromY = from.y ?? deps.workerSurface(from.x, from.z, actor.position.y);
              const toY = to.y ?? deps.workerSurface(to.x, to.z, fromY);
              if (Math.abs(toY - fromY) > 0.5) return false;
              const result = deps.wildlifeCollision.moveBody({
                body: { id: `worker:${state.id}`, pose: { position: from, bottomY: fromY }, radius: 0.35, height: 1.8 },
                to: { position: to, bottomY: toY }, dt: 0, canOccupy: canOccupyFrom({ ...from, y: fromY }),
              });
              if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
              return result.status === 'clear';
            };
            const goal = destination.clone();
            const vertical = createNpcVerticalLinks({
              structures: () => deps.structures, revision: () => deps.navigationRevision ?? 0,
              ground: (x, z) => deps.world.heightAt(x, z),
              passage: deps.passages && {
                allowed: piece => deps.passages!.allowed(state, piece),
                operate: (piece, open) => deps.passages!.operate(state, piece, open),
                opened: piece => state.navigationPassage?.id === piece.id,
              },
              clear: (from, to) => {
                const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, to.x, to.z);
                if (station && serviceStationWall(to.x, to.z, station, 0.35)) return false;
                const result = deps.wildlifeCollision.moveBody({
                  body: { id: `worker:${state.id}`, pose: { position: from, bottomY: from.y }, radius: 0.35, height: 1.8 },
                  to: { position: to, bottomY: to.y }, dt: 0,
                });
                if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
                return result.status === 'clear';
              },
            });
            const links = [...vertical.links(state.id, actor.position, !state.carrying && !npcBuilderCargo(state)
              && !(state.production && stockTotal(state.production.cargo))),
              ...(deps.passages ? npcDoorLinks(state, actor.position, deps.structures, deps.passages,
                (from, to) => clear(from, to), (x, z, y) => deps.workerSurface(x, z, y)) : [])];
            runtime.route = { search: createNpcRouteSearch(actor.position, goal, clear,
              { arrivalDistance: preciseTask ? 0.1 : state.activity === 'scouting' ? 0.5 : 1.2,
                // Short retreats need sub-step nodes around sloping wall ends.
                spacing: state.activity === 'fleeing' ? 0.4 : 0.8,
                surface: (point, y) => deps.workerSurface(point.x, point.z, y), links,
                canFinish: point => visible(goal, undefined,
                  new THREE.Vector3(point.x, point.y ?? deps.workerSurface(point.x, point.z, actor.position.y), point.z)) }), revision: deps.navigationRevision ?? 0,
              path: [], distance: Infinity, progress: 0, vertical, links };
            runtime.blockedTime = 0;
          }
          runtime.navigationDistance = currentDistance;
          runtime.navigationTimer = 0;
        }
      }
      // Do not drift away from the graph origin while its edges are being probed.
      if (runtime.route?.search.status === 'pending') destination = undefined;
    }
    if ((destination && runtime.blockedTime < 2) || (active && !destination)) {
      const bearing = destination ? planetBearingDegrees(actor.position, destination) : THREE.MathUtils.radToDeg(actor.rotation.y);
      const geographic = planetPositionToGeographic(actor.position.x, actor.position.z, actor.position.y);
      const next = destination ? deps.runtimeFrame.move(actor.position, geographic, bearing, Math.min(movementSpeed * dt, planetDistanceMeters(actor.position, destination)))
        : { x: actor.position.x, z: actor.position.z, geographic };
      const body = { id: `worker:${state.id}`, pose: { position: { x: actor.position.x, z: actor.position.z, geographic }, bottomY: actor.position.y },
        radius: 0.35, height: 1.8 };
      const result = deps.wildlifeCollision.moveBody({ body, to: { position: next, bottomY: deps.workerSurface(next.x, next.z, actor.position.y) },
        dt, recoveryDistance: movementSpeed * dt, detour: Boolean(destination), canOccupy });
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
      } else if (destination) runtime.blockedTime += dt;
      else runtime.blockedTime = 0;
    } else if (destination) {
      state.activity = 'waiting';
      runtime.blockedTime += dt;
      if (runtime.blockedTime >= 7) {
        runtime.blockedTime = 0;
        runtime.scoutTarget = null;
      }
    } else runtime.blockedTime = 0;
    deps.animateCharacter(actor, dt, movement, state.activity === 'fleeing', runtime.attackCooldown > 1.55 ? 'attack' : undefined,
      Boolean(state.carrying || npcBuilderCargo(state)), runtime.attackCooldown - 1.55);
  }

  return { updateAutonomousNpc };
}
