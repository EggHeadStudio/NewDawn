import { describe, expect, it } from 'vitest';
import { isAppearance } from './appearance';
import { generatedWorkerIdentity, isGeneratedWorkerIdentity } from './systems/npc/identity';

describe('seeded worker identities', () => {
  it('is deterministic and distinct across the bounded founder and wanderer slots', () => {
    for (const seed of [0, 1, 42, 1847, 0xffffffff]) {
      const make = () => Array.from({ length: 70 }, (_, slot) =>
        generatedWorkerIdentity(seed, (seed + Math.imul(slot + 1, 2654435761)) >>> 0, slot));
      const people = make();
      expect(people).toEqual(make());
      expect(new Set(people.map(person => person.displayName)).size).toBe(70);
      expect(new Set(people.slice(0, 8).map(person => person.appearance.body)))
        .toEqual(new Set(['masculine', 'feminine']));
      expect(new Set(people.slice(0, 8).map(person => person.personality)))
        .toEqual(new Set(['prepared', 'patient']));
      expect(new Set(people.map(person => person.appearance.height)).size).toBeGreaterThan(1);
      expect(people.every(person => isAppearance(person.appearance) && isGeneratedWorkerIdentity(person))).toBe(true);
    }
    expect(new Set(Array.from({ length: 16 }, (_, seed) => generatedWorkerIdentity(seed, 123, 0).displayName)).size)
      .toBeGreaterThan(1);
    expect(() => generatedWorkerIdentity(1, 2, -1)).toThrow(RangeError);
    expect(() => generatedWorkerIdentity(1, 2, 70)).toThrow(RangeError);
  });

  it('validates persisted names, appearances and personality versions', () => {
    const identity = generatedWorkerIdentity(1847, 123, 3);
    expect(isGeneratedWorkerIdentity(JSON.parse(JSON.stringify(identity)))).toBe(true);
    for (const displayName of ['', 'A'.repeat(25), '<script>', 'First Last', 42]) {
      expect(isGeneratedWorkerIdentity({ ...identity, displayName })).toBe(false);
    }
    expect(isGeneratedWorkerIdentity({ ...identity, version: 2 })).toBe(false);
    expect(isGeneratedWorkerIdentity({ ...identity, personality: 'invalid' })).toBe(false);
    expect(isGeneratedWorkerIdentity({ ...identity, appearance: { ...identity.appearance, height: 'invalid' } })).toBe(false);
  });
});
