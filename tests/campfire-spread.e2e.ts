import { expect, test } from '@playwright/test';
import { findLivingSite, livingDatabase, loadLivingFixture, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';

test('a campfire ignites brush that resumes and spreads once after Continue', { tag: ['@fire'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  const target = await page.evaluate(async ({ seed, x, z }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { BRUSH_RELAY_RANGE } = await import('/NewDawn/src/systems/fire/brush.ts');
    const world = new World(seed);
    try {
      world.updateChunks(x, z, true);
      for (let dz = -14; dz < 14; dz++) for (let dx = -14; dx < 14; dx++) {
        const campfire = { x: x + dx, y: world.heightAt(x + dx, z + dz), z: z + dz };
        if (campfire.y < 0.6 || Math.hypot(dx, dz) > 14) continue;
        const brush = world.findFlammableVegetation({ ...campfire, y: campfire.y + 0.5 }, new Set());
        if (!brush || Math.hypot(brush.x - campfire.x, brush.z - campfire.z) <= 0.6) continue;
        const nearby = world.findFlammableVegetation(brush, new Set([brush.id]), BRUSH_RELAY_RANGE);
        if (nearby && Math.hypot(nearby.x - x, nearby.z - z) < 16) return { brush, nearby, campfire };
      }
      throw new Error('No nearby pair of berry shrubs within fire relay range');
    } finally { world.dispose(); }
  }, { seed: save.seed, x: site.x, z: site.z });
  save.player = { x: site.x, y: site.heights[0], z: site.z };
  save.npc = { x: site.x + 80, z: site.z + 80 };
  save.vehicle = { ...save.vehicle, x: site.x + 85, z: site.z + 85 };
  save.depleted = site.depleted.filter(id => id !== target.brush.id && id !== target.nearby.id);
  save.buildings = [{ ...target.campfire, id: 'brush-fire', kind: 'campfire', rotation: 0, lit: true }];
  await loadLivingFixture(page, save);
  await expect.poll(async () => (await livingDatabase(page)).brushFires?.some(fire => fire.id === target.brush.id)).toBe(true);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('burning-brush.png') });
  const depleted = async () => (await livingDatabase(page)).depleted.includes(target.brush.id);
  expect(await depleted()).toBe(false);
  const active = await livingDatabase(page);
  expect(active.brushFires?.some(fire => fire.id === target.nearby.id)).not.toBe(true);
  active.buildings.find(building => building.id === 'brush-fire')!.lit = false;
  await loadLivingFixture(page, active);
  await expect.poll(async () => (await livingDatabase(page)).brushFires?.find(fire => fire.id === target.nearby.id))
    .toMatchObject({ spreadSpent: true });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('brush-relay.png') });
  await expect.poll(depleted, { timeout: 14000 }).toBe(true);
  await expect.poll(async () => (await livingDatabase(page)).depleted.includes(target.nearby.id), { timeout: 14000 }).toBe(true);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect(await depleted()).toBe(true);
  expect((await livingDatabase(page)).depleted).toContain(target.nearby.id);
  expect((await livingDatabase(page)).brushFires?.some(fire => fire.id === target.brush.id)).not.toBe(true);
});

test('a campfire burns a standing tree without awarding timber and the loss survives Continue', { tag: '@fire' }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  const target = await page.evaluate(async ({ seed, x, z }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(seed);
    try {
      world.updateChunks(x, z, true);
      for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
        const campfire = { x: x + dx, y: world.heightAt(x + dx, z + dz), z: z + dz };
        if (campfire.y < 0.6) continue;
        const tree = world.findFlammableVegetation({ ...campfire, y: campfire.y + 0.5 }, new Set(), undefined, 'wood');
        if (!tree || Math.hypot(tree.x - campfire.x, tree.z - campfire.z) < 0.85) continue;
        const player = { x: campfire.x, z: campfire.z + 2.2, y: world.heightAt(campfire.x, campfire.z + 2.2) };
        if (player.y > 0.6 && Math.hypot(player.x - tree.x, player.z - tree.z) > 1.1) return { tree, campfire, player };
      }
      throw new Error('No accessible campfire site beside a standing tree');
    } finally { world.dispose(); }
  }, { seed: save.seed, x: site.x, z: site.z });
  save.player = target.player;
  save.npc = { x: site.x + 80, z: site.z + 80 };
  save.vehicle = { ...save.vehicle, x: site.x + 85, z: site.z + 85 };
  save.depleted = site.depleted.filter(id => id !== target.tree.id);
  save.buildings = [{ ...target.campfire, id: 'tree-fire', kind: 'campfire', rotation: 0, lit: true }];
  await loadLivingFixture(page, save);
  const fire = async () => (await livingDatabase(page)).brushFires?.find(entry => entry.id === target.tree.id);
  await expect.poll(fire).toMatchObject({ spreadSpent: true });
  const active = await livingDatabase(page);
  active.buildings[0].lit = false;
  await loadLivingFixture(page, active);
  if (captureScreenshots) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: info.outputPath('tree-burning.png') });
  }
  const treeGone = async () => (await livingDatabase(page)).depleted.includes(target.tree.id);
  await expect.poll(treeGone, { timeout: 14000 }).toBe(true);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect(await treeGone()).toBe(true);
  expect(await fire()).toBeUndefined();
  const final = await livingDatabase(page);
  expect(final.resources.wood).toBe(save.resources.wood);
  expect(final.treeHarvest?.[target.tree.id]).toBeUndefined();
});

