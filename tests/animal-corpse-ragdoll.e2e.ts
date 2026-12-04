import { expect, test, type Page } from '@playwright/test';
import type { AnimalCorpsePhysics } from '../src/systems/wildlife/animal-corpse-state';
import { findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

// AUTHORED ONLY: parent owns serial browser execution after source freeze.
type CorpseDebug = { id: string; x: number; z: number; authored: boolean;
  corpseStatus: string | null; corpsePhysics: AnimalCorpsePhysics | null };
const corpse = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { wildlife: CorpseDebug[] };
}).__newDawnState().wildlife.find(a => a.id === 'cow-99'));
async function settledAuthoredCow(page: Page) {
  await expect.poll(async () => {
    const animal = await corpse(page);
    return !!animal?.authored && animal.corpseStatus === 'articulated' && animal.corpsePhysics?.pose.sleeping;
  }, { timeout: 12000 }).toBe(true);
}

test('articulated cow contacts an owned raised floor, survives Continue and yields food exactly once',
  { tag: ['@bodies', '@animal-ragdoll'] }, async ({ page }, info) => {
    test.setTimeout(90000);
    const save = await startLivingFixture(page);
    delete save.highlandTerrain;
    const site = await findLivingSite(page, save);
    const x = site.x + 4, z = site.z, floorY = site.heights[1] + 2.4, top = floorY + 0.18;
    save.player = { x, y: top, z };
    save.depleted = site.depleted;
    save.npc = { x: x + 80, z: z + 80 };
    save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
    save.bodies = [];
    save.resources = { wood: 0, stone: 0, water: 0, food: 0 };
    save.torch = { crafted: false, equipped: false, lit: false };
    [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
      if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
    });
    save.structures = [-4, -2, 0, 2, 4].flatMap(dx => [-4, -2, 0, 2, 4].map(dz => ({
      id: `animal-floor:${dx}:${dz}`, kind: 'floor' as const, x: x + dx, z: z + dz, y: floorY,
      rotation: 0 as const, level: 1, open: false, owner: 'player' as const,
    })));
    // Build an isolated, genuine authored rig for the initial save fixture.
    // Never mutate live game actors or bypass the actual runtime's physics.
    const fixture = await page.evaluate(async ({ x, z, top }) => {
      const { createAnimal, disposeAnimal } = await import('/NewDawn/src/animal-assets.ts');
      const { attachAuthoredAnimal } = await import('/NewDawn/src/authored-animal.ts');
      const { bindQuadrupedCorpseRig } = await import('/NewDawn/src/systems/wildlife/quadruped-corpse-rig.ts');
      const { createRagdoll } = await import('/NewDawn/src/systems/wildlife/body-ragdoll.ts');
      const model = createAnimal('cow', 99);
      model.position.set(x + 1.5, top + 1.3, z); model.rotation.z = 0.3;
      attachAuthoredAnimal(model, 'cow', 99);
      try {
        const start = performance.now();
        while (!model.getObjectByName('authored-animal')) {
          if (performance.now() - start > 12000) throw new Error('Cow authored rig did not load');
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        }
        const rig = bindQuadrupedCorpseRig(model);
        if (!rig) throw new Error('Cow is missing its articulated anatomy');
        const spec = rig.specification(), pose = createRagdoll(rig.sample(), undefined, spec).snapshot();
        return { physics: { version: 1 as const, y: model.position.y, rig: rig.signature, pose },
          radii: [...spec.radii], terminal: rig.chains.frontLeft.at(-1)! };
      } finally { disposeAnimal(model); }
    }, { x, z, top });
    save.wildlife = [{ id: 'cow-99', species: 'cow', x: x + 1.5, z, homeX: x + 1.5, homeZ: z,
      health: 0, carcassAge: 0, carcassFood: 1, heading: 0, behavior: 'rest', decisionTimer: 4, attackTimer: 0, decisions: 0,
      corpsePhysics: fixture.physics }];
    await loadLivingFixture(page, save);
    await settledAuthoredCow(page);
    const settled = await corpse(page);
    expect(settled?.authored).toBe(true);
    const physical = settled!.corpsePhysics!;
    expect(physical.pose.points.length).toBeGreaterThan(48);
    expect(physical.pose.points.length).toBeLessThanOrEqual(96);
    const clearance = fixture.radii.map((radius, i) => physical.y + physical.pose.points[i * 3 + 1] - radius - top);
    expect(Math.min(...clearance)).toBeGreaterThan(-0.06);
    expect(Math.min(...clearance)).toBeLessThan(0.06);
    const offset = (points: number[], index: number) => points.slice(index * 3, index * 3 + 3).map((n, axis) => n - points[axis]);
    const initialLimb = offset(fixture.physics.pose.points, fixture.terminal), finalLimb = offset(physical.pose.points, fixture.terminal);
    expect(Math.hypot(...finalLimb.map((n, i) => n - initialLimb[i]))).toBeGreaterThan(0.05);
    const saved = await saveLivingGame(page), animal = saved.wildlife!.find(a => a.id === 'cow-99')!;
    expect(animal.corpsePhysics!.pose.sleeping).toBe(true);
    expect(saved.wildlife!.filter(a => a.id === 'cow-99')).toHaveLength(1);
    expect(saved.bodies ?? []).toEqual([]);
    expect(saved.structures).toEqual(save.structures);
    expect(saved.roads).toEqual(save.roads);
    expect(saved.resources.food).toBe(0);
    await page.reload(); await page.locator('#continueGame').click();
    await settledAuthoredCow(page);
    const restored = await corpse(page), resumed = restored!.corpsePhysics!;
    expect(restored!.authored).toBe(true);
    expect(restored!.corpseStatus).toBe('articulated');
    expect(resumed.rig).toBe(physical.rig);
    expect(resumed.pose.lengths).toEqual(physical.pose.lengths);
    const drift = fixture.radii.map((_, i) => Math.hypot(
      restored!.x + resumed.pose.points[i * 3] - settled!.x - physical.pose.points[i * 3],
      resumed.y + resumed.pose.points[i * 3 + 1] - physical.y - physical.pose.points[i * 3 + 1],
      restored!.z + resumed.pose.points[i * 3 + 2] - settled!.z - physical.pose.points[i * 3 + 2]));
    await info.attach('restored-cow-contact-state', { body: JSON.stringify({ settled, restored, drift }), contentType: 'application/json' });
    expect(Math.max(...drift)).toBeLessThan(0.18);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('cow-ragdoll-continued.png') });
    await expect(page.locator('#actionB span')).toHaveText('Harvest carcass');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('e');
    await expect(page.locator('#toast')).toHaveText('Harvested 1 food');
    const harvested = await saveLivingGame(page);
    expect(harvested.wildlife!.some(a => a.id === 'cow-99')).toBe(false);
    expect(harvested.resources.food).toBe(1);
    expect(harvested.structures).toEqual(save.structures);
    await page.reload(); await page.locator('#continueGame').click();
    const final = await saveLivingGame(page);
    expect(final.wildlife!.some(a => a.id === 'cow-99')).toBe(false);
    expect(final.resources.food).toBe(1);
    await info.attach('animal-corpse-evidence', { body: JSON.stringify({ fixture, settled, restored, clearance, drift }), contentType: 'application/json' });
  });
