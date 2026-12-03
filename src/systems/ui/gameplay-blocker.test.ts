import { describe, expect, it, vi } from 'vitest';
import { createGameplayBlocker } from './gameplay-blocker';

const panels = [
  '#buildPanel', '#craftPanel', '#smelterPanel', '#storagePanel', '#stationPanel',
  '#npcPanel', '#ainoPanel', '#residencePanel', '#updatePanel', '#atlasPanel', '#roofConfirm',
];

function fixture() {
  const session = { paused: false, updatePending: false };
  const state: { barrier: Promise<void> | null; openPanel: string | null } = { barrier: null, openPanel: null };
  const queryPanel = vi.fn((selector: string) => ({
    classList: { contains: (className: string) => className === 'hidden' && selector !== state.openPanel },
  }));
  const blocked = createGameplayBlocker({
    session, get residenceSaveBarrier() { return state.barrier; }, queryPanel,
  });
  return { session, state, queryPanel, blocked };
}

describe('gameplay blocker', () => {
  it('allows gameplay when no modal or transaction is active', () => {
    expect(fixture().blocked()).toBe(false);
  });

  it.each(panels)('blocks gameplay while %s is open', panel => {
    const f = fixture();
    f.state.openPanel = panel;
    expect(f.blocked()).toBe(true);
  });

  it('blocks immediately for pause, update or an outstanding residence save', () => {
    const f = fixture();
    f.session.paused = true;
    expect(f.blocked()).toBe(true);
    f.session.paused = false;
    f.session.updatePending = true;
    expect(f.blocked()).toBe(true);
    f.session.updatePending = false;
    f.state.barrier = Promise.resolve();
    expect(f.blocked()).toBe(true);
    expect(f.queryPanel).not.toHaveBeenCalled();
  });
});
