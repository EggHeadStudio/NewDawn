import { describe, expect, it } from 'vitest';
import { chooseAutonomousActivity, isAutonomousNpc, newAutonomousNpc } from './autonomous-npc';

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
      { ...npc, x: Infinity }, { ...npc, hunger: -1 }, { ...npc, activity: 'unknown' }]) {
      expect(isAutonomousNpc(invalid)).toBe(false);
    }
  });
});
