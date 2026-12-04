import { Group, Vector2 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DivingState } from '../../diving';
import { createPlayerMotionState } from '../../game/player-motion';
import { geographicToPlanetPosition, planetPositionToGeographic } from '../../planet';
import { cameraRelativeMovement } from '../../camera';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { CollisionMoveRequest, CollisionMoveResult } from '../../wildlife-collision';
import { createMovementRuntime, type MovementRuntimeDependencies } from './movement-runtime';

function fixture() {
  const player = new Group();
  player.position.set(0, 10, 0);
  const vehicle = new Group();
  vehicle.position.set(10, 10, 0);
  const motion = createPlayerMotionState();
  const divingState: DivingState = { diving: false, air: 30 };
  const state = {
    player,
    vehicle,
    world: { heightAt: vi.fn((_x: number, _z: number) => 10) },
    playerGeographic: planetPositionToGeographic(0, 0, 10),
    vehicleGeographic: planetPositionToGeographic(10, 0, 10),
    cameraAngle: 0,
    movementBasis: 0,
    vehicleSpeed: 0,
    roverSteeringYaw: 0,
    driving: false,
    buildMode: false,
    blocked: false,
    accelerateTouch: false,
    brakeTouch: false,
  };
  const indicator = { textContent: '' };
  vi.stubGlobal('document', {
    pointerLockElement: null,
    querySelector: vi.fn((selector: string) => {
      if (selector !== '#vehicleIndicator') throw new Error(`Unexpected selector ${selector}`);
      return indicator;
    }),
  });
  const moveBody = vi.fn<(request: CollisionMoveRequest) => CollisionMoveResult>(request => ({
    status: 'clear', pose: request.to, travelledM: 0.1,
  }));
  const wildlifeCollision = {
    moveBody,
    playerBody: vi.fn(() => ({
      id: 'player', pose: { position: state.player.position, bottomY: state.player.position.y },
      radius: 0.3, height: 1.8,
    })),
  };
  const deps = {
    get player() { return state.player; },
    get vehicle() { return state.vehicle; },
    playerMotion: motion,
    get world() { return state.world; },
    runtimeFrame: new PlanetaryRuntimeFrame(player.position),
    buildingRecords: [] as MovementRuntimeDependencies['buildingRecords'], structures: [], serviceStation: null,
    divingState,
    wildlifeCollision,
    keys: new Set<string>(), move: new Vector2(), previousInput: new Vector2(),
    joystick: { active: false },
    canvas: {} as HTMLCanvasElement,
    cameraSettings: { autoFollow: false },
    cameraPitch: 0, manualCameraUntil: 0,
    get driving() { return state.driving; },
    get buildMode() { return state.buildMode; },
    get accelerateTouch() { return state.accelerateTouch; },
    get brakeTouch() { return state.brakeTouch; },
    WATER_LEVEL: -0.08, SURFACE_SWIM_Y: -0.26,
    get playerGeographic() { return state.playerGeographic; },
    set playerGeographic(value) { state.playerGeographic = value; },
    get vehicleGeographic() { return state.vehicleGeographic; },
    set vehicleGeographic(value) { state.vehicleGeographic = value; },
    get cameraAngle() { return state.cameraAngle; },
    set cameraAngle(value) { state.cameraAngle = value; },
    get movementBasis() { return state.movementBasis; },
    set movementBasis(value) { state.movementBasis = value; },
    get vehicleSpeed() { return state.vehicleSpeed; },
    set vehicleSpeed(value) { state.vehicleSpeed = value; },
    get roverSteeringYaw() { return state.roverSteeringYaw; },
    set roverSteeringYaw(value) { state.roverSteeringYaw = value; },
    gameplayBlocked: () => state.blocked,
    advanceLadder: vi.fn((_inputZ: number, _dt: number) => 0.4),
    proneSurface: vi.fn<MovementRuntimeDependencies['proneSurface']>(() => 0),
    enterProne: vi.fn(),
    roverSurfaceAt: vi.fn((_x: number, _z: number, _referenceY: number) => 10),
    transportCameraAngle: vi.fn((angle: number) => angle),
    transportCharacterYaw: vi.fn((yaw: number) => yaw),
    reportCollisionUnavailable: vi.fn(),
    setJumpLabel: vi.fn(),
    saveGame: vi.fn(async (_notify: boolean) => true),
  } satisfies MovementRuntimeDependencies;
  return { state, motion, deps, wildlifeCollision, indicator, update: createMovementRuntime(deps) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('movement runtime', () => {
  it('keeps a distant rover aligned with its rendered bow while measuring physical wheel travel', () => {
    const f = fixture(), point = geographicToPlanetPosition(-44.67192, -167.02780);
    f.state.driving = true;
    f.state.vehicle.position.set(point.x, 10, point.z);
    f.state.vehicle.rotation.y = -0.78;
    f.state.vehicleGeographic = planetPositionToGeographic(point.x, point.z);
    f.deps.runtimeFrame.relocate(point);
    f.state.vehicleSpeed = 4;
    const before = f.state.vehicle.position.clone();
    const update = f.update(0.05);
    const delta = f.state.vehicle.position.clone().sub(before);
    const expected = { x: Math.cos(-0.78), z: -Math.sin(-0.78) };
    expect(Math.abs(delta.x * expected.z - delta.z * expected.x) / Math.hypot(delta.x, delta.z)).toBeLessThan(0.00002);
    expect(update.roverTravel).toBeCloseTo(f.state.vehicleSpeed * 0.05, 5);
  });

  it.each([[-44.67192, -167.02780], [85, 40], [60, 179.99999]])(
    'keeps forward input aligned with the rendered camera after travel to %s, %s', (latitude, longitude) => {
      const f = fixture(), point = geographicToPlanetPosition(latitude, longitude);
      f.state.player.position.set(point.x, 10, point.z);
      f.state.playerGeographic = planetPositionToGeographic(point.x, point.z, 10);
      f.deps.runtimeFrame.relocate(point);
      f.state.cameraAngle = f.state.movementBasis = 0.78;
      f.motion.grounded = true;
      f.deps.keys.add('KeyW');
      const before = f.state.player.position.clone();
      for (let frame = 0; frame < 90; frame++) f.update(1 / 60);
      const delta = f.state.player.position.clone().sub(before);
      const expected = cameraRelativeMovement(0, -1, 0.78);
      const crossTrack = Math.abs(delta.x * expected.y - delta.z * expected.x) / Math.hypot(delta.x, delta.z);
      expect(crossTrack).toBeLessThan(0.002);
      expect(delta.x * expected.x + delta.z * expected.y).toBeGreaterThan(5);
    });

  it('lets real player input enter Storage through its doorway and stops at its back wall', () => {
    const f = fixture();
    f.deps.buildingRecords = [{ kind: 'storage', x: 0, y: 10, z: 0, rotation: 0 }];
    f.state.player.position.set(0, 10, 2.4);
    f.state.playerGeographic = planetPositionToGeographic(0, 2.4, 10);
    f.deps.keys.add('KeyW');
    for (let i = 0; i < 18; i++) f.update(1 / 30);
    expect(f.state.player.position.z).toBeLessThan(0.5);
    expect(f.state.player.position.z).toBeGreaterThan(-0.2);
    for (let i = 0; i < 30; i++) f.update(1 / 30);
    expect(f.state.player.position.z).toBeGreaterThan(-0.71);
    expect(f.state.player.position.z).toBeLessThan(-0.4);
    expect(f.wildlifeCollision.moveBody).toHaveBeenCalled();
  });

  it('uses the Storage roof for jumping ceilings and landing, not a decorative pass-through slab', () => {
    const f = fixture();
    f.deps.buildingRecords = [{ kind: 'storage', x: 0, y: 10, z: 0, rotation: 0 }];
    f.motion.grounded = false;
    f.motion.playerVerticalVelocity = 7.2;
    let highest = f.state.player.position.y;
    for (let i = 0; i < 30; i++) { f.update(1 / 30); highest = Math.max(highest, f.state.player.position.y); }
    expect(highest).toBeLessThanOrEqual(10.700001);
    expect(highest).toBeGreaterThan(10.6);
    f.state.player.position.y = 14;
    f.motion.grounded = false;
    f.motion.playerVerticalVelocity = -12;
    for (let i = 0; i < 20; i++) f.update(1 / 30);
    expect(f.state.player.position.y).toBeCloseTo(12.51);
    expect(f.motion.grounded).toBe(true);
  });
  it('delegates ladder travel and clears previous walking input', () => {
    const f = fixture();
    f.motion.climbing = { ladderId: 'ladder', anchor: { x: 0, y: 10, z: 0 }, laneAlong: 0, bottom: 10 };
    f.deps.keys.add('KeyW');
    f.deps.previousInput.set(1, 0);
    const result = f.update(0.1);
    expect(f.deps.advanceLadder).toHaveBeenCalledExactlyOnceWith(-1, 0.1);
    expect(result.actualMovement).toBe(0.4);
    expect(f.deps.previousInput.length()).toBe(0);
    expect(f.state.player.position.y).toBe(10);
  });

  it('reports incomplete collision data and does not move the player', () => {
    const f = fixture();
    f.deps.keys.add('KeyW');
    f.wildlifeCollision.moveBody.mockImplementation(request => ({
      status: 'incomplete', reason: 'overflow', pose: request.body.pose, travelledM: 0,
    }));
    const before = f.state.player.position.clone();
    const result = f.update(0.1);
    expect(f.deps.reportCollisionUnavailable).toHaveBeenCalledExactlyOnceWith('overflow');
    expect(f.state.player.position.distanceTo(before)).toBeLessThan(1e-6);
    expect(result.actualMovement).toBe(0);
  });

  it('refuses prone travel on an unsuitable surface', () => {
    const f = fixture();
    f.motion.prone = true;
    f.motion.proneBlend = 1;
    f.deps.keys.add('KeyW');
    f.deps.proneSurface.mockReturnValue(undefined);
    const before = f.state.player.position.clone();
    const result = f.update(0.1);
    expect(f.motion.crawlBlock).toBe('surface');
    expect(f.wildlifeCollision.moveBody).not.toHaveBeenCalled();
    expect(f.state.player.position.distanceTo(before)).toBeLessThan(1e-6);
    expect(result.actualMovement).toBe(0);
  });

  it('surfaces in a replacement world and saves without moving the old player', () => {
    const f = fixture();
    const oldPlayer = f.state.player;
    const replacement = new Group();
    replacement.position.set(0, -0.3, 0);
    f.state.player = replacement;
    f.state.world = { heightAt: vi.fn((_x: number, _z: number) => -5) };
    f.state.playerGeographic = planetPositionToGeographic(0, 0, -0.3);
    f.motion.surfacing = true;
    f.deps.divingState.diving = true;
    f.update(0.1);
    expect(f.motion.swimming).toBe(true);
    expect(f.deps.divingState.diving).toBe(false);
    expect(f.motion.surfacing).toBe(false);
    expect(replacement.position.y).toBeCloseTo(-0.26);
    expect(oldPlayer.position.y).toBe(10);
    expect(f.deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('moves an unobstructed rover and keeps the driver with the vehicle', () => {
    const f = fixture();
    f.state.driving = true;
    f.state.accelerateTouch = true;
    const before = f.state.vehicle.position.clone();
    const result = f.update(0.1);
    expect(f.state.vehicleSpeed).toBeGreaterThan(0);
    expect(result.roverTravel).toBeGreaterThan(0);
    expect(f.state.vehicle.position.distanceTo(before)).toBeGreaterThan(0);
    expect(f.state.player.position.x).toBe(f.state.vehicle.position.x);
    expect(f.state.player.position.y).toBe(f.state.vehicle.position.y + 1);
    expect(f.indicator.textContent).toMatch(/^SPEED /);
  });

  it('applies sideslip to real rover travel, not just wheel or body visuals', () => {
    const f = fixture();
    f.state.driving = true;
    f.state.vehicleSpeed = 14;
    f.deps.keys.add('KeyW');
    f.deps.keys.add('KeyD');
    for (let frame = 0; frame < 60; frame++) f.update(1 / 30);
    const before = f.state.vehicle.position.clone();
    f.update(1 / 30);
    const travel = f.state.vehicle.position.clone().sub(before);
    const yaw = f.state.vehicle.rotation.y;
    expect(yaw).toBeLessThan(0);
    expect(travel.x * Math.sin(yaw) + travel.z * Math.cos(yaw)).toBeLessThan(-0.02);
    f.deps.keys.delete('KeyD');
    for (let frame = 0; frame < 120; frame++) f.update(1 / 30);
    before.copy(f.state.vehicle.position);
    f.update(1 / 30);
    travel.copy(f.state.vehicle.position).sub(before);
    const straightYaw = f.state.vehicle.rotation.y;
    expect(Math.abs(travel.x * Math.sin(straightYaw) + travel.z * Math.cos(straightYaw))).toBeLessThan(0.002);
  });
});
