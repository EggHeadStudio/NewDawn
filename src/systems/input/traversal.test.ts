import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FLOOR_HEIGHT, type StructuralPiece } from '../../construction';
import type { BuildingKind } from '../../gameplay';
import type { HandledStones } from '../../handled-stones';
import { LADDER_LANE, LADDER_TOP_EXIT, ladderPoint } from '../../ladder';
import type { SolidBuilding } from '../../physics';
import { planetPositionToGeographic } from '../../planet';
import type { ServiceStation } from '../../service-station';
import type { CharacterAction } from '../character/animation';
import { createTraversal, type LadderClimbState, type TraversalDependencies } from './traversal';

function fixture() {
  const state = {
    player: new THREE.Group(),
    npc: new THREE.Group(),
    world: { heightAt: (_x: number, _z: number) => 0 },
    structures: [] as StructuralPiece[],
    buildingRecords: [] as (SolidBuilding & { kind: BuildingKind })[],
    serviceStation: null as ServiceStation | null,
    handledStones: { hand: null as HandledStones['hand'] },
    torch: { equipped: false },
    divingState: { diving: false, air: 30 },
    previousInput: new THREE.Vector2(2, 3),
    keys: new Set<string>(),
    ladderHeldKeys: new Set<string>(),
    gameStarted: true,
    driving: false,
    swimming: false,
    buildMode: false,
    toolMode: 'normal' as TraversalDependencies['toolMode'],
    climbing: null as LadderClimbState | null,
    grounded: true,
    prone: false,
    pronePending: false,
    proneSlope: 0,
    pendingGroundJump: null as number | null,
    lastJumpPress: -Infinity,
    surfacing: false,
    diveStartTime: 0,
    playerVerticalVelocity: 0,
    playerGeographic: planetPositionToGeographic(0, 0, 0),
    animationAction: 'chop' as CharacterAction,
    animationActionTime: 0,
    blocked: false,
    workers: [] as { actor: THREE.Group; health: number }[],
  };
  state.npc.position.set(100, 0, 100);
  const events: string[] = [];
  const span = { textContent: '' };
  const button = {
    dataset: { jumpState: '' },
    setAttribute: vi.fn((_name: string, value: string) => events.push(`label:${value}`)),
    querySelector: vi.fn(() => span),
  };
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '#jumpButton' ? button : null,
  });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const snapshots: Array<{
    climbing: LadderClimbState | null;
    grounded: boolean;
    player: number[];
    geographic: typeof state.playerGeographic;
    heldKeys: string[];
    pendingGroundJump: number | null;
  }> = [];
  const setToolHub = vi.fn((open: boolean) => { events.push(`tool:${open}`); });
  const clearMovement = vi.fn(() => {
    events.push('clear');
    state.pendingGroundJump = null;
    state.keys.clear();
  });
  const toast = vi.fn((message: string) => { events.push(`toast:${message}`); });
  const saveGame = vi.fn((notify: boolean) => {
    events.push(`save:${notify}`);
    snapshots.push({
      climbing: state.climbing ? { ...state.climbing, anchor: { ...state.climbing.anchor } } : null,
      grounded: state.grounded,
      player: state.player.position.toArray(),
      geographic: { ...state.playerGeographic },
      heldKeys: [...state.ladderHeldKeys],
      pendingGroundJump: state.pendingGroundJump,
    });
    return Promise.resolve(true);
  });
  const deps: TraversalDependencies = {
    get player() { return state.player; },
    get npc() { return state.npc; },
    get world() { return state.world; },
    get structures() { return state.structures; },
    get buildingRecords() { return state.buildingRecords; },
    get serviceStation() { return state.serviceStation; },
    get handledStones() { return state.handledStones; },
    get torch() { return state.torch; },
    get divingState() { return state.divingState; },
    get previousInput() { return state.previousInput; },
    get keys() { return state.keys; },
    get ladderHeldKeys() { return state.ladderHeldKeys; },
    get gameStarted() { return state.gameStarted; },
    get driving() { return state.driving; },
    get swimming() { return state.swimming; },
    get buildMode() { return state.buildMode; },
    get toolMode() { return state.toolMode; },
    get climbing() { return state.climbing; },
    set climbing(value) { state.climbing = value; },
    get grounded() { return state.grounded; },
    set grounded(value) { state.grounded = value; },
    get prone() { return state.prone; },
    set prone(value) { state.prone = value; },
    get pronePending() { return state.pronePending; },
    set pronePending(value) { state.pronePending = value; },
    get proneSlope() { return state.proneSlope; },
    set proneSlope(value) { state.proneSlope = value; },
    get pendingGroundJump() { return state.pendingGroundJump; },
    set pendingGroundJump(value) { state.pendingGroundJump = value; },
    get lastJumpPress() { return state.lastJumpPress; },
    set lastJumpPress(value) { state.lastJumpPress = value; },
    get surfacing() { return state.surfacing; },
    set surfacing(value) { state.surfacing = value; },
    get diveStartTime() { return state.diveStartTime; },
    set diveStartTime(value) { state.diveStartTime = value; },
    get playerVerticalVelocity() { return state.playerVerticalVelocity; },
    set playerVerticalVelocity(value) { state.playerVerticalVelocity = value; },
    get playerGeographic() { return state.playerGeographic; },
    set playerGeographic(value) { state.playerGeographic = value; },
    get animationAction() { return state.animationAction; },
    set animationAction(value) { state.animationAction = value; },
    get animationActionTime() { return state.animationActionTime; },
    set animationActionTime(value) { state.animationActionTime = value; },
    workerEntries: () => state.workers,
    gameplayBlocked: () => state.blocked,
    setToolHub,
    clearMovement,
    toast,
    saveGame,
  };
  return { state, events, span, button, clock, snapshots, setToolHub, clearMovement, toast, saveGame, traversal: createTraversal(deps) };
}

