interface FrameLoopDependencies {
  readonly gameStarted: boolean;
  now(): number;
  requestFrame(callback: FrameRequestCallback): void;
  gameplayBlocked(): boolean;
  isHidden(): boolean;
  renderCharacter(now: number): void;
  interruptPerformance(): void;
  updateAir(elapsedSeconds: number): void;
  recordPerformance(now: number): void;
  updateGame(dt: number): void;
  renderScene(): void;
  renderPerformance(now: number): void;
}

export function createFrameLoop(deps: FrameLoopDependencies) {
  let last = (0, deps.now)();
  let airClockActive = false;
  let accumulator = 0;
  const simulationStep = 1 / 30;

  function resetFrameClock() {
    airClockActive = false;
    last = (0, deps.now)();
  }

  function animate(now: number) {
    (0, deps.requestFrame)(animate);
    const elapsedSeconds = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, elapsedSeconds);
    last = now;
    (0, deps.renderCharacter)(now);
    if (!deps.gameStarted || (0, deps.gameplayBlocked)() || (0, deps.isHidden)()) {
      airClockActive = false;
      accumulator = 0;
      (0, deps.interruptPerformance)();
      (0, deps.renderScene)();
      return;
    }
    (0, deps.updateAir)(airClockActive ? elapsedSeconds : 0);
    airClockActive = true;
    (0, deps.recordPerformance)(now);
    accumulator += dt;
    while (accumulator >= simulationStep) {
      (0, deps.updateGame)(simulationStep);
      accumulator -= simulationStep;
    }
    (0, deps.renderScene)();
    (0, deps.renderPerformance)(now);
  }

  return { animate, resetFrameClock };
}
