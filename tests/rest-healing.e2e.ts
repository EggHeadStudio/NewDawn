import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';

type State = {
  player: { x: number; z: number };
  health: number;
  resources: { food: number; water: number };
  rest: { stillSeconds: number; healingCredit: number };
};

async function state(page: Page): Promise<State> {
  return page.evaluate(() => (window as unknown as { __newDawnState(): State }).__newDawnState());
}

async function prepareRoom(page: Page, roof: boolean, food: number, water: number) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.evaluate(async ({ roof, food, water }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const data = await new Promise<SaveData>((resolve, reject) => {
      const request = db.transaction('saves').objectStore('saves').get('primary');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const world = new World(data.seed);
    let site: { x: number; y: number; z: number } | undefined;
    for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
      const y = world.heightAt(x, z);
      if (y < 1 || [-1, 0, 1].some(dx => [-1, 0, 1].some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))) continue;
      site = { x, y, z };
    }
    if (!site) throw new Error('No room site found');
    world.updateChunks(site.x, site.z, true);
    data.version = 11;
    delete data.planetPositions;
    delete data.autonomousNpc;
    delete data.healingCredit;
    data.player = { ...site, y: site.y + 0.18 };
    data.npc = { x: site.x + 30, z: site.z + 30 };
    data.vehicle = { x: site.x + 35, z: site.z + 35 };
    data.wildlife = [];
    data.buildings = [];
    data.autoRoof = false;
    data.pendingRoofs = [];
    data.health = 60;
    data.needs = { hunger: 50, thirst: 50 };
    data.resources = { wood: 0, stone: 0, food, water };
    data.selectedWeapon = 'fists';
    data.calendar.minute = 720;
    data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
    const common = { y: site.y, level: 0, open: false };
    data.structures = [
      { ...common, id: 'floor', kind: 'floor', x: site.x, z: site.z, rotation: 0 },
      { ...common, id: 'north', kind: 'wall', x: site.x, z: site.z - 1, rotation: 0 },
      { ...common, id: 'south', kind: 'wall', x: site.x, z: site.z + 1, rotation: 0 },
      { ...common, id: 'west', kind: 'wall', x: site.x - 1, z: site.z, rotation: 1 },
      { ...common, id: 'east', kind: 'wall', x: site.x + 1, z: site.z, rotation: 1 },
      ...(roof ? [{ ...common, id: 'roof', kind: 'roof', x: site.x, z: site.z, rotation: 0 }] : []),
    ];
    world.dispose();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Room fixture aborted'));
    });
    db.close();
  }, { roof, food, water });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`shelter rest ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('pays for recovery, pauses, interrupts on movement and preserves its meal across reload', { tag: ['@survival'] }, async ({ page }, testInfo) => {
      test.setTimeout(90000);
      await page.goto('./');
      await page.locator('#newGame').click();
      await prepareRoom(page, true, 1, 1);
      await expect(page.locator('#restStatus')).toContainText('Resting: 1 food and 1 water');
      await page.locator('#pauseButton').click();
      const paused = await state(page);
      await page.waitForTimeout(1200);
      expect((await state(page)).rest.stillSeconds).toBe(paused.rest.stillSeconds);
      expect((await state(page)).health).toBe(paused.health);
      await page.locator('#resumeGame').click();
      await expect.poll(async () => (await state(page)).health, { timeout: 15000 }).toBeGreaterThan(60.3);
      const healed = await state(page);
      expect(healed.resources.food).toBe(0);
      expect(healed.resources.water).toBe(0);
      expect(healed.rest.healingCredit).toBeGreaterThan(0);
      await expect(page.locator('#restStatus')).toHaveText('Resting: healing');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('resting.png') });

      if (layout.touch) {
        const rect = (await page.locator('#joystick').boundingBox())!;
        const touch = await page.context().newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 - 25 }] });
        await page.waitForTimeout(500);
        expect((await state(page)).rest.stillSeconds).toBe(0);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
      } else {
        await page.keyboard.down('w');
        await page.waitForTimeout(500);
        expect((await state(page)).rest.stillSeconds).toBe(0);
        await page.keyboard.up('w');
      }
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#toast')).toHaveText('World saved');
      const saved = await state(page);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#menu')).toBeHidden();
      const restored = await state(page);
      expect(restored.health).toBeCloseTo(saved.health, 2);
      expect(restored.rest.healingCredit).toBeCloseTo(saved.rest.healingCredit, 2);
      expect(restored.resources.food).toBe(0);
      expect(restored.resources.water).toBe(0);
      await expect.poll(async () => (await state(page)).health, { timeout: 15000 }).toBeGreaterThan(saved.health + 0.3);
    });
  });
}

test('requires a roof and both supplies, without spending a partial meal', { tag: ['@survival'] }, async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareRoom(page, false, 1, 1);
  await page.waitForTimeout(6500);
  expect((await state(page)).health).toBe(60);
  expect((await state(page)).resources.food).toBe(1);
  await prepareRoom(page, true, 1, 0);
  await expect(page.locator('#restStatus')).toHaveText('Rest needs 1 food and 1 water in Pack', { timeout: 15000 });
  expect((await state(page)).health).toBe(60);
  expect((await state(page)).resources.food).toBe(1);
});

test('enemy damage interrupts recovery and Finnish feedback stays readable', { tag: ['@survival'] }, async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareRoom(page, true, 1, 1);
  await page.locator('#pauseButton').click();
  await page.locator('#pausePanel select[data-language]').selectOption('fi');
  await page.locator('#resumeGame').click();
  await expect(page.locator('#restStatus')).toHaveText('Lepää: terveys palautuu', { timeout: 15000 });
  const before = await state(page);
  await page.evaluate(({ x, z }) => {
    (window as unknown as { __newDawnSpawnEnemy(kind: string, x: number, z: number): void })
      .__newDawnSpawnEnemy('undead', x, z + 0.7);
  }, before.player);
  await expect.poll(async () => (await state(page)).health, { timeout: 15000 }).toBeLessThan(before.health - 1);
  const injured = await state(page);
  expect(injured.rest.stillSeconds).toBe(0);
  expect(injured.rest.healingCredit).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  expect((await state(page)).health).toBeLessThanOrEqual(injured.health);
});

test('deprivation rescues the player to camp and preserves the save', { tag: ['@survival', '@save'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareRoom(page, true, 0, 0);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  const expected = await page.evaluate(async () => {
    const { safeSpawn } = await import('/NewDawn/src/world.ts');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const save = await new Promise<SaveData>((resolve, reject) => {
      const request = db.transaction('saves').objectStore('saves').get('primary');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const spawn = safeSpawn(save.seed);
    if (!spawn) throw new Error('No safe camp for rescue fixture');
    save.health = 0.01;
    save.needs = { hunger: 0, thirst: 0 };
    save.resources = { wood: 4, stone: 3, food: 0, water: 0 };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(save, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Rescue fixture aborted'));
    });
    db.close();
    return { spawn, seed: save.seed };
  });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#toast')).toHaveText('You were rescued and returned to camp', { timeout: 10000 });
  await expect.poll(async () => (await state(page)).health).toBe(100);
  const rescued = await state(page);
  expect(rescued.player.x).toBeCloseTo(expected.spawn.x, 3);
  expect(rescued.player.z).toBeCloseTo(expected.spawn.z, 3);

  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = await new Promise<SaveData>((resolve, reject) => {
      const request = db.transaction('saves').objectStore('saves').get('primary');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return result;
  });
  expect(saved.seed).toBe(expected.seed);
  expect(saved.health).toBe(100);
  expect(saved.needs!.hunger).toBeGreaterThan(24);
  expect(saved.needs!.thirst).toBeGreaterThan(24);
  expect(saved.resources).toEqual({ wood: 4, stone: 3, food: 0, water: 0 });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
  const reloaded = await state(page);
  expect(reloaded.health).toBe(100);
  expect(reloaded.player.x).toBeCloseTo(expected.spawn.x, 3);
  expect(reloaded.player.z).toBeCloseTo(expected.spawn.z, 3);
});
