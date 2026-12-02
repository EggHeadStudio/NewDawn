import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appearanceFromSeed, defaultAppearance } from '../../appearance';
import { attachAuthoredCharacter } from '../../authored-character';
import { disposeCharacter } from '../../characters';
import { createAuthoredCharacterLoader, createPlayer, taruAppearance } from './avatar';

vi.mock('../../authored-character', async importOriginal => ({
  ...await importOriginal<typeof import('../../authored-character')>(),
  attachAuthoredCharacter: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(attachAuthoredCharacter).mockClear();
});

describe('character creation', () => {
  it('keeps the procedural player parts inside the named fallback visual', () => {
    const player = createPlayer(defaultAppearance());
    try {
      expect(player.children).toHaveLength(1);
      const fallback = player.getObjectByName('player-fallback-visual');
      expect(fallback?.children.length).toBeGreaterThan(0);
      expect(fallback?.getObjectByName('torso')).toBeDefined();
    } finally {
      disposeCharacter(player);
    }
  });

  it('retains the seeded fields and Taru-specific appearance overrides', () => {
    expect(taruAppearance(123)).toEqual({
      ...appearanceFromSeed(123), body: 'feminine', hair: 'short', hairColor: 'brown',
      facialHair: 'none', hat: 'none', height: 'medium',
    });
  });

  it('logs every asset error but shows each fallback warning only once', () => {
    const toast = vi.fn();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const useAuthoredCharacter = createAuthoredCharacterLoader(toast);
    const character = new THREE.Group();
    const look = defaultAppearance();
    useAuthoredCharacter(character, look, true, true);
    const call = vi.mocked(attachAuthoredCharacter).mock.calls[0];
    expect(call[0]).toBe(character);
    expect(call[1]).toBe(look);
    expect(call[3]).toMatchObject({ backpack: true, highBun: true });
    const error = new Error('asset unavailable');
    call[2](error);
    call[2](error);
    call[3]?.onBackpackError?.(error);
    call[3]?.onBackpackError?.(error);
    expect(log).toHaveBeenCalledTimes(4);
    expect(toast.mock.calls.map(([message]) => message)).toEqual([
      'Character assets could not be loaded; using fallback',
      'Backpack art could not be loaded',
    ]);
  });
});
