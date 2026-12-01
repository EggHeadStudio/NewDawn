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
      await page.locator('#continueGame').click();
      await expect.poll(async () => {
        const loaded = await read();
        return Boolean(loaded.autonomousNpc && loaded.secondSurvivor
          && paused.autonomousNpc && paused.secondSurvivor
          && Math.hypot(loaded.autonomousNpc.x - paused.autonomousNpc.x, loaded.autonomousNpc.z - paused.autonomousNpc.z) < 0.5
          && Math.hypot(loaded.secondSurvivor.x - paused.secondSurvivor.x, loaded.secondSurvivor.z - paused.secondSurvivor.z) < 0.5
          && loaded.autonomousNpc.carrying === paused.autonomousNpc.carrying
          && loaded.secondSurvivor.carrying === paused.secondSurvivor.carrying);
      }).toBe(true);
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
