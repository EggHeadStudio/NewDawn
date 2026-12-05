import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVehicle } from './assets';
import { isStructuralPiece, pieceBlocks, type StructuralPiece } from './construction';
import { createPlayerMotionState } from './game/player-motion';
import type { BuildingPosition } from './gameplay';
import { geographicDistanceMeters } from './geography';
import { geographicToPlanetPosition, planetPositionToGeographic } from './planet';
import { PlanetaryRuntimeFrame } from './runtime-frame';
import { createServiceStation, type ServiceStation } from './service-station';
import { createMovementRuntime, type MovementRuntimeDependencies } from './systems/input/movement-runtime';
import { World } from './world';
import {
  canExitRover, commitRoverDrive, createRoverVisual, getRoverVisual, proposeRoverDrive,
  roverHitsExistingObjects, roverPathBlocked, roverWheelSamplePoints, ROVER_DIMENSIONS,
  type RoverDriveState, type RoverFour, type RoverPose, type RoverVisualFrame, type RoverWheel,
} from './rover';

const keys: RoverWheel[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];
const pose: RoverPose = { x: 0, y: 0, z: 0, yaw: 0 };
const flat = (height = 0): RoverFour<number> => ({
  frontLeft: height, frontRight: height, rearLeft: height, rearRight: height,
});
const frame = (overrides: Partial<RoverVisualFrame> = {}): RoverVisualFrame => ({
  pose: { ...pose },
  wheelGroundY: flat(),
  steeringYawRad: 0,
  steeringTurnRad: 0,
  signedProjectedTravel: 0,
  speedMps: 0,
  dt: 1 / 30,
  ...overrides,
});
const named = (root: THREE.Object3D, name: string) => {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`Missing ${name}`);
  return found;
};
const wheel = (root: THREE.Object3D, key: RoverWheel) => named(root, `rover-${key}-wheel`) as THREE.Mesh;
const pivot = (root: THREE.Object3D, key: RoverWheel) => named(root, `rover-${key}-steering`);
const body = (root: THREE.Object3D) => named(root, 'rover-body');

