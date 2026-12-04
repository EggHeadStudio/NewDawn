import {
  DOOR_HALF_WIDTH, floorBlocksBody, floorSurface, hatchBlocksBody, isDoor, isFloorPiece, pieceBlocks, pieceOffset, type StructuralPiece,
} from '../../construction';
import { enemySightBlocked } from '../../enemy-awareness';
import { nearestPlanetPosition, PlanetTangentFrame, planetDistanceMeters } from '../../planet';
import type { SolidBuilding } from '../../physics';
import type { RoadSegment } from '../../roads';
import { STATION_RADIUS, type ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import type { AnimalState } from '../../wildlife';
import type { WildlifeCollision } from '../../wildlife-collision';
import type { World } from '../../world';
import type { ResourceStock } from '../../storage';
import type { StorageStockRecord } from '../storage/stock-use';
import { gateClearance } from '../construction/gate-clearance';
import { createPlacementSupportChecker } from '../construction/support';
import { SHELTER_STAY_SECONDS } from '../ownership/guest-state';
import { inspectResidenceOwnership } from '../ownership/residence-ownership';
import type { NpcPassageOperations } from './passages';
import { createNpcBuilderResources, type NpcBuilderSupply } from './builder-resources';
import { transferNpcBuilderSupply, type NpcBuilderPlayerStock, type NpcSupplyTransferResult } from './builder-transfer';
import {
  createNpcHomeBuilder, type NpcHomeBuilderContext, type NpcHomeBuilderIntent, type NpcShelterDestination, type NpcTaskPoint,
} from './home-builder';
import type { BuilderMaterial, NpcHomeSite } from './home-state';
import { npcHomeSupportPiece } from './home-plan';
import { createNpcShelterRoutes } from './shelter-route';
import type { WorkerState } from './workers';

export interface NpcHomeSessionActor {
  id: string;
  workerId?: string;
  position: NpcTaskPoint;
  radius: number;
  height: number;
  health?: number;
}
export interface NpcHomeSessionDependencies {
  world(): World;
  structures(): StructuralPiece[];
  buildingRecords(): readonly (SolidBuilding & StorageStockRecord & { contents?: ResourceStock })[];
  roads(): readonly RoadSegment[];
  workers(): readonly WorkerState[];
  /** All non-wildlife bodies, including workers, Taru and enemies. Player may also appear here. */
  actors(): readonly NpcHomeSessionActor[];
  player(): NpcHomeSessionActor;
  vehicle(): { position: NpcTaskPoint; radius?: number; height?: number } | null;
  station(): ServiceStation | null;
  animals(): readonly AnimalState[];
  collision(): Pick<WildlifeCollision, 'moveBody' | 'animalBody'>;
  constructionRevision(): number;
  playerStock(): NpcBuilderPlayerStock;
  refreshConstruction(): void;
  saveGame(notify: boolean): Promise<boolean>;
  refreshInventory?(): void;
  invitationTarget?(workerId: string): NpcTaskPoint | null;
  safeShelterTarget?(workerId: string): NpcTaskPoint | null;
  canSettle?(workerId: string, point: { x: number; z: number }): boolean;
  supplies?(): readonly NpcBuilderSupply[];
}

const finite = (point: NpcTaskPoint) => [point.x, point.y, point.z].every(Number.isFinite);
const recordRadius = (record: SolidBuilding) => record.radius ?? (record.kind === 'shelter' ? 2.4 : record.kind === 'storage' ? 1.7 : 1.35);

/** Executable live-getter adapter. No captured/disposed World and no implicit storage withdrawals. */
export function createNpcHomeSession(deps: NpcHomeSessionDependencies) {
  let support = createPlacementSupportChecker();
  const resources = createNpcBuilderResources({
    findNearest: (...args) => deps.world().findNearest(...args),
    resourcePosition: (...args) => deps.world().resourcePosition(...args),
    resourceDistance: (...args) => deps.world().resourceDistance(...args),
    treeHarvestState: (...args) => deps.world().treeHarvestState(...args),
    workTree: (...args) => deps.world().workTree(...args),
    gatherNearest: (...args) => deps.world().gatherNearest(...args),
  }, () => [
    ...(deps.supplies?.() ?? []),
    // Only the owning worker may fund a home from this counted store.
    // Passing the actual contents object makes collection a real stock debit.
    ...deps.buildingRecords().flatMap((record, index): NpcBuilderSupply[] => record.kind === 'storage' && record.contents
      && record.owner !== undefined && record.owner !== 'player' && record.owner !== 'vacant' && record.owner !== 'taru'
      ? [{ ...record, id: `storage:${index}:${record.x}:${record.z}`, owner: record.owner, stock: record.contents }] : []),
  ]);
  function actors() {
    return [...new Map([deps.player(), ...deps.actors()].map(actor => [actor.id, actor])).values()]
      .filter(actor => (actor.health ?? 100) > 0);
  }
  const isWorker = (actor: NpcHomeSessionActor, worker: WorkerState) => actor.workerId === worker.id || actor.id === `worker:${worker.id}`;
  const position = (worker: WorkerState) => actors().find(actor => isWorker(actor, worker))?.position ?? null;
  function changed(_worker?: WorkerState, kind: 'plan' | 'resources' | 'construction' = 'construction') {
    if (kind === 'construction') {
      // A live door/build refresh is not Continue. The shared lifecycle places
      // all workers on surfaces, whose load path consumes navigationAnchor.
      // Preserve every active transit, including other workers on ladders.
      const transits = deps.workers().flatMap(worker => {
        const anchor = worker.navigationAnchor, at = position(worker);
        if (!anchor || !at) return [];
        return [{ worker, anchor, at, pose: { x: at.x, y: at.y, z: at.z },
          saved: { x: worker.x, y: worker.y, z: worker.z } }];
      });
      for (const { worker } of transits) delete worker.navigationAnchor;
      try { deps.refreshConstruction(); }
      finally {
        for (const { worker, anchor, at, pose, saved } of transits) {
          Object.assign(at, pose);
          Object.assign(worker, saved);
          worker.navigationAnchor = anchor;
        }
      }
    }
    if (kind === 'resources' || kind === 'construction') deps.refreshInventory?.();
    void deps.saveGame(false);
  }
  function worldClear(point: NpcTaskPoint, radius: number) {
    if (!finite(point)) return false;
    const result = deps.world().collisionObstacles({ from: point, to: point, radius, limit: 64 });
    return result.complete && result.obstacles.length === 0;
  }
  function siteClear(site: NpcHomeSite, worker: WorkerState) {
    const radius = worker.homeBuild?.version === 1 ? 3 : 5;
    if (!worldClear(site, radius)) return false;
    const station = deps.station();
    if (station && planetDistanceMeters(site, station) < STATION_RADIUS + radius) return false;
    if (deps.roads().some(road => !Number.isFinite(road.width) || planetDistanceMeters(road, site) < radius + Math.max(1, road.width / 2))) return false;
    if (deps.buildingRecords().some(record => !finite(record) || planetDistanceMeters(record, site) < radius + recordRadius(record))) return false;
    if (actors().some(actor => !isWorker(actor, worker)
      && (!finite(actor.position) || !Number.isFinite(actor.radius) || !Number.isFinite(actor.height)
        || planetDistanceMeters(actor.position, site) < radius + actor.radius))) return false;
    const vehicle = deps.vehicle();
    if (vehicle && (!finite(vehicle.position) || planetDistanceMeters(vehicle.position, site) < radius + (vehicle.radius ?? 2))) return false;
    return !deps.animals().some(animal => {
      if (animal.health <= 0) return false;
      const body = deps.collision().animalBody(animal);
      return !Number.isFinite(body.pose.bottomY) || planetDistanceMeters(body.pose.position, site) < radius + body.radius;
    });
  }
  function canInteract(_worker: WorkerState, from: NpcTaskPoint, target: NpcTaskPoint) {
    if (!finite(from) || !finite(target) || planetDistanceMeters(from, target) > 4) return false;
    const world = deps.world();
    const result = world.collisionObstacles({ from, to: target, radius: 0, limit: 64 });
    if (!result.complete) return false;
    const station = deps.station();
    const localStation = station && nearestPlanetPosition(station.x, station.z, from.x, from.z);
    const stationY = localStation ? world.heightAt(localStation.x, localStation.z) : NaN;
    if (station && !Number.isFinite(stationY)) return false;
    return !enemySightBlocked({ ...from, y: from.y + 0.9 }, { ...target, y: target.y + 0.9 },
      deps.structures(), deps.buildingRecords(), (x, z) => world.heightAt(x, z),
      (x, y, z) => !!localStation && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, localStation));
  }
  function placementProblem(piece: StructuralPiece, worker: WorkerState): string | null {
    if (!finite(piece) || !worldClear(piece, 1.1)) return 'Placement collision unavailable or obstructed';
    const ground = deps.world().heightAt(piece.x, piece.z);
    if (!Number.isFinite(ground) || ground <= 0.6) return 'Choose verified dry ground';
    const station = deps.station();
    if (station && planetDistanceMeters(piece, station) < STATION_RADIUS + 1.5) return 'Too close to the service station';
    if (deps.roads().some(road => planetDistanceMeters(road, piece) < 1.5 + Math.max(1, road.width / 2))) return 'Road is protected';
    if (deps.buildingRecords().some(record => planetDistanceMeters(record, piece) < recordRadius(record) + 1)) return 'Building is protected';
    const frame = new PlanetTangentFrame(piece);
    const localPiece = { ...piece, x: 0, z: 0 };
    const bodies = actors().map(actor => ({ position: actor.position, radius: actor.radius }));
    for (const animal of deps.animals()) if (animal.health > 0) {
      const body = deps.collision().animalBody(animal);
      bodies.push({ position: { ...body.pose.position, y: body.pose.bottomY }, radius: body.radius });
    }
    if (bodies.some(body => {
      if (!finite(body.position) || !Number.isFinite(body.radius)) return true;
      // Distant streamed residents are not in this placement's tangent hemisphere.
      if (planetDistanceMeters(body.position, piece) > 32 + body.radius) return false;
      const local = { ...frame.toLocal(body.position), y: body.position.y };
      return pieceBlocks(localPiece, local.x, local.y, local.z, body.radius)
        || hatchBlocksBody(localPiece, local.x, local.y, local.z)
        || (isFloorPiece(piece.kind) && local.y < piece.y - 0.05 && floorBlocksBody(localPiece, local));
    })) return 'Living body intersects placement';
    const vehicle = deps.vehicle();
    if (vehicle && planetDistanceMeters(vehicle.position, piece) < 1.5 + (vehicle.radius ?? 2)
      && Math.abs(vehicle.position.y - piece.y) < 2.5) return 'Vehicle intersects placement';
    return support(npcHomeSupportPiece(piece), deps.structures(), deps.constructionRevision(),
      (x, z) => deps.world().heightAt(x, z));
  }
  function swingClear(worker: WorkerState, door: StructuralPiece, workerAt?: NpcTaskPoint) {
    const bodies = actors().map(actor => ({
      position: workerAt && isWorker(actor, worker) ? workerAt : actor.position, radius: actor.radius, height: actor.height,
    }));
    const vehicle = deps.vehicle();
    if (vehicle) bodies.push({ position: vehicle.position, radius: vehicle.radius ?? 2, height: vehicle.height ?? 1.6 });
    if (door.kind === 'hatch') {
      if (bodies.some(body => door.open
        ? hatchBlocksBody({ ...door, open: false }, body.position.x, body.position.y, body.position.z, body.height)
        : pieceBlocks({ ...door, open: true }, body.position.x, body.position.y, body.position.z, body.radius))) return false;
      return !deps.animals().some(animal => {
        if (animal.health <= 0) return false;
        const body = deps.collision().animalBody(animal);
        const p = body.pose.position;
        return hatchBlocksBody({ ...door, open: false }, p.x, body.pose.bottomY, p.z, body.height)
          || pieceBlocks({ ...door, open: true }, p.x, body.pose.bottomY, p.z, body.radius);
      });
    }
    if (gateClearance(door, bodies, deps.animals(), deps.collision()) !== null) return false;
    // Sample the swept leaf, not just actors: a table/wall/tree in the arc
    // must not be silently clipped by an autonomous operator.
    for (let angle = 0; angle <= 8; angle++) for (let radial = 1; radial <= 9; radial++) {
      const theta = angle * Math.PI / 16, radius = DOOR_HALF_WIDTH * 2 * radial / 10;
      const offset = pieceOffset(door.rotation, -DOOR_HALF_WIDTH + Math.cos(theta) * radius, -Math.sin(theta) * radius);
      const point = { x: door.x + offset.x, y: door.y + 0.9, z: door.z + offset.z };
      if (!worldClear(point, 0.06) || deps.structures().some(piece => piece !== door
        && !(piece.kind === 'doorframe' && piece.x === door.x && piece.z === door.z
          && piece.y === door.y && piece.rotation === door.rotation)
        && pieceBlocks(piece, point.x, point.y, point.z, 0.06))) return false;
    }
    return true;
  }
  function canOperate(worker: WorkerState, door: StructuralPiece) {
    const from = position(worker);
    if (!from || planetDistanceMeters(from, door) > 2.5) return false;
    if (door.kind === 'hatch') return Math.abs(from.y - door.y) <= 2.5 && worldClear(from, 0.35);
    if (Math.abs(from.y - door.y) > 0.5) return false;
    // Interact with its near face rather than ray-colliding with the leaf endpoint itself.
    const dx = from.x - door.x, dz = from.z - door.z, length = Math.hypot(dx, dz) || 1;
    return canInteract(worker, from, { x: door.x + dx / length * 0.3, y: door.y, z: door.z + dz / length * 0.3 });
  }
  function canOccupy(worker: WorkerState, point: NpcTaskPoint) {
    const ground = deps.world().heightAt(point.x, point.z);
    const surface = floorSurface(deps.structures(), point.x, point.z, point.y, ground, 0.35);
    if (!finite(point) || !Number.isFinite(ground) || ground <= 0.6 || Math.abs(surface - point.y) > 0.5
      || !worldClear(point, 0.35)) return false;
    const station = deps.station();
    if (station && planetDistanceMeters(point, station) < STATION_RADIUS) return false;
    const pose = { position: point, bottomY: point.y };
    const result = deps.collision().moveBody({
      body: { id: `worker:${worker.id}`, pose, radius: 0.35, height: 1.8 }, to: pose, dt: 0,
    });
    return result.status === 'clear';
  }
  const passages: NpcPassageOperations = {
    allowed(worker, piece) {
      if (!deps.structures().includes(piece) || (worker.health ?? 100) <= 0 || (worker.grudgeSeconds ?? 0) > 0) return false;
      const permitted = (floor: StructuralPiece) => {
        const property = inspectResidenceOwnership(deps.structures(), { ...floor, y: floor.y + 0.18 });
        const owner = property.status === 'complete' ? property.owner : floor.owner;
        return owner === undefined || owner === 'vacant' || owner === worker.id
          || (owner === 'player' && (floor.shelterGuest?.workerId === worker.id
            || (property.status === 'complete' && property.residence.floorIds.some(id =>
              deps.structures().find(f => f.id === id)?.shelterGuest?.workerId === worker.id))));
      };
      if (!permitted(piece)) return false;
      const neighbors = deps.structures().filter(floor => isFloorPiece(floor.kind)
        && Math.abs(floor.y - piece.y) < 0.05 && planetDistanceMeters(floor, piece) < (isDoor(piece.kind) ? 1.1 : 0.1));
      return neighbors.every(permitted);
    },
    operate(worker, piece, open) {
      if (!passages.allowed(worker, piece) || !canOperate(worker, piece)) return false;
      if (piece.open === open) return true;
      if (!swingClear(worker, piece)) return false;
      piece.open = open;
      if (open) worker.navigationPassage = { id: piece.id };
      else if (worker.navigationPassage?.id === piece.id) delete worker.navigationPassage;
      changed(worker, 'construction');
      return true;
    },
    stance: (worker, piece, point) => canOccupy(worker, point) && swingClear(worker, piece, point),
  };
  const routes = createNpcShelterRoutes({ structures: deps.structures, position, canOccupy, canOperate, swingClear, changed: () => changed() });
  const routeTarget = (worker: WorkerState, invited = false) => {
    let proposed = (invited ? deps.invitationTarget?.(worker.id) : deps.safeShelterTarget?.(worker.id)) ?? null;
    // Secure-only destination queries disappear while a doorway is open. The
    // persisted invitation, never mere proximity, allows a saved transit to resume.
    if (!proposed && invited) {
      const floor = deps.structures().find(piece => isFloorPiece(piece.kind) && piece.shelterGuest?.workerId === worker.id);
      if (floor) proposed = { x: floor.x, y: floor.y + 0.18, z: floor.z };
    }
    if (!proposed && !invited) {
      const floor = deps.structures().find(piece => isFloorPiece(piece.kind) && (piece.owner === worker.id
        || piece.shelterGuest?.workerId === worker.id));
      if (floor) proposed = { x: floor.x, y: floor.y + 0.18, z: floor.z };
    }
    return routes.destination(worker, proposed);
  };
  const shelterDestination: NpcShelterDestination = worker => routeTarget(worker);
  const makeBuilder = () => createNpcHomeBuilder({
    get structures() { return deps.structures(); },
    workers: deps.workers, heightAt: (x, z) => deps.world().heightAt(x, z), siteClear, placementProblem,
    resources, canInteract, changed, canSettle: deps.canSettle,
    invitationTarget: id => {
      const worker = deps.workers().find(person => person.id === id);
      return worker ? routeTarget(worker, true) : null;
    },
    shelterDestination,
    openDoor: (worker, door) => {
      if (!canOperate(worker, door) || !swingClear(worker, door)) return false;
      door.open = true;
      return true;
    },
  });
  let builder = makeBuilder();
  const homeBuilder = {
    update(worker: WorkerState, dt: number, context: NpcHomeBuilderContext): NpcHomeBuilderIntent | null {
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('NPC elapsed time must be finite and nonnegative');
      const day = context.gameMinutes >= 360 && context.gameMinutes < 1320;
      const awaitingWelcome = day && worker.order !== 'follow' && deps.structures().some(piece =>
        piece.shelterGuest?.workerId === worker.id
        && piece.shelterGuest.shelteredSeconds >= SHELTER_STAY_SECONDS && !piece.shelterGuest.welcomed);
      if (dt > 0 && context.active && !context.danger && awaitingWelcome) {
        const destination = routeTarget(worker);
        if (destination) return { activity: 'sheltering', destination };
      }
      const needsSupplies = (worker.hunger < 60 && (worker.inventory?.food ?? 0) < 1)
        || ((worker.thirst ?? 100) < 60 && (worker.inventory?.water ?? 0) < 1) || worker.carrying > 0;
      if (dt > 0 && context.active && !context.danger && worker.order !== 'stay'
        && (day || needsSupplies || worker.order === 'follow')) {
        const destination = routes.exit(worker, worker.order === 'follow' ? deps.player().position : undefined);
        if (destination) return { activity: 'sheltering', destination };
      }
      // Finish securing a door after entering, even if a threat disappeared at sunrise.
      if (dt > 0 && context.active && !context.danger && routes.pending(worker.id) && worker.order !== 'follow'
        && worker.order !== 'stay' && worker.hunger >= 60 && (worker.thirst ?? 100) >= 60) {
        const destination = routeTarget(worker);
        if (destination) return { activity: 'sheltering', destination };
      }
      if (day && worker.production && !worker.production.paused) return null;
      return builder.update(worker, dt, context);
    },
  };
  function transferSupply(workerId: string, material: BuilderMaterial | 'saw', amount = 1): NpcSupplyTransferResult {
    const worker = deps.workers().find(person => person.id === workerId);
    const target = worker && position(worker);
    const player = deps.player().position;
    if (!worker || !target) return { ok: false, reason: 'worker-unavailable' };
    if (planetDistanceMeters(player, target) > 3 || Math.abs(player.y - target.y) > 1.5) return { ok: false, reason: 'out-of-reach' };
    if (!canInteract(worker, player, target)) return { ok: false, reason: 'blocked' };
    const result = transferNpcBuilderSupply(deps.playerStock(), worker, material, amount);
    if (result.ok) changed(worker, 'resources');
    return result;
  }
  return {
    homeBuilder, shelterDestination, goalWaypoint: routes.goalWaypoint, passages, transferSupply, siteClear, placementProblem, canInteract,
    reset() { routes.reset(); support = createPlacementSupportChecker(); builder = makeBuilder(); },
  };
}
