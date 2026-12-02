import { Vector2 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlayerMotionState } from '../../game/player-motion';
import { installMouseLook, type MouseLookDependencies } from './mouse-look';

function fixture() {
  const state = {
    locked: false, blocked: false, gameStarted: true, buildMode: false,
    toolMode: 'normal' as MouseLookDependencies['toolMode'], legacyCamera: false,
    mouseSensitivity: 1, invertMouse: false, gatherHint: 'gather',
    pointerLockUnavailable: false, lastPointerUnlock: -Infinity,
    manualCameraUntil: 0, cameraAngle: 0, cameraPitch: 0,
  };
  const requestPointerLock = vi.fn(async () => {});
  const canvas = {} as HTMLCanvasElement;
  canvas.requestPointerLock = requestPointerLock;
  const hint = { textContent: '' };
  const listeners = new Map<string, EventListener>();
  const exitPointerLock = vi.fn(() => { state.locked = false; });
  vi.stubGlobal('document', {
    get pointerLockElement() { return state.locked ? canvas : null; },
    exitPointerLock,
    querySelector: () => hint,
    addEventListener: (type: string, handler: EventListener) => listeners.set(type, handler),
  });
  const previousInput = new Vector2(1, 1);
  const playerMotion = createPlayerMotionState();
  const deps = {
    canvas, previousInput, playerMotion,
    get gameStarted() { return state.gameStarted; },
    get buildMode() { return state.buildMode; },
    get toolMode() { return state.toolMode; },
    get legacyCamera() { return state.legacyCamera; },
    get mouseSensitivity() { return state.mouseSensitivity; },
    get invertMouse() { return state.invertMouse; },
    get gatherHint() { return state.gatherHint; },
    get pointerLockUnavailable() { return state.pointerLockUnavailable; },
    set pointerLockUnavailable(value) { state.pointerLockUnavailable = value; },
    get lastPointerUnlock() { return state.lastPointerUnlock; },
    set lastPointerUnlock(value) { state.lastPointerUnlock = value; },
    get manualCameraUntil() { return state.manualCameraUntil; },
    set manualCameraUntil(value) { state.manualCameraUntil = value; },
    get cameraAngle() { return state.cameraAngle; },
    set cameraAngle(value) { state.cameraAngle = value; },
    get cameraPitch() { return state.cameraPitch; },
    set cameraPitch(value) { state.cameraPitch = value; },
    gameplayBlocked: () => state.blocked,
    clearMovement: vi.fn(), toast: vi.fn(),
  } satisfies MouseLookDependencies;
  const api = installMouseLook(deps);
  const dispatch = (type: string, values: Record<string, number> = {}) => {
    const handler = listeners.get(type);
    if (!handler) throw new Error(`Missing ${type} listener`);
    handler(Object.assign(new Event(type), values));
  };
  return { state, hint, deps, requestPointerLock, exitPointerLock, dispatch, ...api };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('mouse look', () => {
  it('updates the live camera while locked and clears prior movement', () => {
    const f = fixture();
    vi.spyOn(performance, 'now').mockReturnValue(100);
    f.state.locked = true;
    f.dispatch('mousemove', { movementX: 20, movementY: -10 });
    expect(f.state.cameraAngle).toBeCloseTo(-0.12);
    expect(f.state.cameraPitch).toBeCloseTo(-0.04);
    expect(f.state.manualCameraUntil).toBe(2100);
    expect(f.deps.previousInput.length()).toBe(0);
    f.state.buildMode = true;
    f.dispatch('mousemove', { movementX: 20, movementY: 10 });
    expect(f.state.cameraAngle).toBeCloseTo(-0.12);
  });

  it('releases disallowed locks and clears movement when unlocked', () => {
    const f = fixture();
    vi.spyOn(performance, 'now').mockReturnValue(500);
    f.state.locked = true;
    f.state.buildMode = true;
    f.dispatch('pointerlockchange');
    expect(f.exitPointerLock).toHaveBeenCalledOnce();
    expect(f.deps.clearMovement).not.toHaveBeenCalled();
    f.dispatch('pointerlockchange');
    expect(f.deps.clearMovement).toHaveBeenCalledOnce();
    expect(f.state.lastPointerUnlock).toBe(500);
  });

  it('reports pointer-lock failures and switches to the right-drag hint', async () => {
    const f = fixture();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    f.requestPointerLock.mockRejectedValueOnce(new Error('denied'));
    f.requestMouseLook();
    await vi.waitFor(() => expect(f.deps.toast).toHaveBeenCalledOnce());
    expect(f.state.pointerLockUnavailable).toBe(true);
    expect(f.hint.textContent).toContain('Right-drag camera');
    f.state.pointerLockUnavailable = false;
    f.dispatch('pointerlockerror');
    expect(f.state.pointerLockUnavailable).toBe(true);
    expect(f.deps.toast).toHaveBeenCalledTimes(2);
  });
});