describe('rover drive proposal', () => {
  it('drives the same chassis with distinct acceleration and settled top speeds', () => {
    const speeds = (['bus', 'camper', 'rover', 'pickup', 'hatchback', 'sedan'] as const).map(variant => {
      let state: RoverDriveState = { speedMps: 0, steerYawRad: 0 };
      for (let frame = 0; frame < 180; frame++) {
        state = proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30, variant);
      }
      return state.speedMps;
    });
    expect(speeds).toEqual([9, 11, 14, 15, 17, 20]);
    expect(proposeRoverDrive({ speedMps: 0, steerYawRad: 0 }, { throttle: 1, steer: 0 }, 1 / 30, 'sedan').speedMps)
      .toBeGreaterThan(proposeRoverDrive({ speedMps: 0, steerYawRad: 0 }, { throttle: 1, steer: 0 }, 1 / 30, 'bus').speedMps);
  });

  it('swaps the roof profile while retaining the same steered wheels and freeing the old shell', () => {
    const visual = createRoverVisual('sedan');
    try {
      const front = wheel(visual.root, 'frontLeft');
      const oldShell = named(visual.root, 'rover-paint') as THREE.Mesh;
      const release = vi.spyOn(oldShell.geometry, 'dispose');
      const sedanHeight = new THREE.Box3().setFromObject(body(visual.root)).max.y;
      visual.setVariant('bus');
      expect(new THREE.Box3().setFromObject(body(visual.root)).max.y - sedanHeight).toBeGreaterThan(0.65);
      expect(wheel(visual.root, 'frontLeft')).toBe(front);
      expect(release).toHaveBeenCalledTimes(1);
      visual.update(frame({ steeringYawRad: -0.32, signedProjectedTravel: 1.1 }));
      expect(pivot(visual.root, 'frontLeft').rotation.y).toBeCloseTo(-0.32);
    } finally { visual.dispose(); }
  });

  it('only permits exiting at low speed in either direction', () => {
    expect([0, 0.3, -0.3].every(canExitRover)).toBe(true);
    expect([0.31, -0.31, Number.NaN, Infinity].some(canExitRover)).toBe(false);
  });

  it('reaches and maintains 14 m/s, retaining reverse speed and neutral drag', () => {
    let state: RoverDriveState = { speedMps: 0, steerYawRad: 0 };
    for (let i = 0; i < 30; i++) state = commitRoverDrive(proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30), false);
    expect(state.speedMps).toBeCloseTo(5);
    for (let i = 0; i < 90; i++) state = commitRoverDrive(proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30), false);
    expect(state.speedMps).toBe(14);
    let distance = 0;
    for (let i = 0; i < 30; i++) {
      const step = proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30);
      distance += step.signedMeters;
      state = commitRoverDrive(step, false);
    }
    expect(distance).toBeCloseTo(14, 8);
    const coasting = proposeRoverDrive(state, { throttle: 0, steer: 0 }, 1 / 30);
    expect(coasting.speedMps).toBeCloseTo(14 * Math.exp(-1.5 / 30));
    expect(coasting.signedMeters).toBeCloseTo(coasting.speedMps / 30);

    state = { speedMps: 0, steerYawRad: 0 };
    for (let i = 0; i < 30; i++) state = commitRoverDrive(proposeRoverDrive(state, { throttle: -1, steer: 0 }, 1 / 30), false);
    expect(state.speedMps).toBe(-2.5);
    expect(proposeRoverDrive(state, { throttle: -1, steer: 0 }, 1 / 30).signedMeters).toBeLessThan(0);
  });

  it('brakes promptly from top speed, reaches a stop before reversing, and keeps the exit guard', () => {
    let state: RoverDriveState = { speedMps: 14, steerYawRad: 0 };
    let distance = 0;
    let steps = 0;
    while (state.speedMps > 0 && steps < 100) {
      const proposal = proposeRoverDrive(state, { throttle: -1, steer: 0 }, 1 / 30);
      expect(proposal.speedMps).toBeGreaterThanOrEqual(0);
      expect(proposal.speedMps).toBeLessThan(state.speedMps);
      if (proposal.speedMps > 0.3) expect(canExitRover(proposal.speedMps)).toBe(false);
      distance += proposal.signedMeters;
      state = commitRoverDrive(proposal, false);
      steps++;
    }
    expect(state.speedMps).toBe(0);
    expect(canExitRover(state.speedMps)).toBe(true);
    expect(steps).toBeLessThanOrEqual(48);
    expect(distance).toBeLessThan(12);
    for (let i = 0; i < 30; i++) state = commitRoverDrive(proposeRoverDrive(state, { throttle: -1, steer: 0 }, 1 / 30), false);
    expect(state.speedMps).toBe(-2.5);
    const reverseBrake = proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30);
    expect(reverseBrake.speedMps).toBeCloseTo(-2.2);
    expect(reverseBrake.signedMeters).toBeLessThan(0);
    expect(proposeRoverDrive({ speedMps: 0.1, steerYawRad: 0 }, { throttle: -1, steer: 0 }, 1 / 30).speedMps).toBe(0);
    expect(proposeRoverDrive({ speedMps: -0.1, steerYawRad: 0 }, { throttle: 1, steer: 0 }, 1 / 30).speedMps).toBe(0);
  });

  it('limits high-speed lateral acceleration while preserving low-speed and proportional steering', () => {
    let fast: RoverDriveState = { speedMps: 14, steerYawRad: 0 };
    for (let i = 0; i < 60; i++) {
      const step = proposeRoverDrive(fast, { throttle: 1, steer: 1 }, 1 / 30);
      expect(step.speedMps ** 2 * Math.abs(Math.tan(step.steerYawRad)) / ROVER_DIMENSIONS.wheelbase)
        .toBeLessThanOrEqual(5 + 1e-8);
      expect(step.turnRad).toBeLessThan(0);
      fast = commitRoverDrive(step, false);
    }
    expect(Math.abs(fast.steerYawRad)).toBeLessThan(0.1);
    const suddenlyFast = proposeRoverDrive({ speedMps: 14, steerYawRad: 0.55 }, { throttle: 1, steer: -1 }, 1 / 30);
    expect(suddenlyFast.speedMps ** 2 * Math.abs(Math.tan(suddenlyFast.steerYawRad)) / ROVER_DIMENSIONS.wheelbase)
      .toBeLessThanOrEqual(5 + 1e-8);

    let slow: RoverDriveState = { speedMps: 2, steerYawRad: 0 };
    for (let i = 0; i < 60; i++) slow = commitRoverDrive(proposeRoverDrive(slow, { throttle: 0.6, steer: 1 }, 1 / 30), false);
    // At rest and low speed the original steering lock remains available.
    let parked: RoverDriveState = { speedMps: 0, steerYawRad: 0 };
    for (let i = 0; i < 60; i++) parked = commitRoverDrive(proposeRoverDrive(parked, { throttle: 0, steer: 1 }, 1 / 30), false);
    expect(parked.steerYawRad).toBeCloseTo(-0.55, 5);
    expect(slow.steerYawRad).toBeLessThan(0);
    const full = proposeRoverDrive({ speedMps: 14, steerYawRad: 0 }, { throttle: 1, steer: 1 }, 1 / 30);
    const half = proposeRoverDrive({ speedMps: 14, steerYawRad: 0 }, { throttle: 1, steer: 0.5 }, 1 / 30);
    expect(half.steerYawRad).toBeCloseTo(full.steerYawRad / 2);
  });

  it('steers smoothly in the correct direction in forward and reverse', () => {
    const forward = proposeRoverDrive({ speedMps: 4, steerYawRad: 0 }, { throttle: 0, steer: 1 }, 1 / 30);
    const reverse = proposeRoverDrive({ speedMps: -2, steerYawRad: 0 }, { throttle: 0, steer: 1 }, 1 / 30);
    const parked = proposeRoverDrive({ speedMps: 0, steerYawRad: 0 }, { throttle: 0, steer: 1 }, 1 / 30);
    expect(forward.steerYawRad).toBeLessThan(0);
    expect(forward.steerYawRad).toBeGreaterThan(-0.55);
    expect(forward.turnRad).toBeLessThan(0);
    expect(reverse.turnRad).toBeGreaterThan(0);
    expect(parked.steerYawRad).toBeLessThan(0);
    expect(parked.turnRad).toBe(0);
    expect(parked.signedMeters).toBe(0);

    const clamped = proposeRoverDrive({ speedMps: 0, steerYawRad: 0 }, { throttle: 4, steer: 5 }, 1 / 30);
    const normal = proposeRoverDrive({ speedMps: 0, steerYawRad: 0 }, { throttle: 1, steer: 1 }, 1 / 30);
    expect(clamped).toEqual(normal);
  });

  it('does not mutate the input and stops on a blocked or partially blocked proposal', () => {
    const state = { speedMps: 2, steerYawRad: -0.2 };
    const proposal = proposeRoverDrive(state, { throttle: 1, steer: -1 }, 1 / 30);
    expect(state).toEqual({ speedMps: 2, steerYawRad: -0.2 });
    expect(commitRoverDrive(proposal, true)).toEqual({ speedMps: 0, steerYawRad: proposal.steerYawRad, slipYawRad: 0 });
    expect(commitRoverDrive(proposal, false)).toEqual({
      speedMps: proposal.speedMps, steerYawRad: proposal.steerYawRad, slipYawRad: proposal.slipYawRad,
    });
    expect(proposeRoverDrive(state, { throttle: 1, steer: 1 }, 0)).toEqual({
      ...state, slipYawRad: 0, turnRad: 0, signedMeters: 0,
    });
    expect(proposeRoverDrive(state, { throttle: 1, steer: 1 }, Number.NaN)).toEqual({
      ...state, slipYawRad: 0, turnRad: 0, signedMeters: 0,
    });
  });

  it('lets the rear slide outside a fast turn and restores traction when steering straight', () => {
    let state: RoverDriveState = { speedMps: 14, steerYawRad: 0 };
    for (let frame = 0; frame < 60; frame++) {
      state = commitRoverDrive(proposeRoverDrive(state, { throttle: 1, steer: 1 }, 1 / 30), false);
    }
    expect(state.slipYawRad).toBeGreaterThan(0.1);
    expect(state.slipYawRad).toBeLessThan(0.3);
    for (let frame = 0; frame < 90; frame++) {
      state = commitRoverDrive(proposeRoverDrive(state, { throttle: 1, steer: 0 }, 1 / 30), false);
    }
    expect(Math.abs(state.slipYawRad!)).toBeLessThan(0.002);
  });

  it('sweeps existing structures and samples water without trapping an initially overlapping rover', () => {
    const start = { x: 0, z: 0 }, end = { x: 100, z: 0 };
    const wall = wallAt(45, 0);
    const building = { kind: 'storage' as const, x: 65, z: 0 };
    expect(roverHitsExistingObjects(start, end, 0, [], [wall])).toBe(true);
    expect(roverHitsExistingObjects(start, end, 0, [building], [])).toBe(true);
    const openDoor = { ...wall, kind: 'door' as const, open: true };
    expect(roverHitsExistingObjects(start, end, 0, [], [openDoor])).toBe(true);
    expect(roverHitsExistingObjects({ x: 0, z: 4 }, { x: 100, z: 4 }, 0, [], [openDoor])).toBe(false);
    const gate = { ...wallAt(0, 0), kind: 'woodGate' as const, rotation: 0 as const, open: true };
    expect(roverHitsExistingObjects({ x: -4, z: -1 }, { x: 2, z: -1 }, 0, [], [gate])).toBe(true);
    expect(roverHitsExistingObjects({ x: 45, z: 0 }, end, 0, [], [wall])).toBe(false);
    expect(roverPathBlocked(start, { x: 6, z: 0 }, x => x >= 2 && x < 3)).toBe(true);
    expect(roverPathBlocked({ x: 2, z: 0 }, { x: 4, z: 0 }, x => x >= 2 && x < 3)).toBe(false);
    expect(roverPathBlocked({ x: 2, z: 0 }, { x: 6, z: 0 },
      x => (x >= 2 && x < 3) || (x >= 4 && x < 5))).toBe(true);
    let samples = 0;
    roverPathBlocked(start, { x: 1e7, z: 0 }, () => { samples++; return false; });
    expect(samples).toBe(65);
  });
});

