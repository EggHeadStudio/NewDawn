import { Vector2 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameSessionState } from '../../game/session';
import { setupPwa, UPDATE_RESUME_KEY } from '../../pwa';
import { installPwaController } from './pwa-controller';

vi.mock('../../pwa', async importOriginal => ({
  ...await importOriginal<typeof import('../../pwa')>(),
  setupPwa: vi.fn(),
}));

function fixture(marker: string | null = null) {
  const storage = { getItem: vi.fn(() => marker), removeItem: vi.fn() };
  vi.stubGlobal('sessionStorage', storage);
  const deps = {
    session: createGameSessionState(), keys: new Set<string>(), move: new Vector2(),
    releasePointerLock: vi.fn(), saveGame: vi.fn(async (_notify: boolean) => true),
    loadGame: vi.fn(async () => true), toast: vi.fn(),
  };
  return { deps, storage };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(setupPwa).mockClear();
});

describe('PWA update controller', () => {
  it('pauses and clears input before saving, and restores the previous pause on cancellation', async () => {
    const { deps } = fixture();
    deps.session.gameStarted = true;
    deps.session.paused = false;
    deps.keys.add('KeyW');
    deps.move.set(1, 1);
    deps.saveGame.mockResolvedValue(false);
    installPwaController(deps);
    const options = vi.mocked(setupPwa).mock.calls[0][0];

    expect(await options.prepareUpdate()).toBe(false);
    expect(deps.releasePointerLock).toHaveBeenCalledOnce();
    expect(deps.saveGame).toHaveBeenCalledWith(false);
    expect(deps.session).toMatchObject({ paused: true, pausedBeforeUpdate: false, updatePending: true });
    expect(deps.keys.size).toBe(0);
    expect(deps.move.toArray()).toEqual([0, 0]);
    options.cancelUpdate();
    expect(deps.session).toMatchObject({ paused: false, updatePending: false });
  });

  it('clears the update marker only after a successful reload', async () => {
    const successful = fixture('1');
    installPwaController(successful.deps);
    await Promise.resolve();
    expect(successful.deps.loadGame).toHaveBeenCalledOnce();
    expect(successful.storage.removeItem).toHaveBeenCalledWith(UPDATE_RESUME_KEY);

    const failed = fixture('1');
    failed.deps.loadGame.mockResolvedValue(false);
    installPwaController(failed.deps);
    await Promise.resolve();
    expect(failed.storage.removeItem).not.toHaveBeenCalled();
    expect(failed.deps.toast).toHaveBeenCalledWith('Could not restore the world after updating. Try Continue.');
  });

  it('reports inaccessible resume storage without attempting to load', () => {
    const { deps, storage } = fixture();
    const error = new Error('storage unavailable');
    storage.getItem.mockImplementation(() => { throw error; });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    installPwaController(deps);
    expect(deps.loadGame).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('Could not access update resume marker', error);
    expect(deps.toast).toHaveBeenCalledWith('Automatic update recovery is unavailable. Use Continue to load your save.');
  });
});
