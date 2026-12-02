import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Vector2, Vector3 } from 'three';
import type { RoofStyle, StructuralPiece } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import { createRoofState } from '../../game/roof-state';
import type { RoofAxis } from '../../roof';
import { installRoofControls, syncRoofControls } from './roof-controls';

class Control extends EventTarget {
  checked = false;
  value = '';
}

function fixture() {
  const elements = new Map(['autoOrient', 'autoRoof', 'roofStyle', 'roofAxis', 'applyRoof', 'tileRoof']
    .map(id => [`#${id}`, new Control()]));
  vi.stubGlobal('document', { querySelector: (selector: string) => elements.get(selector) });
  const control = (id: string) => elements.get(`#${id}`)!;
  const calls: string[] = [];
  const input = createConstructionInputState();
  input.buildKind = 'floor';
  const selected: StructuralPiece = { id: 'selection', kind: 'floor', x: 0, z: 0, y: 0, level: 0, rotation: 0, open: false };
  const state = { blocked: false };
  const deps = {
    input,
    buildPreview: { ghost: new Group() as Group | null },
    buildAim: new Vector2(0, 0),
    buildTarget: new Vector3(0, 2.4, 0),
    structures: [] as StructuralPiece[],
    mineralInventory: { clay: 2, coal: 1 },
    autoRoof: false,
    roofStyle: 'gable' as RoofStyle,
    roofAxis: 'auto' as RoofAxis,
    gameplayBlocked: () => state.blocked,
    updateBuildTarget: (x: number, z: number) => calls.push(`target:${x},${z}`),
    updatePlacement: () => calls.push('placement'),
    selectedPiece: () => selected,
    reconcileRoofs: (piece: StructuralPiece) => { calls.push(`reconcile:${piece.id}`); return 'Roof ready'; },
    refreshConstruction: () => calls.push('refresh'),
    updateResources: (retry?: boolean) => calls.push(`resources:${retry}`),
    toast: (message: string) => calls.push(`toast:${message}`),
    saveGame: async (notify: boolean) => { calls.push(`save:${notify}`); return true; },
  };
  installRoofControls(deps);
  return { control, calls, input, deps, state };
}

afterEach(() => vi.unstubAllGlobals());

describe('roof controls', () => {
  it('synchronizes controls to the current roof settings', () => {
    const f = fixture();
    const state = createRoofState();
    state.autoRoof = false;
    state.roofStyle = 'single';
    state.roofAxis = 'z';
    syncRoofControls(state);
    expect(f.control('autoRoof').checked).toBe(false);
    expect(f.control('roofStyle').value).toBe('single');
    expect(f.control('roofAxis').value).toBe('z');
    expect(f.calls).toEqual([]);
  });

  it('updates orientation and persists roof settings with the original callback order', () => {
    const f = fixture();
    f.input.manualBuildOrientation = true;
    f.control('autoOrient').dispatchEvent(new Event('click'));
    expect(f.input.manualBuildOrientation).toBe(false);
    expect(f.calls).toEqual(['target:0,0', 'placement']);

    f.calls.length = 0;
    f.control('autoRoof').checked = true;
    f.control('autoRoof').dispatchEvent(new Event('change'));
    expect(f.deps.autoRoof).toBe(true);
    expect(f.calls).toEqual(['reconcile:selection', 'refresh', 'resources:undefined', 'toast:Roof ready', 'save:false']);

    f.calls.length = 0;
    f.control('roofStyle').value = 'single';
    f.control('roofStyle').dispatchEvent(new Event('change'));
    f.control('roofAxis').value = 'z';
    f.control('roofAxis').dispatchEvent(new Event('change'));
    expect([f.deps.roofStyle, f.deps.roofAxis]).toEqual(['single', 'z']);
    expect(f.calls).toEqual(['save:false', 'save:false']);
  });

  it('tiles the aimed roof once and does not spend when it is already tiled or gameplay is blocked', () => {
    const f = fixture();
    const roof: StructuralPiece = { id: 'roof', kind: 'roof', x: 0, z: 0, y: 2.4, level: 0, rotation: 0, open: false };
    f.deps.structures.push(roof);
    f.control('tileRoof').dispatchEvent(new Event('click'));
    expect(roof.roofCover).toBe('clay');
    expect(f.deps.mineralInventory).toEqual({ clay: 0, coal: 0 });
    expect(f.calls).toEqual(['refresh', 'resources:false', 'toast:Roof tiled · 2 clay and 1 coal', 'save:false']);

    f.calls.length = 0;
    f.control('tileRoof').dispatchEvent(new Event('click'));
    expect(f.calls).toEqual(['toast:Roof already tiled']);
    f.calls.length = 0;
    f.state.blocked = true;
    f.control('tileRoof').dispatchEvent(new Event('click'));
    f.control('applyRoof').dispatchEvent(new Event('click'));
    expect(f.calls).toEqual([]);
  });

  it('reports an invalid reshape without saving or changing structures', () => {
    const f = fixture();
    f.control('applyRoof').dispatchEvent(new Event('click'));
    expect(f.calls).toEqual(['toast:Aim inside an enclosed room']);
    expect(f.deps.structures).toEqual([]);
  });
});
