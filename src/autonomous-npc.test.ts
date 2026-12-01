import { describe, expect, it } from 'vitest';
import { EXTRA_WORKERS, AINO_GRUDGE_SECONDS, MAX_WANDERERS, advanceAutonomousNeeds, advanceReplacementDelay, chooseAutonomousActivity, damageAutonomousNpc, hitAutonomousNpc, isAdditionalPopulation, isAutonomousNpc, isReplacementLineage, isSecondSurvivor, isWandererId, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor, newWanderer, pendingFounders, recruitAutonomousNpc, workerDisplayName } from './systems/npc/workers';

describe('independent survivor state', () => {
  it('keeps legacy names while versioned identities affect real food and water decisions', () => {
    const legacy = newAdditionalWorker(1847, EXTRA_WORKERS[0], 0, 0);
    const generated = EXTRA_WORKERS.map((definition, index) => newAdditionalWorker(1847, definition, index, 0, true));
    const prepared = generated.find(person => person.generatedIdentity?.personality === 'prepared')!;
    const patient = generated.find(person => person.generatedIdentity?.personality === 'patient')!;
    expect(workerDisplayName(legacy)).toBe('Sini');
    expect(generated[0].name).toBe('Sini');
    expect(workerDisplayName(generated[0])).not.toBe('Sini');
    expect(isAdditionalPopulation(JSON.parse(JSON.stringify(generated)))).toBe(true);
    expect(isAdditionalPopulation([{ ...generated[0], name: 'Other' }])).toBe(false);
    expect(isAdditionalPopulation([{ ...generated[0], generatedIdentity: { ...generated[0].generatedIdentity, version: 2 } }])).toBe(false);
    for (const person of [legacy, prepared, patient]) {
      person.hunger = 55;
      person.thirst = 100;
      person.order = 'stay';
    }
    expect(chooseAutonomousActivity(legacy, 720, false, true, false, false)).toBe('eating');
    expect(chooseAutonomousActivity(prepared, 720, false, true, false, false)).toBe('eating');
    expect(chooseAutonomousActivity(patient, 720, false, true, false, false)).toBe('resting');
    for (const person of [prepared, patient]) { person.hunger = 100; person.thirst = 55; }
    expect(chooseAutonomousActivity(prepared, 720, false, false, false, true)).toBe('drinking');
    expect(chooseAutonomousActivity(patient, 720, false, false, false, true)).toBe('resting');
    patient.thirst = 30;
    expect(chooseAutonomousActivity(patient, 720, false, false, false, true)).toBe('drinking');
  });

  it('migrates only new founders once, retaining legacy partial lists and pending sites', () => {
    const all = EXTRA_WORKERS.map(item => item.id);
    const sini = newAdditionalWorker(1847, EXTRA_WORKERS[0], 4, 5);
    expect(new Set(all).size).toBe(8);
    expect(pendingFounders()).toEqual(all);
    expect(pendingFounders([sini], ['kaisa'])).toEqual(all.slice(1));
    expect(pendingFounders([], [])).toEqual(all.slice(2));
    expect(pendingFounders([sini], [], true)).toEqual([]);
    expect(pendingFounders([sini], ['kaisa', 'elias'], true)).toEqual(['kaisa', 'elias']);
    expect(pendingFounders([sini], ['sini'], true)).toEqual([]);
  });
  it('schedules a distinct, memoryless successor only after a death and preserves its lineage', () => {
    const parent = newAutonomousNpc(1847, 2, 3);
    parent.order = 'follow';
    parent.carrying = 2;
    expect(advanceReplacementDelay(parent, 90)).toBe(false);
    expect(parent.replacement).toBeUndefined();
    parent.health = 0;
    expect(advanceReplacementDelay(parent, 30)).toBe(false);
    expect(parent.replacement?.remaining).toBe(60);
    expect(advanceReplacementDelay(parent, 60)).toBe(true);
    const successor = newWanderer(1847, 1, parent.id, 9, 10);
    expect(successor).toMatchObject({ id: 'wanderer-1', name: 'Wanderer 1', replacementOf: 'aino',
      hunger: 100, thirst: 100, carrying: 0 });
    expect(successor.order).toBeUndefined();
    expect(successor.grudgeSeconds).toBeUndefined();
    expect(isAdditionalPopulation([successor])).toBe(true);
    expect(isReplacementLineage(parent, undefined, [successor])).toBe(false);
    parent.replacement!.successor = successor.id;
    expect(isReplacementLineage(parent, undefined, [successor])).toBe(true);
    expect(advanceReplacementDelay(parent, 90)).toBe(false);
    expect(parent).toMatchObject({ health: 0, carrying: 2, order: 'follow' });
    expect(isAdditionalPopulation([{ ...successor, name: 'Sini' }])).toBe(false);
    expect(isAdditionalPopulation([{ ...successor, replacementOf: 'unknown' }])).toBe(false);
    expect(isAutonomousNpc({ ...parent, replacement: { remaining: -1 } })).toBe(false);
    expect(isAutonomousNpc({ ...parent, replacement: { remaining: 5, successor: successor.id } })).toBe(false);
    expect(() => newWanderer(1847, 0, parent.id, 0, 0)).toThrow(RangeError);
    expect(() => newWanderer(1847, MAX_WANDERERS + 1, parent.id, 0, 0)).toThrow(RangeError);
    expect(() => advanceReplacementDelay(parent, Infinity)).toThrow(RangeError);
    expect(isWandererId(`wanderer-${MAX_WANDERERS}`)).toBe(true);
    for (const id of ['wanderer-0', 'wanderer-01', `wanderer-${MAX_WANDERERS + 1}`]) {
      expect(isWandererId(id)).toBe(false);
    }

    successor.health = 0;
    successor.replacement = { remaining: 0, successor: 'wanderer-2' };
    const next = newWanderer(1847, 2, successor.id, 11, 12);
    expect(isReplacementLineage(parent, undefined, [successor, next])).toBe(true);
    expect(isReplacementLineage(parent, undefined, [successor, { ...next, replacementOf: 'aino' }])).toBe(false);
    expect(isReplacementLineage(parent, undefined, [{ ...successor, replacementOf: next.id },
      { ...next, health: 0, replacement: { remaining: 0, successor: successor.id } }])).toBe(false);
  });
  it('advances living needs without changing cargo and leaves dead workers unchanged', () => {
    const npc = newAdditionalWorker(1847, EXTRA_WORKERS[0], 4, 5);
    npc.carrying = 2;
    advanceAutonomousNeeds(npc, 90);
    expect(npc.hunger).toBe(99);
    expect(npc.thirst).toBe(98.5);
    expect(npc.carrying).toBe(2);
    npc.hunger = 0.1;
    npc.thirst = 0.1;
    advanceAutonomousNeeds(npc, 90);
    expect(npc.hunger).toBe(0);
    expect(npc.thirst).toBe(0);
    npc.health = 0;
    npc.hunger = 40;
    npc.thirst = 50;
    advanceAutonomousNeeds(npc, 90);
    expect(npc).toMatchObject({ hunger: 40, thirst: 50, carrying: 2 });
    expect(() => advanceAutonomousNeeds(npc, -1)).toThrow(RangeError);
  });

  it('validates bounded unique additional identities and preserves worker combat and cargo', () => {
    const workers = EXTRA_WORKERS.map((definition, index) => newAdditionalWorker(1847, definition, index, 3));
    workers[0].carrying = 2;
    expect(recruitAutonomousNpc(workers[0])).toBe(true);
    for (let i = 0; i < 4; i++) expect(hitAutonomousNpc(workers[0])).toBe(true);
    const restored = JSON.parse(JSON.stringify(workers));
    expect(isAdditionalPopulation(restored)).toBe(true);
    expect(restored[0]).toMatchObject({ id: 'sini', health: 0, carrying: 2 });
    expect(isAdditionalPopulation([workers[0], workers[0]])).toBe(false);
    expect(isAdditionalPopulation([{ ...workers[0], name: 'Kaisa' }])).toBe(false);
    expect(isAdditionalPopulation([{ ...workers[0], carrying: 9 }])).toBe(false);
    expect(isAdditionalPopulation([...workers, workers[0]])).toBe(false);
    expect(isAdditionalPopulation([])).toBe(true);
  });
  it('gives the second worker a distinct stable identity and conservatively validates her state', () => {
    const aino = newAutonomousNpc(1847, 2, 3);
    const leena = newSecondSurvivor(1847, 4, 5);
    expect(leena.appearanceSeed).not.toBe(aino.appearanceSeed);
    expect(isSecondSurvivor(JSON.parse(JSON.stringify(leena)))).toBe(true);
    expect(isAutonomousNpc(leena)).toBe(false);
    expect(isSecondSurvivor(aino)).toBe(false);
    for (const invalid of [{ ...leena, carrying: 3 }, { ...leena, order: 'invalid' },
      { ...leena, health: -1 }, { ...leena, grudgeSeconds: Infinity }]) expect(isSecondSurvivor(invalid)).toBe(false);
    expect(isSecondSurvivor({ ...leena, order: 'follow', health: 75, grudgeSeconds: 30, activity: 'following' })).toBe(true);
    leena.carrying = 2;
    expect(chooseAutonomousActivity(leena, 720, false, true, true)).toBe('waiting');
    expect(chooseAutonomousActivity(leena, 720, true, true, true)).toBe('delivering');
    leena.carrying = 0;
    leena.hunger = 10;
    expect(chooseAutonomousActivity(leena, 720, true, true, true)).toBe('eating');
    expect(chooseAutonomousActivity(leena, 720, true, false, true)).toBe('waiting');
    leena.hunger = 80;
    expect(chooseAutonomousActivity(leena, 60, true, false, true)).toBe('resting');
  });
  it('prioritizes retained cargo, food, rest and only then gathering', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('gathering');
    expect(chooseAutonomousActivity(npc, 60, true, false, true)).toBe('resting');
    npc.hunger = 30;
    expect(chooseAutonomousActivity(npc, 60, true, true, true)).toBe('eating');
    npc.carrying = 2;
    expect(chooseAutonomousActivity(npc, 60, false, true, true)).toBe('eating');
    expect(chooseAutonomousActivity(npc, 60, true, true, true)).toBe('delivering');
    npc.carrying = 0;
    npc.hunger = 10;
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('waiting');
  });

  it('lets a hungry worker eat from a full store without losing undeliverable cargo', () => {
    for (const npc of [newAutonomousNpc(1847, 2, 3), newSecondSurvivor(1847, 4, 5)]) {
      npc.carrying = 2;
      npc.hunger = 10;
      expect(chooseAutonomousActivity(npc, 720, false, true, true)).toBe('eating');
      expect(chooseAutonomousActivity(npc, 720, false, false, true)).toBe('waiting');
      expect(chooseAutonomousActivity(npc, 720, true, true, true)).toBe('delivering');
      expect(npc.carrying).toBe(2);
    }
  });

  it('uses available water without losing cargo or inventing water', () => {
    const npc = newAdditionalWorker(1847, EXTRA_WORKERS[0], 4, 5);
    npc.thirst = 10;
    npc.carrying = 2;
    expect(chooseAutonomousActivity(npc, 720, false, false, true, true)).toBe('drinking');
    expect(chooseAutonomousActivity(npc, 720, false, false, false)).toBe('scouting');
    expect(chooseAutonomousActivity(npc, 720, true, false, true, true)).toBe('delivering');
    expect(isAdditionalPopulation(JSON.parse(JSON.stringify([{ ...npc, activity: 'drinking' }])))).toBe(true);
    expect(isAdditionalPopulation([{ ...npc, thirst: -1 }])).toBe(false);
    expect(isAdditionalPopulation([{ ...npc, thirst: Infinity }])).toBe(false);
  });

  it('preserves bounded personal food on old and new worker saves', () => {
    const worker = newAdditionalWorker(1847, EXTRA_WORKERS[0], 4, 5);
    expect(isAdditionalPopulation([worker])).toBe(true);
    expect(isAdditionalPopulation([{ ...worker, carrying: 2, inventory: { food: 1 } }])).toBe(true);
    for (const inventory of [{ food: -1 }, { food: 3 }, { food: 0.5 }, { food: Infinity }, {}, null]) {
      expect(isAdditionalPopulation([{ ...worker, inventory }])).toBe(false);
    }
    expect(isAdditionalPopulation([{ ...worker, inventory: { food: 1, water: 2 } }])).toBe(true);
    for (const water of [-1, 3, 0.5, Infinity, null]) {
      expect(isAdditionalPopulation([{ ...worker, inventory: { food: 1, water } }])).toBe(false);
    }
  });

  it('gathers without a store and explores with retained cargo, but waits when stores are full', () => {
    for (const npc of [newAutonomousNpc(1847, 2, 3), newSecondSurvivor(1847, 4, 5)]) {
      expect(chooseAutonomousActivity(npc, 720, false, false, false)).toBe('gathering');
      expect(chooseAutonomousActivity(npc, 720, false, false, true)).toBe('waiting');
      npc.carrying = 2;
      expect(chooseAutonomousActivity(npc, 720, false, false, false)).toBe('scouting');
      expect(chooseAutonomousActivity(npc, 720, false, false, true)).toBe('waiting');
      expect(chooseAutonomousActivity(npc, 60, false, false, false)).toBe('waiting');
      expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('delivering');
      npc.activity = 'scouting';
      expect(npc.id === 'aino' ? isAutonomousNpc(JSON.parse(JSON.stringify(npc)))
        : isSecondSurvivor(JSON.parse(JSON.stringify(npc)))).toBe(true);
    }
  });

  it('rejects invalid saved identities, cargo, positions and needs', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    expect(isAutonomousNpc(npc)).toBe(true);
    expect(isAutonomousNpc({ ...npc, y: 12.5 })).toBe(true);
    for (const invalid of [{ ...npc, id: 'taru' }, { ...npc, carrying: 3 },
      { ...npc, x: Infinity }, { ...npc, y: Infinity }, { ...npc, y: 10001 },
      { ...npc, hunger: -1 }, { ...npc, activity: 'unknown' }, { ...npc, order: 'unknown' }]) {
      expect(isAutonomousNpc(invalid)).toBe(false);
    }
  });

  it('can refuse recruitment, then preserves following orders and carried resources', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    npc.hunger = 25;
    npc.carrying = 2;
    expect(recruitAutonomousNpc(npc)).toBe(false);
    expect(npc.order).toBeUndefined();
    npc.hunger = 80;
    expect(recruitAutonomousNpc(npc)).toBe(true);
    expect(npc.order).toBe('stay');
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('resting');
    npc.order = 'follow';
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('following');
    const saved: unknown = JSON.parse(JSON.stringify(npc));
    expect(isAutonomousNpc(saved)).toBe(true);
    if (!isAutonomousNpc(saved)) throw new Error('NPC save rejected');
    expect(saved).toMatchObject({ order: 'follow', carrying: 2 });
    saved.hunger = 40;
    expect(chooseAutonomousActivity(saved, 720, true, true, true)).toBe('eating');
    saved.order = 'work';
    expect(chooseAutonomousActivity(saved, 720, true, true, true)).toBe('delivering');
  });

  it('remembers an attacker and preserves cargo and death through serialization', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    npc.order = 'follow';
    npc.carrying = 2;
    expect(hitAutonomousNpc(npc)).toBe(true);
    expect(npc).toMatchObject({ health: 75, grudgeSeconds: AINO_GRUDGE_SECONDS, carrying: 2, activity: 'waiting' });
    expect(npc.order).toBeUndefined();
    expect(recruitAutonomousNpc(npc)).toBe(false);
    const saved: unknown = JSON.parse(JSON.stringify(npc));
    expect(isAutonomousNpc(saved)).toBe(true);
    if (!isAutonomousNpc(saved)) throw new Error('NPC save rejected');
    expect(hitAutonomousNpc(saved)).toBe(true);
    expect(hitAutonomousNpc(saved)).toBe(true);
    expect(hitAutonomousNpc(saved)).toBe(true);
    expect(saved).toMatchObject({ health: 0, carrying: 2 });
    expect(hitAutonomousNpc(saved)).toBe(false);
    expect(recruitAutonomousNpc(saved)).toBe(false);
    expect(isAutonomousNpc(JSON.parse(JSON.stringify(saved)))).toBe(true);
    for (const invalid of [{ ...saved, health: -1 }, { ...saved, health: 101 }, { ...saved, grudgeSeconds: Infinity },
      { ...saved, grudgeSeconds: AINO_GRUDGE_SECONDS + 1 }]) expect(isAutonomousNpc(invalid)).toBe(false);
  });

  it('allows recruitment again when the surviving survivor no longer holds a grudge', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    hitAutonomousNpc(npc);
    npc.grudgeSeconds = 0;
    expect(recruitAutonomousNpc(npc)).toBe(true);
    expect(npc.health).toBe(75);
  });

  it('applies the same recruitment, attack and permanent death rules independently to Leena', () => {
    const aino = newAutonomousNpc(1847, 2, 3);
    const leena = newSecondSurvivor(1847, 4, 5);
    leena.carrying = 2;
    expect(recruitAutonomousNpc(leena)).toBe(true);
    leena.order = 'follow';
    expect(hitAutonomousNpc(leena)).toBe(true);
    expect(leena).toMatchObject({ health: 75, carrying: 2, grudgeSeconds: AINO_GRUDGE_SECONDS });
    expect(leena.order).toBeUndefined();
    expect(recruitAutonomousNpc(leena)).toBe(false);
    expect(aino.health).toBeUndefined();
    for (let i = 0; i < 3; i++) expect(hitAutonomousNpc(leena)).toBe(true);
    const loaded: unknown = JSON.parse(JSON.stringify(leena));
    expect(isSecondSurvivor(loaded)).toBe(true);
    if (!isSecondSurvivor(loaded)) throw new Error('Leena save rejected');
    expect(loaded).toMatchObject({ health: 0, carrying: 2, id: 'leena' });
    expect(hitAutonomousNpc(loaded)).toBe(false);
    expect(recruitAutonomousNpc(loaded)).toBe(false);
  });

  it('preserves personal grudges and orders when a non-player damages Aino', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    npc.order = 'follow';
    npc.carrying = 2;
    expect(damageAutonomousNpc(npc, 10)).toBe(true);
    expect(npc).toMatchObject({ health: 90, carrying: 2, order: 'follow', activity: 'waiting' });
    expect(npc.grudgeSeconds).toBeUndefined();
    npc.grudgeSeconds = 12;
    expect(damageAutonomousNpc(npc, 90)).toBe(true);
    expect(npc).toMatchObject({ health: 0, grudgeSeconds: 12, carrying: 2 });
    expect(damageAutonomousNpc(npc, 10)).toBe(false);
    expect(isAutonomousNpc(JSON.parse(JSON.stringify(npc)))).toBe(true);
    expect(() => damageAutonomousNpc(npc, NaN)).toThrow(RangeError);
  });
});
