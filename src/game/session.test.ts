import { describe, expect, it } from 'vitest';
import { createGameSessionState } from './session';

describe('shared game session state', () => {
  it('keeps independent sessions isolated when gameplay and its clock change', () => {
    const active = createGameSessionState();
    const other = createGameSessionState();
    active.gameStarted = true;
    active.paused = true;
    active.gameMinutes += active.gameSpeed;
    active.day += 1;
    active.autoSaveTimer += 60;
    expect(other.gameStarted).toBe(false);
    expect(other.paused).toBe(false);
    expect(other.gameMinutes).not.toBe(active.gameMinutes);
    expect(other.day).not.toBe(active.day);
    expect(other.autoSaveTimer).not.toBe(active.autoSaveTimer);
  });
});
