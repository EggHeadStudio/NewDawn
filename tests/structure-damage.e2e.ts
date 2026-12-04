import { expect, test } from '@playwright/test';
import { findLivingSite, livingDatabase, loadLivingFixture, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

test('axe damage persists on a torch post and its destruction removes the fire', { tag: ['@construction', '@fire'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
  const state = () => page.evaluate(() => (window as Window & { __newDawnState(): {
    player: { yaw: number }; attackCooldown: number;
  } }).__newDawnState());
  const { player: { yaw } } = await state();
  save.player = { x: x - Math.sin(yaw) * 1.35, y, z: z - Math.cos(yaw) * 1.35 };
  save.buildings = [{ id: 'target-post', kind: 'torchpost', x, y, z, rotation: 0, lit: true }];
  save.depleted = depleted;
  save.tools = [...new Set([...save.tools, 'axe' as const])];
  save.selectedWeapon = 'axe';
  await loadLivingFixture(page, save);
  const damage = async () => (await livingDatabase(page)).buildings.find(building => building.id === 'target-post')?.damage;
  const swing = async () => {
    await expect.poll(async () => (await state()).attackCooldown).toBe(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Space');
  };
  await swing();
  await expect.poll(damage).toBe(28);
  await page.reload();
  await page.locator('#continueGame').click();
  for (const expected of [56, 84]) {
    await swing();
    await expect.poll(damage).toBe(expected);
  }
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('damaged-post.png') });
  await swing();
  const buildings = async () => (await livingDatabase(page)).buildings;
  await expect.poll(buildings).toEqual([]);
  expect((await livingDatabase(page)).resources.wood).toBe(save.resources.wood);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect(await buildings()).toEqual([]);
});

for (const touch of [false, true]) {
  test(`axe damage persists and breaches a wooden wall (${touch ? 'touch' : 'desktop'})`, { tag: '@construction' }, async ({ browser }, info) => {
    const context = await browser.newContext({
      viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: touch, isMobile: touch,
    });
    const page = await context.newPage();
    try {
      const save = await startLivingFixture(page);
      const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
      const yaw = await page.evaluate(() => (window as Window & { __newDawnState(): { player: { yaw: number } } }).__newDawnState().player.yaw);
      save.player = { x: x - Math.sin(yaw) * 1.35, y, z: z - 1 - Math.cos(yaw) * 1.35 };
      save.structures = [{ id: 'target', kind: 'wall', x, z: z - 1, y, level: 0, rotation: 0, open: false }];
      save.tools = [...new Set([...save.tools, 'axe' as const])];
      save.selectedWeapon = 'axe';
      save.depleted = depleted;
      save.npc = { x: x + 80, z: z + 80 };
      save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
      [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
        if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
      });
      await loadLivingFixture(page, save);
      const swing = async () => {
        await expect.poll(() => page.evaluate(() =>
          (window as Window & { __newDawnState(): { attackCooldown: number } }).__newDawnState().attackCooldown)).toBe(0);
        if (touch) await page.locator('#weaponButton').tap();
        else {
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await page.keyboard.press('Space');
        }
      };
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('wall-before.png') });
      await swing();
      await expect.poll(async () => (await livingDatabase(page)).structures?.[0]?.damage).toBe(28);
      await page.reload();
      await page.locator('#continueGame').click();
      await swing();
      await expect.poll(async () => (await livingDatabase(page)).structures?.[0]?.damage).toBe(56);
      await swing();
      await expect.poll(async () => (await livingDatabase(page)).structures?.[0]?.damage).toBe(84);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('wall-damaged.png') });
      await swing();
      await expect.poll(async () => (await livingDatabase(page)).structures).toEqual([]);
      expect((await livingDatabase(page)).resources.wood).toBe(save.resources.wood);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      expect((await livingDatabase(page)).structures).toEqual([]);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('wall-destroyed.png') });
    } finally { await context.close(); }
  });
}
