import * as THREE from 'three';
import { dampAngle } from '../../camera';
import { disposeCharacter } from '../../characters';
import { floorSurface, workerFloorBlocksMove, type StructuralPiece } from '../../construction';
import { enemySightBlocked } from '../../enemy-awareness';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { nearestPlanetPosition, planetBearingDegrees, planetPositionToGeographic } from '../../planet';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { serviceStationWall } from '../../service-station-render';
import { emptyStock, stockRoom, type ResourceStock } from '../../storage';
import { storageCapacity, type StorageStockRecord } from '../storage/stock-use';
import type { World } from '../../world';
import type { WildlifeCollision } from '../../wildlife-collision';
import { chooseNpcActivity, type NpcState } from './taru';
import { createNpcRouteSearch, navigationDistance, type NavigationPoint, type NpcNavigationLink, type NpcRouteSearch } from './navigation';
import { createNpcVerticalLinks, type NpcTravelPoint } from './vertical-links';
import { advanceNpcTransit, type NpcTransit } from './travel-motion';

type TaruBuilding = StorageStockRecord & { kind: string; x: number; z: number; y?: number; rotation?: number; contents?: ResourceStock };

export interface TaruRuntimeDependencies {
  readonly world: World;
  readonly npc: THREE.Group;
  readonly npcState: NpcState;
  npcGeographic: GeographicPosition;
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: readonly TaruBuilding[];
  readonly structures: readonly StructuralPiece[];
  readonly serviceStation: { x: number; z: number } | null;
  readonly enemies: readonly THREE.Group[];
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  readonly navigationRevision?: number;
  reportCollisionUnavailable(reason: string): void;
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  updateResources(): void;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  animateCharacter(character: THREE.Group, dt: number, movement: number, running: boolean,
    action: 'mine' | 'gather' | 'saw' | undefined, carrying: boolean, actionTime: number): void;
}

