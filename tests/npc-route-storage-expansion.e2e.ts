import { expect, test, type Page } from '@playwright/test';
import type { StructuralPiece } from '../src/construction';
import { emptyStock } from '../src/storage';
import { findLivingSite, livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

async function prepare(page: Page) {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  const ground = await page.evaluate(async ({ save, site }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(save.seed);
    try {
      world.restore(save.terrain);
      const y = Math.round(world.heightAt(site.x, site.z) * 4) / 4;
      for (let i = 0; i < 4; i++) world.editTerrain(site.x + 4, site.z, 24, 'flatten', y);
      world.updateChunks(site.x, site.z, true);
      return { y, terrain: world.snapshot(), depleted: world.group.children.map(item => item.userData.resourceId)
        .filter((id): id is string => typeof id === 'string') };
    } finally { world.dispose(); }
  }, { save, site });
  save.terrain = ground.terrain;
  save.depleted = [...new Set([...(save.depleted ?? []), ...site.depleted, ...ground.depleted])];
  save.npc = { x: site.x + 60, z: site.z + 60 };
  save.npcState = { ...save.npcState, recruited: false, job: 'idle', carrying: null };
  save.vehicle = { x: site.x + 45, z: site.z + 45 };
  if (save.autonomousNpc) Object.assign(save.autonomousNpc, { x: site.x + 65, z: site.z + 65, order: 'stay', carrying: 0 });
  if (save.secondSurvivor) Object.assign(save.secondSurvivor, { x: site.x + 70, z: site.z + 70, order: 'stay', carrying: 0 });
  save.additionalWorkers?.forEach((worker, i) => Object.assign(worker, { x: site.x + 80 + i * 3, z: site.z + 80, order: 'stay', carrying: 0 }));
  return { save, site: { x: site.x, y: ground.y, z: site.z } };
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`paid Storage shelving, actual extra stock and Continue: ${layout.name}`, { tag: ['@storage', '@save'] }, async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: layout, hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => {
      await page.locator(selector).scrollIntoViewIfNeeded();
      if (layout.touch) await page.locator(selector).tap(); else await page.locator(selector).click();
    };
    try {
      const { save, site } = await prepare(page);
      save.buildings = [{ kind: 'storage', ...site, rotation: 0, owner: 'player', contents: { ...emptyStock(), stone: 2400 } }];
      save.player = { x: site.x, y: site.y, z: site.z + 2.2 };
      save.resources = { wood: 12, stone: 30, food: 0, water: 0 };
      save.ingots = { iron: 4, copper: 0, glass: 0 };
      save.minerals = { clay: 0, sand: 0, coal: 0, copperOre: 0, ironOre: 0, limestone: 0 };
      save.stones = 0;
      save.backpackEquipped = true;
      await loadLivingFixture(page, save);
      if (layout.touch) await press('#actionB'); else await page.keyboard.press('KeyE');
      await expect(page.locator('#storagePanel')).toBeVisible();
      await expect(page.locator('#storageCapacity')).toHaveText('Storage 2400/2400 units');
      await expect(page.locator('#depositAll')).toBeDisabled();
      await press('#reinforceStorage');
      await expect(page.locator('#storageCapacity')).toHaveText('Storage 2400/3600 units');
      await expect.poll(async () => {
        const data = await livingDatabase(page);
        return { wood: data.resources.wood, iron: data.ingots?.iron, shelves: data.buildings[0].storageShelves };
      }).toEqual({ wood: 0, iron: 0, shelves: 1 });
      await expect(page.locator('#reinforceStorage')).toBeDisabled();
      await press('#depositAll');
      await expect(page.locator('#storageCapacity')).toHaveText('Storage 2430/3600 units');
      await press('#closeStorage');
      const paid = await saveLivingGame(page);
      expect(paid.resources).toMatchObject({ wood: 0, stone: 0 });
      expect(paid.buildings[0].contents?.stone).toBe(2430);
      await loadLivingFixture(page, paid);
      if (layout.touch) await press('#actionB'); else await page.keyboard.press('KeyE');
      await expect(page.locator('#storageCapacity')).toHaveText('Storage 2430/3600 units');
      await press('#takeAll');
      await expect(page.locator('#storageCapacity')).toHaveText('Storage 2310/3600 units');
    } finally { await context.close(); }
  });
}