test('pays for wall and ceiling lighting and reloads both without starting a fire', { tag: ['@construction', '@fire'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
  save.player = { x, y, z };
  save.depleted = depleted;
  save.resources.stone = 6;
  save.calendar.minute = 1320;
  save.npc = { x: x + 80, z: z + 80 };
  save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
  save.structures = [{ id: 'mount-wall', kind: 'wall', x: x + 1, z, y, level: 0, rotation: 1, open: false },
    { id: 'mount-ceiling', kind: 'roof', x, z: z + 2, y, level: 0, rotation: 0, open: false }];
  await loadLivingFixture(page, save);
  for (const kind of ['wallLight', 'ceilingLight'] as const) {
    await page.locator('[data-tool="build"]').click();
    await selectBuildItem(page, `[data-building="${kind}"]`);
    const point = await page.evaluate(() => {
      const canvas = document.querySelector('#game');
      const status = document.querySelector('#placementStatus');
      for (let y = 150; y < innerHeight - 80; y += 12) for (let x = 120; x < innerWidth - 80; x += 12) {
        if (document.elementFromPoint(x, y) !== canvas) continue;
        canvas?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        if (status?.textContent === 'Ready to place') return { x, y };
      }
      return null;
    });
    expect(point, `No available mount for ${kind}`).not.toBeNull();
    await page.mouse.move(point!.x, point!.y);
    await page.locator('#confirmBuild').click();
    await expect.poll(async () => (await livingDatabase(page)).structures?.some(piece => piece.kind === kind)).toBe(true);
    await page.locator('#cancelBuild').click();
  }
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.waitForTimeout(3300);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('mounted-lights.png') });
  const record = await livingDatabase(page);
  expect(record.resources.stone).toBe(0);
  expect(record.structures?.map(piece => piece.kind)).toEqual(expect.arrayContaining(['wall', 'roof', 'wallLight', 'ceilingLight']));
  expect(record.structures?.some(piece => piece.burning)).toBe(false);
});

test('campfire ignites nearby wood and saved fire resumes after Continue', { tag: ['@construction', '@fire'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
  save.player = { x, y, z };
  save.depleted = depleted;
  save.npc = { x: x + 80, z: z + 80 };
  save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
  save.buildings = [{ id: 'flame', kind: 'campfire', x, z: z + 1, y, rotation: 0, lit: true }];
  save.structures = [{ id: 'wood', kind: 'wall', x: x + 1, z, y, level: 0, rotation: 1, open: false },
    { id: 'stone', kind: 'stoneWall', x: x - 1, z: z + 2, y, level: 0, rotation: 1, open: false }];
  await loadLivingFixture(page, save);
  const wood = async () => (await livingDatabase(page)).structures?.find(piece => piece.id === 'wood');
  await expect.poll(wood).toMatchObject({ burning: true, damage: 24 });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('wood-burning.png') });

  await page.keyboard.press('e');
  await expect(page.locator('#toast')).toHaveText('Campfire extinguished');
  await expect.poll(async () => (await livingDatabase(page)).buildings[0].lit).toBe(false);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(wood).toMatchObject({ burning: true, damage: 48 });
  await expect.poll(wood, { timeout: 15000 }).toBeUndefined();
  const after = await livingDatabase(page);
  expect(after.structures).toEqual(save.structures.slice(1));
});

test('fills a paid bucket at the shore, carries its saved water and uses it once', { tag: ['@fire'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const site = await page.evaluate(async seed => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(seed);
    try {
      for (let z = -32; z <= 32; z += 2) for (let x = -32; x <= 32; x += 2) {
        const y = world.heightAt(x, z), campY = world.heightAt(x + 1.7, z);
        if (y < 0.35 || y > 1.2 || Math.abs(campY - y) > 0.28 || world.heightAt(x, z - 3) > 0) continue;
        if (world.heightAt(x + 0.8, z) > y + 0.28) continue;
        return { x, y, z, campY };
      }
      throw new Error('No bucket-accessible shore');
    } finally { world.dispose(); }
  }, save.seed);
  save.player = { x: site.x, y: site.y, z: site.z };
  save.resources.wood = 3;
  save.npc = { x: site.x + 80, z: site.z + 80 };
  save.vehicle = { ...save.vehicle, x: site.x + 85, z: site.z + 85 };
  save.buildings = [{ id: 'camp', kind: 'campfire', x: site.x + 1.7, y: site.campY, z: site.z, rotation: 0, lit: true }];
  await loadLivingFixture(page, save);
  const openPack = async () => {
    await page.locator('#toolHubButton').click();
    await page.locator('#inventoryButton').click();
  };
  const holdingBucket = () => page.evaluate(() => (window as Window & { __newDawnState(): { characterVisual: { bucket: boolean } } })
    .__newDawnState().characterVisual.bucket);
  await openPack();
  await page.locator('#craftBucket').click();
  await expect(page.locator('#bucketStatus')).toHaveText('Bucket: empty');
  await page.locator('#fillBucket').click();
  await expect(page.locator('#bucketStatus')).toHaveText('Bucket: full');
  await expect.poll(async () => (await livingDatabase(page)).bucket).toBe('water');
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(holdingBucket).toBe(true);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('carrying-water.png') });
  await openPack();
  await expect(page.locator('#bucketStatus')).toHaveText('Bucket: full');
  await page.locator('#pourBucket').click();
  await expect(page.locator('#bucketStatus')).toHaveText('Bucket: empty');
  await expect(page.locator('#pourBucket')).toBeDisabled();
  await page.locator('#closeCraft').click();
  await expect.poll(holdingBucket).toBe(false);
  await expect.poll(() => livingDatabase(page)).toMatchObject({
    bucket: 'empty', buildings: [expect.objectContaining({ id: 'camp', lit: false })], resources: { wood: 0, water: save.resources.water },
  });
});
