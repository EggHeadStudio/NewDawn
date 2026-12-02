import { describe, expect, it } from 'vitest';
import { MAX_AIR_SECONDS } from '../diving';
import { createPlayerMotionState, resetPlayerMotionForWorld } from './player-motion';

describe('world reset for player motion', () => {
  it('resets movement and diving fields while retaining the other existing motion state', () => {
    const state = createPlayerMotionState();
    Object.assign(state, {
      prone: true, pronePending: true, proneBlend: 0.7, proneSlope: 0.2, lastJumpPress: 50,
      swimming: true, grounded: false, playerVerticalVelocity: -4,
      climbing: { ladderId: 'ladder', anchor: { x: 0, z: 0 }, laneAlong: 0, bottom: 0 },
      swimmingBlend: 0.9, surfacing: true, diveStartTime: 123,
      pendingGroundJump: 456, crawlBlock: 'wall', playerRunning: true, waterContact: true, rippleTimer: 0.4,
    });
    const dive = { diving: true, air: 2 };

    resetPlayerMotionForWorld(state, dive);

    expect(state).toMatchObject({
      prone: false, pronePending: false, proneBlend: 0, proneSlope: 0, lastJumpPress: -Infinity,
      swimming: false, grounded: true, playerVerticalVelocity: 0, climbing: null, swimmingBlend: 0,
      surfacing: false, diveStartTime: 0,
      pendingGroundJump: 456, crawlBlock: 'wall', playerRunning: true, waterContact: true, rippleTimer: 0.4,
    });
    expect(dive).toEqual({ diving: false, air: MAX_AIR_SECONDS });
  });
});
