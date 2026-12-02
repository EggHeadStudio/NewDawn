import type { LadderPoint } from '../ladder';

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
