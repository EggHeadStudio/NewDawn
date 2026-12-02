import type { LadderPoint } from '../ladder';
import { MAX_AIR_SECONDS, type DivingState } from '../diving';

export type LadderClimbState = { ladderId: string; anchor: LadderPoint; laneAlong: number; bottom: number };

export interface PlayerMotionState {
  playerVerticalVelocity: number;
  climbing: LadderClimbState | null;
  grounded: boolean;
  swimming: boolean;
  surfacing: boolean;
  diveStartTime: number;
  swimmingBlend: number;
  playerRunning: boolean;
  prone: boolean;
  pronePending: boolean;
  proneBlend: number;
  pendingGroundJump: number | null;
  crawlBlock: string | null;
  proneSlope: number;
  lastJumpPress: number;
  waterContact: boolean;
  rippleTimer: number;
}

export function createPlayerMotionState(): PlayerMotionState {
  return {
    playerVerticalVelocity: 0,
    climbing: null,
    grounded: true,
    swimming: false,
    surfacing: false,
    diveStartTime: 0,
    swimmingBlend: 0,
    playerRunning: false,
    prone: false,
    pronePending: false,
    proneBlend: 0,
    pendingGroundJump: null,
    crawlBlock: null,
    proneSlope: 0,
    lastJumpPress: -Infinity,
    waterContact: false,
    rippleTimer: 0,
  };
}

export function resetPlayerMotionForWorld(state: PlayerMotionState, divingState: DivingState) {
  state.prone = false;
  state.pronePending = false;
  state.proneBlend = 0;
  state.proneSlope = 0;
  state.lastJumpPress = -Infinity;
  state.swimming = false;
  state.grounded = true;
  state.playerVerticalVelocity = 0;
  state.climbing = null;
  state.swimmingBlend = 0;
  Object.assign(divingState, { diving: false, air: MAX_AIR_SECONDS });
  state.surfacing = false;
  state.diveStartTime = 0;
}
