import { describe, expect, it } from 'vitest';
import { defaultAppearance } from './appearance';
import { damageAutonomousNpc, newAutonomousNpc, recruitAutonomousNpc } from './systems/npc/workers';
import { FLOOR_HEIGHT, type StructuralPiece } from './construction';
import {
  claimResidence, giftResidence, inspectResidenceOwnership, reconcileResidenceOwnership, vacateDeadOwner,
} from './systems/ownership/residence-ownership';
import { residenceMarkerLocation } from './systems/ownership/residential-markers';
import { indexResidentialShelter, inspectIndexedResidentialShelter, inspectResidentialShelter } from './systems/ownership/residential-shelter';
import { isSaveData } from './save';
import { advanceShelterGuestStay, inviteShelterGuest } from './systems/ownership/guest-stays';
import { emptyMinerals } from './economy';
import { planetPositionToGeographic } from './planet';

const inside = { x: 0, y: 2.18, z: 0 };

function room(prefix = '', x = 0): StructuralPiece[] {
  const piece = (id: string, kind: StructuralPiece['kind'], dx: number, z: number, rotation: 0 | 1 = 0) =>
    ({ id: prefix + id, kind, x: x + dx, z, y: 2, level: 0, rotation, open: false });
  return [
    piece('floor', 'floor', 0, 0), piece('roof', 'roof', 0, 0),
    piece('north', 'wall', 0, -1), piece('west', 'wall', -1, 0, 1),
    piece('east', 'wall', 1, 0, 1), piece('frame', 'doorframe', 0, 1),
    piece('door', 'door', 0, 1),
  ];
}

