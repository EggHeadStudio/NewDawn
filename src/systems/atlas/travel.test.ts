import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LandingProbe } from './landing';
import { MAX_AIR_SECONDS } from '../../diving';
import type { AtlasState } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import { createAtlasTravel, type AtlasTravelDependencies } from './travel';

function fixture() {
  const player = new Group();
  player.position.set(100, 3, 200);
  const vehicle = new Group();
  vehicle.position.set(110, 2, 210);
  const previous = player.position.clone();
  const previousGeographic = planetPositionToGeographic(100, 200, 3);
  const oldReturn = planetPositionToGeographic(-500, 300, 6);
  const state: AtlasState = {
    explored: [], markers: [], zoom: 1, centerLatitude: 0, centerLongitude: 0, level: 'world',
    returnPosition: oldReturn,
  };
  const controls = [{ disabled: false }, { disabled: true }];
  const panel = { classList: { add: vi.fn() }, setAttribute: vi.fn(), removeAttribute: vi.fn() };
  const confirmation = { classList: { add: vi.fn() } };
  const updateChunks = vi.fn();
  const saveGame = vi.fn(async (_notify: boolean) => true);
  const toast = vi.fn();
  const setJumpLabel = vi.fn();
  const clearMovement = vi.fn();
  const live = { driving: false };
  const updateRuntimeFrame = vi.fn();
  const rebaseWorld = vi.fn();
  const projectWorldEntities = vi.fn();
  const updateAtlasDestination = vi.fn();
  let result: LandingProbe = { status: 'clear', surface: { altitude: -0.26, water: true } };
  const landingProbe = vi.fn(() => () => result);
  const deps: AtlasTravelDependencies = {
    state, player, vehicle, world: { updateChunks }, destination: { latitude: 20, longitude: 70 },
    vehicleGeographic: planetPositionToGeographic(110, 210, 2), vehicleSpeed: 3, roverSteeringYaw: 0.4,
    get driving() { return live.driving; }, climbing: false, buildMode: false, toolMode: 'normal',
    divingState: { diving: true, air: 8 }, panel, confirmation,
    pending: false, choice: 'selection', playerGeographic: previousGeographic,
    swimming: true, grounded: false, playerVerticalVelocity: -2, surfacing: true,
    diveStartTime: 9, prone: true, pronePending: true, proneBlend: 0.6,
    pendingGroundJump: 25, cameraReady: true,
    controls: () => controls, landingProbe, toast, saveGame, clearMovement, setJumpLabel,
    updateRuntimeFrame, rebaseWorld, projectWorldEntities, updateAtlasDestination,
    roverLanding: vi.fn(() => ({ status: 'clear' as const, position: planetPositionToGeographic(20000, 30000, 2),
      x: 20000, z: 30000 })), resetRoverVisual: vi.fn(),
  };
  return {
    deps, live, player, vehicle, previous, previousGeographic, oldReturn, controls, panel, confirmation,
    updateChunks, saveGame, toast, setJumpLabel, clearMovement, updateRuntimeFrame, rebaseWorld,
    projectWorldEntities, updateAtlasDestination, landingProbe,
    setResult(value: LandingProbe) { result = value; },
    travel: createAtlasTravel(deps),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('Atlas travel transaction', () => {
  it('saves the destination and previous position before closing the panel', async () => {
    const f = fixture();
    const snapshots: { latitude: number; returnPosition: AtlasState['returnPosition'] }[] = [];
    f.saveGame.mockImplementation(async () => {
      snapshots.push({ latitude: f.deps.playerGeographic.latitude, returnPosition: f.deps.state.returnPosition });
      return true;
    });

    await f.travel();

    expect(snapshots).toEqual([{ latitude: 20, returnPosition: f.previousGeographic }]);
    expect(f.deps.playerGeographic).toMatchObject({ latitude: 20, longitude: 70, altitude: -0.26 });
    expect(f.player.position.y).toBe(-0.26);
    expect(f.deps.state.returnPosition).toEqual(f.previousGeographic);
    expect(f.deps.divingState).toEqual({ diving: false, air: MAX_AIR_SECONDS });
    expect(f.deps).toMatchObject({
      swimming: true, grounded: false, playerVerticalVelocity: 0, surfacing: false,
      diveStartTime: 0, prone: false, pronePending: false, proneBlend: 0,
      pendingGroundJump: null, cameraReady: false, pending: false, choice: null,
    });
    expect(f.saveGame).toHaveBeenCalledWith(false);
    expect(f.clearMovement).toHaveBeenCalledOnce();
    expect(f.updateRuntimeFrame).toHaveBeenCalledOnce();
    expect(f.rebaseWorld).toHaveBeenCalledOnce();
    expect(f.projectWorldEntities).toHaveBeenCalledOnce();
    expect(f.confirmation.classList.add).toHaveBeenCalledWith('hidden');
    expect(f.panel.classList.add).toHaveBeenCalledWith('hidden');
    expect(f.controls.map(control => control.disabled)).toEqual([false, true]);
    expect(f.panel.removeAttribute).toHaveBeenCalledWith('aria-busy');
    expect(f.updateAtlasDestination).toHaveBeenCalledOnce();
    expect(f.toast).toHaveBeenLastCalledWith('Map travel complete');
  });

  it('restores position, motion and return data after a failed save while preventing concurrent travel', async () => {
    const f = fixture();
    let finishSave!: (saved: boolean) => void;
    f.saveGame.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
    const travel = f.travel();

    expect(f.deps.pending).toBe(true);
    expect(f.controls.every(control => control.disabled)).toBe(true);
    expect(f.panel.setAttribute).toHaveBeenCalledWith('aria-busy', 'true');
    await f.travel();
    expect(f.saveGame).toHaveBeenCalledOnce();
    finishSave(false);
    await travel;

    expect(f.player.position).toEqual(f.previous);
    expect(f.vehicle.position.toArray()).toEqual([110, 2, 210]);
    expect(f.deps.vehicleGeographic).toEqual(planetPositionToGeographic(110, 210, 2));
    expect(f.deps.vehicleSpeed).toBe(3);
    expect(f.deps.roverSteeringYaw).toBe(0.4);
    expect(f.deps.playerGeographic).toEqual(f.previousGeographic);
    expect(f.deps.state.returnPosition).toEqual(f.oldReturn);
    expect(f.deps.divingState).toEqual({ diving: true, air: 8 });
    expect(f.deps).toMatchObject({
      swimming: true, grounded: false, playerVerticalVelocity: -2, surfacing: true,
      diveStartTime: 9, prone: true, pronePending: true, proneBlend: 0.6,
      pendingGroundJump: 25, cameraReady: true, pending: false, choice: 'selection',
    });
    expect(f.updateChunks).toHaveBeenLastCalledWith(100, 200, true);
    expect(f.setJumpLabel).toHaveBeenCalledTimes(2);
    expect(f.updateRuntimeFrame).not.toHaveBeenCalled();
    expect(f.panel.classList.add).not.toHaveBeenCalled();
    expect(f.controls.map(control => control.disabled)).toEqual([false, true]);
  });

  it('refuses unavailable or blocked landings without saving or changing the player', async () => {
    const f = fixture();
    for (const result of [{ status: 'unavailable' }, { status: 'blocked' }] as const) {
      f.setResult(result);
      await f.travel();
      expect(f.player.position).toEqual(f.previous);
      expect(f.deps.state.returnPosition).toEqual(f.oldReturn);
      expect(f.saveGame).not.toHaveBeenCalled();
      expect(f.deps.pending).toBe(false);
    }
    expect(f.toast.mock.calls.map(([message]) => message)).toEqual([
      'Map travel unavailable: collision data could not be verified',
      'No safe landing found near the selected point',
    ]);
  });

  it('uses the saved return target and swaps in the previous location', async () => {
    const f = fixture();
    f.deps.choice = 'return';
    f.setResult({ status: 'clear', surface: { altitude: 6, water: false } });
    await f.travel();
    expect(f.landingProbe).toHaveBeenCalledWith(f.oldReturn, true);
    expect(f.deps.playerGeographic).toEqual(f.oldReturn);
    expect(f.deps.state.returnPosition).toEqual(f.previousGeographic);
    expect(f.deps.grounded).toBe(true);
    expect(f.deps.swimming).toBe(false);
  });

  it('saves a safe on-foot position and keeps the driver in the relocated rover', async () => {
    const f = fixture();
    f.live.driving = true;
    let savedPlayer = f.player.position.clone();
    f.saveGame.mockImplementation(async () => { savedPlayer = f.player.position.clone(); return true; });
    await f.travel();
    expect(f.deps.vehicleSpeed).toBe(0);
    expect(f.deps.roverSteeringYaw).toBe(0);
    expect(f.vehicle.position.toArray()).toEqual([20000, 2, 30000]);
    expect(f.player.position.toArray()).toEqual([20000, 3, 30000]);
    expect(f.deps.swimming).toBe(false);
    expect(f.deps.grounded).toBe(true);
    expect(savedPlayer).not.toEqual(f.player.position);
    expect(f.deps.resetRoverVisual).toHaveBeenCalledOnce();
  });

  it('leaves the rover behind on foot but refuses driving when there is no verified rover site', async () => {
    const f = fixture();
    f.deps.roverLanding = () => ({ status: 'unavailable' });
    f.live.driving = true;
    await f.travel();
    expect(f.saveGame).not.toHaveBeenCalled();
    expect(f.player.position).toEqual(f.previous);
    expect(f.toast).toHaveBeenLastCalledWith('Rover travel unavailable: collision data could not be verified');
    f.live.driving = false;
    await f.travel();
    expect(f.vehicle.position.toArray()).toEqual([110, 2, 210]);
    expect(f.toast).toHaveBeenLastCalledWith('Map travel complete; rover remains in place because collision data could not be verified');
  });

  it('rolls back both actors and rover controls if a driving travel save fails', async () => {
    const f = fixture();
    f.live.driving = true;
    f.saveGame.mockResolvedValue(false);
    await f.travel();
    expect(f.player.position).toEqual(f.previous);
    expect(f.vehicle.position.toArray()).toEqual([110, 2, 210]);
    expect(f.deps.vehicleGeographic).toEqual(planetPositionToGeographic(110, 210, 2));
    expect(f.deps.vehicleSpeed).toBe(3);
    expect(f.deps.roverSteeringYaw).toBe(0.4);
    expect(f.live.driving).toBe(true);
    expect(f.deps.resetRoverVisual).not.toHaveBeenCalled();
  });

  it('keeps a successfully saved destination if later projection fails', async () => {
    const f = fixture();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    f.rebaseWorld.mockImplementationOnce(() => { throw new Error('projection failed'); });
    await f.travel();
    expect(f.deps.playerGeographic.latitude).toBe(20);
    expect(f.deps.state.returnPosition).toEqual(f.previousGeographic);
    expect(f.updateChunks).toHaveBeenCalledOnce();
    expect(f.toast).toHaveBeenLastCalledWith('Map travel was saved; reload to restore the destination');
    expect(f.deps.pending).toBe(false);
  });
});
