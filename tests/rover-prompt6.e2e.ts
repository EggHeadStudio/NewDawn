import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';

type Snapshot = {
  vehicle: { x: number; z: number; yaw: number; speed: number; driving: boolean };
};
const snapshot = (page: Page) => page.evaluate(() =>
  (window as unknown as Window & { __newDawnState: () => Snapshot }).__newDawnState());

// Each Playwright test gets its own browser context. This changes only that
// context's saved fixture, not a developer's existing browser/IndexedDB data.
async function prepareRunway(page: Page, wall: boolean, paving = false) {
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  const runway = await page.evaluate(async ({ withWall, withPaving }) => {
    const worldUrl = '/NewDawn/src/world.ts';
    const saveUrl = '/NewDawn/src/save.ts';
    const { terrainHeight } = await import(worldUrl) as typeof import('../src/world');
    const { isSaveData } = await import(saveUrl) as typeof import('../src/save');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const saved = await new Promise<any>((resolve, reject) => {
      const request = db.transaction('saves').objectStore('saves').get('primary');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    let start: { x: number; z: number } | undefined;
    for (const z of [0, 1_000_000, -1_000_000, 2_000_000, -2_000_000]) {
      for (let x = -16_000_000; x <= 16_000_000; x += 2_000_000) {
        if (Math.abs(x) < 1000) continue;
        const height = terrainHeight(x, z, saved.seed);
        let dry = height > 1;
        for (let dx = -4; dry && dx <= 120; dx += 2) {
          for (const dz of [-12, 0, 12]) {
            const sample = terrainHeight(x + dx, z + dz, saved.seed);
            if (sample <= 0.5 || Math.abs(sample - height) > 0.3) dry = false;
          }
        }
        if (dry) { start = { x, z }; break; }
      }
      if (start) break;
    }
    if (!start) throw new Error('No dry, nearly level rover runway found');
    const { x, z } = start;
    const wallX = x + 85;
    saved.version = 11;
    delete saved.planetPositions;
    delete saved.serviceStation;
    saved.player = { x: x - 1, y: terrainHeight(x - 1, z, saved.seed), z };
    saved.vehicle = { x, z }; // Old saves had no yaw.
    saved.npc = { x: x - 100, z: z + 100 };
    saved.wildlife = [];
    saved.resources.wood = 7;
    saved.terrain = { '0,0': -0.35 };
    saved.depleted = ['0,3'];
    saved.mining = {};
    saved.selectedWeapon = 'fists';
    saved.calendar.minute = 720;
    saved.buildings = [{ kind: 'storage', x: x - 20, z: z + 20,
      y: terrainHeight(x - 20, z + 20, saved.seed), rotation: 0, charge: 0 }];
    saved.roads = [{ id: 'rover-saved-road', kind: 'dirt', x, z: z + 20,
      height: terrainHeight(x, z + 20, saved.seed), rotation: 0, width: 2 }];
    if (withPaving) {
      const height = terrainHeight(x + 24, z, saved.seed);
      for (let dx = 19; dx <= 33; dx++) for (let dz = -1; dz <= 1; dz++) {
        saved.terrain[`${x + dx},${z + dz}`] = height - terrainHeight(x + dx, z + dz, saved.seed);
      }
      for (let dx = 20; dx <= 32; dx += 2) {
        saved.roads.push({ id: `paving-${dx}`, kind: 'paving', x: x + dx, z,
          height, rotation: 0, width: 2 });
      }
    }
    saved.paint = [];
    saved.structures = withWall ? [{ id: 'rover-wall', kind: 'wall', x: wallX, z,
      y: terrainHeight(wallX, z, saved.seed), level: 0, rotation: 1, open: false }] : [];
    if (!isSaveData(saved)) throw new Error('Invalid rover legacy-save fixture');
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(saved, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { x, z, wallX };
  }, { withWall: wall, withPaving: paving });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect((await snapshot(page)).vehicle.yaw).toBeCloseTo(0, 5);
  return runway;
}

test('drives across saved paving without losing motion', { tag: ['@input'] }, async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const runway = await prepareRunway(page, false, true);
  await page.keyboard.press('e');
  await expect(page.locator('#vehicleIndicator')).toBeVisible();
  await page.keyboard.down('w');
  await expect.poll(async () => (await snapshot(page)).vehicle.x, { timeout: 30000 }).toBeGreaterThan(runway.x + 23);
  expect((await snapshot(page)).vehicle.speed).toBeGreaterThan(1);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('driving-paving.png') });
  await expect.poll(async () => (await snapshot(page)).vehicle.x, { timeout: 30000 }).toBeGreaterThan(runway.x + 35);
  expect((await snapshot(page)).vehicle.speed).toBeGreaterThan(1);
  await page.keyboard.up('w');
});

async function readPrimary(page: Page) {
  return page.evaluate(() => new Promise<any>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onsuccess = () => { resolve(get.result); db.close(); };
      get.onerror = () => reject(get.error);
    };
  }));
}

