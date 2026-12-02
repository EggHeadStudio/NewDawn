export interface GameSessionState {
  paused: boolean;
  updatePending: boolean;
  pausedBeforeUpdate: boolean;
  gameStarted: boolean;
  gameMinutes: number;
  day: number;
  gameSpeed: number;
  autoSaveTimer: number;
}

export function createGameSessionState(): GameSessionState {
  return {
    paused: false,
    updatePending: false,
    pausedBeforeUpdate: false,
    gameStarted: false,
    gameMinutes: 360,
    day: 1,
    gameSpeed: 2.2,
    autoSaveTimer: 0,
  };
}
