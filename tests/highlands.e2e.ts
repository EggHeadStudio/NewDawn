import { expect, test } from '@playwright/test';
import { findLivingSite, livingDatabase, loadLivingFixture, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import { walkTo } from './timber-helpers';
import { weatherForDay } from '../src/calendar';
import { World } from '../src/world';
import { STARTER_HIGHLAND, HIGHLAND_SNOW_LINE } from '../src/systems/terrain/highlands';

test('climbs from dry foothills to the snowy summit and continues at the same elevation', { tag: ['@terrain'] }, async ({ page }, info) => {
  test.setTimeout(120000);
  const save = await startLivingFixture(page);
  expect(save.highlandTerrain).toBe(true);
  const rainyDay = Array.from({ length: 28 }, (_, index) => index + 1).find(day => weatherForDay(day, save.seed) === 'Rain');
  expect(rainyDay).toBeDefined();
  save.calendar!.day = rainyDay!;
  const original = await findLivingSite(page, save);
  const route = await page.evaluate(async seed => {
    const { World, isDesertRegion } = await import('/NewDawn/src/world.ts');
    const { highlandCentres, HIGHLAND_SNOW_LINE } = await import('/NewDawn/src/systems/terrain/highlands.ts');
    const world = new World(seed, 1, false, true);
    try {
      const { x, z } = highlandCentres(seed)[1];
      for (let dz = -30; dz <= 30; dz += 3) for (let dx = 160; dx >= 40; dx--) {
        const start = { x: x + dx, z: z + dz, y: world.heightAt(x + dx, z + dz) };
        const end = { x: start.x - 12, z: start.z, y: world.heightAt(start.x - 12, start.z) };
        const base = { x: start.x + 45, z: start.z, y: world.heightAt(start.x + 45, start.z) };
        if (base.y > 0.5 && base.y < HIGHLAND_SNOW_LINE - 12 && start.y < HIGHLAND_SNOW_LINE - 3
          && end.y > HIGHLAND_SNOW_LINE + 1 && isDesertRegion(start.x, start.z, seed)
          && isDesertRegion(base.x, base.z, seed)) {
          const summit = { x: x + 8, z: start.z, y: world.heightAt(x + 8, start.z) };
          if (summit.y >= 50) return { base, start, end, summit, snowLine: HIGHLAND_SNOW_LINE };
        }
      }
      throw new Error('No dry uphill route crosses the highland snow line');
    } finally { world.dispose(); }
  }, save.seed);
  save.player = route.base;
  save.npc = { x: original.x, z: original.z };
  await loadLivingFixture(page, save);
  const player = () => page.evaluate(() => (window as Window & { __newDawnState(): { player: { x: number; y: number; z: number } } })
    .__newDawnState().player);
  await expect(page.locator('#seasonText')).toContainText('CLEAR');
  await expect.poll(async () => (await player()).y).toBeLessThan(route.snowLine - 12);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('dry-highland-base.png') });
  await walkTo(page, route.start);
  await expect.poll(async () => (await player()).y).toBeCloseTo(route.start.y, 0);
  await walkTo(page, route.end);
  await expect.poll(async () => (await player()).y).toBeGreaterThan(route.snowLine);
  expect((await player()).y).toBeCloseTo(route.end.y, 0);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('dry-highland-snow.png') });
  const halfway = { x: (route.end.x + route.summit.x) / 2, z: route.end.z };
  await walkTo(page, halfway);
  await walkTo(page, route.summit);
  await expect.poll(async () => (await player()).y).toBeGreaterThan(49.5);
  expect((await player()).y).toBeCloseTo(route.summit.y, 0);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('dry-highland-summit.png') });
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  const saved = await livingDatabase(page);
  expect(saved.highlandTerrain).toBe(true);
  expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), saved)).toBe(true);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await expect.poll(async () => (await player()).y).toBeCloseTo(route.summit.y, 0);
});

test('traverses the starting range and its blended snowline in portrait layout', { tag: ['@terrain'] }, async ({ browser }, info) => {
  test.setTimeout(120000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /shader/i.test(message.text())) errors.push(message.text()); });
  try {
    const save = await startLivingFixture(page);
    const world = new World(save.seed, 1, false, true);
    const { x, z } = STARTER_HIGHLAND;
    const route = [166, 120, 80, 40, 8].map(offset => ({ x: x + offset, z, y: world.heightAt(x + offset, z) }));
    world.dispose();
    expect(route[0].y).toBeLessThan(HIGHLAND_SNOW_LINE);
    expect(route.at(-1)!.y).toBeGreaterThan(HIGHLAND_SNOW_LINE + 12);
    save.player = route[0];
    await loadLivingFixture(page, save);
    for (const point of route.slice(1)) await walkTo(page, point);
    const height = await page.evaluate(() => (window as Window & { __newDawnState(): { player: { y: number } } }).__newDawnState().player.y);
    expect(height).toBeCloseTo(route.at(-1)!.y, 0);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('starting-range-snowline.png') });
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
