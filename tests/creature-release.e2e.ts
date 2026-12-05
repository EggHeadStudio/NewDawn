import { expect, test, type Page } from '@playwright/test';
import { canonicalPositions, findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import type { AnimalCorpsePhysics } from '../src/systems/wildlife/animal-corpse-state';
import { planetCoordinates } from '../src/planet';
import { wildlifeMaxHealth } from '../src/wildlife';

type Creature = { id: string; authored: boolean; lod: number | null; authoredTriangles: number;
  corpseStatus: string | null; corpsePhysics: AnimalCorpsePhysics | null };
const state = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { wildlife: Creature[]; rendering: { calls: number; triangles: number } };
}).__newDawnState());

test('a resting moose meets sloped terrain and a stationary worker follows live terrain edits',
  { tag: ['@creatures', '@world', '@npc'] }, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const save = await startLivingFixture(page), site = await findLivingSite(page, save);
    delete save.highlandTerrain;
    const x = site.x + 4, z = site.z, base = site.heights[1];
    const worker = { x: x + 1, y: base, z: z - 2 };
    save.player = { x: site.x - 1, z: z - 1, y: site.heights[0] };
    save.npc = { x: x + 80, z: z + 80 };
    save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
    save.depleted = site.depleted;
    expect(save.autonomousNpc).toBeDefined();
    Object.assign(save.autonomousNpc!, { ...worker, order: 'stay', hunger: 100, thirst: 100 });
    for (const other of [save.secondSurvivor, ...(save.additionalWorkers ?? [])]) {
      if (other) Object.assign(other, { x: x + 90, z: z + 90, order: 'stay' });
    }
    save.terrain = await page.evaluate(async ({ seed, x, z, base }) => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetCoordinates } = await import('/NewDawn/src/planet.ts');
      const world = new World(seed);
      try {
        return Object.fromEntries([-3, -2, -1, 0, 1, 2, 3].flatMap(dx => [-3, -2, -1, 0, 1, 2, 3].map(dz => {
          const p = planetCoordinates(x + dx, z + dz);
          return [`${Math.round(p.x)},${Math.round(p.z)}`, base + 0.22 * dx + 0.19 * dz - world.heightAt(x + dx, z + dz)];
        })));
      } finally { world.dispose(); }
    }, { seed: save.seed, x, z, base });
    save.wildlife = [{ id: 'moose-99', species: 'moose', x, z, homeX: x, homeZ: z, heading: 0,
      health: wildlifeMaxHealth('moose'), behavior: 'rest', decisionTimer: 40, attackTimer: 0, decisions: 0 }];
    await loadLivingFixture(page, save);
    const behavior = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { wildlife: { id: string; behavior: string }[] };
    }).__newDawnState().wildlife.find(animal => animal.id === 'moose-99')?.behavior);
    const footing = () => page.evaluate(() => (window as unknown as {
      __newDawnAnimalFooting(id: string): { clearance: number; pitch: number; roll: number } | null;
    }).__newDawnAnimalFooting('moose-99'));
    await expect.poll(async () => Math.abs((await footing())?.pitch ?? 0)).toBeGreaterThan(0.12);
    expect(await behavior()).toBe('rest');
    const stance = await footing();
    expect(stance!.clearance).toBeGreaterThan(-0.07);
    expect(stance!.clearance).toBeLessThan(0.07);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('moose-on-slope.png') });
    const workerState = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { autonomousNpc: typeof worker };
    }).__newDawnState().autonomousNpc);
    const before = await workerState();
    expect(before.x).toBeCloseTo(worker.x, 5);
    expect(before.z).toBeCloseTo(worker.z, 5);
    await page.locator('#toolHubButton').click();
    await page.locator('[data-hub="terrain"]').click();
    await page.locator('[data-terrain="raise"]').click();
    await page.locator('#terrainBrush').fill('1');
    // Aim inside the worker's brush cell, not exactly on the floating-point vertex boundary.
    const brushPoint = { x: worker.x + 0.4, z: worker.z + 0.4, y: before.y + 0.4 * (0.22 + 0.19) };
    const screen = await page.evaluate(point => (window as unknown as {
      __newDawnProject(p: typeof point): { x: number; y: number };
    }).__newDawnProject(point), brushPoint);
    await page.mouse.click(screen.x, screen.y);
    await expect(page.locator('#terrainStatus')).toContainText('RAISE');
    await expect.poll(async () => (await workerState()).y).toBeGreaterThan(before.y + 0.18);
    const after = await workerState();
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.z).toBeCloseTo(before.z, 5);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('moose-and-worker-on-terrain.png') });
    const saved = await saveLivingGame(page);
    const key = planetCoordinates(worker.x, worker.z);
    expect(saved.terrain[`${Math.round(key.x)},${Math.round(key.z)}`])
      .toBeGreaterThan(save.terrain[`${Math.round(key.x)},${Math.round(key.z)}`] + 0.18);
    await page.reload(); await page.locator('#continueGame').click();
    await expect.poll(async () => (await workerState()).y).toBeCloseTo(after.y, 4);
    await info.attach('real-terrain-footing', { body: JSON.stringify({ stance, before, after }), contentType: 'application/json' });
  });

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
