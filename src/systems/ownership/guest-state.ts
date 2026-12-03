import { isWorkerId, type WorkerId } from '../npc/workers';

export const SHELTER_STAY_SECONDS = 120;
export const SHELTER_TRUST = 70;

/** Stored on one owned floor, not on the actor: old saves need no migration. */
export interface ShelterGuest {
  workerId: WorkerId;
  shelteredSeconds: number;
  night?: number;
  welcomed?: true;
}

export function isShelterGuest(value: unknown): value is ShelterGuest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const guest = value as Record<string, unknown>;
  return isWorkerId(guest.workerId)
    && typeof guest.shelteredSeconds === 'number' && Number.isFinite(guest.shelteredSeconds)
    && guest.shelteredSeconds >= 0 && guest.shelteredSeconds <= SHELTER_STAY_SECONDS
    && (guest.night === undefined || (Number.isSafeInteger(guest.night) && (guest.night as number) >= 0))
    && (guest.welcomed === undefined || guest.welcomed === true)
    && (guest.shelteredSeconds === 0 || guest.night !== undefined)
    && (guest.welcomed !== true || guest.shelteredSeconds === SHELTER_STAY_SECONDS);
}