function activeDriveFixture(latitude = 0, longitude = 0) {
  const point = geographicToPlanetPosition(latitude, longitude);
  const vehicle = new THREE.Group();
  vehicle.position.set(point.x, 0, point.z);
  vi.stubGlobal('document', { querySelector: () => ({ textContent: '' }) });
  const unexpected = (): never => { throw new Error('Unexpected non-driving movement'); };
  const world = {
    heightAt: (_x: number, _z: number) => 0,
    collisionObstacles: () => { throw new Error('Disabled natural-resource collision was invoked'); },
  };
  const context = {
    player: new THREE.Group(), playerMotion: createPlayerMotionState(),
    vehicle, vehicleGeographic: planetPositionToGeographic(point.x, point.z),
    playerGeographic: planetPositionToGeographic(point.x, point.z),
    runtimeFrame: new PlanetaryRuntimeFrame(point),
    serviceStation: null as ServiceStation | null,
    vehicleSpeed: 14, roverSteeringYaw: 0,
    driving: true, buildMode: false, brakeTouch: false, accelerateTouch: true,
    gameplayBlocked: () => false,
    world,
    roverSurfaceAt: () => 0,
    buildingRecords: [] as BuildingPosition[], structures: [] as StructuralPiece[],
    cameraAngle: 0, movementBasis: 0, cameraSettings: { autoFollow: false },
    transportCameraAngle: (angle: number) => angle,
    transportCharacterYaw: (yaw: number) => yaw,
    keys: new Set<string>(), move: new THREE.Vector2(), previousInput: new THREE.Vector2(),
    joystick: { active: false }, canvas: {} as HTMLCanvasElement,
    manualCameraUntil: 0, cameraPitch: 0, WATER_LEVEL: -0.08, SURFACE_SWIM_Y: -0.26,
    divingState: { diving: false, air: 30 },
    wildlifeCollision: { moveBody: unexpected, playerBody: unexpected },
    advanceLadder: unexpected, proneSurface: unexpected, enterProne: unexpected,
    reportCollisionUnavailable: unexpected, setJumpLabel: unexpected,
    saveGame: async () => unexpected(),
  } satisfies MovementRuntimeDependencies;
  return { context: Object.assign(context, { step: createMovementRuntime(context) }), point };
}

