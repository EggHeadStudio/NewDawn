import { expect, test, type Page } from '@playwright/test';
import { livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

type Vehicle = { x: number; z: number; driving: boolean; speed: number };
const vehicle = (page: Page) => page.evaluate(() => (window as Window & { __newDawnState(): { vehicle: Vehicle } }).__newDawnState().vehicle);

test('discovers and drives a reserve rover without losing the original on Continue', { tag: '@input' }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const parked = save.parkedRovers!;
  expect(parked.length).toBeGreaterThanOrEqual(4);
  const target = parked[0];
  const original = save.vehicle;
  expect(Math.hypot(target.x - original.x, target.z - original.z)).toBeGreaterThan(70);
  save.player = { x: target.x - 2, y: target.y, z: target.z };
  await loadLivingFixture(page, save);
  await expect(page.locator('#actionB span')).toHaveText('Drive rover');
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('reserve-rover.png') });
  await page.keyboard.press('e');
  await expect.poll(async () => (await vehicle(page)).driving).toBe(true);
  const entered = await vehicle(page);
  expect(entered.x).toBeCloseTo(target.x, 5);
  expect(entered.z).toBeCloseTo(target.z, 5);

  await page.keyboard.down('w');
  await expect.poll(async () => {
    const driven = await vehicle(page);
    return Math.hypot(driven.x - target.x, driven.z - target.z);
  }).toBeGreaterThan(1.5);
  await page.keyboard.up('w');
  await expect.poll(async () => Math.abs((await vehicle(page)).speed)).toBeLessThanOrEqual(0.3);
  await page.keyboard.press('e');
  await expect.poll(async () => (await vehicle(page)).driving).toBe(false);
  const after = await saveLivingGame(page);
  expect(after.parkedRovers).toHaveLength(parked.length);
  expect(after.parkedRovers![0].x).toBeCloseTo(original.x, 5);
  expect(after.parkedRovers![0].z).toBeCloseTo(original.z, 5);
  expect(after.parkedRovers!.slice(1)).toEqual(parked.slice(1));
  expect(Math.hypot(after.vehicle.x - target.x, after.vehicle.z - target.z)).toBeGreaterThan(1.5);

  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  const resumed = await vehicle(page);
  expect(resumed.driving).toBe(false);
  expect(resumed.x).toBeCloseTo(after.vehicle.x, 5);
  expect(resumed.z).toBeCloseTo(after.vehicle.z, 5);
  expect((await livingDatabase(page)).parkedRovers).toEqual(after.parkedRovers);
});