describe('residential ownership', () => {
  it('round-trips an optional invitation and partial overnight progress through real save validation', () => {
    const pieces = room(), aino = newAutonomousNpc(1847, 0, 0);
    claimResidence(pieces, inside);
    expect(inviteShelterGuest(pieces, inside, aino).status).toBe('invited');
    advanceShelterGuestStay(pieces, aino, inside, { day: 1, minute: 1320 }, 1, true);
    const saved = {
      version: 12, seed: 1847, outfit: 'ember', appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: inside, npc: { x: -4, z: 2 }, vehicle: { x: 8, z: 4 },
      resources: { wood: 3, stone: 2, food: 3, water: 3 }, buildings: [], terrain: {},
      calendar: { minute: 1320, day: 1 }, structures: pieces, autonomousNpc: aino,
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      roads: [], paint: [], atlas: { explored: [], markers: [], zoom: 4, centerLatitude: 0, centerLongitude: 0, level: 'world' },
      planetPositions: {
        player: planetPositionToGeographic(inside.x, inside.z),
        vehicle: planetPositionToGeographic(8, 4),
      },
    };
    const restored = JSON.parse(JSON.stringify(saved));
    expect(isSaveData(restored)).toBe(true);
    expect(restored.structures[0].shelterGuest).toEqual({ workerId: 'aino', shelteredSeconds: 1, night: 1 });
    restored.structures[0].shelterGuest.shelteredSeconds = -1;
    expect(isSaveData(restored)).toBe(false);
  });
  it('recognizes a metal door as a secure residence entrance', () => {
    const pieces = room();
    const door = pieces.find(piece => piece.kind === 'door')!;
    door.kind = 'metalDoor';
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', residence: { secure: true } });
    door.open = true;
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', residence: { secure: false } });
  });

  it('recognizes a complete legacy house, claims it and checks door security afresh', () => {
    const pieces = room();
    const index = indexResidentialShelter(pieces);
    expect(index.status).toBe('ready');
    if (index.status !== 'ready') throw new Error('Expected a valid residential index');
    expect(inspectIndexedResidentialShelter(index.index, inside)).toEqual(inspectResidentialShelter(pieces, inside));
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', owner: null });
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    pieces.find(piece => piece.id === 'door')!.open = true;
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({
      status: 'complete', owner: 'player', residence: { secure: false },
    });
    expect(claimResidence(pieces, inside).status).toBe('already-owned');
  });

  it('places an exterior owner marker on a solid wall near the entrance', () => {
    const pieces = room();
    const indexed = indexResidentialShelter(pieces);
    const property = inspectResidenceOwnership(pieces, inside);
    if (indexed.status !== 'ready' || property.status !== 'complete') throw new Error('Expected a complete house');
    const marker = residenceMarkerLocation(indexed.index, property.residence);
    expect(marker).toBeDefined();
    expect(marker!.z).toBe(0);
    expect(Math.abs(marker!.x)).toBeGreaterThan(1);
    expect(Math.sin(marker!.rotation)).toBeCloseTo(Math.sign(marker!.x));
  });

  it('rejects missing floors, roof, wall, installed doors and glazing without mutation', () => {
    const window = room().map(piece => piece.id === 'west' ? { ...piece, kind: 'windowframe' as const } : piece);
    for (const pieces of [
      room().filter(piece => piece.id !== 'floor'),
      room().filter(piece => piece.id !== 'roof'),
      room().filter(piece => piece.id !== 'north'),
      room().filter(piece => piece.id !== 'door'),
      window,
      [...room(), { ...room()[0] }],
    ]) {
      const before = JSON.stringify(pieces);
      expect(claimResidence(pieces, inside).status).not.toBe('claimed');
      expect(JSON.stringify(pieces)).toBe(before);
    }
  });

  it('gifts only to a living, non-hostile person inside and makes a hungry trusted worker recruitable', () => {
    const pieces = room();
    const aino = newAutonomousNpc(1847, 0, 0);
    aino.hunger = 0;
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    expect(giftResidence(pieces, inside, aino, { ...inside, z: 2 }).status).toBe('recipient-not-inside');
    aino.grudgeSeconds = 1;
    expect(giftResidence(pieces, inside, aino, inside).status).toBe('recipient-refused');
    expect(recruitAutonomousNpc(aino)).toBe(false);
    aino.grudgeSeconds = 0;
    expect(giftResidence(pieces, inside, aino, inside)).toMatchObject({ status: 'gifted', trust: 70 });
    expect(recruitAutonomousNpc(aino)).toBe(true);
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', owner: 'aino' });
    expect(claimResidence(pieces, inside).status).toBe('owned-by-someone-else');
  });

  it('keeps damaged ownership, vacates only the deceased owner and allows reclamation after repair', () => {
    const pieces = room();
    const aino = newAutonomousNpc(1847, 0, 0);
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    expect(giftResidence(pieces, inside, aino, inside).status).toBe('gifted');
    const roof = pieces.splice(pieces.findIndex(piece => piece.id === 'roof'), 1)[0];
    expect(claimResidence(pieces, inside).status).toBe('not-residence');
    expect(vacateDeadOwner(pieces, aino)).toBe(false);
    damageAutonomousNpc(aino, 100);
    expect(vacateDeadOwner(pieces, aino)).toBe(true);
    pieces.push(roof);
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', owner: 'vacant' });
    expect(claimResidence(pieces, inside).status).toBe('claimed');
  });

  it('extends ownership over complete adjoining floor cells and refuses conflicting homes', () => {
    const pieces = room();
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    const extra = room('next-', 2).filter(piece => piece.id !== 'next-west');
    pieces.splice(pieces.findIndex(piece => piece.id === 'east'), 1);
    pieces.push(...extra);
    expect(reconcileResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', owner: 'player' });
    expect(pieces.find(piece => piece.id === 'next-floor')?.owner).toBe('player');
    pieces.find(piece => piece.id === 'next-floor')!.owner = 'leena';
    const before = JSON.stringify(pieces);
    expect(inspectResidenceOwnership(pieces, inside).status).toBe('conflict');
    expect(reconcileResidenceOwnership(pieces, inside).status).toBe('conflict');
    expect(JSON.stringify(pieces)).toBe(before);
  });

  it('treats rooms connected by doors as one property without counting an internal open door as exposed', () => {
    const first = room(), second = room('next-', 2).filter(piece => piece.id !== 'next-west');
    const shared = first.find(piece => piece.id === 'east')!;
    shared.kind = 'doorframe';
    const pieces = [...first, ...second, { ...shared, id: 'shared-door', kind: 'door' as const, open: true }];
    const aino = newAutonomousNpc(1847, 2, 0);
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    expect(giftResidence(pieces, inside, aino, { ...inside, x: 2 }).status).toBe('gifted');
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({
      status: 'complete', owner: 'aino', residence: { secure: true },
    });
    pieces.find(piece => piece.id === 'door')!.open = true;
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ residence: { secure: false } });
  });

  it('distinguishes installed openings and open hatches from a sealed house', () => {
    const pieces = room();
    const west = pieces.find(piece => piece.id === 'west')!;
    west.kind = 'windowframe';
    expect(inspectResidentialShelter(pieces, inside)).toMatchObject({ status: 'not-residence', reason: 'missing-glazing' });
    pieces.push({ ...west, id: 'window', kind: 'window' });
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', residence: { secure: true } });
    pieces.find(piece => piece.id === 'window')!.kind = 'reinforcedWindow';
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', residence: { secure: true } });
    const roof = pieces.find(piece => piece.id === 'roof')!;
    pieces.splice(pieces.indexOf(roof), 1, {
      ...roof, id: 'hatch', kind: 'hatch', y: roof.y + FLOOR_HEIGHT, level: 1, open: true,
    });
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ status: 'complete', residence: { secure: false } });
  });

  it('vacates every home of the deceased without changing another owner', () => {
    const pieces = [...room(), ...room('far-', 10), ...room('other-', 20)];
    const aino = newAutonomousNpc(1847, 0, 0);
    const leena = { id: 'leena' as const, health: 100, trust: 30 };
    for (const x of [0, 10]) {
      const position = { ...inside, x };
      expect(claimResidence(pieces, position).status).toBe('claimed');
      expect(giftResidence(pieces, position, aino, position).status).toBe('gifted');
    }
    const other = { ...inside, x: 20 };
    expect(claimResidence(pieces, other).status).toBe('claimed');
    expect(giftResidence(pieces, other, leena, other).status).toBe('gifted');
    damageAutonomousNpc(aino, 100);
    expect(vacateDeadOwner(pieces, aino)).toBe(true);
    expect(inspectResidenceOwnership(pieces, inside)).toMatchObject({ owner: 'vacant' });
    expect(inspectResidenceOwnership(pieces, { ...inside, x: 10 })).toMatchObject({ owner: 'vacant' });
    expect(inspectResidenceOwnership(pieces, other)).toMatchObject({ owner: 'leena' });
  });

  it('accepts old saves and rejects malformed owners or trust values', () => {
    const pieces = room();
    const aino = newAutonomousNpc(1847, 0, 0);
    const legacy = {
      version: 7, seed: 1847, outfit: 'ember', appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: inside, npc: { x: -4, z: 2 }, vehicle: { x: 8, z: 4 },
      resources: { wood: 3, stone: 2, food: 3, water: 3 }, buildings: [], terrain: {},
      calendar: { minute: 360, day: 1 }, structures: pieces, autonomousNpc: aino,
    };
    expect(isSaveData(JSON.parse(JSON.stringify(legacy)))).toBe(true);
    expect(claimResidence(pieces, inside).status).toBe('claimed');
    expect(giftResidence(pieces, inside, aino, inside).status).toBe('gifted');
    const restored = JSON.parse(JSON.stringify(legacy));
    expect(isSaveData(restored)).toBe(true);
    expect(inspectResidenceOwnership(restored.structures, inside)).toMatchObject({ owner: 'aino' });
    expect(restored.autonomousNpc.trust).toBe(70);
    for (const invalid of ['', 'unknown-person', 'wanderer-0', 'wanderer-63', 3, null]) {
      expect(isSaveData({ ...legacy, structures: pieces.map(piece =>
        piece.id === 'floor' ? { ...piece, owner: invalid } : piece) })).toBe(false);
    }
    expect(isSaveData({ ...legacy, structures: pieces.map(piece =>
      piece.id === 'north' ? { ...piece, owner: 'player' } : piece) })).toBe(false);
    for (const invalid of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY, '70', null]) {
      expect(isSaveData({ ...legacy, autonomousNpc: { ...aino, trust: invalid } })).toBe(false);
      expect(isSaveData({ ...legacy, npcState: { recruited: false, job: 'idle', carrying: null, trust: invalid } })).toBe(false);
    }
  });
});
