import { MathUtils, Vector3, type Group, type Scene } from 'three';
import { cameraRelativeMovement, dampAngle } from '../../camera';
import type { GameSystem } from '../../game/system';
import { transportBearing } from '../../geography';
import { movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetCoordinates, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { SEA_LEVEL } from '../terrain/sea-surface';
import { createOutboardBoat } from './boat-model';
import { DECK_BOW, DECK_SIDE, DECK_STERN, DECK_Y, HELM_ALONG, hullFits, hullPoint, hullWavePose, type BoatDeck, type BoatRecord } from './boat-motion';

type Point = { x: number; z: number };
type Position = Point & { y: number };
type Mode = 'boarding' | 'deck' | 'helm' | 'leaving';
type Boat = BoatRecord & { speed: number; visible?: ReturnType<typeof createOutboardBoat> };
type Rider = BoatDeck & { mode: Mode; start: Vector3; lift: number; exit?: Position & { swimming: boolean; yaw: number } };

interface BoatDependencies {
  scene: Scene;
  readonly player: Group;
  readonly cameraAngle: number;
  readonly swimming: boolean;
  readonly diving: boolean;
  initialBoats(): BoatRecord[];
  ground(x: number, z: number): number;
  wave(x: number, z: number): number;
  blocked(x: number, y: number, z: number): boolean;
  placePlayer(position: Position, yaw: number, aboard: boolean, swimming?: boolean): void;
  changed(): void;
  wake(x: number, z: number): void;
  toast(text: string): void;
}

const yawAngle = (yaw: number) => Math.atan2(Math.sin(yaw), Math.cos(yaw));
const degrees = MathUtils.radToDeg;
const radians = MathUtils.degToRad;
const pose = new Vector3();

export function createBoatRuntime(deps: BoatDependencies) {
  let boats: Boat[] | undefined;
  let rider: Rider | undefined;
  let wakeTime = 0;
  const fleet = (): Boat[] => boats ??= deps.initialBoats().map(record => ({ ...record, speed: 0 }));
  const canonicalize = (boat: Boat): BoatRecord => {
    const point = planetCoordinates(boat.x, boat.z);
    return { x: point.x, z: point.z, yaw: yawAngle(point.reflected ? Math.PI - boat.yaw : boat.yaw), shore: { ...boat.shore } };
  };
  function show(boat: Boat) {
    if (!boat.visible) {
      boat.visible = createOutboardBoat();
      deps.scene.add(boat.visible.root);
    }
    const { y, pitch, roll } = hullWavePose(boat, boat.yaw, deps.wave);
    const root = boat.visible.root;
    root.rotation.set(pitch, boat.yaw, roll);
    root.position.set(boat.x, y, boat.z);
    return root;
  }
  function moveHull(boat: Boat, dt: number, throttle: number, steer: number, powered: boolean) {
    let heading = boat.yaw;
    const { x, z } = boat;
    if (powered) {
      const pitch = boat.visible?.root.rotation.x ?? 0;
      const climb = -pitch * Math.sign(throttle);
      const resistance = MathUtils.clamp(1 - climb * 1.4, 0.72, 1.08);
      boat.speed = MathUtils.damp(boat.speed, throttle * (throttle < 0 ? 2.2 : 8) * resistance, throttle === 0 ? 1.65 : 0.85, dt);
      heading += steer * Math.min(1.05, Math.abs(boat.speed) * 0.34) * Math.sign(boat.speed) * dt;
    } else {
      const shore = planetBearingDegrees(boat, boat.shore);
      if (planetDistanceMeters(boat, boat.shore) < 1.5) { boat.speed = 0; return; }
      const waveGradient = hullWavePose(boat, radians(shore), deps.wave).pitch;
      boat.speed = MathUtils.damp(boat.speed, 0.36 + MathUtils.clamp(waveGradient * 0.6, -0.10, 0.14), 0.32, dt);
    }
    const travel = powered || boat.speed < 0 ? degrees(heading) : planetBearingDegrees(boat, boat.shore);
    if (Math.abs(boat.speed) < 0.012) return;
    const moved = movePlanetPosition(boat, travel + (boat.speed < 0 ? 180 : 0), Math.abs(boat.speed) * dt);
    const nextYaw = radians(transportBearing(planetPositionToGeographic(x, z), moved.geographic, degrees(heading)));
    if (!hullFits(moved, nextYaw, deps.ground, (px, pz) => deps.blocked(px, SEA_LEVEL - 0.28, pz))
      || fleet().some(other => other !== boat && planetDistanceMeters(moved, other) < 3.8)) {
      boat.speed = 0;
      return;
    }
    boat.x = moved.x;
    boat.z = moved.z;
    boat.yaw = yawAngle(nextYaw);
    if (powered && Math.hypot(moved.x - x, moved.z - z) > dt * 1.1 && (wakeTime -= dt) <= 0) {
      const wake = hullPoint(boat, boat.yaw, 0, -2.05);
      deps.wake(wake.x, wake.z);
      wakeTime = 0.24;
    }
  }
  function deckPosition(boat: Boat, side: number, along: number, lift = 0) {
    const root = show(boat);
    return pose.set(side, DECK_Y + lift, along).applyQuaternion(root.quaternion).add(root.position);
  }
  function nearestBoarding() {
    if (deps.diving) return undefined;
    const position = deps.player.position;
    let nearest: { slot: number; side: number; along: number; distance: number } | undefined;
    for (const [slot, boat] of fleet().entries()) {
      if (!boat.visible || Math.abs(position.y - boat.visible.root.position.y) > 1.12) continue;
      const dx = position.x - boat.x, dz = position.z - boat.z;
      const cos = Math.cos(boat.yaw), sin = Math.sin(boat.yaw);
      const side = MathUtils.clamp(dx * cos - dz * sin, -DECK_SIDE, DECK_SIDE);
      const along = MathUtils.clamp(dx * sin + dz * cos, DECK_STERN, DECK_BOW);
      const entry = hullPoint(boat, boat.yaw, side, along);
      const distance = planetDistanceMeters(position, entry);
      if (distance > (deps.swimming ? 1.65 : 2.25) || nearest && distance >= nearest.distance) continue;
      const blocked = [0.2, 0.55, 0.9].some(t => deps.blocked(MathUtils.lerp(position.x, entry.x, t),
        Math.max(position.y, boat.visible!.root.position.y + DECK_Y), MathUtils.lerp(position.z, entry.z, t)));
      if (!blocked) nearest = { slot, side, along, distance };
    }
    return nearest;
  }
  function interact() {
    if (!rider) {
      const entry = nearestBoarding();
      if (!entry) return false;
      rider = { ...entry, mode: 'boarding', start: deps.player.position.clone(), lift: 0 };
      return true;
    }
    if (rider.mode === 'boarding' || rider.mode === 'leaving') return true;
    const boat = fleet()[rider.slot];
    if (rider.mode === 'helm') {
      rider.mode = 'deck';
      boat.speed = Math.max(0, Math.min(1.3, boat.speed));
    } else {
      rider.mode = 'helm';
      rider.side = 0.25;
      rider.along = HELM_ALONG;
    }
    deps.placePlayer(deckPosition(boat, rider.side, rider.along), boat.yaw, true);
    deps.changed();
    return true;
  }
  function disembark(preferredSide?: number, preferredAlong?: number) {
    if (!rider || rider.mode === 'boarding' || rider.mode === 'leaving') return false;
    if (rider.mode === 'helm') { deps.toast('Release the helm first'); return true; }
    const boat = fleet()[rider.slot];
    const preferred = preferredAlong === undefined ? [] : [[preferredSide ?? 0, preferredAlong]];
    const sides = [...preferred, [2.24, rider.along], [-2.24, rider.along], [0, 3.03], [0, -3.1]];
    const options = sides.map(([side, along], index) => {
      const point = hullPoint(boat, boat.yaw, side, along);
      const ground = deps.ground(point.x, point.z);
      return { ...point, y: Math.max(ground + 0.12, SEA_LEVEL - 0.18), ground, index };
    }).filter(exit => exit.y < deps.player.position.y + 0.62 && ![0.35, 0.7, 1].some(t => deps.blocked(
      MathUtils.lerp(deps.player.position.x, exit.x, t), Math.max(exit.y, deps.player.position.y) + 0.05,
      MathUtils.lerp(deps.player.position.z, exit.z, t))));
    const exit = options.find(point => preferred.length > 0 && point.index === 0)
      ?? options.sort((a, b) => b.ground - a.ground)[0];
    if (!exit) { deps.toast('No clear place to leave the boat'); return true; }
    const yaw = radians(planetBearingDegrees(deps.player.position, exit));
    rider.mode = 'leaving';
    rider.exit = { x: exit.x, y: exit.y, z: exit.z, yaw, swimming: exit.ground < SEA_LEVEL - 1.2 };
    rider.start.copy(deps.player.position);
    rider.lift = 0;
    return true;
  }
  function updateRider(dt: number, inputX: number, inputZ: number) {
    if (!rider) return undefined;
    const boat = fleet()[rider.slot];
    moveHull(boat, dt, MathUtils.clamp(-inputZ, -1, 1), MathUtils.clamp(inputX, -1, 1), rider.mode === 'helm');
    let yaw = deps.player.rotation.y, movement = 0;
    if (rider.exit) {
      const exit = rider.exit;
      const t = rider.lift = Math.min(1, rider.lift + dt / 0.46);
      if (t === 1) {
        rider = undefined;
        deps.placePlayer(exit, exit.yaw, false, exit.swimming);
        deps.changed();
      } else {
        pose.set(MathUtils.lerp(rider.start.x, exit.x, t),
          MathUtils.lerp(rider.start.y, exit.y, t) + 0.42 * Math.sin(Math.PI * t),
          MathUtils.lerp(rider.start.z, exit.z, t));
        deps.placePlayer(pose, exit.yaw, true);
      }
      return 0;
    }
    if (rider.mode === 'boarding') {
      rider.lift = Math.min(1, rider.lift + dt / 0.82);
      const t = rider.lift;
      const seat = deckPosition(boat, rider.side, rider.along);
      if (t < 0.99) yaw = radians(planetBearingDegrees(deps.player.position, seat));
      const horizontal = MathUtils.smoothstep(t, 0.27, 1);
      seat.set(MathUtils.lerp(rider.start.x, seat.x, horizontal),
        MathUtils.lerp(rider.start.y, seat.y, MathUtils.smoothstep(t, 0, 0.78)) + Math.sin(Math.PI * t) * 0.37,
        MathUtils.lerp(rider.start.z, seat.z, horizontal));
      deps.placePlayer(seat, yaw, true);
      if (t === 1) deps.changed();
      if (t === 1) { rider.mode = 'deck'; deps.changed(); }
      return 0;
    }
    if (rider.mode === 'helm') yaw = boat.yaw;
    else if (Math.hypot(inputX, inputZ) > 0.08) {
      const direction = cameraRelativeMovement(inputX, inputZ, deps.cameraAngle);
      const cos = Math.cos(boat.yaw), sin = Math.sin(boat.yaw);
      const side = rider.side + (direction.x * cos - direction.y * sin) * dt * 1.55;
      const along = rider.along + (direction.x * sin + direction.y * cos) * dt * 1.55;
      if (side > DECK_SIDE || side < -DECK_SIDE || along > DECK_BOW || along < DECK_STERN) {
        disembark(Math.abs(side) > DECK_SIDE ? Math.sign(side) * 1.62 : MathUtils.clamp(side, -0.55, 0.55),
          along > DECK_BOW ? 2.61 : along < DECK_STERN ? -2.65 : along);
        if (rider.exit) return 0;
      }
      movement = Math.min(1, Math.hypot(inputX, inputZ));
      rider.side = MathUtils.clamp(side, -DECK_SIDE, DECK_SIDE);
      rider.along = MathUtils.clamp(along, DECK_STERN, DECK_BOW);
      yaw = dampAngle(yaw, Math.atan2(direction.x, direction.y), 10, dt);
    }
    deps.placePlayer(deckPosition(boat, rider.side, rider.along), yaw, true);
    return movement;
  }
  function reset() {
    boats?.forEach(boat => boat.visible?.dispose());
    boats = undefined;
    rider = undefined;
    wakeTime = 0;
  }
  const system: GameSystem = {
    id: 'outboard-boats',
    init() {},
    update(_context, dt) {
      fleet().forEach((boat, slot) => {
        if (rider?.slot === slot) return;
        const distance = planetDistanceMeters(boat, deps.player.position);
        if (distance > (boat.visible ? 155 : 130)) {
          boat.visible?.dispose();
          boat.visible = undefined;
          return;
        }
        const point = nearestPlanetPosition(boat.x, boat.z, deps.player.position.x, deps.player.position.z);
        if (planetCoordinates(boat.x, boat.z).reflected !== planetCoordinates(point.x, point.z).reflected) {
          boat.yaw = yawAngle(Math.PI - boat.yaw);
        }
        boat.x = point.x;
        boat.z = point.z;
        moveHull(boat, dt, 0, 0, false);
        show(boat);
      });
    },
    onSave(_context, save) {
      save.outboardBoats = fleet().map(canonicalize);
      save.boatDeck = rider
        ? { slot: rider.slot, side: rider.side, along: rider.along } : undefined;
    },
    onLoad(_context, save) {
      reset();
      if (save.outboardBoats) boats = save.outboardBoats.map(record => ({ ...record, speed: 0 }));
      if (!save.boatDeck) return;
      rider = { ...save.boatDeck, mode: 'deck', lift: 1, start: deps.player.position.clone() };
      const boat = fleet()[rider.slot];
      const projected = nearestPlanetPosition(boat.x, boat.z, deps.player.position.x, deps.player.position.z);
      if (planetCoordinates(projected.x, projected.z).reflected) boat.yaw = yawAngle(Math.PI - boat.yaw);
      Object.assign(boat, projected);
      deps.placePlayer(deckPosition(boat, rider.side, rider.along), boat.yaw, true);
    },
    dispose: reset,
  };
  return {
    system, reset, interact, disembark: () => disembark(), updateRider,
    release() { rider = undefined; },
    get mode() { return rider?.mode; },
    helmGrip: () => rider?.mode === 'helm' ? fleet()[rider.slot].visible?.grip.getWorldPosition(new Vector3()) : undefined,
    hint: () => rider ? rider.mode === 'helm' ? 'Release helm' : rider.mode === 'boarding' ? 'Boarding'
      : rider.mode === 'leaving' ? 'Leaving boat' : 'Take helm'
      : nearestBoarding() ? deps.swimming ? 'Climb aboard' : 'Board boat' : undefined,
    debug: () => ({ mode: rider?.mode ?? null, boats: fleet().filter(boat => boat.visible).map(boat => ({
      ...canonicalize(boat), speed: boat.speed, y: boat.visible!.root.position.y, pitch: boat.visible!.root.rotation.x,
      roll: boat.visible!.root.rotation.z,
    })) }),
  };
}
