import { describe, expect, it } from 'vitest';
import { createCharacterProfile } from './profile';

describe('character profile', () => {
  it('keeps new-world appearance independent and derives the same unsigned NPC seed', () => {
    const first = createCharacterProfile(1847);
    const second = createCharacterProfile(-1);
    expect(second.appearance).not.toBe(first.appearance);
    first.appearance = { ...first.appearance, hair: 'long' };
    first.characterName = 'Ada';

    expect(second.appearance.hair).toBe('short');
    expect(second.characterName).toBe('Survivor');
    expect(first.npcAppearanceSeed).toBe(55764);
    expect(second.npcAppearanceSeed).toBe(53916);
  });
});