export function createTaruRuntime(deps: TaruRuntimeDependencies) {
  let route: { search: NpcRouteSearch; path: NavigationPoint[]; goal: NpcTravelPoint; revision: number;
    links: NpcNavigationLink[]; vertical: ReturnType<typeof createNpcVerticalLinks> } | undefined;
  let transit: (NpcTransit & { vertical: ReturnType<typeof createNpcVerticalLinks> }) | undefined;
  let blocked = 0, retry = 0, lastWorld = deps.world, lastNpc = deps.npc, lastJob = deps.npcState.job;
  const surface = (point: NavigationPoint, y: number) => floorSurface(deps.structures, point.x, point.z, y,
    deps.world.heightAt(point.x, point.z), 0.35);
  const visible = (from: NpcTravelPoint, to: NpcTravelPoint) => !enemySightBlocked(
    { ...from, y: from.y + 0.9 }, { ...to, y: to.y + 0.9 }, deps.structures,
    deps.buildingRecords.map(record => ({ ...record, y: record.y ?? deps.world.heightAt(record.x, record.z) })),
    (x, z) => deps.world.heightAt(x, z));
  function sweep(from: NpcTravelPoint, to: NpcTravelPoint, walking = true) {
    const result = deps.wildlifeCollision.moveBody({
      body: { id: 'worker:taru', pose: { position: from, bottomY: from.y }, radius: 0.35, height: 1.8 },
      to: { position: to, bottomY: to.y }, dt: 0,
      canOccupy: point => {
        const ground = deps.world.heightAt(point.x, point.z);
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
        return Number.isFinite(ground) && ground > 0.1 && !(station && serviceStationWall(point.x, point.z, station, 0.35))
          && (!walking || (Math.abs(to.y - from.y) <= 0.5
            && !workerFloorBlocksMove(deps.structures, from, { ...point, y: surface(point, from.y) })));
      },
    });
    if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
    return result.status === 'clear';
  }
  function continueTransit(dt: number) {
    const result = advanceNpcTransit(transit!, deps.npc.position, dt, (from, to, link) => transit!.vertical.clearStep(link, from, to));
    if (result.finished) {
      delete deps.npcState.navigationAnchor; transit = undefined; route = undefined; blocked = 0;
      void deps.saveGame(false);
    }
    deps.npcGeographic = planetPositionToGeographic(deps.npc.position.x, deps.npc.position.z, deps.npc.position.y);
    deps.animateCharacter(deps.npc, dt, result.moved ? 1 : 0, false, undefined, false, 0);
  }
  function recover(dt: number) {
    if (dt <= 0) return false;
    const npc = deps.npc, currentGround = deps.world.heightAt(npc.position.x, npc.position.z);
    if (!Number.isFinite(currentGround)) { deps.reportCollisionUnavailable('unavailable'); return false; }
    const result = deps.wildlifeCollision.moveBody({
      body: { id: 'worker:taru', pose: { position: npc.position, bottomY: npc.position.y }, radius: 0.35, height: 1.8 },
      to: { position: npc.position, bottomY: npc.position.y }, dt, recoveryDistance: dt * 1.6,
      canOccupy: point => {
        const ground = deps.world.heightAt(point.x, point.z);
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
        const y = surface(point, npc.position.y);
        return Number.isFinite(ground) && Math.abs(ground - currentGround) < 0.5
          && Math.abs(y - npc.position.y) <= 0.5
          && !workerFloorBlocksMove(deps.structures, npc.position, { ...point, y })
          && (currentGround <= 0.1 ? ground >= currentGround - 1e-5 : ground > 0.1)
          && !(station && serviceStationWall(point.x, point.z, station, 0.35));
      },
    });
    if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
    if (result.travelledM <= 0.00001 || result.status === 'incomplete') return false;
    npc.position.x = result.pose.position.x; npc.position.z = result.pose.position.z;
    deps.npcGeographic = planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
    return true;
  }
  function npcDeliveryAmount(): number {
    return deps.npcState.carryingAmount ?? (deps.npcState.carrying === 'wood' ? 3 : 2);
  }

  function deliveryStorageIndex(): number {
    return deps.buildingRecords.findIndex(b => b.kind === 'storage'
      && (deps.npcState.carrying === null || stockRoom(b.contents ?? emptyStock(), storageCapacity(b)) >= npcDeliveryAmount()));
  }

  function updateNpc(dt: number) {
    const npc = deps.npc;
    const npcState = deps.npcState;
    if (lastWorld !== deps.world || lastNpc !== npc || (!transit && lastJob !== npcState.job)) {
      route = undefined; transit = undefined; blocked = 0; retry = 0;
      lastWorld = deps.world; lastNpc = npc;
    }
    lastJob = npcState.job;
    if (transit) { continueTransit(dt); return; }
    npc.userData.workTimer = Math.max(0, ((npc.userData.workTimer as number | undefined) ?? 0) - dt);
    const storageIndex = deliveryStorageIndex();
    const storage = deps.buildings[storageIndex];
    const threat = deps.enemies.find(enemy => !enemy.userData.dead && deps.worldDistance(enemy.position, npc.position) < 6);
    const activity = chooseNpcActivity(npcState, Boolean(storage), Boolean(threat));
    let destination: THREE.Vector3 | undefined;
    if (activity === 'gathering' && npcState.job !== 'idle') {
      const target = deps.world.findNearest(npc.position.x, npc.position.z, 40, npcState.job);
      if (target) {
        destination = deps.world.resourcePosition(target);
        if (geographicDistanceMeters(deps.npcGeographic,
          planetPositionToGeographic(destination.x, destination.z)) < 1.3
          && Math.abs(npc.position.y - destination.y) < 1.6 && visible(npc.position, destination)) {
          destination = undefined;
          if (npc.userData.workTimer === 0) {
            if (npcState.job === 'wood') {
              const result = deps.world.workTree(target, true, npc.position);
              if (result && result.kind !== 'falling' && result.kind !== 'needs-saw'
                && result.kind !== 'out-of-reach' && result.kind !== 'limit') {
                npc.userData.workTimer = 0.75;
                const target = nearestPlanetPosition(result.position.x, result.position.z, npc.position.x, npc.position.z);
                if (Math.hypot(target.x - npc.position.x, target.z - npc.position.z) > 0.01) {
                  npc.rotation.y = Math.atan2(target.x - npc.position.x, target.z - npc.position.z);
                }
                if (result.kind !== 'collected') npc.userData.sawTarget = result.position.clone();
                if (result.kind === 'collected') {
                  npcState.carrying = 'wood';
                  npcState.carryingAmount = result.amount;
                }
                void deps.saveGame(false);
              }
            } else {
              const found = deps.world.gatherNearest(npc.position.x, npc.position.z, 1.4, 'stone');
              if (found) {
                npcState.carrying = 'stone';
                npcState.carryingAmount = 2;
                npc.userData.workTimer = 0.6;
                void deps.saveGame(false);
              }
            }
          }
        }
      }
    } else if (activity === 'delivering' && storage) {
      destination = storage.position;
      if (geographicDistanceMeters(deps.npcGeographic,
        planetPositionToGeographic(storage.position.x, storage.position.z)) < 2
        && Math.abs(npc.position.y - storage.position.y) < 0.5 && visible(npc.position, storage.position)) {
        if (npcState.carrying) {
          const contents = deps.buildingRecords[storageIndex].contents ??= emptyStock();
          contents[npcState.carrying] += npcDeliveryAmount();
        }
        npcState.carrying = null;
        npcState.carryingAmount = undefined;
        destination = undefined;
        deps.updateResources();
        deps.updateObjective();
        void deps.saveGame(false);
      }
    } else if (activity === 'taking cover' && threat) {
      const away = npc.position.clone().sub(threat.position).setY(0).normalize();
      destination = npc.position.clone().addScaledVector(away, 3);
    }
    const cargo = npc.getObjectByName('cargo');
    if (npcState.carrying && !cargo) {
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 0.35), new THREE.MeshStandardMaterial({ color: '#b69662' }));
      parcel.position.set(0, 1.05, 0.48);
      parcel.name = 'cargo';
      npc.add(parcel);
    } else if (!npcState.carrying && cargo) { npc.remove(cargo); disposeCharacter(cargo); }
    let recovering = false;
    retry = Math.max(0, retry - dt);
    if (destination) {
      if (route && (navigationDistance(route.goal, destination) > 1 || route.revision !== (deps.navigationRevision ?? 0))) route = undefined;
      if (!route && retry === 0 && (blocked >= 0.6 || Math.abs(destination.y - npc.position.y) > 0.5)) {
        const goal = destination.clone();
        const vertical = createNpcVerticalLinks({ structures: () => deps.structures,
          revision: () => deps.navigationRevision ?? 0, ground: (x, z) => deps.world.heightAt(x, z),
          clear: (from, to) => sweep(from, to, false) });
        const links = vertical.links('taru', npc.position, !npcState.carrying);
        route = { search: createNpcRouteSearch(npc.position, goal, (from, to) => sweep(
          { ...from, y: from.y ?? surface(from, npc.position.y) }, { ...to, y: to.y ?? surface(to, from.y ?? npc.position.y) }),
        { links, surface, arrivalDistance: activity === 'delivering' ? 1.8 : 1.2,
          canFinish: point => visible({ ...point, y: point.y ?? surface(point, npc.position.y) }, goal) }),
        path: [], goal, revision: deps.navigationRevision ?? 0, links, vertical };
      }
      if (route?.search.status === 'pending') {
        route.search.advance(8);
        const status = route.search.status as NpcRouteSearch['status'];
        if (status === 'found') route.path = [...route.search.path];
      }
      if (route && route.search.status !== 'pending' && route.search.status !== 'found') { route = undefined; retry = 3; }
      if (route?.search.status === 'pending') destination = undefined;
      else if (route?.path.length) {
        while (route.path.length && navigationDistance(npc.position, route.path[0]) < (route.path[0].linkId ? 0.001 : 0.08)) route.path.shift();
        const next = route.path[0];
        if (next?.linkId) {
          const link = route.links.find(link => link.id === next.linkId);
          if (link && (link.valid?.() ?? true)) {
            const points = [];
            while (route.path[0]?.linkId === link.id) { const point = route.path.shift()!; points.push({ ...point, y: point.y! }); }
            npcState.navigationAnchor = { x: npc.position.x, y: npc.position.y, z: npc.position.z };
            transit = { link, points, vertical: route.vertical }; void deps.saveGame(false); continueTransit(dt); return;
          }
          route = undefined; retry = 0.5; destination = undefined;
        } else if (next) destination = new THREE.Vector3(next.x, next.y ?? surface(next, npc.position.y), next.z);
        else route = undefined;
      }
      if (destination) {
        const bearing = planetBearingDegrees(npc.position, destination);
        const remaining = navigationDistance(npc.position, destination);
        const next = deps.runtimeFrame.move(npc.position, deps.npcGeographic, bearing, Math.min(remaining, 1.6 * dt));
        const target = { x: next.x, z: next.z, y: surface(next, npc.position.y) };
        if (sweep(npc.position, target)) {
          npc.position.set(target.x, target.y, target.z); blocked = 0; recovering = true;
        } else blocked += dt;
        if (blocked >= 0.6 && recover(dt)) {
          route = undefined; retry = 0.25; blocked = 0; recovering = true;
        }
        if (blocked > 1.2 && route) { route = undefined; retry = 0.5; blocked = 0; }
        deps.npcGeographic = planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
        npc.rotation.y = dampAngle(npc.rotation.y, THREE.MathUtils.degToRad(bearing), 8, dt);
      }
    } else {
      route = undefined; blocked = 0;
      recovering = recover(dt);
    }
    npc.position.y = surface(npc.position, npc.position.y);
    deps.npcGeographic = { ...deps.npcGeographic, altitude: npc.position.y };
    deps.animateCharacter(npc, dt, destination || recovering ? 1 : 0, false, npc.userData.workTimer > 0
      ? (npcState.job === 'stone' ? 'mine' : npcState.carrying ? 'gather' : 'saw') : undefined,
    Boolean(npcState.carrying) && npc.userData.workTimer === 0, npc.userData.workTimer as number);
  }

  return { npcDeliveryAmount, deliveryStorageIndex, updateNpc };
}
