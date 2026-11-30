export const MAX_AIR_SECONDS = 30;
export const DROWNING_DAMAGE_PER_SECOND = 4;

export interface DivingState {
  diving: boolean;
  air: number;
}

export interface DiveSaveFingerprint {
  seed: number;
  player: { x: number; y?: number; z: number };
  calendar: { day: number; minute: number };
  health?: number;
  diving?: DivingState;
}

export function diveSaveFingerprint(save: DiveSaveFingerprint) {
  return JSON.stringify([save.seed, save.player.x, save.player.y, save.player.z,
    save.calendar.day, save.calendar.minute, save.health, save.diving?.diving, save.diving?.air]);
}

export function recoverDiveVitals(save: DiveSaveFingerprint, value: unknown) {
  if (!save.diving?.diving || !value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.fingerprints) || !record.fingerprints.includes(diveSaveFingerprint(save))
    || typeof record.air !== 'number' || !Number.isFinite(record.air) || record.air < 0 || record.air > MAX_AIR_SECONDS
    || typeof record.health !== 'number' || !Number.isFinite(record.health) || record.health < 0 || record.health > 100) return false;
  save.diving.air = Math.min(save.diving.air, record.air);
  save.health = Math.min(save.health ?? 100, record.health);
  return true;
}

export function isDivingState(value: unknown): value is DivingState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  return typeof state.diving === 'boolean' && typeof state.air === 'number'
    && Number.isFinite(state.air) && state.air >= 0 && state.air <= MAX_AIR_SECONDS;
}

export function advanceAir(state: DivingState, underwater: boolean, activeSeconds: number) {
  if (!underwater) {
    state.air = MAX_AIR_SECONDS;
    return 0;
  }
  if (!Number.isFinite(activeSeconds) || activeSeconds <= 0) return 0;
  const withoutAir = Math.max(0, activeSeconds - state.air);
  state.air = Math.max(0, state.air - activeSeconds);
  return withoutAir * DROWNING_DAMAGE_PER_SECOND;
}

export function constrainSwimHeight(from: number, proposed: number, bottom: number, surface: number,
  barriers: readonly { bottom: number; top: number }[]) {
  let next = Math.max(bottom + 0.3, Math.min(surface, proposed));
  for (const barrier of barriers) {
    if (from + 0.3 <= barrier.bottom && next + 0.3 > barrier.bottom) next = Math.min(next, barrier.bottom - 0.3);
    if (from - 0.3 >= barrier.top && next - 0.3 < barrier.top) next = Math.max(next, barrier.top + 0.3);
  }
  return next;
}