afterEach(() => vi.unstubAllGlobals());

function wallAt(x: number, z: number, open = false): StructuralPiece {
  return { id: 'rover-test', kind: open ? 'door' : 'wall', x, z, y: 0, level: 0, rotation: 1, open };
}

describe('active legacy rover collision branch at the new speed', () => {
  it.each([-60, 0, 60])('still stops at buildings, walls and deep water at latitude %s', latitude => {
    for (const obstacle of ['building', 'wall', 'water'] as const) {
      const { context: ctx, point } = activeDriveFixture(latitude);
      const boundary = point.x + 5;
      if (obstacle === 'building') ctx.buildingRecords.push({ kind: 'storage', x: boundary, z: point.z });
      if (obstacle === 'wall') ctx.structures.push(wallAt(boundary, point.z));
      if (obstacle === 'water') ctx.world.heightAt = (x: number) => x >= boundary ? -0.5 : 0;
      let blocked = false;
      for (let i = 0; i < 30; i++) {
        const before = ctx.vehicle.position.x;
        ctx.step(1 / 30);
        if (ctx.vehicleSpeed === 0) {
          expect(ctx.vehicle.position.x).toBe(before);
          blocked = true;
          break;
        }
        expect(ctx.vehicleSpeed).toBe(14);
      }
      expect(blocked, `${obstacle} at ${latitude}°`).toBe(true);
      expect(ctx.vehicle.position.x).toBeLessThan(boundary);
    }
  });

  it.each([-85, 85])('still stops northbound at projected obstacles at latitude %s', latitude => {
    for (const obstacle of ['building', 'wall', 'water'] as const) {
      const { context: ctx, point } = activeDriveFixture(latitude);
      ctx.vehicle.rotation.y = -Math.PI / 2;
      const boundary = point.z + 5;
      if (obstacle === 'building') ctx.buildingRecords.push({ kind: 'storage', x: point.x, z: boundary });
      if (obstacle === 'wall') ctx.structures.push({ ...wallAt(point.x, boundary), rotation: 0 });
      if (obstacle === 'water') ctx.world.heightAt = (_x: number, z: number) => z >= boundary ? -0.5 : 0;
      let blocked = false;
      for (let i = 0; i < 30; i++) {
        const before = ctx.vehicle.position.z;
        ctx.step(1 / 30);
        if (ctx.vehicleSpeed === 0) {
          expect(ctx.vehicle.position.z).toBe(before);
          blocked = true;
          break;
        }
      }
      expect(blocked, `${obstacle} northbound at ${latitude}°`).toBe(true);
      expect(ctx.vehicle.position.z).toBeLessThan(boundary);
    }
  });

  it('stops at an open door leaf and still blocks at the longitude seam', () => {
    const open = activeDriveFixture();
    open.context.structures.push(wallAt(open.point.x + 5, open.point.z, true));
    for (let i = 0; i < 20; i++) open.context.step(1 / 30);
    expect(open.context.vehicle.position.x).toBeLessThan(open.point.x + 5);
    expect(open.context.vehicleSpeed).toBe(0);

    const seam = activeDriveFixture(0, 179.99999);
    seam.context.structures.push(wallAt(seam.point.x + 5, seam.point.z));
    for (let i = 0; i < 30 && seam.context.vehicleSpeed !== 0; i++) seam.context.step(1 / 30);
    expect(seam.context.vehicleSpeed).toBe(0);
    expect(seam.context.vehicle.position.x).toBeLessThan(seam.point.x + 5);
  });

  it('does not drive through the service station walls', () => {
    const { context: ctx, point } = activeDriveFixture();
    ctx.serviceStation = createServiceStation({ x: point.x + 10, z: point.z });
    for (let i = 0; i < 30 && ctx.vehicleSpeed !== 0; i++) ctx.step(1 / 30);
    expect(ctx.vehicleSpeed).toBe(0);
    expect(ctx.vehicle.position.x).toBeLessThan(point.x + 10 - 2.2 - 0.8);
  });

  it.each([-90, -85, -60, 0, 60, 85, 90])('advances a finite physical step at latitude %s, including seam copies', latitude => {
    for (const longitude of [-179.999999, 0, 179.999999]) {
      const { context: ctx } = activeDriveFixture(latitude, longitude);
      const start = { ...ctx.vehicleGeographic };
      ctx.step(1 / 30);
      expect(Number.isFinite(ctx.vehicle.position.x)).toBe(true);
      expect(Number.isFinite(ctx.vehicle.position.z)).toBe(true);
      expect(Number.isFinite(ctx.vehicle.rotation.y)).toBe(true);
      expect(geographicDistanceMeters(start, ctx.vehicleGeographic)).toBeCloseTo(14 / 30, 2);
    }
  });

  it.each([
    { latitude: -85, direction: -1 }, { latitude: -85, direction: 1 },
    { latitude: 85, direction: -1 }, { latitude: 85, direction: 1 },
  ])('does not skip a valid wall at $latitude° when traveling in direction $direction', ({ latitude, direction }) => {
    const { context: ctx, point } = activeDriveFixture(latitude);
    ctx.vehicle.rotation.y = direction > 0 ? 0 : Math.PI;
    const wall = wallAt(point.x + direction * 3, Math.round(point.z / 2) * 2);
    expect(isStructuralPiece(wall)).toBe(true);
    expect(pieceBlocks(wall, wall.x, 0, point.z, 1)).toBe(true);
    const previousSpeedEndpoint = ctx.runtimeFrame.move(ctx.vehicle.position, ctx.vehicleGeographic, direction * 90, 6 / 30);
    expect(pieceBlocks(wall, previousSpeedEndpoint.x, 0, previousSpeedEndpoint.z, 1)).toBe(true);
    ctx.structures.push(wall);
    ctx.step(1 / 30);
    expect(ctx.vehicleSpeed, `projected step ${(ctx.vehicle.position.x - point.x) * direction} m skipped the wall`).toBe(0);
    expect((ctx.vehicle.position.x - point.x) * direction).toBeLessThan(3 - 1.1);
  });
});

