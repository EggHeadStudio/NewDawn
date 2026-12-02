import { Group, Vector2 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_BUILD_LEVEL, MIN_BUILD_LEVEL } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import { createPlayerMotionState } from '../../game/player-motion';
import { createPointerInputState } from '../../game/pointer-input';
import { createGameSessionState } from '../../game/session';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { createBuildControls } from './build-controls';

class Element {
  textContent = '';
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (value: string) => this.classes.add(value),
    remove: (value: string) => this.classes.delete(value),
  };
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
}

function fixture() {
  const elements = new Map<string, Element>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector)!;
  };
  vi.stubGlobal('document', { querySelector: element });
  const input = createConstructionInputState();
  const session = createGameSessionState();
  const playerMotion = createPlayerMotionState();
  const vehicleMotion = createVehicleMotionState();
  const pointerInput = createPointerInputState();
  const state = { blocked: false, ghost: new Group() as Group | null, gatherHint: 'stone', gatherHintTimer: 4 };
  const calls: string[] = [];
  const controls = createBuildControls({
    input, session, playerMotion, vehicleMotion, pointerInput,
    buildPreview: { get ghost() { return state.ghost; } },
    buildAim: new Vector2(3, 5),
    actionA: element('#actionA'),
    get gatherHint() { return state.gatherHint; },
    set gatherHint(value) { state.gatherHint = value; },
    get gatherHintTimer() { return state.gatherHintTimer; },
    set gatherHintTimer(value) { state.gatherHintTimer = value; },
    gameplayBlocked: () => state.blocked,
    exitToolModes: () => { calls.push('exit-tools'); input.toolMode = 'normal'; },
    setToolHub: open => { calls.push(`hub:${open}`); },
    closeResourceDetails: () => { calls.push('details'); },
    releasePointerLock: () => { calls.push('unlock'); },
    clearMovement: () => { calls.push('movement'); },
    showCatalogPath: path => { calls.push(`catalog:${path}`); },
    removeGhost: () => { calls.push('remove-ghost'); state.ghost = null; },
    updateBuildTarget: (x, z) => { calls.push(`target:${x},${z}`); },
    toast: message => { calls.push(`toast:${message}`); },
  });
  return { controls, input, session, playerMotion, vehicleMotion, pointerInput, state, calls, element };
}

afterEach(() => vi.unstubAllGlobals());

describe('build controls', () => {
  it('rejects build mode before play, while driving or blocked, and while prone', () => {
    const f = fixture();
    f.controls.toggleBuild();
    f.session.gameStarted = true;
    f.vehicleMotion.driving = true;
    f.controls.toggleBuild();
    f.vehicleMotion.driving = false;
    f.state.blocked = true;
    f.controls.toggleBuild();
    expect(f.calls).toEqual([]);
    f.state.blocked = false;
    f.playerMotion.proneBlend = 0.05;
    f.controls.toggleBuild();
    expect(f.calls).toEqual(['toast:Stand up first']);
    expect(f.input.buildMode).toBe(false);
  });

  it('exits the active tool and opens the catalog without moving the ghost', () => {
    const f = fixture();
    f.session.gameStarted = true;
    f.input.toolMode = 'paint';
    const ghost = f.state.ghost!;
    f.controls.toggleBuild();
    expect(f.calls).toEqual(['exit-tools', 'hub:false', 'details', 'unlock', 'movement', 'catalog:']);
    expect(f.input.buildMode).toBe(true);
    expect(f.input.toolMode).toBe('normal');
    expect(ghost.visible).toBe(false);
    expect(f.element('#buildPanel').classes.has('hidden')).toBe(false);
    expect(f.element('#placementToolbar').classes.has('hidden')).toBe(true);
    expect(f.element('#actionA').attributes.get('aria-label')).toBe('Place building');
    expect(f.element('#actionB span').textContent).toBe('Cancel');
    expect(f.state.gatherHint).toBe('gather');
    expect(f.state.gatherHintTimer).toBe(0);
  });

  it('cancels placement and clears its pointer state and controls', () => {
    const f = fixture();
    f.input.buildMode = true;
    f.pointerInput.placementTouch = { id: 1, x: 2, y: 3 };
    f.pointerInput.cameraPointers.set(2, { x: 4, y: 5 });
    f.pointerInput.leftClickStart = { x: 6, y: 7 };
    f.controls.cancelBuild();
    expect(f.input.buildMode).toBe(false);
    expect(f.pointerInput.placementTouch).toBeNull();
    expect(f.pointerInput.cameraPointers.size).toBe(0);
    expect(f.pointerInput.leftClickStart).toBeNull();
    expect(f.calls).toEqual(['movement', 'remove-ghost']);
    expect(f.element('#buildPanel').classes.has('hidden')).toBe(true);
    expect(f.element('#placementToolbar').classes.has('hidden')).toBe(true);
    expect(f.element('#actionA').attributes.get('aria-label')).toBe('Primary action');
    expect(f.element('#actionB span').textContent).toBe('Interact');
    expect(f.state.gatherHintTimer).toBe(0);
  });

  it('rotates pieces, reports ladder direction and clamps floor selection', () => {
    const f = fixture();
    f.input.buildKind = 'wall';
    f.controls.rotateBuild();
    expect(f.input.manualBuildOrientation).toBe(true);
    expect(f.calls).toEqual(['target:3,5']);
    f.input.buildKind = 'woodLadder';
    f.controls.rotateBuild();
    expect(f.calls.slice(-2)).toEqual(['toast:Ladder exit south', 'target:3,5']);
    f.controls.changeFloor(1000);
    expect(f.input.buildLevel).toBe(MAX_BUILD_LEVEL);
    expect(f.element('#floorLevel').textContent).toBe(`LEVEL ${MAX_BUILD_LEVEL}`);
    f.controls.changeFloor(-1000);
    expect(f.input.buildLevel).toBe(MIN_BUILD_LEVEL);
    f.state.blocked = true;
    const previous = f.input.buildRotation;
    f.controls.rotateBuild();
    expect(f.input.buildRotation).toBe(previous);
  });
});
