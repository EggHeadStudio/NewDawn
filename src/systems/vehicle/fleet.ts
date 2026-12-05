import type { Group, Scene, Vector3 } from 'three';
import { nearestPlanetPosition, planetCoordinates, planetDistanceMeters, PLANET_WIDTH } from '../../planet';
import { createRoverVisual, getRoverVariant, roverWheelSamplePoints, type RoverVisual } from '../../rover';
import type { World } from '../../world';
import type { GameSystem } from '../../game/system';
import { createVehicleDiscovery, validVehicleSite, VEHICLE_SAVE_LIMIT, vehicleRegion } from './discovery';
import { isRoverVariant, roverVariantAt, type RoverVariant } from './rover-variants';

export type ParkedRover = { x: number; y: number; z: number; yaw: number; site?: string; variant?: RoverVariant };
const LIMIT = 6;
const VIEW_RANGE = 74;
const SEPARATION = 64;

export function isParkedRoverList(value: unknown): value is ParkedRover[] {
  if (!Array.isArray(value) || value.length > VEHICLE_SAVE_LIMIT) return false;
  const positions = new Set<string>();
  const sites = new Set<string>();
  return value.every((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const { x, y, z, yaw, site, variant } = entry as Partial<ParkedRover>;
    if (typeof x !== 'number' || typeof z !== 'number' || typeof y !== 'number' || typeof yaw !== 'number'
      || !Number.isFinite(yaw) || !Number.isFinite(y) || Math.abs(y) > 1024
      || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > PLANET_WIDTH || Math.abs(z) > PLANET_WIDTH) return false;
    if (!validVehicleSite(site) || site !== undefined && sites.has(site)
      || variant !== undefined && !isRoverVariant(variant)) return false;
    if (site !== undefined) sites.add(site);
    const point = planetCoordinates(x, z);
    const key = `${point.x},${point.z}`;
    if (positions.has(key)) return false;
    positions.add(key);
    return true;
  });
}

export function findParkedRovers(seed: number, anchor: { x: number; z: number },
  world: Pick<World, 'heightAt' | 'collisionObstacles'>): ParkedRover[] {
  const result: ParkedRover[] = [];
  const shift = (seed % 360) * Math.PI / 180;
  for (let sector = 0; sector < LIMIT; sector++) {
    for (let attempt = 0; attempt < 36; attempt++) {
      const angle = shift + sector * Math.PI / 3 + ((attempt % 9) - 4) * 0.125;
      const radius = 88 + Math.floor(attempt / 9) * 42 + (sector % 2) * 24;
      const x = Math.round(anchor.x + Math.cos(angle) * radius);
      const z = Math.round(anchor.z + Math.sin(angle) * radius);
      if (result.some(other => Math.hypot(other.x - x, other.z - z) < SEPARATION)) continue;
      const y = world.heightAt(x, z);
      if (!(y > 0.35) || ![-2, 0, 2].every(dx => [-2, 0, 2].every(dz => {
        const height = world.heightAt(x + dx, z + dz);
        return height > 0.2 && Math.abs(height - y) < 0.52;
      }))) continue;
      const point = { x, z };
      const space = world.collisionObstacles({ from: point, to: point, radius: 3, limit: 32 });
      if (!space.complete || space.obstacles.length > 0) continue;
      result.push({ x, y, z, yaw: Math.round(angle * 4 / Math.PI) * Math.PI / 4 });
      break;
    }
  }
  return result;
}

interface FleetDependencies {
  readonly scene: Pick<Scene, 'add'>;
  readonly rover: Group;
  readonly player: Group;
  initialSpots(): ParkedRover[];
  discoverSpots?(seed: number, anchor: { x: number; z: number }): ParkedRover[];
  blocked?(pose: ParkedRover): boolean;
  toast?(message: string): void;
  surfaceAt(x: number, z: number, referenceY: number): number;
  activate(pose: ParkedRover): void;
}

function storedPose(position: Vector3, yaw: number): ParkedRover {
  const point = planetCoordinates(position.x, position.z);
  return { x: point.x, y: position.y, z: point.z, yaw: point.reflected ? Math.PI - yaw : yaw };
}

