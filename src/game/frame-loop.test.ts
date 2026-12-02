import { describe, expect, it, vi } from 'vitest';
import { createFrameLoop } from './frame-loop';

function fixture() {
  const state = { now: 1000, started: false, blocked: false, hidden: false };
  const events: string[] = [];
  const requestFrame = vi.fn((_callback: FrameRequestCallback) => { events.push('schedule'); });
  const renderCharacter = vi.fn((_now: number) => { events.push('character'); });
  const interruptPerformance = vi.fn(() => { events.push('interrupt'); });
  const updateAir = vi.fn((_elapsedSeconds: number) => { events.push('air'); });
  const recordPerformance = vi.fn((_now: number) => { events.push('record'); });
  const updateGame = vi.fn((_dt: number) => { events.push('update'); });
  const renderScene = vi.fn(() => { events.push('scene'); });
  const renderPerformance = vi.fn((_now: number) => { events.push('performance'); });
  const loop = createFrameLoop({
    get gameStarted() { return state.started; },
    now: () => state.now, requestFrame, gameplayBlocked: () => state.blocked, isHidden: () => state.hidden,
    renderCharacter, interruptPerformance, updateAir, recordPerformance, updateGame, renderScene, renderPerformance,
  });
  return { state, events, requestFrame, renderCharacter, interruptPerformance, updateAir, recordPerformance, updateGame, renderScene, renderPerformance, loop };
}

describe('frame loop', () => {
  it('renders but does not advance simulation before a game starts', () => {
    const f = fixture();
    f.loop.animate(1030);
    expect(f.requestFrame).toHaveBeenCalledExactlyOnceWith(f.loop.animate);
    expect(f.events).toEqual(['schedule', 'character', 'interrupt', 'scene']);
    expect(f.updateAir).not.toHaveBeenCalled();
    expect(f.updateGame).not.toHaveBeenCalled();
  });

  it('advances fixed steps in order and clears accumulated time when gameplay is blocked', () => {
    const f = fixture();
    f.state.started = true;
    f.loop.animate(1030);
    expect(f.updateAir).toHaveBeenLastCalledWith(0);
    expect(f.updateGame).not.toHaveBeenCalled();
    f.events.length = 0;
    f.loop.animate(1040);
    expect(f.events).toEqual(['schedule', 'character', 'air', 'record', 'update', 'scene', 'performance']);
    expect(f.updateAir).toHaveBeenLastCalledWith(0.01);
    expect(f.updateGame).toHaveBeenCalledExactlyOnceWith(1 / 30);

    f.state.blocked = true;
    f.loop.animate(1050);
    f.state.blocked = false;
    f.loop.animate(1060);
    expect(f.updateAir).toHaveBeenLastCalledWith(0);
    expect(f.updateGame).toHaveBeenCalledOnce();
    f.loop.animate(1085);
    expect(f.updateGame).toHaveBeenCalledTimes(2);
  });

  it('uses real elapsed time for air, clamps simulation catch-up, and resets the air clock', () => {
    const f = fixture();
    f.state.started = true;
    f.loop.animate(1010);
    f.loop.animate(3010);
    expect(f.updateAir).toHaveBeenLastCalledWith(2);
    expect(f.updateGame).toHaveBeenCalledOnce();
    expect(f.updateGame).toHaveBeenLastCalledWith(1 / 30);
    f.state.now = 5000;
    f.loop.resetFrameClock();
    f.loop.animate(5010);
    expect(f.updateAir).toHaveBeenLastCalledWith(0);
    expect(f.updateGame).toHaveBeenCalledTimes(2);
    f.state.hidden = true;
    f.loop.animate(5020);
    expect(f.interruptPerformance).toHaveBeenCalledOnce();
  });
});
