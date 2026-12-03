import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';

type Survivor = { x: number; z: number; carrying: number; activity: string };
type GameState = { autonomousNpc: Survivor | null; secondSurvivor: Survivor | null };

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`survivors move without a storage building in a new world: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      const read = () => page.evaluate(() => (window as unknown as { __newDawnState(): GameState }).__newDawnState());
      await expect.poll(async () => Boolean((await read()).autonomousNpc && (await read()).secondSurvivor)).toBe(true);
      const start = await read();
      let ainoMoved = 0;
      let leenaMoved = 0;
      await expect.poll(async () => {
        const now = await read();
        if (start.autonomousNpc && now.autonomousNpc) ainoMoved = Math.max(ainoMoved,
          Math.hypot(now.autonomousNpc.x - start.autonomousNpc.x, now.autonomousNpc.z - start.autonomousNpc.z));
        if (start.secondSurvivor && now.secondSurvivor) leenaMoved = Math.max(leenaMoved,
          Math.hypot(now.secondSurvivor.x - start.secondSurvivor.x, now.secondSurvivor.z - start.secondSurvivor.z));
        return Math.min(ainoMoved, leenaMoved);
      }, { timeout: 20000 }).toBeGreaterThan(0.5);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('natural-game.png') });
      await page.locator('#pauseButton').click();
      const paused = await read();
      await page.locator('#saveGame').click();
      await expect(page.locator('#toast')).toHaveText('World saved');
      await page.reload();
      await page.evaluate(() => {
        const target = window as Window & { __newDawnState: () => GameState; restoredSurvivors?: Promise<GameState> };
        const menu = document.querySelector('#menu')!;
        target.restoredSurvivors = new Promise(resolve => {
          const observer = new MutationObserver(() => {
            if (menu.classList.contains('active')) return;
            observer.disconnect();
            resolve(target.__newDawnState());
          });
          observer.observe(menu, { attributes: true, attributeFilter: ['class'] });
        });
      });
      await page.locator('#continueGame').click();
      const loaded = await page.evaluate(() =>
        (window as Window & { restoredSurvivors: Promise<GameState> }).restoredSurvivors);
      expect(loaded.autonomousNpc).not.toBeNull();
      expect(loaded.secondSurvivor).not.toBeNull();
      expect(paused.autonomousNpc).not.toBeNull();
      expect(paused.secondSurvivor).not.toBeNull();
      expect(Math.hypot(loaded.autonomousNpc!.x - paused.autonomousNpc!.x,
        loaded.autonomousNpc!.z - paused.autonomousNpc!.z)).toBeLessThan(0.5);
      expect(Math.hypot(loaded.secondSurvivor!.x - paused.secondSurvivor!.x,
        loaded.secondSurvivor!.z - paused.secondSurvivor!.z)).toBeLessThan(0.5);
      expect(loaded.autonomousNpc!.carrying).toBe(paused.autonomousNpc!.carrying);
      expect(loaded.secondSurvivor!.carrying).toBe(paused.secondSurvivor!.carrying);
    } finally {
      await context.close();
    }

  });
}

test('a survivor retains naturally gathered stone without storage across reload', { tag: ['@npc', '@smoke'] }, async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('./');
  await page.locator('#newGame').click();
  const read = () => page.evaluate(() => (window as unknown as { __newDawnState(): GameState }).__newDawnState());
  await expect.poll(async () => {
    const state = await read();
    return Boolean(state.autonomousNpc?.carrying || state.secondSurvivor?.carrying);
  }, { timeout: 45000 }).toBe(true);
  await page.locator('#pauseButton').click();
  const paused = await read();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => {
    const loaded = await read();
    return loaded.autonomousNpc?.carrying === paused.autonomousNpc?.carrying
      && loaded.secondSurvivor?.carrying === paused.secondSurvivor?.carrying;
  }).toBe(true);
});
