import { expect, test } from '@playwright/test';
import { findLivingSite, livingDatabase, loadLivingFixture, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

test('a campfire leaves a scorched grass patch and its one relay persists through Continue', { tag: '@fire' }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  const target = await page.evaluate(async ({ seed, x, z, depleted }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(seed);
    try {
      world.updateChunks(x, z, true);
      world.restoreDepleted(depleted);
      for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
        const campfire = { x: x + dx, z: z + dz, y: world.heightAt(x + dx, z + dz) };
        if (campfire.y < 0.6) continue;
        const source = { ...campfire, y: campfire.y + 0.5 };
        const ignored = new Set<string>();
        if (world.findFlammableVegetation(source, ignored) || world.findFlammableVegetation(source, ignored, undefined, 'wood')) continue;
        const grass = world.findFlammableVegetation(source, ignored, undefined, 'grass');
        if (!grass || Math.hypot(grass.x - campfire.x, grass.z - campfire.z) < 0.65) continue;
        const resumed = world.loadedVegetationFirePoint(grass.id);
        const relay = resumed && world.findFlammableVegetation(resumed, new Set([grass.id]), 3.5, 'grass');
        const player = { x: campfire.x, z: campfire.z + 2.4, y: world.heightAt(campfire.x, campfire.z + 2.4) };
        if (relay && player.y > 0.6) return { campfire, player, grass, relay };
      }
      throw new Error('No dry campfire with adjacent individual grass patches');
    } finally { world.dispose(); }
  }, { seed: save.seed, x: site.x, z: site.z, depleted: site.depleted });
  save.player = target.player;
  save.depleted = site.depleted;
  save.npc = { x: site.x + 80, z: site.z + 80 };
  save.vehicle = { ...save.vehicle, x: site.x + 85, z: site.z + 85 };
  save.buildings = [{ ...target.campfire, id: 'grass-test-fire', kind: 'campfire', rotation: 0, lit: true }];
  await loadLivingFixture(page, save);
  await expect.poll(async () => (await livingDatabase(page)).brushFires?.some(fire => fire.id === target.grass.id)).toBe(true);
  const burning = await livingDatabase(page);
  burning.buildings[0].lit = false;
  await loadLivingFixture(page, burning);
  await expect.poll(async () => (await livingDatabase(page)).brushFires?.find(fire => fire.id === target.relay.id))
    .toMatchObject({ spreadSpent: true });
  if (captureScreenshots) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath('grass-burning.png') });
  }
  await expect.poll(async () => (await livingDatabase(page)).burntGrass, { timeout: 16000 })
    .toEqual(expect.arrayContaining([target.grass.id, target.relay.id]));
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect((await livingDatabase(page)).burntGrass?.sort()).toEqual([target.grass.id, target.relay.id].sort());
  if (captureScreenshots) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath('grass-scorched-continue.png') });
  }
});
