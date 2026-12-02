import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCameraInputState } from '../../game/camera-input';
import { createConstructionInputState } from '../../game/construction-input';
import { createPointerInputState } from '../../game/pointer-input';
import { createGameSessionState } from '../../game/session';
import type { RemovalTarget } from '../construction/removal-picker';
import { installCanvasInput, type CanvasInputDependencies } from './canvas';

type Target = RemovalTarget<{ kind: string }>;

function wall(id: string): Target {
  return { category: 'piece', piece: { id, kind: 'wall', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false } };
}

function fixture() {
  const canvas = new EventTarget() as HTMLCanvasElement;
  canvas.setPointerCapture = vi.fn();
  const paintStatus = { textContent: '' };
  const cameraDistance = { value: '' };
  const state = { blocked: false, overHud: false, locked: false, ghost: null as Group | null, target: wall('a') as Target | null };
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('document', {
    get pointerLockElement() { return state.locked ? canvas : null; },
    querySelector(selector: string) { return selector === '#paintStatus' ? paintStatus : cameraDistance; },
  });
  const gameSession = createGameSessionState();
  gameSession.gameStarted = true;
  const constructionInput = createConstructionInputState();
  const pointerInput = createPointerInputState();
  const cameraInput = createCameraInputState({ requestPointerLock: vi.fn(async () => {}) });
  const deps: CanvasInputDependencies<{ kind: string }> = {
    canvas, gameSession, constructionInput, pointerInput, cameraInput,
    buildPreview: { get ghost() { return state.ghost; } },
    catalog: [{ kind: 'wall', name: 'Wall' }],
    gameplayBlocked: () => state.blocked,
    pointerOverHud: () => state.overHud,
    beginRemovalPointer: vi.fn(),
    moveRemovalPointer: vi.fn(() => true),
    endRemovalPointer: vi.fn(),
    applyTerrainAtClient: vi.fn(),
    placeRoadAtClient: vi.fn(),
    pickRemovalTarget: vi.fn(() => state.target),
    paintTarget: vi.fn(),
    setRemovalTarget: vi.fn(),
    releasePointerLock: vi.fn(),
    requestMouseLook: vi.fn(),
    manualCamera: vi.fn(),
    aimBuilding: vi.fn(),
    placeBuilding: vi.fn(),
    cancelBuild: vi.fn(),
  };
  installCanvasInput(deps);
  function dispatch(type: string, values: Partial<PointerEvent> & { deltaY?: number } = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerType: 'mouse', pointerId: 1, button: 0, buttons: 1, clientX: 600, clientY: 200,
    }, values);
    canvas.dispatchEvent(event);
    return event;
  }
  return { canvas, gameSession, constructionInput, pointerInput, cameraInput, deps, state, paintStatus, cameraDistance, dispatch };
}

afterEach(() => vi.unstubAllGlobals());

