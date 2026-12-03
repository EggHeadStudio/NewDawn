import { describe, expect, it, vi } from 'vitest';
import { isStructuralPiece, type StructuralPiece } from '../../construction';
import { newAutonomousNpc, recruitAutonomousNpc } from '../npc/workers';
import { giftResidence } from './residence-ownership';
import { SHELTER_STAY_SECONDS } from './guest-state';
import { advanceShelterGuestStay, createShelterGuestRuntime, invitedShelterDestination, inviteShelterGuest, safeShelterDestination } from './guest-stays';

const inside = { x: 0, y: 2.18, z: 0 };
function home(): StructuralPiece[] {
  const piece = (id: string, kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id, kind, x, z, y: 2, level: 0, rotation, open: false });
  return [
    { ...piece('floor', 'floor', 0, 0), owner: 'player' }, piece('roof', 'roof', 0, 0),
    piece('north', 'wall', 0, -1), piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 1, 0, 1),
    piece('frame', 'doorframe', 0, 1), piece('door', 'door', 0, 1),
  ];
}
function fixture() {
  const pieces = home();
  const worker = newAutonomousNpc(1847, 0, 0);
  worker.hunger = 0;
  expect(inviteShelterGuest(pieces, inside, worker).status).toBe('invited');
  return { pieces, worker };
}
function night(pieces: StructuralPiece[], worker: ReturnType<typeof newAutonomousNpc>, seconds = SHELTER_STAY_SECONDS) {
  for (let i = 0; i < seconds; i++) advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 300 }, 1, true);
}

describe('saved shelter invitations', () => {
  it('reserves one owned home without requiring a follower or changing ownership/orders/trust/resources', () => {
    const { pieces, worker } = fixture();
    expect(worker.order).toBeUndefined();
    expect(worker.trust).toBeUndefined();
    expect(pieces[0]).toMatchObject({ owner: 'player', shelterGuest: { workerId: 'aino', shelteredSeconds: 0 } });
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('already-invited');
    expect(invitedShelterDestination(pieces, worker, () => true)).toEqual({
      ...inside, floorId: 'floor', invitationFloorId: 'floor',
    });
    const verify = vi.fn(() => false);
    expect(invitedShelterDestination(pieces, worker, verify)).toBeUndefined();
    expect(verify).toHaveBeenCalledOnce();
  });

  it('refuses dead, hostile and following guests, damaged/open shells and unowned or occupied homes', () => {
    const pieces = home(), worker = newAutonomousNpc(1847, 0, 0);
    worker.health = 0;
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('guest-refused');
    worker.health = 100; worker.grudgeSeconds = 1;
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('guest-refused');
    worker.grudgeSeconds = 0; worker.order = 'follow';
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('guest-refused');
    worker.order = 'stay'; pieces[6].open = true;
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('unsafe-shelter');
    pieces[6].open = false; pieces[0].owner = 'vacant';
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('not-player-owned');
    pieces[0].owner = 'player';
    expect(inviteShelterGuest(pieces, inside, worker).status).toBe('invited');
    expect(inviteShelterGuest(pieces, inside, { ...worker, id: 'leena' }).status).toBe('shelter-occupied');
    pieces.splice(1, 1);
    expect(invitedShelterDestination(pieces, worker, () => true)).toBeUndefined();
  });

  it('validates optional saved fields without changing valid legacy pieces', () => {
    const { pieces } = fixture();
    expect(home().every(isStructuralPiece)).toBe(true);
    expect(pieces.every(isStructuralPiece)).toBe(true);
    for (const guest of [
      null, { workerId: 'taru', shelteredSeconds: 0 }, { workerId: 'aino', shelteredSeconds: NaN },
      { workerId: 'aino', shelteredSeconds: -1 }, { workerId: 'aino', shelteredSeconds: 121, night: 1 },
      { workerId: 'aino', shelteredSeconds: 1 }, { workerId: 'aino', shelteredSeconds: 0, night: -1 },
      { workerId: 'aino', shelteredSeconds: 0, welcomed: true },
    ]) expect(isStructuralPiece({ ...pieces[0], shelterGuest: guest })).toBe(false);
    expect(isStructuralPiece({ ...pieces[0], owner: 'aino' })).toBe(false);
    expect(isStructuralPiece({ ...pieces[1], shelterGuest: pieces[0].shelterGuest })).toBe(false);
  });

  it('offers an owned closed home as refuge without re-admitting its owner or changing a follow order', () => {
    const pieces = home(), worker = newAutonomousNpc(1847, 0, 0);
    pieces[0].owner = 'aino';
    worker.order = 'follow';
    expect(safeShelterDestination(pieces, worker, () => true)).toEqual({ ...inside, floorId: 'floor' });
    expect(worker.order).toBe('follow');
    pieces[6].open = true;
    expect(safeShelterDestination(pieces, worker, () => true)).toBeUndefined();
  });

  it('removes temporary invitations when gifting and obeys the optional admission hook before mutation', () => {
    const { pieces, worker } = fixture();
    const before = structuredClone(pieces);
    const canSettle = vi.fn(() => false);
    expect(giftResidence(pieces, inside, worker, inside, { canSettle }).status).toBe('admission-refused');
    expect(canSettle).toHaveBeenCalledWith('aino', inside);
    expect(pieces).toEqual(before);
    expect(worker.trust).toBeUndefined();
    expect(giftResidence(pieces, inside, worker, inside).status).toBe('gifted');
    expect(pieces[0].shelterGuest).toBeUndefined();
    expect(pieces[0].owner).toBe('aino');
  });
});

