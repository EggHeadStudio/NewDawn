import { Group, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { PlayerMotionState } from '../../game/player-motion';
import { planetDistanceMeters } from '../../planet';
import type { WorkerState } from '../npc/workers';
import { createInteractionHint, type InteractionHintDependencies } from './hint';
import type { InteractionBuilding } from './interact';

function actor(x: number) {
  const result = new Group();
  result.position.x = x;
  return result;
}

function fixture() {
  const label = { textContent: '' };
  vi.stubGlobal('document', {
    querySelector(selector: string) {
      if (selector !== '#actionB span') throw new Error(`Unexpected selector ${selector}`);
      return label;
    },
  });
  const worker: WorkerState = {
    id: 'aino', name: 'Aino', appearanceSeed: 1, x: 0, z: 0,
    hunger: 0, carrying: 0, activity: 'resting',
  };
  const playerMotion: Pick<PlayerMotionState, 'climbing'> = { climbing: null };
  const state = {
    driving: false, buildMode: false, toolMode: 'normal' as InteractionHintDependencies['toolMode'],
    playerMotion,
    structures: [] as StructuralPiece[],
    buildingRecords: [] as InteractionBuilding[],
    player: actor(0), vehicle: actor(100), npc: actor(100),
    post: undefined as { record: { lit: boolean }; distance: number } | undefined,
    station: Infinity, worker: undefined as { state: WorkerState } | undefined,
  };
  const trace: Array<string | undefined> = [];
  const deps: InteractionHintDependencies = {
    get driving() { return state.driving; },
    get buildMode() { return state.buildMode; },
    get toolMode() { return state.toolMode; },
    get playerMotion() { return state.playerMotion; },
    get structures() { return state.structures; },
    get buildingRecords() { return state.buildingRecords; },
    get player() { return state.player; },
    get vehicle() { return state.vehicle; },
    get npc() { return state.npc; },
    nearestPost: () => state.post,
    stationDistance: function (this: unknown) {
      expect(this).toBeUndefined();
      return state.station;
    },
    nearestWorker: () => state.worker,
    worldDistance: (a: Vector3, b: Vector3) => Math.hypot(planetDistanceMeters(a, b), a.y - b.y),
    setJumpLabel: () => { trace.push('jump'); },
    updateGatherHint: dt => { trace.push(`gather:${dt}`); },
    updateCameraHint: action => { trace.push(action); },
  };
  return { state, trace, label, worker, update: createInteractionHint(deps) };
}

afterEach(() => vi.unstubAllGlobals());

describe('contextual interaction hints', () => {
  it('only updates during normal player control and retains callback ordering', () => {
    const f = fixture();
    for (const guard of ['driving', 'buildMode'] as const) {
      f.state[guard] = true;
      f.update(0.2);
      f.state[guard] = false;
    }
    f.state.toolMode = 'remove';
    f.update(0.2);
    expect(f.trace).toEqual([]);
    f.state.toolMode = 'normal';
    f.update(0.2);
    expect(f.trace).toEqual(['jump', 'gather:0.2', undefined]);
    expect(f.label.textContent).toBe('Interact');
  });

  it('keeps target priority, hatch state and worker names in the action and camera hints', () => {
    const f = fixture();
    f.state.post = { record: { lit: false }, distance: 1 };
    f.update(0.1);
    expect(f.label.textContent).toBe('Light torch');
    expect(f.trace.at(-1)).toBe('Light torch');
    f.state.post.record.lit = true;
    f.update(0.1);
    expect(f.label.textContent).toBe('Extinguish torch');
    f.state.station = 0.5;
    f.update(0.1);
    expect(f.label.textContent).toBe('Service station');
    f.state.station = Infinity;
    f.state.buildingRecords = [{ kind: 'storage', x: 0.5, z: 0 }];
    f.update(0.1);
    expect(f.label.textContent).toBe('Storage');
    f.state.buildingRecords = [];
    f.state.post = undefined;
    const hatch: StructuralPiece = { id: 'hatch', kind: 'hatch', x: 0.5, y: 0, z: 0, level: 0, rotation: 0, open: false };
    f.state.structures = [hatch];
    f.update(0.1);
    expect(f.label.textContent).toBe('Open hatch');
    hatch.open = true;
    f.update(0.1);
    expect(f.label.textContent).toBe('Close hatch');
    f.state.structures = [];
    f.state.worker = { state: f.worker };
    f.update(0.1);
    expect(f.label.textContent).toBe('Aino');
    expect(f.trace.at(-1)).toBe('Aino');
    f.state.playerMotion.climbing = { ladderId: 'ladder', anchor: { x: 0, y: 0, z: 0 }, laneAlong: 0, bottom: 0 };
    f.update(0.1);
    expect(f.label.textContent).toBe('Climbing');
    expect(f.trace.at(-1)).toBe('Climbing');
  });

  it('retains the strict tie behavior between a post and Storage', () => {
    const f = fixture();
    const storage = { kind: 'storage', x: 1, z: 0 };
    f.state.buildingRecords = [storage];
    f.state.post = { record: { lit: false }, distance: planetDistanceMeters(storage, f.state.player.position) };
    f.update(0.1);
    expect(f.label.textContent).toBe('Interact');
    expect(f.trace.at(-1)).toBeUndefined();
  });
});
