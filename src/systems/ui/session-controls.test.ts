import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameSessionState } from '../../game/session';
import type { OnboardingState } from '../../onboarding';
import { createSessionControls } from './session-controls';

class Element {
  textContent = '';
  classes = new Set<string>();
  classList = {
    add: (value: string) => this.classes.add(value),
    remove: (value: string) => this.classes.delete(value),
    toggle: (value: string, enabled: boolean) => enabled ? this.classes.add(value) : this.classes.delete(value),
  };
  blur = vi.fn();
}

function fixture() {
  const elements = new Map<string, Element>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector)!;
  };
  const activeElement = new Element();
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('document', { querySelector: element, activeElement });
  const session = createGameSessionState();
  let characterName = 'Survivor';
  let autonomousNpcState: object | null = null;
  let secondSurvivorState: object | null = null;
  let serviceStation: object | null = null;
  let onboarding: OnboardingState = { mode: 'guide', gathered: false, openedPack: false };
  let workers: Array<{ state: { grudgeSeconds?: number } }> = [];
  const events: string[] = [];
  const controls = createSessionControls({
    session,
    characterPanel: { dispose: () => { events.push('dispose'); } },
    followCamera: { start: () => { events.push('camera'); } },
    smelterPanel: { close: () => { events.push('smelter'); } },
    stationPanel: { close: () => { events.push('station'); } },
    get characterName() { return characterName; },
    get autonomousNpcState() { return autonomousNpcState; },
    get secondSurvivorState() { return secondSurvivorState; },
    get serviceStation() { return serviceStation; },
    get onboarding() { return onboarding; },
    workerEntries: () => workers,
    saveGame: async notify => { events.push(`save:${notify}`); return true; },
    setToolHub: open => { events.push(`tools:${open}`); },
    releasePointerLock: () => { events.push('unlock'); },
    clearMovement: () => { events.push('clear'); },
    updateCameraHint: () => { events.push('hint'); },
    toast: message => { events.push(`toast:${message}`); },
  });
  return {
    controls, session, events, element, activeElement,
    setCharacterName: (value: string) => { characterName = value; },
    setAino: (value: object | null) => { autonomousNpcState = value; },
    setLeena: (value: object | null) => { secondSurvivorState = value; },
    setStation: (value: object | null) => { serviceStation = value; },
    setOnboarding: (value: OnboardingState) => { onboarding = value; },
    setWorkers: (value: typeof workers) => { workers = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('game session controls', () => {
  it('starts the game with the current character and the first missing-site warning', () => {
    const f = fixture();
    f.session.paused = true;
    f.setCharacterName('New name');
    f.element('#menu').classes.add('active');
    f.element('#hud').classes.add('hidden');

    f.controls.startGame();

    expect(f.session).toMatchObject({ gameStarted: true, paused: false });
    expect(f.activeElement.blur).toHaveBeenCalledOnce();
    expect(f.element('#menu').classes.has('active')).toBe(false);
    expect(f.element('#hud').classes.has('hidden')).toBe(false);
    expect(f.element('#pausePanel').classes.has('hidden')).toBe(true);
    expect(f.element('#survivorLabel').textContent).toBe('New name');
    expect(f.events).toEqual(['dispose', 'camera', 'hint', 'toast:No safe site found for Aino']);

    f.events.length = 0;
    f.setAino({});
    f.controls.startGame();
    expect(f.events.at(-1)).toBe('toast:No safe site found for Leena');
    f.setLeena({});
    f.controls.startGame();
    expect(f.events.at(-1)).toBe('toast:No safe service station site found in this world');
    f.setStation({});
    f.controls.startGame();
    expect(f.events.at(-1)).toBe('toast:Gather a nearby resource to begin');
    f.setOnboarding({ mode: 'free', gathered: false, openedPack: false });
    f.controls.startGame();
    expect(f.events.at(-1)).toBe('hint');
  });

  it('pauses and resumes in the original order while preserving pending-update guards', () => {
    const f = fixture();
    f.controls.togglePause();
    expect(f.events).toEqual([]);
    f.session.gameStarted = true;
    f.session.updatePending = true;
    f.controls.togglePause();
    expect(f.events).toEqual([]);
    f.session.updatePending = false;
    f.setWorkers([{ state: { grudgeSeconds: 2 } }]);

    f.controls.togglePause();

    expect(f.session.paused).toBe(true);
    expect(f.events).toEqual(['save:false', 'tools:false', 'unlock', 'smelter', 'station', 'clear']);
    for (const selector of ['#npcPanel', '#ainoPanel', '#residencePanel', '#craftPanel']) {
      expect(f.element(selector).classes.has('hidden')).toBe(true);
    }
    expect(f.element('#pausePanel').classes.has('hidden')).toBe(false);
    f.controls.togglePause();
    expect(f.session.paused).toBe(false);
    expect(f.element('#pausePanel').classes.has('hidden')).toBe(true);
    expect(f.events.at(-1)).toBe('clear');
    expect(f.events.filter(event => event === 'save:false')).toHaveLength(1);
  });
});
