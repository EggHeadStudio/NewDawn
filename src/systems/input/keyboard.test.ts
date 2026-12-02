import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandTool } from '../../gameplay';
import type { BuildKind } from '../ui/panels/build';
import { createKeyboardInput, type KeyboardDependencies } from './keyboard';

class FakeElement { isContentEditable = false; }
class FakeInput extends FakeElement {}
class FakeSelect extends FakeElement {}
class FakeTextArea extends FakeElement {}
class FakeButton extends FakeElement {
  getClientRects() { return [{}]; }
}

function keyboardEvent(code: string, options: { target?: FakeElement; repeat?: boolean; ctrlKey?: boolean } = {}) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), {
    code, repeat: options.repeat ?? false, ctrlKey: options.ctrlKey ?? false, altKey: false, metaKey: false,
  }) as KeyboardEvent;
  if (options.target) Object.defineProperty(event, 'target', { value: options.target });
  return event;
}

function fixture() {
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('HTMLInputElement', FakeInput);
  vi.stubGlobal('HTMLSelectElement', FakeSelect);
  vi.stubGlobal('HTMLTextAreaElement', FakeTextArea);
  vi.stubGlobal('HTMLButtonElement', FakeButton);
  const visible = new Set<string>();
  const canvas = {} as HTMLCanvasElement;
  const state: {
    gameStarted: boolean; driving: boolean; buildMode: boolean; buildKind: BuildKind;
    toolMode: KeyboardDependencies['toolMode']; lastPointerUnlock: number; blocked: boolean;
    pointerLockElement: HTMLCanvasElement | null;
  } = {
    gameStarted: true, driving: false, buildMode: false, buildKind: 'floor',
    toolMode: 'normal', lastPointerUnlock: -Infinity, blocked: false, pointerLockElement: null,
  };
  const clickInventory = vi.fn();
  const exitPointerLock = vi.fn(() => { state.pointerLockElement = null; });
  vi.stubGlobal('document', {
    get pointerLockElement() { return state.pointerLockElement; },
    exitPointerLock,
    querySelector(selector: string) {
      return {
        classList: {
          contains: (name: string) => name === 'hidden' && !visible.has(selector),
          add: (name: string) => { if (name === 'hidden') visible.delete(selector); },
        },
        click: clickInventory,
      };
    },
  });
  const deps = {
    controlsGuide: { handleKey: vi.fn((_event: KeyboardEvent) => false) },
    canvas, keys: new Set<string>(), ladderHeldKeys: new Set<string>(),
    get gameStarted() { return state.gameStarted; },
    get driving() { return state.driving; },
    get buildMode() { return state.buildMode; },
    get buildKind() { return state.buildKind; },
    get toolMode() { return state.toolMode; },
    get lastPointerUnlock() { return state.lastPointerUnlock; },
    gameplayBlocked: () => state.blocked,
    togglePause: vi.fn(), closeAtlas: vi.fn(), setToolHub: vi.fn(), cancelBuild: vi.fn(),
    closeSmelter: vi.fn(), closeStorage: vi.fn(), closeStation: vi.fn(), exitToolModes: vi.fn(),
    selectWeapon: vi.fn((_weapon: HandTool) => {}), toggleBuild: vi.fn(), interact: vi.fn(),
    placeBuilding: vi.fn(), gather: vi.fn(), rotateBuild: vi.fn(), changeFloor: vi.fn(),
    showMap: vi.fn(), startJump: vi.fn(), throwStone: vi.fn(), pickUpStone: vi.fn(),
    swapStoneHand: vi.fn(), transferHeldStone: vi.fn(), dropHeldStone: vi.fn(),
  } satisfies KeyboardDependencies;
  return { state, visible, canvas, deps, clickInventory, exitPointerLock, ...createKeyboardInput(deps) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('keyboard input', () => {
  it('lets the guide and pointer lock handle Escape before gameplay panels', () => {
    const f = fixture();
    f.visible.add('#atlasPanel');
    f.deps.controlsGuide.handleKey.mockReturnValueOnce(true);
    f.keydown(keyboardEvent('Escape'));
    expect(f.deps.closeAtlas).not.toHaveBeenCalled();
    f.state.pointerLockElement = f.canvas;
    const event = keyboardEvent('Escape');
    f.keydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(f.exitPointerLock).toHaveBeenCalledOnce();
    expect(f.deps.closeAtlas).not.toHaveBeenCalled();
    f.keydown(keyboardEvent('Escape'));
    expect(f.deps.closeAtlas).toHaveBeenCalledOnce();
  });

  it('closes the pack even when gameplay is blocked and ignores editable fields', () => {
    const f = fixture();
    f.state.blocked = true;
    f.visible.add('#craftPanel');
    f.keydown(keyboardEvent('KeyI'));
    expect(f.visible.has('#craftPanel')).toBe(false);
    f.state.blocked = false;
    f.keydown(keyboardEvent('KeyB', { target: new FakeInput() }));
    expect(f.deps.toggleBuild).not.toHaveBeenCalled();
    expect(f.deps.keys.size).toBe(0);
    f.keydown(keyboardEvent('KeyI'));
    expect(f.clickInventory).toHaveBeenCalledOnce();
  });

  it('keeps held keys current without repeating actions and clears ladder-held keys on release', () => {
    const f = fixture();
    f.keydown(keyboardEvent('KeyB'));
    f.keydown(keyboardEvent('KeyB', { repeat: true }));
    expect(f.deps.toggleBuild).toHaveBeenCalledOnce();
    expect(f.deps.keys.has('KeyB')).toBe(true);
    f.deps.ladderHeldKeys.add('KeyB');
    f.keydown(keyboardEvent('KeyB'));
    expect(f.deps.toggleBuild).toHaveBeenCalledOnce();
    f.keyup(keyboardEvent('KeyB'));
    expect(f.deps.keys.has('KeyB')).toBe(false);
    expect(f.deps.ladderHeldKeys.has('KeyB')).toBe(false);
  });

  it('selects equipment and uses Space according to the live construction state', () => {
    const f = fixture();
    f.keydown(keyboardEvent('Digit3'));
    expect(f.deps.selectWeapon).toHaveBeenCalledExactlyOnceWith('axe');
    f.keydown(keyboardEvent('Digit2', { ctrlKey: true }));
    expect(f.deps.selectWeapon).toHaveBeenCalledOnce();
    const gather = keyboardEvent('Space');
    f.keydown(gather);
    expect(gather.defaultPrevented).toBe(true);
    expect(f.deps.gather).toHaveBeenCalledOnce();
    f.state.buildMode = true;
    f.keydown(keyboardEvent('Space'));
    f.keydown(keyboardEvent('BracketRight'));
    expect(f.deps.placeBuilding).toHaveBeenCalledOnce();
    expect(f.deps.changeFloor).toHaveBeenCalledExactlyOnceWith(1);
    f.keydown(keyboardEvent('Digit4'));
    expect(f.deps.selectWeapon).toHaveBeenCalledOnce();
  });
});
