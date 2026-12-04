import { Group, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import type { CharacterAction } from '../character/animation';
import type { WorkerId } from '../npc/workers';
import { runInteract, type InteractDependencies, type InteractionBuilding } from './interact';

type Building = InteractionBuilding & { id: string; lit?: boolean };
type Post = Building & { lit: boolean };

function actor(x: number) {
  const result = new Group();
  result.position.x = x;
  return result;
}

function piece(id: string, kind: 'door' | 'metalDoor' | 'hatch', x: number, y = 0): StructuralPiece {
  return { id, kind, x, y, z: 0, level: 0, rotation: 0, open: false };
}

function fixture() {
  const trace: string[] = [];
  const state = {
    gameStarted: true, blocked: false, buildMode: false, driving: false,
    motion: { climbing: null, prone: false, proneBlend: 0 } as InteractDependencies<Building>['playerMotion'],
    player: actor(0), vehicle: actor(100), npc: actor(100),
    structures: [] as StructuralPiece[], buildings: [] as Building[],
    post: undefined as { record: Post; distance: number } | undefined,
    stationRange: Infinity,
    worker: undefined as { state: { id: WorkerId } } | undefined,
    residence: undefined as { status: string } | undefined,
    selectedWorker: 'aino' as WorkerId,
    animationAction: 'chop' as CharacterAction, animationActionTime: 0,
    torch: { crafted: false, equipped: false, lit: false },
    world: { dig: vi.fn((x: number, z: number) => { trace.push(`dig:${x},${z}`); }) },
  };
  vi.stubGlobal('document', {
    querySelector(selector: string) {
      trace.push(`query:${selector}`);
      return {
        classList: { remove: (name: string) => { trace.push(`remove:${selector}:${name}`); } },
        focus: () => { trace.push(`focus:${selector}`); },
      };
    },
  });
  const gameplayBlocked = vi.fn(function (this: unknown) {
    expect(this).toBeUndefined();
    trace.push('blocked?');
    return state.blocked;
  });
  const worldDistance = vi.fn(function (this: unknown, a: Vector3, b: Vector3) {
    expect(this).toBeUndefined();
    return Math.hypot(planetDistanceMeters(a, b), a.y - b.y);
  });
  const nearestPost = vi.fn(() => { trace.push('post?'); return state.post; });
  const stationDistance = vi.fn(() => { trace.push('station?'); return state.stationRange; });
  const nearestWorker = vi.fn(() => { trace.push('worker?'); return state.worker; });
  const releasePointerLock = vi.fn(() => { trace.push('unlock'); });
  const clearMovement = vi.fn(() => { trace.push('clear'); });
  const interactWithDoor = vi.fn((door: StructuralPiece) => { trace.push(`door:${door.id}`); });
  const toast = vi.fn((message: string) => { trace.push(`toast:${message}`); });
  const saveGame = vi.fn((notify: boolean) => {
    trace.push(`save:${notify}:${state.post?.record.lit}`);
    return new Promise<boolean>(() => {});
  });
  const refreshNpcPanel = vi.fn(() => { trace.push('refresh:npc'); });
  const refreshAinoPanel = vi.fn(() => { trace.push(`refresh:worker:${state.selectedWorker}`); });
  const currentResidence = vi.fn(() => { trace.push('residence?'); return state.residence; });
  const openResidencePanel = vi.fn(() => { trace.push('open:residence'); });
  const stationPanel = {
    open: vi.fn(function (this: unknown) {
      expect(this).toBe(stationPanel);
      trace.push('open:station');
    }),
  };
  const deps = {
    get gameStarted() { return state.gameStarted; },
    get gameplayBlocked() { return gameplayBlocked; },
    get buildMode() { return state.buildMode; },
    get playerMotion() { return state.motion; },
    get driving() { return state.driving; },
    get player() { return state.player; },
    get vehicle() { return state.vehicle; },
    get npc() { return state.npc; },
    get structures() { return state.structures; },
    get buildingRecords() { return state.buildings; },
    get nearestPost() { return nearestPost; },
    get stationDistance() { return stationDistance; },
    get nearestWorker() { return nearestWorker; },
    get worldDistance() { return worldDistance; },
    get releasePointerLock() { return releasePointerLock; },
    get clearMovement() { return clearMovement; },
    get interactWithDoor() { return interactWithDoor; },
    get toast() { return toast; },
    get saveGame() { return saveGame; },
    get refreshNpcPanel() { return refreshNpcPanel; },
    get refreshAinoPanel() { return refreshAinoPanel; },
    get currentResidence() { return currentResidence; },
    get openResidencePanel() { return openResidencePanel; },
    get torch() { return state.torch; },
    get world() { return state.world; },
    get selectedWorker() { return state.selectedWorker; },
    set selectedWorker(value: WorkerId) { state.selectedWorker = value; trace.push(`selected:${value}`); },
    get animationAction() { return state.animationAction; },
    set animationAction(value: CharacterAction) { state.animationAction = value; trace.push(`action:${value}`); },
    get animationActionTime() { return state.animationActionTime; },
    set animationActionTime(value: number) { state.animationActionTime = value; trace.push(`time:${value}`); },
    effects: { burst: vi.fn((_position: Vector3, kind: string) => { trace.push(`burst:${kind}`); }) },
    roverInteraction: {
      enter: vi.fn(() => { trace.push('rover:enter'); }),
      exit: vi.fn(() => { trace.push('rover:exit'); }),
    },
    firePresentation: { invalidate: vi.fn(() => { trace.push(`invalidate:${state.post?.record.lit}`); }) },
    stationPanel,
    storagePanel: { open: vi.fn((record: Building) => { trace.push(`open:storage:${record.id}`); }) },
    smelterPanel: {
      select: vi.fn((record: Building) => { trace.push(`select:smelter:${record.id}`); }),
      show: vi.fn(() => { trace.push('show:smelter'); }),
    },
  } satisfies InteractDependencies<Building>;
  return {
    state, deps, trace,
    call() { trace.length = 0; runInteract(deps); return [...trace]; },
  };
}

describe('corpse interaction hook', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('uses the same guarded interaction path before other targets on desktop and mobile', () => {
    const f = fixture();
    const interactWithBody = vi.fn(() => true);
    runInteract({ ...f.deps, interactWithBody });
    expect(interactWithBody).toHaveBeenCalledOnce();
    expect(f.deps.roverInteraction.enter).not.toHaveBeenCalled();
    f.state.motion.prone = true;
    runInteract({ ...f.deps, interactWithBody });
    expect(interactWithBody).toHaveBeenCalledTimes(1);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const searched = ['blocked?', 'post?', 'station?', 'worker?'];

describe('interact target selection', () => {
  it('selects a nearby metal door for interaction', () => {
    const f = fixture();
    f.state.structures = [piece('steel', 'metalDoor', 1)];
    expect(f.call()).toEqual([...searched, 'door:steel']);
  });

  it('retains the guard, prone and driving order with live state', () => {
    const f = fixture();
    f.state.gameStarted = false;
    expect(f.call()).toEqual([]);
    f.state.gameStarted = true;
    f.state.blocked = true;
    expect(f.call()).toEqual(['blocked?']);
    f.state.blocked = false;
    f.state.buildMode = true;
    expect(f.call()).toEqual(['blocked?']);
    f.state.buildMode = false;
    f.state.motion.climbing = {} as NonNullable<typeof f.state.motion.climbing>;
    expect(f.call()).toEqual(['blocked?']);
    f.state.motion.climbing = null;
    f.state.motion.prone = true;
    f.state.driving = true;
    expect(f.call()).toEqual(['blocked?', 'toast:Stand up first']);
    f.state.motion.prone = false;
    f.state.motion.proneBlend = 0.05;
    expect(f.call()).toEqual(['blocked?', 'toast:Stand up first']);
    f.state.motion.proneBlend = 0.049;
    expect(f.call()).toEqual(['blocked?', 'rover:exit']);
  });

  it('preserves tie priorities, eager searches, focus, and action order', () => {
    const f = fixture();
    const door = piece('front', 'door', 1);
    const storage: Building = { id: 'box', kind: 'storage', x: 1, z: 0 };
    const smelter: Building = { id: 'forge', kind: 'smelter', x: 1, z: 0 };
    const post: Post = { id: 'light', kind: 'torchpost', x: 1, z: 0, lit: true };
    const distance = planetDistanceMeters(door, f.state.player.position);
    f.state.structures = [door];
    f.state.buildings = [smelter, storage, post];
    f.state.post = { record: post, distance };
    f.state.stationRange = distance;
    f.state.vehicle = actor(1);
    f.state.npc = actor(1);
    f.state.worker = { state: { id: 'leena' } };
    f.state.residence = { status: 'complete' };

    expect(f.call()).toEqual([...searched, 'unlock', 'clear', 'open:station']);
    f.state.stationRange = Infinity;
    expect(f.call()).toEqual([...searched, 'door:front']);
    f.state.structures = [];
    expect(f.call()).toEqual([...searched, 'invalidate:false', 'toast:Torch post extinguished', 'save:false:false']);
    expect(post.lit).toBe(false);
    f.state.post = undefined;
    expect(f.call()).toEqual([...searched, 'unlock', 'clear', 'open:storage:box']);
    f.state.buildings = [smelter];
    expect(f.call()).toEqual([...searched, 'unlock', 'select:smelter:forge', 'clear', 'show:smelter']);
    f.state.buildings = [];
    expect(f.call()).toEqual([...searched, 'rover:enter']);
    f.state.vehicle = actor(100);
    expect(f.call()).toEqual([...searched, 'unlock', 'refresh:npc', 'clear',
      'query:#npcPanel', 'remove:#npcPanel:hidden']);
    f.state.npc = actor(100);
    expect(f.call()).toEqual([...searched, 'unlock', 'clear', 'selected:leena', 'refresh:worker:leena',
      'query:#ainoPanel', 'remove:#ainoPanel:hidden', 'query:#closeAino', 'focus:#closeAino']);
    f.state.worker = undefined;
    expect(f.call()).toEqual([...searched, 'residence?', 'open:residence']);
  });

  it('keeps post failure and asynchronous save ordering', () => {
    const f = fixture();
    const post: Post = { id: 'light', kind: 'torchpost', x: 1, z: 0, lit: false };
    f.state.post = { record: post, distance: 1 };
    expect(f.call()).toEqual([...searched, 'toast:Equip and ignite your torch first']);
    expect(post.lit).toBe(false);
    expect(f.deps.saveGame).not.toHaveBeenCalled();
    f.state.torch.lit = true;
    expect(f.call()).toEqual([...searched, 'invalidate:true', 'toast:Torch post lit', 'save:false:true']);
    expect(post.lit).toBe(true);
    expect(f.deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
    f.state.torch.lit = false;
    expect(f.call()).toEqual([...searched, 'invalidate:false', 'toast:Torch post extinguished', 'save:false:false']);
  });

  it('selects nearest eligible height and preserves stable ties', () => {
    const f = fixture();
    f.state.structures = [
      piece('door-too-high', 'door', 0.1, 2),
      piece('hatch-too-high', 'hatch', 0.2, 2.7),
      piece('far', 'door', 1.5, 1.9),
      piece('first-near', 'hatch', 0.5, 2.699),
      piece('second-near', 'door', 0.5, 0),
    ];
    expect(f.call()).toEqual([...searched, 'door:first-near']);
    f.state.structures = [piece('out-of-range', 'door', 2.51)];
    f.state.buildings = [
      { id: 'far', kind: 'storage', x: 2, z: 0 },
      { id: 'near-first', kind: 'storage', x: 1, z: 0 },
      { id: 'near-second', kind: 'storage', x: 1, z: 0 },
    ];
    expect(f.call()).toEqual([...searched, 'unlock', 'clear', 'open:storage:near-first']);
  });

  it('never excavates when Interact has no target, including near the station', () => {
    const f = fixture();
    f.state.stationRange = 2.5;
    expect(f.call()).toEqual([...searched, 'residence?', 'toast:Nothing to interact with']);
    f.state.stationRange = Infinity;
    expect(f.call()).toEqual([...searched, 'residence?', 'toast:Nothing to interact with']);
    expect(f.state.world.dig).not.toHaveBeenCalled();
    expect(f.deps.effects.burst).not.toHaveBeenCalled();
    expect(f.deps.saveGame).not.toHaveBeenCalled();
  });

  it('does not excavate with or without a supporting floor', () => {
    const f = fixture();
    f.state.structures = [{ id: 'floor', kind: 'floor', x: 0, y: 1, z: 0, level: 0, rotation: 0, open: false }];
    expect(f.call()).toEqual([...searched, 'residence?', 'toast:Nothing to interact with']);
    expect(f.state.world.dig).not.toHaveBeenCalled();
    f.state.structures = [];
    expect(f.call()).toEqual([...searched, 'residence?', 'toast:Nothing to interact with']);
    expect(f.state.world.dig).not.toHaveBeenCalled();
  });

  it('uses replacement player, world and building arrays rather than reset-time snapshots', () => {
    const f = fixture();
    f.call();
    const oldWorld = f.state.world;
    f.state.player = actor(20);
    f.state.world = { dig: vi.fn((x: number, z: number) => { f.trace.push(`new-dig:${x},${z}`); }) };
    f.state.buildings = [{ id: 'new-box', kind: 'storage', x: 21, z: 0 }];
    expect(f.call()).toEqual([...searched, 'unlock', 'clear', 'open:storage:new-box']);
    f.state.buildings = [];
    expect(f.call()).toEqual([...searched, 'residence?', 'toast:Nothing to interact with']);
    expect(oldWorld.dig).not.toHaveBeenCalled();
    expect(f.state.world.dig).not.toHaveBeenCalled();
  });
});