test('a saved Follow goal crosses a forced multi-turn same-floor maze without wall penetration', { tag: ['@npc', '@save'] }, async ({ page }) => {
  test.setTimeout(180_000);
  const { save, site } = await prepare(page);
  const pieces: StructuralPiece[] = [];
  const wall = (x: number, z: number, rotation: 0 | 1) => pieces.push({
    id: `maze-${x}-${z}-${rotation}`, kind: 'wall', x: site.x + x + 1, y: site.y, z: site.z + z + 1, rotation, level: 0, open: false,
  });
  for (const [x, zs] of [[2, [-5, -3, -1, 1]], [4, [-1, 1, 3, 5]], [6, [-5, -3, -1, 1]]] as const) for (const z of zs) wall(x, z, 1);
  for (const z of [-4, 4]) for (const x of [-1, 1, 3, 5, 7, 9]) wall(x, z, 0);
  for (const x of [-2, 10]) for (const z of [-3, -1, 1, 3]) wall(x, z, 1);
  save.structures = pieces;
  save.player = { x: site.x + 9, y: site.y, z: site.z + 1 };
  Object.assign(save.autonomousNpc!, { x: site.x + 1, y: site.y, z: site.z + 1, recruited: true, trust: 100,
    order: 'follow', hunger: 100, thirst: 100, carrying: 0, grudgeSeconds: 0 });
  await loadLivingFixture(page, save);
  let penetrated = false;
  await expect.poll(async () => {
    const sample = await page.evaluate(async walls => {
    const { pieceBlocks } = await import('/NewDawn/src/construction.ts');
    const state = (window as unknown as { __newDawnState(): { player: { x: number; z: number }; autonomousNpc: { x: number; y: number; z: number } } }).__newDawnState();
    const worker = state.autonomousNpc;
    return { penetrated: walls.some(piece => pieceBlocks(piece, worker.x, worker.y, worker.z, 0.349)),
      distance: Math.hypot(worker.x - state.player.x, worker.z - state.player.z) };
    }, pieces);
    penetrated ||= sample.penetrated;
    return sample.distance;
  }, { timeout: 100_000, intervals: [100] }).toBeLessThan(2.3);
  expect(penetrated, 'NPC never penetrates a sampled maze wall').toBe(false);
  const arrived = await saveLivingGame(page);
  expect(arrived.structures).toEqual(pieces);
  expect(arrived.autonomousNpc?.order).toBe('follow');
  await loadLivingFixture(page, arrived);
  const restored = await saveLivingGame(page);
  expect(restored.autonomousNpc?.order).toBe('follow');
  expect(restored.structures).toEqual(pieces);
});

for (const ascent of ['stairs', 'woodLadder'] as const) {
  test(`a follower physically climbs ${ascent} and resumes from a safe mid-climb Continue anchor`,
    { tag: ['@npc', '@construction', '@save'] }, async ({ page }, info) => {
      test.setTimeout(120000);
      const { save, site } = await prepare(page);
      const top = site.y + 2.4;
      const piece = (id: string, kind: StructuralPiece['kind'], x: number, z: number, y = site.y,
        rotation: 0 | 1 = 0): StructuralPiece => ({
        id, kind, x: site.x + x, y, z: site.z + z, rotation, level: y === site.y ? 0 : 1, open: false,
        ...(['floor', 'hatch'].includes(kind) ? { owner: 'aino' as const } : {}),
      });
      save.structures = [piece('route-base', 'floor', 0, 0), piece('route-ascent', ascent, 0, 0),
        piece('route-landing', 'floor', 0, 2, top),
        piece('route-support-left', 'wall', -1, 2, site.y, 1),
        piece('route-support-right', 'wall', 1, 2, site.y, 1)];
      if (ascent === 'woodLadder') save.structures.push(piece('route-hatch', 'hatch', 0, 0, top),
        piece('route-shaft-left', 'wall', -1, 0, site.y, 1),
        piece('route-shaft-right', 'wall', 1, 0, site.y, 1));
      save.player = { x: site.x, y: top + 0.18, z: site.z + 2 };
      Object.assign(save.autonomousNpc!, { x: site.x, y: site.y, z: site.z - 2, recruited: true, trust: 100,
        order: 'follow', hunger: 100, thirst: 100, carrying: 0, grudgeSeconds: 0 });
      const read = () => page.evaluate(() => (window as typeof window & {
        __newDawnState(): { autonomousNpc: { x: number; y: number; z: number; navigationAnchor?: { y: number } } };
      }).__newDawnState().autonomousNpc);
      await loadLivingFixture(page, save);
      if (ascent === 'woodLadder') {
        // The authorized general operator must now open the real closed lid;
        // fixture mutation would hide a missing gameplay implementation.
        await expect.poll(async () => {
          const current = await livingDatabase(page);
          return current.structures?.find(p => p.kind === 'hatch')?.open === true
            && current.autonomousNpc?.navigationPassage?.id === 'route-hatch';
        }, { timeout: 45000, intervals: [80] }).toBe(true);
      }
      await expect.poll(async () => !!(await read()).navigationAnchor, { timeout: 45000, intervals: [80] }).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('physical-ascent.png') });
      const midpoint = await saveLivingGame(page);
      expect(midpoint.autonomousNpc?.navigationAnchor).toBeDefined();
      expect(midpoint.autonomousNpc!.navigationAnchor!.y).toBeLessThan(top - 1);
      await loadLivingFixture(page, midpoint);
      let previous = await read(), largestStep = 0;
      await expect.poll(async () => {
        const now = await read();
        largestStep = Math.max(largestStep, Math.hypot(now.x - previous.x, now.y - previous.y, now.z - previous.z));
        previous = now;
        return now.y;
      }, { timeout: 45000, intervals: [80] }).toBeGreaterThan(top + 0.12);
      expect(largestStep, 'no instant floor-to-floor teleport').toBeLessThan(0.85);
      await expect.poll(async () => (await read()).navigationAnchor).toBeUndefined();
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('upstairs-after-continue.png') });
      const arrived = await saveLivingGame(page);
      expect(arrived.autonomousNpc?.order).toBe('follow');
      expect(arrived.autonomousNpc?.y).toBeCloseTo(top + 0.18, 1);
      if (ascent === 'woodLadder') {
        expect(arrived.structures?.find(p => p.kind === 'hatch')?.open).toBe(false);
        expect(arrived.autonomousNpc?.navigationPassage).toBeUndefined();
      }
    });
}
