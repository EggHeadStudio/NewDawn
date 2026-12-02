import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConstructionInputState } from '../../game/construction-input';
import { createPlayerMotionState } from '../../game/player-motion';
import { createGameSessionState } from '../../game/session';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { createToolModes } from './tool-modes';

class Element {
  id = '';
  dataset: Record<string, string> = {};
  textContent = '';
  scrollTop = 0;
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (value: string) => this.classes.add(value),
    remove: (value: string) => this.classes.delete(value),
    toggle: (value: string, enabled: boolean) => enabled ? this.classes.add(value) : this.classes.delete(value),
  };
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
}

function fixture() {
  const elements = new Map<string, Element>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector)!;
  };
  const natural = new Element();
  natural.dataset.paint = 'natural';
  const red = new Element();
  red.dataset.paint = 'red';
  const erase = new Element();
  erase.id = 'paintErase';
  vi.stubGlobal('document', { querySelector: element, querySelectorAll: () => [natural, red, erase] });
  const input = createConstructionInputState();
  const session = createGameSessionState();
  const playerMotion = createPlayerMotionState();
  const vehicleMotion = createVehicleMotionState();
  const toolPointers = new Set<number>();
  let blocked = false;
  let gatherHintTimer = 4;
  const events: string[] = [];
  const canvas = {
    hasPointerCapture: (pointer: number) => pointer === 11,
    releasePointerCapture: (pointer: number) => { events.push(`release:${pointer}`); },
  };
  const modes = createToolModes({
    input, session, playerMotion, vehicleMotion, toolPointers, canvas, actionB: element('#actionB'),
    get gatherHintTimer() { return gatherHintTimer; },
    set gatherHintTimer(value) { gatherHintTimer = value; },
    clearPaintGesture: () => { events.push('paint-clear'); },
    clearMovement: () => { events.push('movement'); },
    clearRemovalFeedback: () => { events.push('feedback'); },
    updateCameraHint: () => { events.push('hint'); },
    closeResourceDetails: () => { events.push('details'); },
    releasePointerLock: () => { events.push('unlock'); },
    cancelBuild: () => { events.push('cancel'); input.buildMode = false; },
    gameplayBlocked: () => blocked,
    setToolHub: open => { events.push(`hub:${open}`); },
    clearRemovalTarget: () => { events.push('target'); },
    toast: message => { events.push(`toast:${message}`); },
  });
  return {
    modes, input, session, playerMotion, vehicleMotion, toolPointers, events, element, natural, red, erase,
    setBlocked: (value: boolean) => { blocked = value; },
    get gatherHintTimer() { return gatherHintTimer; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('tool mode controls', () => {
  it('guards all tool entries before the game starts, in a vehicle and while prone', () => {
    const f = fixture();
    const entries = [f.modes.enterTerrainTool, f.modes.enterRoadTool, f.modes.enterPaintTool, f.modes.enterRemoveTool];
    for (const enter of entries) enter();
    expect(f.events).toEqual([]);
    f.session.gameStarted = true;
    f.vehicleMotion.driving = true;
    for (const enter of entries) enter();
    expect(f.events).toEqual([]);
    f.vehicleMotion.driving = false;
    f.playerMotion.proneBlend = 0.05;
    for (const enter of entries) enter();
    expect(f.events).toEqual(Array(4).fill('toast:Stand up first'));
    expect(f.input.toolMode).toBe('normal');
  });

  it('clears captured tool pointers and paint gesture before switching to terrain', () => {
    const f = fixture();
    f.session.gameStarted = true;
    f.input.toolMode = 'paint';
    f.toolPointers.add(11);
    f.toolPointers.add(12);
    f.modes.enterTerrainTool();
    expect(f.input.toolMode).toBe('terrain');
    expect(f.toolPointers.size).toBe(0);
    expect(f.events).toEqual(['release:11', 'paint-clear', 'movement', 'hint', 'details', 'unlock', 'toast:Terrain tool active']);
    expect(f.element('#terrainToolbar').classes.has('hidden')).toBe(false);
    expect(f.element('#paintToolbar').classes.has('hidden')).toBe(true);
    f.modes.enterRoadTool();
    expect(f.input.toolMode).toBe('road');
    expect(f.element('#roadToolbar').classes.has('hidden')).toBe(false);
    expect(f.element('#terrainToolbar').classes.has('hidden')).toBe(true);
  });

  it('keeps paint selection and palette accessibility in sync', () => {
    const f = fixture();
    f.session.gameStarted = true;
    f.input.paintPreset = 'red';
    f.element('#paintToolbar').scrollTop = 50;
    f.modes.enterPaintTool();
    expect(f.input.toolMode).toBe('paint');
    expect(f.red.classes.has('selected')).toBe(true);
    expect(f.red.attributes.get('aria-pressed')).toBe('true');
    expect(f.natural.attributes.get('aria-pressed')).toBe('false');
    expect(f.element('#paintPalette').textContent).toBe('Red paint · COLORS');
    expect(f.element('#paintToolbar').scrollTop).toBe(0);
    expect(f.element('#paintPalette').attributes.get('aria-expanded')).toBe('true');
    f.input.paintErase = true;
    f.modes.updatePaintSelection();
    f.modes.setPaintPalette(false);
    expect(f.erase.classes.has('selected')).toBe(true);
    expect(f.red.classes.has('selected')).toBe(false);
    expect(f.element('#paintPalette').textContent).toBe('ORIGINAL · COLORS');
    expect(f.element('#paintPalette').attributes.get('aria-expanded')).toBe('false');
    expect(f.element('#paintToolbar').classes.has('palette-collapsed')).toBe(true);
  });

  it('rejects blocked removal, cancels placement before entry, and restores the action on exit', () => {
    const f = fixture();
    f.session.gameStarted = true;
    f.session.paused = true;
    f.modes.enterRemoveTool();
    f.session.paused = false;
    f.setBlocked(true);
    f.modes.enterRemoveTool();
    expect(f.events).toEqual([]);
    f.input.buildMode = true;
    f.modes.enterRemoveTool();
    expect(f.input.toolMode).toBe('remove');
    expect(f.events).toEqual(['cancel', 'hint', 'movement', 'hub:false', 'details', 'unlock', 'feedback', 'target', 'hint']);
    expect(f.element('#toolHubRemove').attributes.get('aria-pressed')).toBe('true');
    expect(f.element('#actionB span').textContent).toBe('Exit');
    f.events.length = 0;
    f.modes.exitToolModes();
    expect(f.input.toolMode).toBe('normal');
    expect(f.events).toEqual(['movement', 'feedback', 'hint']);
    expect(f.gatherHintTimer).toBe(0);
    expect(f.element('#toolHubRemove').attributes.get('aria-pressed')).toBe('false');
    expect(f.element('#actionB span').textContent).toBe('Interact');
    expect(f.element('#actionB').attributes.get('aria-label')).toBe('Interact');
  });
});
