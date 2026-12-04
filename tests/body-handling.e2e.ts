import { expect, test, type Page } from '@playwright/test';
import { findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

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
        save.bodies = [{ id, kind, ...(worker ? { workerId: worker.id } : {}),
          ...(kind === 'alien' ? { variant: 'small' as const } : {}),
          x: x + 1.2, y, z, yaw: 0, age: 0 }];
        await loadLivingFixture(page, save);
        await expect(page.locator('#actionB span')).toHaveText(worker ? 'Aino' : 'Carry body');
        await interact();
        if (worker) {
          await expect(page.locator('#ainoLootFood')).toBeVisible();
          if (touch) await page.locator('#workerCarryBody').tap();
          else await page.locator('#workerCarryBody').click();
        }
        await expect(page.locator('#actionB span')).toHaveText('Drop body');
        const bodyPose = () => page.evaluate(bodyId => (window as Window & { __newDawnState(): {
          bodies: Array<{ id: string; falling: boolean; pose: { x: number; y: number; z: number; pitch: number } }>;
        } }).__newDawnState().bodies.find(body => body.id === bodyId)!, id);
        await expect.poll(async () => (await bodyPose()).pose.pitch).toBeGreaterThan(1.6);
        const carried = await saveLivingGame(page);
        expect(carried.bodies).toHaveLength(1);
        expect(carried.bodies![0]).toMatchObject({ id, kind, carried: true });
        if (worker) expect(carried.autonomousNpc?.inventory).toEqual(worker.inventory);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect(page.locator('#actionB span')).toHaveText('Drop body');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.down('w');
        await page.waitForTimeout(500);
        await page.keyboard.up('w');
        const loadedPose = (await bodyPose()).pose;
        expect(loadedPose.pitch).toBeGreaterThan(1.6);
        const carryingPlayer = await page.evaluate(() => (window as Window & { __newDawnState(): {
          player: { x: number; y: number; z: number };
        } }).__newDawnState().player);
        expect(loadedPose.y - carryingPlayer.y).toBeGreaterThan(1.4);
        expect(Math.hypot(loadedPose.x - carryingPlayer.x, loadedPose.z - carryingPlayer.z)).toBeGreaterThan(0.35);
        if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${kind}-carried.png`) });
        await interact();
        await expect.poll(async () => (await bodyPose()).falling, { intervals: [20, 40] }).toBe(true);
        await expect(page.locator('#toast')).toHaveText('Body dropped');
        await expect.poll(async () => (await bodyPose()).falling).toBe(false);
        const dropped = await saveLivingGame(page);
        expect(dropped.bodies).toHaveLength(1);
        expect(dropped.bodies![0].carried).toBeUndefined();
        expect(dropped.bodies![0].age).toBeGreaterThanOrEqual(carried.bodies![0].age);
        expect(Math.hypot(dropped.bodies![0].x - dropped.player.x, dropped.bodies![0].z - dropped.player.z)).toBeGreaterThan(1);
        expect(dropped.terrain).toEqual(save.terrain);
        await page.reload();
        await page.locator('#continueGame').click();
        const restored = await saveLivingGame(page);
        expect(restored.bodies![0]).toMatchObject({ id, kind });
        expect(restored.bodies![0].carried).toBeUndefined();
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
  await expect(page.locator('#actionB span')).toHaveText('Harvest carcass');
  await interact(page);
  await expect(page.locator('#toast')).toHaveText('Harvested 1 food');
  const harvested = await saveLivingGame(page);
  expect(harvested.resources.food).toBe(1);
  expect(harvested.wildlife).toHaveLength(0);
  await page.reload();
  await page.locator('#continueGame').click();
  await interact(page);
  expect((await saveLivingGame(page)).resources.food).toBe(1);
  base.wildlife![0].carcassAge = 43201;
  await loadLivingFixture(page, base);
  await interact(page);
  await expect(page.locator('#toast')).toHaveText('Nothing to interact with');
  const rotten = await saveLivingGame(page);
  expect(rotten.resources.food).toBe(0);
  expect(rotten.wildlife).toHaveLength(1);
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
  const bodies = () => page.evaluate(() => (window as Window & { __newDawnState(): {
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
