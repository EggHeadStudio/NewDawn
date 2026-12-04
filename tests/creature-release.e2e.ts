import { expect, test, type Page } from '@playwright/test';
import { canonicalPositions, findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import type { AnimalCorpsePhysics } from '../src/systems/wildlife/animal-corpse-state';

type Creature = { id: string; authored: boolean; lod: number | null; authoredTriangles: number;
  corpseStatus: string | null; corpsePhysics: AnimalCorpsePhysics | null };
const state = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { wildlife: Creature[]; rendering: { calls: number; triangles: number } };
}).__newDawnState());

for (const [layout, width, height] of [['desktop', 1280, 720], ['portrait', 390, 844], ['landscape', 844, 390]] as const) {
  test(`authored bird and snake remains, actual distance LOD and Continue: ${layout}`, { tag: ['@bodies', '@creatures'] },
    async ({ browser }, info) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: layout !== 'desktop', isMobile: layout !== 'desktop' });
      const page = await context.newPage();
      try {
        const save = await startLivingFixture(page), site = await findLivingSite(page, save);
        save.player = { x: site.x, y: site.heights[0], z: site.z };
        save.depleted = site.depleted;
        save.npc = { x: site.x + 80, z: site.z + 80 };
        save.vehicle = { ...save.vehicle, x: site.x + 85, z: site.z + 85 };
        [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
          if (worker) Object.assign(worker, { x: site.x + 90 + i * 3, z: site.z + 90, order: 'stay' });
        });
        save.wildlife = (['bird', 'snake'] as const).map((species, i) => ({
          id: `${species}-9${i}`, species, x: site.x + 4 + i * 4, z: site.z,
          homeX: site.x + 4 + i * 4, homeZ: site.z, heading: 0, health: 0, carcassAge: 0, carcassFood: 1,
          behavior: 'rest', decisionTimer: 4, attackTimer: 0, decisions: 0,
        }));
        await loadLivingFixture(page, save);
        const actual = async () => (await state(page)).wildlife.filter(animal => save.wildlife!.some(saved => animal.id === saved.id));
        await expect.poll(async () => {
          const creatures = await actual();
          return creatures.length === 2 && creatures.every(animal => animal.authored && animal.corpseStatus === 'articulated'
            && animal.corpsePhysics?.pose.sleeping && animal.lod === 0);
        }, { timeout: 20_000 }).toBe(true);
        const near = await actual(), performance = await state(page);
        const frameIntervals = await page.evaluate(async () => {
          const intervals: number[] = [];
          let previous = await new Promise<number>(resolve => requestAnimationFrame(resolve));
          for (let frame = 0; frame < 60; frame++) {
            const current = await new Promise<number>(resolve => requestAnimationFrame(resolve));
            intervals.push(current - previous); previous = current;
          }
          intervals.sort((a, b) => a - b);
          return { samples: intervals.length, medianMs: intervals[30], p95Ms: intervals[56] };
        });
        for (const animal of near) {
          expect(animal.corpsePhysics?.version).toBe(2);
          expect(animal.corpsePhysics?.pose.rotations?.length).toBe(animal.corpsePhysics!.pose.points.length / 3 * 4);
          expect(animal.authoredTriangles).toBeGreaterThan(0);
        }
        if (captureScreenshots) await page.screenshot({ path: info.outputPath('creature-remains-gameplay.png') });
        const settled = await saveLivingGame(page);
        await page.reload(); await page.locator('#continueGame').click();
        await expect.poll(async () => (await actual()).every(animal => animal.corpsePhysics?.pose.sleeping),
          { timeout: 20_000 }).toBe(true);
        const resumed = await saveLivingGame(page);
        for (const animal of settled.wildlife!.filter(animal => save.wildlife!.some(saved => animal.id === saved.id))) {
          const restored = resumed.wildlife!.find(saved => saved.id === animal.id)!;
          expect(restored.corpsePhysics?.rig).toBe(animal.corpsePhysics?.rig);
          expect(restored.corpsePhysics?.pose.lengths).toEqual(animal.corpsePhysics?.pose.lengths);
          expect(restored.carcassFood).toBe(animal.carcassFood);
        }
        // Change only the saved player position; the real game selects its own LOD.
        resumed.player.x -= 32; canonicalPositions(resumed);
        await loadLivingFixture(page, resumed);
        await expect.poll(async () => {
          const creatures = await actual();
          return creatures.length === 2 && creatures.every(animal => animal.authored && animal.lod === 1);
        }, { timeout: 20_000 }).toBe(true);
        const far = await actual();
        far.forEach(animal => expect(animal.authoredTriangles).toBeLessThan(near.find(saved => saved.id === animal.id)!.authoredTriangles));
        await info.attach('actual-creature-lod', {
          body: JSON.stringify({ near, far, rendering: performance.rendering, frameIntervals }), contentType: 'application/json',
        });
      } finally { await context.close(); }
    });
}
