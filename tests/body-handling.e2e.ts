import { expect, test, type Page } from '@playwright/test';
import { findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import type { BodyDebugState } from '../src/systems/wildlife/bodies';

const bodyDebug = (page: Page, id: string) => page.evaluate(bodyId => (window as unknown as {
  __newDawnState(): { bodies: BodyDebugState[] };
}).__newDawnState().bodies.find(body => body.id === bodyId), id);
async function settledBody(page: Page, id: string) {
  await expect.poll(async () => {
    const body = await bodyDebug(page, id);
    return !!body?.authored && body.articulated && body.visible && !body.falling && body.ragdoll?.sleeping;
  }, { timeout: 12000 }).toBe(true);
}

for (const touch of [false, true]) {
  const layout = touch ? 'portrait' : 'desktop';
  test(`carry, Continue and drop human and alien bodies in ${layout}`, { tag: '@bodies' }, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    const interact = async () => {
      if (touch) await page.locator('#actionB').tap();
      else { await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await page.keyboard.press('e'); }
    };
    try {
      const base = await startLivingFixture(page);
      const { x, z, heights: [y], depleted } = await findLivingSite(page, base);
      base.player = { x, y, z };
      base.depleted = depleted;
      base.npc = { x: x + 80, z: z + 80 };
      base.vehicle = { ...base.vehicle, x: x + 85, z: z + 85 };
      base.torch = { crafted: false, equipped: false, lit: false };
      [base.autonomousNpc, base.secondSurvivor, ...(base.additionalWorkers ?? [])].forEach((worker, index) => {
        if (worker) Object.assign(worker, { x: x + 90 + index * 3, z: z + 90, order: 'stay' });
      });
      for (const kind of ['human', 'alien'] as const) {
        const save = structuredClone(base);
        const worker = kind === 'human' ? save.autonomousNpc : undefined;
        if (worker) Object.assign(worker, { x: x + 1.2, y, z, health: 0, inventory: { food: 1, water: 1 } });
        const id = worker ? `worker:${worker.id}` : 'body:1';
        const bodyPose = () => bodyDebug(page, id);
        save.bodies = [{ id, kind, ...(worker ? { workerId: worker.id } : {}),
          ...(kind === 'alien' ? { variant: 'small' as const } : {}),
          x: x + 1.2, y, z, yaw: 0, age: 0 }];
        await loadLivingFixture(page, save);
        await settledBody(page, id);
        await expect(page.locator('#actionB span')).toHaveText(worker ? 'Aino' : 'Carry body');
        await interact();
        if (worker) {
          await expect(page.locator('#ainoLootFood')).toBeVisible();
          if (touch) await page.locator('#workerCarryBody').tap();
          else await page.locator('#workerCarryBody').click();
        }
        await expect(page.locator('#actionB span')).toHaveText('Drop body');
        await expect.poll(async () => (await bodyPose())?.pose?.pitch ?? 0).toBeGreaterThan(1.6);
        const carried = await saveLivingGame(page);
        expect(carried.bodies).toHaveLength(1);
        expect(carried.bodies![0]).toMatchObject({ id, kind, carried: true });
        if (worker) expect(carried.autonomousNpc?.inventory).toEqual(worker.inventory);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect(page.locator('#actionB span')).toHaveText('Drop body');
        await expect.poll(async () => (await bodyPose())?.authored, { timeout: 12000 }).toBe(true);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.down('w');
        await page.waitForTimeout(500);
        await page.keyboard.up('w');
        const loadedPose = (await bodyPose())!.pose!;
        expect(loadedPose.pitch).toBeGreaterThan(1.6);
        const carryingPlayer = await page.evaluate(() => (window as unknown as { __newDawnState(): {
          player: { x: number; y: number; z: number };
        } }).__newDawnState().player);
        expect(loadedPose.y - carryingPlayer.y).toBeGreaterThan(1.4);
        expect(Math.hypot(loadedPose.x - carryingPlayer.x, loadedPose.z - carryingPlayer.z)).toBeGreaterThan(0.35);
        if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${kind}-carried.png`) });
        await interact();
        await expect.poll(async () => (await bodyPose())?.falling, { intervals: [20, 40] }).toBe(true);
        await expect(page.locator('#toast')).toHaveText('Body dropped');
        await settledBody(page, id);
        const dropped = await saveLivingGame(page);
        expect(dropped.bodies).toHaveLength(1);
        expect(dropped.bodies![0].carried).toBeUndefined();
        expect(dropped.bodies![0].age).toBeGreaterThanOrEqual(carried.bodies![0].age);
        const physical = dropped.bodies![0];
        expect(physical.ragdoll?.sleeping).toBe(true);
        expect(physical.ragdoll?.points).toHaveLength(48);
        expect(physical.ragdoll!.lengths.every(length => length > 0)).toBe(true);
        const clearance = await page.evaluate(async body => {
          const { World } = await import('/NewDawn/src/world.ts');
          const world = new World(body.seed);
          try {
            return Array.from({ length: 16 }, (_, index) => {
              const points = body.remains.ragdoll!.points;
              const x = body.remains.x + points[index * 3], z = body.remains.z + points[index * 3 + 2];
              return body.remains.y + points[index * 3 + 1] - world.heightAt(x, z);
            });
          } finally { world.dispose(); }
        }, { seed: dropped.seed, remains: physical });
        expect(Math.min(...clearance)).toBeGreaterThan(-0.15);
        expect(dropped.terrain).toEqual(save.terrain);
        await page.reload();
        await page.locator('#continueGame').click();
        await settledBody(page, id);
        const restored = await saveLivingGame(page);
        expect(restored.bodies![0]).toMatchObject({ id, kind });
        expect(restored.bodies![0].carried).toBeUndefined();
        expect(restored.bodies![0].ragdoll?.points).toHaveLength(48);
        if (worker) expect(restored.autonomousNpc?.inventory).toEqual(worker.inventory);
      }
    } finally { await context.close(); }
  });
}

test('fresh animal food is harvested once, while rotten carcasses give no food', { tag: '@bodies' }, async ({ page }) => {
  const base = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, base);
  Object.assign(base, { player: { x, y, z }, depleted, bodies: [] });
  base.npc = { x: x + 80, z: z + 80 };
  base.vehicle = { ...base.vehicle, x: x + 85, z: z + 85 };
  [base.autonomousNpc, base.secondSurvivor, ...(base.additionalWorkers ?? [])].forEach((worker, index) => {
    if (worker) Object.assign(worker, { x: x + 90 + index * 3, z: z + 90, order: 'stay' });
  });
  base.resources = { wood: 0, stone: 0, water: 0, food: 0 };
  base.wildlife = [{ id: 'rabbit-99', species: 'rabbit', x: x + 1.2, z, homeX: x + 1.2, homeZ: z,
    heading: 0, health: 0, behavior: 'rest', decisionTimer: 4, attackTimer: 0, decisions: 0, carcassAge: 0 }];
  await loadLivingFixture(page, base);
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as {
    __newDawnState(): { wildlife: Array<{ id: string; corpseStatus: string | null; corpsePhysics: { pose: { sleeping: boolean } } | null }> };
  }).__newDawnState().wildlife.find(animal => animal.id === 'rabbit-99')))?.corpsePhysics?.pose.sleeping,
  { timeout: 12000 }).toBe(true);
  await expect(page.locator('#actionB span')).toHaveText('Harvest carcass');
  await interact(page);
  await expect(page.locator('#toast')).toHaveText('Harvested 1 food');
  const harvested = await saveLivingGame(page);
  expect(harvested.resources.food).toBe(1);
  expect(harvested.wildlife?.some(animal => animal.id === 'rabbit-99')).toBe(false);
  await page.reload();
  await page.locator('#continueGame').click();
  await interact(page);
  const continued = await saveLivingGame(page);
  expect(continued.resources.food).toBe(1);
  expect(continued.wildlife?.some(animal => animal.id === 'rabbit-99')).toBe(false);
  base.wildlife![0].carcassAge = 43201;
  await loadLivingFixture(page, base);
  await interact(page);
  await expect(page.locator('#toast')).toHaveText('Nothing to interact with');
  const rotten = await saveLivingGame(page);
  expect(rotten.resources.food).toBe(0);
  expect(rotten.wildlife?.filter(animal => animal.id === 'rabbit-99')).toHaveLength(1);
  expect(rotten.wildlife?.find(animal => animal.id === 'rabbit-99')?.carcassAge).toBeGreaterThanOrEqual(43201);
});

async function interact(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('e');
}

test('body stages and expiry persist across Continue', { tag: '@bodies' }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
  save.player = { x, y, z }; save.depleted = depleted;
  save.bodies = [0, 43201, 86401, 172800].map((age, index) => ({
    id: `body:${index + 1}`, kind: 'alien', variant: 'small',
    x: x + 1.5 + index, y, z, yaw: 0, age,
  }));
  await loadLivingFixture(page, save);
  const bodies = () => page.evaluate(() => (window as unknown as { __newDawnState(): {
    bodies: Array<{ id: string; stage: string; visible: boolean; flies: boolean }>;
  } }).__newDawnState().bodies);
  await expect.poll(bodies).toEqual([
    expect.objectContaining({ id: 'body:1', stage: 'fresh', visible: true, flies: false }),
    expect.objectContaining({ id: 'body:2', stage: 'decaying', visible: true }),
    expect.objectContaining({ id: 'body:3', stage: 'bones', visible: true, flies: false }),
  ]);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('body-decay-stages.png') });
  const saved = await saveLivingGame(page);
  expect(saved.bodies).toHaveLength(3);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await bodies()).map(body => body.stage)).toEqual(['fresh', 'decaying', 'bones']);
});