test('desktop brakes at speed, stops at a wall, exits and reloads a legacy save', { tag: ['@input'] }, async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const runway = await prepareRunway(page, true);
  await page.keyboard.press('e');
  await expect(page.locator('#vehicleIndicator')).toBeVisible();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('rover-suspension.png') });
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(1000);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('rover-suspension-close.png') });
  await page.mouse.wheel(0, 600);

  await page.keyboard.down('w');
  await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 30000 }).toBeGreaterThan(13.5);
  await page.keyboard.press('e');
  await expect(page.locator('#toast')).toContainText('Stop the rover');
  expect((await snapshot(page)).vehicle.driving).toBe(true);
  const brakeStart = (await snapshot(page)).vehicle.x;
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 15000 }).toBeLessThan(1);
  await page.keyboard.up('s');
  const brakeEnd = (await snapshot(page)).vehicle.x;
  expect(brakeEnd - brakeStart).toBeLessThan(16);
  await expect.poll(async () => Math.abs((await snapshot(page)).vehicle.speed)).toBeLessThanOrEqual(0.3);

  await page.keyboard.down('w');
  await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 30000 }).toBeGreaterThan(13.5);
  await expect.poll(async () => (await snapshot(page)).vehicle.x, { timeout: 30000 }).toBeGreaterThan(runway.x + 65);
  await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 30000 }).toBeLessThan(0.3);
  await page.keyboard.up('w');
  await expect.poll(async () => Math.abs((await snapshot(page)).vehicle.speed)).toBeLessThan(0.1);
  const parked = (await snapshot(page)).vehicle;
  expect(parked.x).toBeLessThan(runway.wallX - 1);
  await page.keyboard.press('e');
  await expect(page.locator('#vehicleIndicator')).toBeHidden();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  const saved = await readPrimary(page);
  expect(saved.resources.wood).toBe(7);
  expect(saved.terrain['0,0']).toBe(-0.35);
  expect(saved.depleted).toContain('0,3');
  expect(saved.buildings).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'storage', x: runway.x - 20, z: runway.z + 20 })]));
  expect(saved.roads).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'rover-saved-road', x: runway.x, z: runway.z + 20 })]));
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).vehicle.x).toBeCloseTo(saved.vehicle.x, 2);
  const restored = (await snapshot(page)).vehicle;
  expect(restored.x).toBeCloseTo(saved.vehicle.x, 2);
  expect(restored.z).toBeCloseTo(saved.vehicle.z, 2);
  expect(restored.yaw).toBeCloseTo(saved.vehicle.yaw, 3);
});

test('shows the inboard suspension while steering in gameplay', { tag: ['@input'] }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepareRunway(page, false);
  await page.keyboard.press('e');
  await expect(page.locator('#vehicleIndicator')).toBeVisible();
  await page.locator('#legacyCamera').evaluate((element: HTMLInputElement) => {
    element.checked = true;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -600);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(800, 280, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.down('w');
  await expect.poll(async () => (await snapshot(page)).vehicle.speed).toBeGreaterThan(5);
  const yaw = (await snapshot(page)).vehicle.yaw;
  await page.keyboard.down('d');
  await expect.poll(async () => Math.abs((await snapshot(page)).vehicle.yaw - yaw)).toBeGreaterThan(0.04);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('suspension-steering.png') });
  await page.keyboard.up('d');
  await page.keyboard.up('w');
});

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test.describe(`${viewport.width}x${viewport.height} rover touch`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('steers and brakes simultaneously with gas, and refuses a moving exit', { tag: ['@input'] }, async ({ page }, testInfo) => {
      test.setTimeout(120000);
      await prepareRunway(page, false);
      await page.locator('#actionB').tap();
      await expect(page.locator('#exitVehicle')).toBeVisible();
      const box = async (selector: string) => {
        const result = await page.locator(selector).boundingBox();
        if (!result) throw new Error(`Missing ${selector}`);
        return result;
      };
      const stick = await box('#joystick'), gasBox = await box('#actionA');
      const brakeBox = await box('#actionB'), exitBox = await box('#exitVehicle');
      const point = (id: number, x: number, y: number) => ({ id, x, y, radiusX: 6, radiusY: 6, force: 1 });
      const gas = point(1, gasBox.x + gasBox.width / 2, gasBox.y + gasBox.height / 2);
      const steer = point(2, stick.x + stick.width / 2 + 34, stick.y + stick.height / 2);
      const brake = point(3, brakeBox.x + brakeBox.width / 2, brakeBox.y + brakeBox.height / 2);
      const exit = point(4, exitBox.x + exitBox.width / 2, exitBox.y + exitBox.height / 2);
      const touch = await page.context().newCDPSession(page);
      try {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas] });
        await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 30000 }).toBeGreaterThan(13.5);
        const yaw = (await snapshot(page)).vehicle.yaw;
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, steer] });
        await expect.poll(async () => Math.abs((await snapshot(page)).vehicle.yaw - yaw)).toBeGreaterThan(0.03);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('rover-steering.png') });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, steer, exit] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [exit] });
        await expect(page.locator('#toast')).toContainText('Stop the rover');
        expect((await snapshot(page)).vehicle.driving).toBe(true);
        // Brake must win while both pedals remain pressed.
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, steer, brake] });
        await expect.poll(async () => (await snapshot(page)).vehicle.speed, { timeout: 15000 }).toBeLessThan(1);
      } finally {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
      }
      await expect.poll(async () => Math.abs((await snapshot(page)).vehicle.speed)).toBeLessThanOrEqual(0.3);
      await page.locator('#exitVehicle').tap();
      await expect(page.locator('#vehicleIndicator')).toBeHidden();
    });
  });
}