describe('canvas input', () => {
  it('guards terrain and road strokes and releases tracked touch pointers', () => {
    const f = fixture();
    f.constructionInput.toolMode = 'terrain';
    f.gameSession.gameStarted = false;
    f.dispatch('pointerdown', { pointerType: 'touch' });
    f.gameSession.gameStarted = true;
    f.state.overHud = true;
    f.dispatch('pointerdown', { pointerType: 'touch' });
    expect(f.deps.applyTerrainAtClient).not.toHaveBeenCalled();

    f.state.overHud = false;
    f.dispatch('pointerdown', { pointerType: 'touch' });
    f.dispatch('pointermove', { pointerType: 'touch', clientX: 620 });
    expect(f.deps.applyTerrainAtClient).toHaveBeenNthCalledWith(1, 600, 200);
    expect(f.deps.applyTerrainAtClient).toHaveBeenNthCalledWith(2, 620, 200);
    expect(f.canvas.setPointerCapture).toHaveBeenCalledWith(1);
    expect(f.pointerInput.toolPointers.has(1)).toBe(true);
    f.dispatch('pointerup', { pointerType: 'touch' });
    expect(f.pointerInput.toolPointers.has(1)).toBe(false);
    f.constructionInput.toolMode = 'road';
    f.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2 });
    expect(f.deps.placeRoadAtClient).toHaveBeenCalledWith(600, 200);
  });

  it('paints only the target pressed and treats a touch drag as camera movement', () => {
    const f = fixture();
    f.constructionInput.toolMode = 'paint';
    const original = f.state.target;
    f.dispatch('pointerdown');
    f.dispatch('pointerup');
    expect(f.deps.paintTarget).toHaveBeenCalledExactlyOnceWith(original);
    f.dispatch('pointerdown');
    f.state.target = wall('b');
    f.dispatch('pointerup');
    expect(f.deps.paintTarget).toHaveBeenCalledTimes(1);
    expect(f.paintStatus.textContent).toBe('Aim at your construction');

    f.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2 });
    f.dispatch('pointermove', { pointerType: 'touch', pointerId: 2, clientX: 620 });
    f.dispatch('pointerup', { pointerType: 'touch', pointerId: 2, clientX: 620 });
    expect(f.deps.paintTarget).toHaveBeenCalledTimes(1);
    expect(f.deps.manualCamera).toHaveBeenCalled();
  });

  it('preserves the touch placement offset and converts a second touch into pinch zoom', () => {
    const f = fixture();
    f.constructionInput.buildMode = true;
    f.state.ghost = new Group();
    f.dispatch('pointerdown', { pointerType: 'touch' });
    f.dispatch('pointermove', { pointerType: 'touch', clientX: 625, clientY: 220 });
    expect(f.deps.aimBuilding).toHaveBeenNthCalledWith(1, 600, 145);
    expect(f.deps.aimBuilding).toHaveBeenNthCalledWith(2, 625, 165);
    const distance = f.cameraInput.cameraSettings.distance;
    f.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 700, clientY: 220 });
    expect(f.pointerInput.placementTouch).toBeNull();
    expect(f.pointerInput.cameraPointers.size).toBe(2);
    f.dispatch('pointermove', { pointerType: 'touch', pointerId: 2, clientX: 760, clientY: 220 });
    expect(f.cameraInput.cameraSettings.distance).toBeLessThan(distance);
    expect(Number(f.cameraDistance.value)).toBe(f.cameraInput.cameraSettings.distance);
  });

  it('places a desktop click but not a drag, and cancels on a short right click', () => {
    const f = fixture();
    f.constructionInput.buildMode = true;
    f.state.ghost = new Group();
    f.dispatch('pointerdown');
    f.dispatch('pointerup', { clientX: 602 });
    expect(f.deps.aimBuilding).toHaveBeenCalledWith(602, 200);
    expect(f.deps.placeBuilding).toHaveBeenCalledTimes(1);
    f.dispatch('pointerdown');
    f.dispatch('pointerup', { clientX: 610 });
    expect(f.deps.placeBuilding).toHaveBeenCalledTimes(1);
    f.dispatch('pointerdown', { button: 2 });
    f.dispatch('pointerup', { button: 2 });
    expect(f.deps.cancelBuild).toHaveBeenCalledOnce();
  });

  it('routes removal gestures and keeps pointer lock and wheel guards', () => {
    const f = fixture();
    f.dispatch('pointerdown');
    expect(f.deps.requestMouseLook).toHaveBeenCalledOnce();
    f.state.locked = true;
    f.dispatch('pointerdown', { button: 2 });
    expect(f.deps.releasePointerLock).toHaveBeenCalledOnce();
    const distance = f.cameraInput.cameraSettings.distance;
    const wheel = f.dispatch('wheel', { deltaY: 50 });
    expect(wheel.defaultPrevented).toBe(true);
    expect(f.cameraInput.cameraSettings.distance).toBeGreaterThan(distance);
    f.state.blocked = true;
    expect(f.dispatch('wheel', { deltaY: 50 }).defaultPrevented).toBe(false);

    f.state.blocked = false;
    f.constructionInput.toolMode = 'remove';
    f.dispatch('pointerdown');
    f.dispatch('pointermove');
    f.dispatch('pointerup');
    f.pointerInput.removalMouseAim = { x: 1, y: 2 };
    f.dispatch('pointerleave');
    expect(f.deps.beginRemovalPointer).toHaveBeenCalledOnce();
    expect(f.deps.moveRemovalPointer).toHaveBeenCalledOnce();
    expect(f.deps.endRemovalPointer).toHaveBeenCalledOnce();
    expect(f.pointerInput.removalMouseAim).toBeNull();
    expect(f.deps.setRemovalTarget).toHaveBeenCalledWith(null);
  });
});
