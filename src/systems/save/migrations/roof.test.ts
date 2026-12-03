import { describe, expect, it } from 'vitest';
import { createRoofState, resetRoofSettings } from '../../../game/roof-state';
import { restoreRoofSettings } from './roof';

describe('roof settings restoration', () => {
  it('uses the legacy flat roof for older saves and the gable default for a new world', () => {
    const state = createRoofState();
    const pending = state.pendingRoofs;
    state.pendingRoofs.set('existing', { y: 1, level: 0 });
    restoreRoofSettings(state, {});
    expect([state.autoRoof, state.roofStyle, state.roofAxis]).toEqual([true, 'flat', 'auto']);
    expect(state.pendingRoofs).toBe(pending);
    expect(state.pendingRoofs.has('existing')).toBe(true);

    state.autoRoof = false;
    state.roofAxis = 'x';
    resetRoofSettings(state);
    expect([state.autoRoof, state.roofStyle, state.roofAxis]).toEqual([false, 'gable', 'auto']);
    expect(state.pendingRoofs).toBe(pending);
  });

  it('restores saved settings and copies requests using the existing roof key', () => {
    const state = createRoofState();
    const request = { y: 2.4, level: 1, style: 'single' as const };
    restoreRoofSettings(state, { autoRoof: false, roofStyle: 'single', roofAxis: 'z', pendingRoofs: [request] });
    expect([state.autoRoof, state.roofStyle, state.roofAxis]).toEqual([false, 'single', 'z']);
    expect(state.pendingRoofs.get('1:2.4000')).toEqual(request);
    expect(state.pendingRoofs.get('1:2.4000')).not.toBe(request);
  });
});