function passage(f: ReturnType<typeof fixture>) {
  const ladder: StructuralPiece = { id: 'ladder', kind: 'woodLadder', x: 0, z: 0, y: 0, level: 0, rotation: 0, open: false };
  const hatch: StructuralPiece = { id: 'hatch', kind: 'hatch', x: 0, z: 0, y: FLOOR_HEIGHT, level: 1, rotation: 0, open: true };
  const landing: StructuralPiece = { id: 'landing', kind: 'floor', x: 0, z: 2, y: FLOOR_HEIGHT, level: 1, rotation: 0, open: false };
  f.state.structures = [ladder, hatch, landing];
  f.state.world = { heightAt: () => 0.18 };
  f.state.player.position.set(0, 0.18, LADDER_LANE);
  return { ladder, hatch, landing };
}

function station(x: number, z: number): ServiceStation {
  return { x, z, discovered: false, part: 'available', food: 0, suppliesWater: 0, water: 0 };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('traversal input', () => {
  it('does not read resettable dependencies while constructing the factory', () => {
    let reads = 0;
    const deps = new Proxy({} as TraversalDependencies, {
      get() { reads++; throw new Error('dependency read during construction'); },
    });
    expect(() => createTraversal(deps)).not.toThrow();
    expect(reads).toBe(0);
  });

  it('defers a single grounded jump and starts the airborne window at commit', () => {
    const f = fixture();
    f.traversal.startJump();
    expect(f.state.pendingGroundJump).toBe(1180);
    expect(f.state.lastJumpPress).toBe(1000);
    expect(f.state.grounded).toBe(true);
    expect(f.state.playerVerticalVelocity).toBe(0);
    expect(f.saveGame).not.toHaveBeenCalled();

    f.clock.mockReturnValue(1180);
    f.traversal.commitGroundJump();
    expect(f.state.pendingGroundJump).toBeNull();
    expect(f.state.lastJumpPress).toBe(1180);
    expect(f.state.playerVerticalVelocity).toBe(7.2);
    expect(f.state.grounded).toBe(false);
    expect(f.state.animationAction).toBe('attack');
    expect(f.state.animationActionTime).toBe(0.45);

    f.clock.mockReturnValue(1580);
    f.traversal.startJump();
    expect(f.state.pronePending).toBe(true);
    expect(f.state.lastJumpPress).toBe(-Infinity);
    expect(f.state.prone).toBe(false);
  });

  it('enters prone without jumping on the inclusive 180 ms second press, and stands on the next', () => {
    const f = fixture();
    f.traversal.startJump();
    f.clock.mockReturnValue(1180);
    f.traversal.startJump();
    expect(f.state.pendingGroundJump).toBeNull();
    expect(f.state.lastJumpPress).toBe(-Infinity);
    expect(f.state.grounded).toBe(true);
    expect(f.state.playerVerticalVelocity).toBe(0);
    expect(f.state.prone).toBe(true);
    expect(f.state.pronePending).toBe(false);
    expect(f.state.proneSlope).toBe(0);
    expect(f.state.previousInput.toArray()).toEqual([0, 0]);
    expect(f.span.textContent).toBe('Stand up');
    expect(f.events).toEqual(['label:Stand up', 'toast:Prone · press Jump or V to stand']);
    expect(f.saveGame).not.toHaveBeenCalled();

    f.traversal.startJump();
    expect(f.state.prone).toBe(false);
    expect(f.state.pronePending).toBe(false);
    expect(f.state.lastJumpPress).toBe(-Infinity);
    expect(f.span.textContent).toBe('Jump');
    expect(f.state.pendingGroundJump).toBeNull();
  });

  it('commits an overdue pending jump before treating the same press as airborne', () => {
    const f = fixture();
    f.traversal.startJump();
    f.clock.mockReturnValue(1181);
    f.traversal.startJump();
    expect(f.state.pendingGroundJump).toBeNull();
    expect(f.state.grounded).toBe(false);
    expect(f.state.playerVerticalVelocity).toBe(7.2);
    expect(f.state.pronePending).toBe(true);
    expect(f.state.lastJumpPress).toBe(-Infinity);
  });

  it.each(['not started', 'blocked', 'driving'] as const)(
    'leaves existing pending input untouched when Jump is pressed while %s',
    reason => {
      const f = fixture();
      f.state.pendingGroundJump = 1180;
      f.state.lastJumpPress = 1000;
      if (reason === 'not started') f.state.gameStarted = false;
      if (reason === 'blocked') f.state.blocked = true;
      if (reason === 'driving') f.state.driving = true;
      f.traversal.startJump();
      expect(f.state.pendingGroundJump).toBe(1180);
      expect(f.state.lastJumpPress).toBe(1000);
      expect(f.state.grounded).toBe(true);
      expect(f.events).toEqual([]);
    },
  );

  it.each(['build mode', 'tool mode'] as const)(
    'does not add an extra ground-jump guard for %s',
    mode => {
      const f = fixture();
      passage(f);
      if (mode === 'build mode') f.state.buildMode = true;
      else f.state.toolMode = 'terrain';
      f.traversal.startJump();
      expect(f.state.climbing).toBeNull();
      expect(f.state.pendingGroundJump).toBe(1180);
      f.clock.mockReturnValue(1180);
      f.traversal.commitGroundJump();
      expect(f.state.grounded).toBe(false);
      expect(f.state.playerVerticalVelocity).toBe(7.2);
      expect(f.events).toEqual([]);
    },
  );

  it('records an airborne press outside the 400 ms window instead of queuing prone', () => {
    const f = fixture();
    f.state.grounded = false;
    f.state.lastJumpPress = 1000;
    f.clock.mockReturnValue(1401);
    f.traversal.startJump();
    expect(f.state.pronePending).toBe(false);
    expect(f.state.lastJumpPress).toBe(1401);
    f.clock.mockReturnValue(1801);
    f.traversal.startJump();
    expect(f.state.pronePending).toBe(true);
    expect(f.state.lastJumpPress).toBe(-Infinity);
  });

  it.each(['not started', 'blocked', 'driving', 'swimming', 'climbing', 'prone', 'airborne'] as const)(
    'clears a pending jump without committing when %s',
    reason => {
      const f = fixture();
      f.state.pendingGroundJump = 1180;
      if (reason === 'not started') f.state.gameStarted = false;
      if (reason === 'blocked') f.state.blocked = true;
      if (reason === 'driving') f.state.driving = true;
      if (reason === 'swimming') f.state.swimming = true;
      if (reason === 'climbing') f.state.climbing = { ladderId: 'ladder', anchor: { x: 0, y: 0, z: 0 }, laneAlong: 0.35, bottom: 0 };
      if (reason === 'prone') f.state.prone = true;
      if (reason === 'airborne') f.state.grounded = false;
      f.traversal.commitGroundJump();
      expect(f.state.pendingGroundJump).toBeNull();
      expect(f.state.playerVerticalVelocity).toBe(0);
      expect(f.state.animationAction).toBe('chop');
      expect(f.saveGame).not.toHaveBeenCalled();
    },
  );

  it('keeps swimming double-press, surface label and save order separate from ground jumps', () => {
    const f = fixture();
    f.state.swimming = true;
    f.state.pendingGroundJump = 1111;
    f.traversal.startJump();
    expect(f.state.pendingGroundJump).toBeNull();
    expect(f.state.lastJumpPress).toBe(1000);
    expect(f.state.divingState.diving).toBe(false);
    expect(f.saveGame).not.toHaveBeenCalled();

    f.clock.mockReturnValue(1400);
    f.traversal.startJump();
    expect(f.state.divingState.diving).toBe(true);
    expect(f.state.surfacing).toBe(false);
    expect(f.state.diveStartTime).toBe(0.7);
    expect(f.state.lastJumpPress).toBe(-Infinity);
    expect(f.events).toEqual(['label:Surface', 'save:false']);
    expect(f.saveGame).toHaveBeenCalledWith(false);

    f.traversal.startJump();
    expect(f.state.surfacing).toBe(true);
    expect(f.state.diveStartTime).toBe(0);
    expect(f.span.textContent).toBe('Surface');
    expect(f.saveGame).toHaveBeenCalledOnce();
    expect(f.events).toEqual(['label:Surface', 'save:false']);
  });

  it('uses the live replacement player, structures and world, and avoids redundant label writes', () => {
    const f = fixture();
    const originalPlayer = f.state.player;
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Jump');
    f.traversal.setJumpLabel();
    expect(f.button.setAttribute).toHaveBeenCalledOnce();

    f.state.player = new THREE.Group();
    passage(f);
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Grab ladder');
    f.state.world = { heightAt: () => 1 };
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.toast).toHaveBeenLastCalledWith('Ladder passage is blocked');
    expect(f.state.climbing).toBeNull();

    f.state.world = { heightAt: () => 0.18 };
    f.traversal.startJump();
    expect(f.state.climbing?.anchor).toEqual({ x: 0, y: 0.18, z: LADDER_LANE });
    expect(originalPlayer.position.toArray()).toEqual([0, 0, 0]);
    expect(f.state.player.rotation.y).toBe(0);
  });

  it('selects the nearest qualifying ladder and respects the jump-label priority', () => {
    const f = fixture();
    const { ladder } = passage(f);
    const closer = { ...ladder, id: 'closer', y: 0.1 };
    f.state.structures = [ladder, closer];
    expect(f.traversal.ladderAtFeet()).toBe(closer);
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Grab ladder');
    f.state.prone = true;
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Stand up');
    f.state.swimming = true;
    f.state.divingState.diving = true;
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Surface');
    f.state.climbing = { ladderId: ladder.id, anchor: { x: 0, y: 0, z: 0 }, laneAlong: 0.35, bottom: 0 };
    f.traversal.setJumpLabel();
    expect(f.span.textContent).toBe('Climbing');
    expect(f.button.setAttribute).toHaveBeenLastCalledWith('aria-label', 'Climbing');
  });

  it('consumes the jump action when hands, approach or hatch prevent mounting', () => {
    const f = fixture();
    const { hatch } = passage(f);
    f.state.handledStones.hand = 'left';
    f.traversal.startJump();
    expect(f.toast).toHaveBeenLastCalledWith('Free your hands before climbing');
    expect(f.state.pendingGroundJump).toBeNull();

    f.state.handledStones.hand = null;
    f.state.torch.equipped = true;
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.toast).toHaveBeenLastCalledWith('Free your hands before climbing');

    f.state.torch.equipped = false;
    f.state.player.position.z = 0.8;
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.toast).toHaveBeenLastCalledWith('Stand in front of the ladder');

    f.state.player.position.z = LADDER_LANE;
    hatch.open = false;
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.toast).toHaveBeenLastCalledWith('Open the hatch first');
    expect(f.state.climbing).toBeNull();
    expect(f.saveGame).not.toHaveBeenCalled();
  });

  it('checks structural, building, station, terrain and all worker/actor clearance using live references', () => {
    const f = fixture();
    const { ladder } = passage(f);
    const point = f.state.player.position;
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(true);

    f.state.structures = [...f.state.structures, { ...ladder, id: 'stairs', kind: 'stairs' }];
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    f.state.structures = f.state.structures.filter(piece => piece.id !== 'stairs');

    f.state.buildingRecords = [{ kind: 'lamp', x: point.x, z: point.z, y: -100 }];
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    f.state.buildingRecords = [];
    f.state.serviceStation = station(-2.2, point.z);
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    f.state.serviceStation = null;
    f.state.world = { heightAt: () => point.y + 0.081 };
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    f.state.world = { heightAt: () => point.y + 0.08 };
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(true);

    f.state.npc = new THREE.Group();
    f.state.npc.position.copy(point);
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    f.state.npc.position.set(100, 0, 100);
    const worker = new THREE.Group();
    worker.position.copy(point);
    f.state.workers = [{ actor: worker, health: 0 }];
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(false);
    worker.position.y = point.y + 1.7;
    expect(f.traversal.ladderPositionClear(point, ladder)).toBe(true);
  });

  it('mounts in the original callback order and saves the actual starting anchor', () => {
    const f = fixture();
    passage(f);
    f.state.pendingGroundJump = 1234;
    f.state.playerVerticalVelocity = 3;
    f.state.keys.add('KeyW');
    f.traversal.startJump();
    expect(f.state.climbing).toEqual({
      ladderId: 'ladder',
      anchor: { x: 0, y: 0.18, z: LADDER_LANE },
      laneAlong: LADDER_LANE,
      bottom: 0.18,
    });
    expect(f.state.grounded).toBe(false);
    expect(f.state.playerVerticalVelocity).toBe(0);
    expect(f.state.pendingGroundJump).toBeNull();
    expect(f.state.keys.size).toBe(0);
    expect(f.events).toEqual([
      'tool:false', 'label:Climbing', 'clear',
      'toast:W/S or joystick up/down · reload returns to this landing', 'save:false',
    ]);
    expect(f.snapshots).toHaveLength(1);
    expect(f.snapshots[0].climbing?.anchor).toEqual({ x: 0, y: 0.18, z: LADDER_LANE });
    expect(f.snapshots[0].grounded).toBe(false);
    expect(f.snapshots[0].pendingGroundJump).toBeNull();
  });

  it('does not roll back a mount if the fire-and-forget save reports failure', async () => {
    const f = fixture();
    passage(f);
    f.saveGame.mockResolvedValueOnce(false);
    f.traversal.startJump();
    await Promise.resolve();
    expect(f.state.climbing?.anchor).toEqual({ x: 0, y: 0.18, z: LADDER_LANE });
    expect(f.state.grounded).toBe(false);
    expect(f.span.textContent).toBe('Climbing');
    expect(f.saveGame).toHaveBeenCalledWith(false);
  });

  it.each([0, 1, 2, 3] as const)('climbs through a passage at quarter-turn %i', rotation => {
    const f = fixture();
    const { ladder, hatch, landing } = passage(f);
    ladder.rotation = rotation;
    hatch.rotation = rotation;
    Object.assign(landing, ladderPoint(ladder, 2));
    const start = ladderPoint(ladder, LADDER_LANE);
    f.state.player.position.set(start.x, 0.18, start.z);
    f.traversal.startJump();
    expect(f.state.climbing?.anchor).toEqual({ x: start.x, y: 0.18, z: start.z });
    expect(f.state.player.rotation.y).toBe(rotation * Math.PI / 2);
    expect(f.traversal.advanceLadder(-1, 3)).toBe(1);
    expect(f.traversal.advanceLadder(-1, 1)).toBe(1);
    const exit = ladderPoint(ladder, LADDER_TOP_EXIT);
    expect(f.state.player.position.x).toBeCloseTo(exit.x);
    expect(f.state.player.position.z).toBeCloseTo(exit.z);
    expect(f.state.climbing).toBeNull();
    expect(f.state.grounded).toBe(true);
    expect(f.state.playerGeographic).toEqual(planetPositionToGeographic(
      f.state.player.position.x, f.state.player.position.z, f.state.player.position.y,
    ));
  });

  it('rechecks the hatch, landing and actor clearance on each climb step, then saves after releasing held input', () => {
    const f = fixture();
    const { ladder, hatch, landing } = passage(f);
    f.traversal.startJump();
    f.events.length = 0;
    const initial = f.state.player.position.clone();
    expect(f.traversal.advanceLadder(-0.1, 1)).toBe(0);
    hatch.open = false;
    expect(f.traversal.advanceLadder(-1, 1)).toBe(0);
    hatch.open = true;
    f.state.structures = [ladder, hatch];
    expect(f.traversal.advanceLadder(-1, 1)).toBe(0);
    f.state.structures = [ladder, hatch, landing];
    const worker = new THREE.Group();
    worker.position.set(0, 1.33, LADDER_LANE);
    f.state.workers = [{ actor: worker, health: 100 }];
    expect(f.traversal.advanceLadder(-1, 1)).toBe(0);
    expect(f.state.player.position.toArray()).toEqual(initial.toArray());
    expect(f.events).toEqual([]);
    f.state.workers = [];

    expect(f.traversal.advanceLadder(-2, 3)).toBe(1);
    expect(f.state.player.position.y).toBeCloseTo(FLOOR_HEIGHT + 0.18);
    expect(f.state.playerGeographic).toEqual(planetPositionToGeographic(0, LADDER_LANE, FLOOR_HEIGHT + 0.18));
    expect(f.state.climbing).not.toBeNull();
    expect(f.saveGame).toHaveBeenCalledOnce();

    f.state.keys.add('KeyW');
    f.state.keys.add('ArrowUp');
    f.state.keys.add('KeyV');
    f.state.pendingGroundJump = 2000;
    expect(f.traversal.advanceLadder(-1, 1)).toBe(1);
    expect(f.state.player.position.z).toBeCloseTo(LADDER_TOP_EXIT);
    expect(f.state.climbing).toBeNull();
    expect(f.state.grounded).toBe(true);
    expect([...f.state.ladderHeldKeys]).toEqual(['KeyW', 'ArrowUp']);
    expect(f.state.keys.size).toBe(0);
    expect(f.events).toEqual(['clear', 'label:Grab ladder', 'save:false']);
    expect(f.snapshots[1].climbing).toBeNull();
    expect(f.snapshots[1].heldKeys).toEqual(['KeyW', 'ArrowUp']);
    expect(f.snapshots[1].pendingGroundJump).toBeNull();
    expect(f.snapshots[1].geographic).toEqual(planetPositionToGeographic(0, LADDER_TOP_EXIT, FLOOR_HEIGHT + 0.18));
  });

  it('mounts from the upper landing and moves inward before descending', () => {
    const f = fixture();
    passage(f);
    f.state.player.position.set(0, FLOOR_HEIGHT + 0.18, 0.8);
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.toast).toHaveBeenLastCalledWith('Stand in front of the ladder');
    f.state.player.position.z = LADDER_TOP_EXIT;
    expect(f.traversal.tryMountLadder()).toBe(true);
    expect(f.state.climbing).toEqual({
      ladderId: 'ladder',
      anchor: { x: 0, y: FLOOR_HEIGHT + 0.18, z: LADDER_TOP_EXIT },
      laneAlong: LADDER_LANE,
      bottom: 0.18,
    });
    expect(f.traversal.advanceLadder(1, 1)).toBe(1);
    expect(f.state.player.position.z).toBeCloseTo(LADDER_LANE);
    expect(f.state.player.position.y).toBeCloseTo(FLOOR_HEIGHT + 0.18);
    expect(f.traversal.advanceLadder(1, 3)).toBe(1);
    expect(f.state.player.position.y).toBeCloseTo(0.18);
    expect(f.state.climbing).toBeNull();
    expect(f.state.grounded).toBe(true);
    expect(f.snapshots[0].climbing?.anchor.y).toBe(FLOOR_HEIGHT + 0.18);
    expect(f.snapshots[1].climbing).toBeNull();
  });

  it('only lets Jump leave a ladder at a landing and does not clear movement on that path', () => {
    const f = fixture();
    passage(f);
    f.traversal.startJump();
    f.events.length = 0;
    f.state.player.position.y = 1.2;
    f.traversal.startJump();
    expect(f.state.climbing).not.toBeNull();
    expect(f.events).toEqual(['toast:Use up or down to reach a landing']);
    expect(f.saveGame).toHaveBeenCalledOnce();

    f.state.player.position.y = 0.18;
    f.events.length = 0;
    f.traversal.startJump();
    expect(f.state.climbing).toBeNull();
    expect(f.state.grounded).toBe(true);
    expect(f.clearMovement).toHaveBeenCalledOnce();
    expect(f.events).toEqual(['label:Grab ladder', 'save:false']);
  });

  it('samples the prone body against slope, uneven ground, structures and station walls', () => {
    const f = fixture();
    const position = { x: 0, y: 0, z: 0 };
    expect(f.traversal.proneSurface(position, 0)).toBe(0);
    f.state.world = { heightAt: (_x, z) => z > 1.9 ? 1 : 0 };
    expect(f.traversal.proneSurface(position, 0)).toBeUndefined();
    f.state.world = { heightAt: (x, z) => Math.abs(x) > 0.2 && z > 0.2 && z < 0.4 ? 0.16 : 0 };
    expect(f.traversal.proneSurface(position, 0)).toBeUndefined();

    f.state.world = { heightAt: () => 0 };
    f.state.structures = [{ id: 'wall', kind: 'wall', x: 0, y: 0, z: 1, level: 0, rotation: 0, open: false }];
    expect(f.traversal.proneSurface(position, 0)).toBeUndefined();
    f.state.structures = [];
    // Put the rear wall at z=1.95, across the extended prone body.
    // The old center z=1 instead spans the newly walkable central aisle.
    f.state.buildingRecords = [{ kind: 'storage', x: 0, y: 0, z: 3 }];
    expect(f.traversal.proneSurface(position, 0)).toBeUndefined();
    f.state.buildingRecords = [{ kind: 'storage', x: 0, y: 0, z: 1 }];
    expect(f.traversal.proneSurface(position, 0)).toBe(0);
    f.state.buildingRecords = [];
    f.state.serviceStation = station(-2.2, 0);
    expect(f.traversal.proneSurface(position, 0)).toBeUndefined();
    f.state.serviceStation = null;
    expect(f.traversal.proneSurface(position, 0)).toBe(0);
  });

  it.each(['driving', 'swimming', 'build mode', 'tool mode', 'blocked'] as const)(
    'clears pending prone but refuses entry when %s',
    reason => {
      const f = fixture();
      f.state.pronePending = true;
      if (reason === 'driving') f.state.driving = true;
      if (reason === 'swimming') f.state.swimming = true;
      if (reason === 'build mode') f.state.buildMode = true;
      if (reason === 'tool mode') f.state.toolMode = 'road';
      if (reason === 'blocked') f.state.blocked = true;
      f.traversal.enterProne();
      expect(f.state.pronePending).toBe(false);
      expect(f.state.prone).toBe(false);
      expect(f.state.previousInput.toArray()).toEqual([2, 3]);
      expect(f.toast).toHaveBeenCalledWith('Exit the current tool first');
      expect(f.saveGame).not.toHaveBeenCalled();
    },
  );

  it('leaves the player standing when the prone surface is blocked', () => {
    const f = fixture();
    f.state.pronePending = true;
    f.state.world = { heightAt: (_x, z) => z > 1.9 ? 1 : 0 };
    f.traversal.enterProne();
    expect(f.state.pronePending).toBe(false);
    expect(f.state.prone).toBe(false);
    expect(f.state.previousInput.toArray()).toEqual([2, 3]);
    expect(f.toast).toHaveBeenCalledWith('Not enough level space to lie down');
    expect(f.saveGame).not.toHaveBeenCalled();
  });
});