describe('real active overnight guest stays', () => {
  it('preserves partial night progress on reload and rewards trust only inside the safe home at dawn', () => {
    const f = fixture();
    expect(recruitAutonomousNpc(f.worker)).toBe(false);
    night(f.pieces, f.worker, 60);
    const pieces: StructuralPiece[] = JSON.parse(JSON.stringify(f.pieces));
    const worker = structuredClone(f.worker);
    expect(pieces[0].shelterGuest?.shelteredSeconds).toBe(60);
    night(pieces, worker, 60);
    expect(worker.trust).toBeUndefined();
    expect(advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 360 }, 1, true))
      .toEqual({ changed: true, welcomed: true });
    expect(worker.trust).toBe(70);
    expect(worker.hunger).toBe(0);
    expect(worker.order).toBeUndefined();
    expect(recruitAutonomousNpc(worker)).toBe(true);
    worker.trust = 75;
    expect(advanceShelterGuestStay(pieces, worker, inside, { day: 3, minute: 360 }, 1, true).welcomed).toBe(false);
    expect(worker.trust).toBe(75);
    expect(pieces.every(isStructuralPiece)).toBe(true);
  });

  it.each(['outside', 'height', 'unsafe', 'open', 'following', 'dead', 'hostile', 'damaged'] as const)(
    'resets unearned progress when %s and grants nothing at dawn', condition => {
      const { pieces, worker } = fixture();
      night(pieces, worker);
      let point = inside;
      if (condition === 'outside') point = { ...inside, x: 2 };
      if (condition === 'height') point = { ...inside, y: 10 };
      if (condition === 'open') pieces[6].open = true;
      if (condition === 'following') worker.order = 'follow';
      if (condition === 'dead') worker.health = 0;
      if (condition === 'hostile') worker.grudgeSeconds = 1;
      if (condition === 'damaged') pieces.splice(1, 1);
      advanceShelterGuestStay(pieces, worker, point, { day: 2, minute: 359 }, 1, condition !== 'unsafe');
      expect(pieces[0].shelterGuest?.shelteredSeconds).toBe(0);
      expect(advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 360 }, 1, true).welcomed).toBe(false);
      expect(worker.trust).toBeUndefined();
    });

  it('does not count daytime, skipped days, offline time or incomplete nights', () => {
    const { pieces, worker } = fixture();
    advanceShelterGuestStay(pieces, worker, inside, { day: 1, minute: 600 }, 1, true);
    expect(pieces[0].shelterGuest?.shelteredSeconds).toBe(0);
    night(pieces, worker, 119);
    expect(advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 360 }, 1, true).welcomed).toBe(false);
    night(pieces, worker);
    expect(advanceShelterGuestStay(pieces, worker, inside, { day: 4, minute: 360 }, 1, true).welcomed).toBe(false);
    expect(() => advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 300 }, 120, true)).toThrow(RangeError);
    expect(worker.trust).toBeUndefined();
  });

  it('fails closed on duplicate or merged invitations rather than crediting two guests in one home', () => {
    const { pieces, worker } = fixture();
    night(pieces, worker, 10);
    pieces.push({ ...pieces[0], id: 'duplicate' });
    expect(invitedShelterDestination(pieces, worker, () => true)).toBeUndefined();
    expect(advanceShelterGuestStay(pieces, worker, inside, { day: 2, minute: 300 }, 1, true).changed).toBe(true);
    expect(pieces[0].shelterGuest?.shelteredSeconds).toBe(0);
    expect(worker.trust).toBeUndefined();
  });

  it('offers the parent ID lookup and bounded one-second updates while retaining live resettable references', () => {
    const f = fixture();
    let active = true;
    const visitor = vi.fn(() => active ? { person: f.worker, position: inside, safe: true } : undefined);
    const runtime = createShelterGuestRuntime({ get structures() { return f.pieces; }, visitor, canOccupy: () => true });
    expect(runtime.destinationFor('aino')?.floorId).toBe('floor');
    expect(runtime.destinationFor('not-a-person')).toBeUndefined();
    visitor.mockClear();
    for (let i = 0; i < 30; i++) runtime.update(1 / 30, { day: 2, minute: 300 });
    expect(visitor).toHaveBeenCalledOnce();
    expect(f.pieces[0].shelterGuest?.shelteredSeconds).toBe(1);
    active = false;
    runtime.update(1, { day: 2, minute: 300 });
    expect(f.pieces[0].shelterGuest?.shelteredSeconds).toBe(0);
    runtime.reset();
    expect(() => runtime.update(100, { day: 2, minute: 300 })).toThrow(RangeError);
  });
});
