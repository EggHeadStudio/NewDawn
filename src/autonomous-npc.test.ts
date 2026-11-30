import { describe, expect, it } from 'vitest';
import { AINO_GRUDGE_SECONDS, chooseAutonomousActivity, damageAutonomousNpc, hitAutonomousNpc, isAutonomousNpc, newAutonomousNpc, recruitAutonomousNpc } from './autonomous-npc';

describe('independent survivor state', () => {
  it('prioritizes retained cargo, food, rest and only then gathering', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('gathering');
    expect(chooseAutonomousActivity(npc, 60, true, false, true)).toBe('resting');
    npc.hunger = 30;
    expect(chooseAutonomousActivity(npc, 60, true, true, true)).toBe('eating');
    npc.carrying = 2;
    expect(chooseAutonomousActivity(npc, 60, false, true, true)).toBe('waiting');
    expect(chooseAutonomousActivity(npc, 60, true, true, true)).toBe('delivering');
    npc.carrying = 0;
    npc.hunger = 10;
    expect(chooseAutonomousActivity(npc, 720, true, false, true)).toBe('waiting');
  });

  it('rejects invalid saved identities, cargo, positions and needs', () => {
    const npc = newAutonomousNpc(1847, 2, 3);
    expect(isAutonomousNpc(npc)).toBe(true);
    for (const invalid of [{ ...npc, id: 'taru' }, { ...npc, carrying: 3 },
      { ...npc, x: Infinity }, { ...npc, hunger: -1 }, { ...npc, activity: 'unknown' }, { ...npc, order: 'unknown' }]) {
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