export function createRoverFleet(deps: FleetDependencies) {
  let parked: ParkedRover[] | undefined;
  const discovery = createVehicleDiscovery();
  let capacityNotice = false;
  const views = new Map<number, RoverVisual>();
  const wheelPoints = { frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 }, rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 } };
  const support = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 };
  const wheelKeys = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'] as const;
  const getParked = () => parked ??= deps.initialSpots().map((pose, slot) =>
    slot === 0 ? pose : { ...pose, variant: roverVariantAt(slot) });
  function reset() {
    for (const view of views.values()) view.dispose();
    views.clear();
    parked = undefined;
    discovery.reset();
    capacityNotice = false;
  }
  function refresh() {
    const region = deps.discoverSpots && discovery.next(deps.player.position);
    const list = getParked();
    if (region) {
      if (list.length >= VEHICLE_SAVE_LIMIT) {
        if (!capacityNotice) deps.toast?.('Rover discovery storage is full; existing vehicles are preserved');
        capacityNotice = true;
      } else {
        deps.discoverSpots!(region.seed, region.anchor).forEach((pose, slot) => {
          const site = `${region.key}:${slot}`;
          if (list.length >= VEHICLE_SAVE_LIMIT || vehicleRegion(pose).key !== region.key
            || planetDistanceMeters(pose, deps.player.position) > 220
            || deps.blocked?.(pose)
            || list.some(other => other.site === site || planetDistanceMeters(other, pose) < SEPARATION)
            || planetDistanceMeters(deps.rover.position, pose) < SEPARATION) return;
          const point = planetCoordinates(pose.x, pose.z);
          list.push({ ...pose, x: point.x, z: point.z, site, yaw: point.reflected ? Math.PI - pose.yaw : pose.yaw,
            variant: roverVariantAt(region.seed + slot) });
        });
      }
    }
    getParked().forEach((saved, index) => {
      const player = deps.player.position;
      let view = views.get(index);
      if (planetDistanceMeters(saved, player) > VIEW_RANGE + (view ? 18 : 0)) {
        if (view) { view.dispose(); views.delete(index); }
        return;
      }
      const point = nearestPlanetPosition(saved.x, saved.z, player.x, player.z);
      const yaw = planetCoordinates(point.x, point.z).reflected !== planetCoordinates(saved.x, saved.z).reflected
        ? Math.PI - saved.yaw : saved.yaw;
      const pose = { ...point, y: deps.surfaceAt(point.x, point.z, saved.y), yaw };
      if (!view) {
        view = createRoverVisual(saved.variant);
        views.set(index, view);
        deps.scene.add(view.root);
      }
      view.setVariant(saved.variant ?? 'rover');
      roverWheelSamplePoints(pose, wheelPoints);
      for (const wheel of wheelKeys) {
        const p = wheelPoints[wheel];
        support[wheel] = deps.surfaceAt(p.x, p.z, pose.y);
      }
      view.reset(pose, support);
    });
  }
  function nearest() {
    const player = deps.player.position;
    const distanceTo = (position: Vector3) => Math.hypot(planetDistanceMeters(position, player), position.y - player.y);
    let best = distanceTo(deps.rover.position);
    let index: number | undefined;
    let rover = deps.rover;
    for (const [slot, { root }] of views) {
      const distance = distanceTo(root.position);
      if (distance >= best) continue;
      best = distance;
      rover = root;
      index = slot;
    }
    return { rover, index };
  }
  function equipNearest() {
    const { rover, index } = nearest();
    if (index === undefined) return false;
    const list = getParked();
    const variant = list[index].variant;
    const priorKind = getRoverVariant(deps.rover);
    list[index] = { ...storedPose(deps.rover.position, deps.rover.rotation.y), site: list[index].site,
      ...(priorKind === 'rover' ? {} : { variant: priorKind }) };
    deps.activate({ x: rover.position.x, y: rover.position.y, z: rover.position.z, yaw: rover.rotation.y, variant });
    refresh();
    return true;
  }
  function resetFromSave(saved: ParkedRover[] | undefined) {
    reset();
    if (saved) parked = saved.map(pose => ({ ...pose }));
    refresh();
  }
  let elapsed = 0;
  const system: GameSystem = {
    id: 'rover-fleet',
    init() {},
    update(_context, dt) {
      elapsed += dt;
      if (elapsed < 0.25) return;
      elapsed = 0;
      refresh();
    },
    onSave(_context, save) { save.parkedRovers = getParked().map(pose => ({ ...pose })); },
    onLoad(_context, save) { resetFromSave(save.parkedRovers); },
    dispose: reset,
  };
  return { system, reset, nearest, equipNearest, nearby: () => [...views.values()].map(view => view.root.position) };
}