describe('rover visual', () => {
  it('keeps the legacy factory API and uses bounded opaque, shared geometry', () => {
    const root = createVehicle();
    const visual = getRoverVisual(root);
    expect(visual?.root).toBe(root);
    expect(root.userData.vehicle).toBe(true);
    expect(root.userData.wheels).toHaveLength(4);
    expect(root.userData.wheels.every((part: unknown) => part instanceof THREE.Mesh)).toBe(true);

    let meshCount = 0;
    let triangles = 0;
    const materials = new Set<THREE.Material>();
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      meshCount++;
      const instances = object instanceof THREE.InstancedMesh ? object.count : 1;
      triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) * instances / 3;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    expect(meshCount).toBeLessThanOrEqual(16);
    expect(triangles).toBeLessThanOrEqual(6500);
    expect(materials.size).toBeLessThanOrEqual(7);
    expect([...materials].every(material => !material.transparent)).toBe(true);
    expect(wheel(root, 'frontLeft').geometry).toBe(wheel(root, 'rearRight').geometry);

    for (const steeringYawRad of [-0.55, 0, 0.55]) {
      visual!.update(frame({ steeringYawRad }));
      const bounds = new THREE.Box3().setFromObject(root);
      expect(bounds.min.x).toBeGreaterThanOrEqual(-ROVER_DIMENSIONS.halfLength);
      expect(bounds.max.x).toBeLessThanOrEqual(ROVER_DIMENSIONS.halfLength);
      expect(bounds.min.z).toBeGreaterThanOrEqual(-ROVER_DIMENSIONS.halfWidth);
      expect(bounds.max.z).toBeLessThanOrEqual(ROVER_DIMENSIONS.halfWidth);
      expect(bounds.min.y).toBeGreaterThan(-0.02);
      expect(bounds.max.y).toBeGreaterThan(1.7);
    }

    // The existing positive rotateY loop also rolls the new legacy meshes forward.
    const tire = wheel(root, 'rearLeft');
    root.updateMatrixWorld(true);
    const contactBefore = tire.localToWorld(new THREE.Vector3(0, 0, -ROVER_DIMENSIONS.wheelRadius));
    const distance = 0.01;
    root.position.x += distance;
    for (const legacy of root.userData.wheels as THREE.Mesh[]) legacy.rotateY(distance / ROVER_DIMENSIONS.wheelRadius);
    root.updateMatrixWorld(true);
    const contactAfter = tire.localToWorld(new THREE.Vector3(0, 0, -ROVER_DIMENSIONS.wheelRadius));
    expect(contactAfter.x).toBeCloseTo(contactBefore.x, 5);
    expect(root.userData.wheels.every((part: THREE.Mesh) => Number.isFinite(part.quaternion.w))).toBe(true);
    visual!.dispose();
  });

  it('keeps four shared spring/damper assemblies attached through steering and uneven terrain', () => {
    const visual = createRoverVisual();
    const suspension = named(visual.root, 'rover-suspension') as THREE.InstancedMesh;
    expect(suspension).toBeInstanceOf(THREE.InstancedMesh);
    expect(suspension.count).toBe(4);
    expect(suspension.geometry.groups).toHaveLength(2);
    const matrix = new THREE.Matrix4();
    const checkAttachments = () => {
      visual.root.updateMatrixWorld(true);
      for (const [index, key] of keys.entries()) {
        const side = key.endsWith('Left') ? -1 : 1;
        const x = (key.startsWith('front') ? 1 : -1) * ROVER_DIMENSIONS.wheelbase / 2;
        const offsetX = key.startsWith('front') ? -0.4 : 0.4;
        suspension.getMatrixAt(index, matrix);
        expect(matrix.elements.every(Number.isFinite)).toBe(true);
        const actualLower = suspension.localToWorld(new THREE.Vector3(0, 0, 0).applyMatrix4(matrix));
        const actualUpper = suspension.localToWorld(new THREE.Vector3(0, 1, 0).applyMatrix4(matrix));
        const expectedLower = visual.root.localToWorld(new THREE.Vector3(
          x + offsetX, pivot(visual.root, key).position.y, side * (ROVER_DIMENSIONS.track / 2 - 0.18)));
        const expectedUpper = body(visual.root).localToWorld(new THREE.Vector3(x + offsetX, 0.8, side * 0.58));
        expect(actualLower.distanceTo(expectedLower)).toBeLessThan(1e-6);
        expect(actualUpper.distanceTo(expectedUpper)).toBeLessThan(1e-6);
      }
    };
    visual.reset({ x: 100, y: 4, z: -30, yaw: 0.9 }, flat(4));
    checkAttachments();
    suspension.getMatrixAt(0, matrix);
    const originalLength = new THREE.Vector3().setFromMatrixScale(matrix).y;
    visual.update(frame({
      pose: { x: 100, y: 4, z: -30, yaw: 0.9 },
      wheelGroundY: { frontLeft: 4.3, frontRight: 3.9, rearLeft: 4.05, rearRight: 4 },
      steeringYawRad: -0.45, steeringTurnRad: -0.02,
      signedProjectedTravel: 0.4, speedMps: 14,
    }));
    checkAttachments();
    suspension.getMatrixAt(0, matrix);
    expect(new THREE.Vector3().setFromMatrixScale(matrix).y).not.toBeCloseTo(originalLength, 3);
    expect(suspension.boundingSphere?.radius).toBeGreaterThan(0);
    visual.dispose();
  });

  it('keeps the suspension assemblies inside the tire inner faces', () => {
    const visual = createRoverVisual();
    const suspension = named(visual.root, 'rover-suspension') as THREE.InstancedMesh;
    const positions = suspension.geometry.getAttribute('position');
    const matrix = new THREE.Matrix4();
    for (const [index, key] of keys.entries()) {
      const side = key.endsWith('Left') ? -1 : 1;
      suspension.getMatrixAt(index, matrix);
      for (let vertex = 0; vertex < positions.count; vertex++) {
        const point = new THREE.Vector3().fromBufferAttribute(positions, vertex).applyMatrix4(matrix);
        expect(point.z * side).toBeLessThanOrEqual(ROVER_DIMENSIONS.track / 2 - ROVER_DIMENSIONS.wheelWidth / 2 + 0.02);
      }
    }
    visual.dispose();
  });

  it('samples the four projected wheel centres in place at any root yaw', () => {
    const points: RoverFour<{ x: number; z: number }> = {
      frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 },
      rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 },
    };
    const left = points.frontLeft;
    roverWheelSamplePoints({ x: 100, y: 7, z: -50, yaw: 0 }, points);
    expect(points.frontLeft).toBe(left);
    expect(points.frontLeft.x).toBeCloseTo(100 + ROVER_DIMENSIONS.wheelbase / 2);
    expect(points.frontLeft.z).toBeCloseTo(-50 - ROVER_DIMENSIONS.track / 2);
    expect(points.rearRight.x).toBeCloseTo(100 - ROVER_DIMENSIONS.wheelbase / 2);
    expect(points.rearRight.z).toBeCloseTo(-50 + ROVER_DIMENSIONS.track / 2);
    roverWheelSamplePoints({ x: 10_000_000, y: 7, z: -50, yaw: Math.PI / 2 }, points);
    expect(points.frontLeft.x).toBeCloseTo(10_000_000 - ROVER_DIMENSIONS.track / 2);
    expect(points.frontLeft.z).toBeCloseTo(-50 - ROVER_DIMENSIONS.wheelbase / 2);
    expect(points.rearRight.x).toBeCloseTo(10_000_000 + ROVER_DIMENSIONS.track / 2);
    expect(points.rearRight.z).toBeCloseTo(-50 + ROVER_DIMENSIONS.wheelbase / 2);
  });

  it('keeps projected wheel offsets finite at the seam, high latitudes and both poles', () => {
    const points: RoverFour<{ x: number; z: number }> = {
      frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 },
      rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 },
    };
    const yaw = 0.83;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (const latitude of [-90, -85, -60, 0, 60, 85, 90]) {
      for (const longitude of [-179.999999, 0, 179.999999]) {
        const centre = geographicToPlanetPosition(latitude, longitude);
        roverWheelSamplePoints({ ...centre, y: 0, yaw }, points);
        for (const key of keys) {
          const dx = points[key].x - centre.x, dz = points[key].z - centre.z;
          const localX = cos * dx - sin * dz;
          const localZ = sin * dx + cos * dz;
          expect(localX).toBeCloseTo((key.startsWith('front') ? 1 : -1) * ROVER_DIMENSIONS.wheelbase / 2, 7);
          expect(localZ).toBeCloseTo((key.endsWith('Left') ? -1 : 1) * ROVER_DIMENSIONS.track / 2, 7);
        }
      }
    }
    // This verifies the active projected frame only, not polar physical contact.
  });

  it('accepts real terrain samples, including edited ground and projected polar copies', () => {
    const world = new World(1847, 1);
    const visual = createRoverVisual();
    const points: RoverFour<{ x: number; z: number }> = {
      frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 },
      rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 },
    };
    const ground = flat();
    const before = world.heightAt(1.175, -0.75);
    try {
      world.editTerrain(0, 0, 2, 'raise');
      expect(world.heightAt(1.175, -0.75)).toBeGreaterThan(before);
      for (const latitude of [-90, -85, -60, 0, 60, 85, 90]) {
        for (const longitude of [0, -179.999999, 179.999999]) {
          const centre = geographicToPlanetPosition(latitude, longitude);
          const placed = { ...centre, y: world.heightAt(centre.x, centre.z), yaw: 0.83 };
          roverWheelSamplePoints(placed, points);
          for (const key of keys) ground[key] = world.heightAt(points[key].x, points[key].z);
          visual.reset(placed, ground);
          visual.root.updateMatrixWorld(true);
          for (const key of keys) {
            const centreY = wheel(visual.root, key).getWorldPosition(new THREE.Vector3()).y;
            expect(Number.isFinite(ground[key])).toBe(true);
            expect(centreY - ROVER_DIMENSIONS.wheelRadius).toBeCloseTo(ground[key], 7);
          }
        }
      }
    } finally {
      visual.dispose();
      world.dispose();
    }
    // The test samples heights; it does not render or validate geographic contact.
  });

  it('smooths body pitch and roll while the four tire centres follow the supplied heights', () => {
    const visual = createRoverVisual();
    const placed = { x: 20, y: 4, z: -7, yaw: 0.7 };
    visual.reset(placed, flat(4));
    const halfLength = ROVER_DIMENSIONS.wheelbase / 2;
    const halfTrack = ROVER_DIMENSIONS.track / 2;
    const height = (x: number, z: number) => 4 + 0.2 * x + 0.1 * z;
    const ground: RoverFour<number> = {
      frontLeft: height(halfLength, -halfTrack),
      frontRight: height(halfLength, halfTrack),
      rearLeft: height(-halfLength, -halfTrack),
      rearRight: height(-halfLength, halfTrack),
    };
    visual.update(frame({ pose: placed, wheelGroundY: ground }));
    const chassis = body(visual.root);
    expect(chassis.rotation.z).toBeGreaterThan(0);
    expect(chassis.rotation.z).toBeLessThan(Math.atan(0.2));
    expect(chassis.rotation.x).toBeLessThan(0);
    expect(chassis.rotation.x).toBeGreaterThan(-Math.atan(0.1));
    expect(visual.root.rotation.x).toBe(0);
    expect(visual.root.rotation.y).toBeCloseTo(placed.yaw);
    expect(visual.root.rotation.z).toBe(0);

    visual.root.updateMatrixWorld(true);
    for (const key of keys) {
      const centre = wheel(visual.root, key).getWorldPosition(new THREE.Vector3());
      expect(centre.y - ROVER_DIMENSIONS.wheelRadius).toBeCloseTo(ground[key]);
    }
    for (let i = 0; i < 120; i++) visual.update(frame({ pose: placed, wheelGroundY: ground }));
    expect(chassis.rotation.z).toBeCloseTo(Math.atan(0.2));
    expect(chassis.rotation.x).toBeCloseTo(-Math.atan(0.1));
    visual.dispose();
  });

  it('steers the front tires and rolls them from accepted travel, including reverse and turns', () => {
    const visual = createRoverVisual();
    visual.update(frame({ steeringYawRad: -0.3, signedProjectedTravel: ROVER_DIMENSIONS.wheelRadius }));
    expect(pivot(visual.root, 'frontLeft').rotation.y).toBeCloseTo(-0.3);
    expect(pivot(visual.root, 'frontRight').rotation.y).toBeCloseTo(-0.3);
    expect(pivot(visual.root, 'rearLeft').rotation.y).toBe(0);
    expect(pivot(visual.root, 'rearRight').rotation.y).toBe(0);
    for (const key of keys) expect(wheel(visual.root, key).rotation.y).toBeCloseTo(1);
    visual.update(frame({ signedProjectedTravel: -ROVER_DIMENSIONS.wheelRadius }));
    for (const key of keys) expect(wheel(visual.root, key).rotation.y).toBeCloseTo(0);

    visual.reset(pose, flat());
    visual.update(frame({ signedProjectedTravel: ROVER_DIMENSIONS.wheelRadius, steeringTurnRad: -0.1 }));
    const left = wheel(visual.root, 'frontLeft').rotation.y;
    const right = wheel(visual.root, 'frontRight').rotation.y;
    expect(left).toBeGreaterThan(right); // right turn: left/outside tire travels farther
    expect((left + right) / 2).toBeCloseTo(1);
    expect(wheel(visual.root, 'rearLeft').rotation.y).toBeCloseTo(left);
    expect(wheel(visual.root, 'rearRight').rotation.y).toBeCloseTo(right);
    visual.dispose();
  });

  it('rolls a tire contact point backward relative to forward translation', () => {
    const visual = createRoverVisual();
    const tire = wheel(visual.root, 'rearLeft');
    const distance = 0.01;
    visual.update(frame({ pose: { ...pose, x: distance }, signedProjectedTravel: distance }));
    visual.root.updateMatrixWorld(true);
    const initialContact = tire.localToWorld(new THREE.Vector3(0, 0, -ROVER_DIMENSIONS.wheelRadius));
    expect(initialContact.x).toBeCloseTo(-ROVER_DIMENSIONS.wheelbase / 2, 5);
    expect(initialContact.y).toBeCloseTo(0, 3);
    visual.dispose();
  });

  it('does not mistake blocking, reprojection or a loaded position for wheel travel', () => {
    const visual = createRoverVisual();
    visual.update(frame({ signedProjectedTravel: 0.2 }));
    const before = wheel(visual.root, 'frontLeft').rotation.y;
    visual.update(frame({
      pose: { x: 20_000_000, y: 10, z: -8_000_000, yaw: Math.PI },
      wheelGroundY: flat(10), steeringTurnRad: 0.2, signedProjectedTravel: 0,
    }));
    expect(wheel(visual.root, 'frontLeft').rotation.y).toBe(before);
    const loaded = { x: -12, y: 3, z: 15, yaw: 1.2 };
    visual.reset(loaded, flat(3));
    expect(visual.root.position.toArray()).toEqual([loaded.x, loaded.y, loaded.z]);
    expect(visual.root.rotation.y).toBeCloseTo(loaded.yaw);
    for (const key of keys) {
      expect(wheel(visual.root, key).rotation.y).toBe(0);
      expect(pivot(visual.root, key).rotation.y).toBe(0);
    }
    expect(body(visual.root).rotation.x).toBe(0);
    expect(body(visual.root).rotation.z).toBe(0);
    visual.dispose();
  });

  it('adds bounded acceleration/turn lean and settles when motion ends', () => {
    const visual = createRoverVisual();
    visual.update(frame({ speedMps: 6, steeringTurnRad: -0.03 }));
    const chassis = body(visual.root);
    expect(chassis.rotation.z).toBeGreaterThan(0);
    expect(chassis.rotation.x).toBeLessThan(0);
    expect(Math.abs(chassis.rotation.z)).toBeLessThan(0.5);
    expect(Math.abs(chassis.rotation.x)).toBeLessThan(0.42);
    for (let i = 0; i < 150; i++) visual.update(frame());
    expect(chassis.rotation.z).toBeCloseTo(0, 5);
    expect(chassis.rotation.x).toBeCloseTo(0, 5);
    visual.dispose();
  });

  it('disposes each owned shared resource once without affecting another rover', () => {
    const first = createRoverVisual();
    const second = createRoverVisual();
    const scene = new THREE.Scene();
    scene.add(first.root, second.root);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    first.root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    const geometrySpies = [...geometries].map(geometry => vi.spyOn(geometry, 'dispose'));
    const materialSpies = [...materials].map(material => vi.spyOn(material, 'dispose'));
    const suspensionDispose = vi.spyOn(named(first.root, 'rover-suspension') as THREE.InstancedMesh, 'dispose');
    expect(wheel(first.root, 'frontLeft').geometry).not.toBe(wheel(second.root, 'frontLeft').geometry);
    first.dispose();
    first.dispose();
    expect(first.root.parent).toBeNull();
    expect(second.root.parent).toBe(scene);
    expect(getRoverVisual(first.root)).toBeUndefined();
    expect(getRoverVisual(second.root)).toBe(second);
    for (const spy of [...geometrySpies, ...materialSpies]) expect(spy).toHaveBeenCalledTimes(1);
    expect(suspensionDispose).toHaveBeenCalledTimes(1);
    second.update(frame({ signedProjectedTravel: 0.2 }));
    expect(wheel(second.root, 'frontLeft').rotation.y).not.toBe(0);
    second.dispose();
    vi.restoreAllMocks();
  });
});
