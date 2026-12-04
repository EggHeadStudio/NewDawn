import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';

type State = { player: { x: number; y: number; z: number }; swimming: boolean;
  diving: { diving: boolean; air: number; surfacing: boolean }; health: number; cameraView: { y: number; pitch: number } };

async function state(page: Page): Promise<State> {
  return page.evaluate(() => (window as unknown as { __newDawnState(): State }).__newDawnState());
}

async function save(page: Page): Promise<SaveData> {
  return page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onsuccess = () => { db.close(); resolve(get.result); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  }));
}

async function placeAtSea(page: Page, feminine: boolean, storm = false) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const data = await save(page);
  const point = await page.evaluate(async ({ seed, storm }) => {
    const { terrainHeight } = await import('/NewDawn/src/world.ts');
    let deepest: { x: number; z: number; y: number } | undefined;
    for (let z = -60; z <= 60; z += 2) for (let x = -60; x <= 60; x += 2) {
      const heights = [[x, z], [x + 2, z], [x - 2, z], [x, z + 2], [x, z - 2]]
        .map(([px, pz]) => terrainHeight(px, pz, seed));
      if (!heights.every(height => height < -2.2)) continue;
      if (!storm) return { x, z, y: heights[0] };
      if (!deepest || heights[0] < deepest.y) deepest = { x, z, y: heights[0] };
    }
    if (deepest) return deepest;
    throw new Error('No deep water found');
  }, { seed: data.seed, storm });
  const geographic = await page.evaluate(async point => {
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    return planetPositionToGeographic(point.x, point.z, point.y);
  }, point);
  data.player = point;
  data.planetPositions!.player = geographic;
  data.wildlife = [];
  if (storm) {
    data.calendar.day = await page.evaluate(async seed => {
      const { weatherForDay } = await import('/NewDawn/src/calendar.ts');
      const day = Array.from({ length: 250 }, (_, i) => i + 1).find(day => weatherForDay(day, seed) === 'Storm');
      if (day === undefined) throw new Error('No storm day in fixture range');
      return day;
    }, data.seed);
    data.calendar.minute = 720;
  }
  data.appearance!.body = feminine ? 'feminine' : 'masculine';
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), data);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await state(page)).swimming).toBe(true);
  await expect.poll(async () => (await state(page)).player.y, { timeout: 10000 }).toBeGreaterThan(-0.4);
}

test('renders deep ocean swell in storm weather without changing surface swimming', { tag: ['@input'] }, async ({ page }, info) => {
  const shaderErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && /shader error|VALIDATE_STATUS/i.test(message.text())) shaderErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await placeAtSea(page, false, true);
  await expect(page.locator('#seasonText')).toContainText('STORM');
  if (captureScreenshots) {
    await page.waitForTimeout(1700);
    await page.screenshot({ path: info.outputPath('offshore-storm.png') });
  }
  expect((await state(page)).swimming).toBe(true);
  expect(shaderErrors).toEqual([]);
});

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false, feminine: false },
  { name: 'portrait', width: 390, height: 844, touch: true, feminine: true },
  { name: 'landscape', width: 844, height: 390, touch: true, feminine: false },
]) {
  test.describe(`diving ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('dives, preserves breath on reload and surfaces without healing', { tag: ['@input'] }, async ({ page }, testInfo) => {
      test.setTimeout(120000);
      await page.goto('./');
      if (layout.touch) await page.locator('#newGame').tap(); else await page.locator('#newGame').click();
      await placeAtSea(page, layout.feminine);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('surface.png') });
      if (!layout.touch) {
        await page.keyboard.down('w');
        await page.waitForTimeout(500);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('swimming-1.png') });
        await page.waitForTimeout(600);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('swimming-2.png') });
        await page.keyboard.up('w');
      }

      if (layout.touch) {
        await page.locator('#jumpButton').tap();
        await page.locator('#jumpButton').tap();
      } else {
        await page.keyboard.press('v');
        await page.keyboard.press('v');
      }
      await expect.poll(async () => (await state(page)).diving.diving).toBe(true);
      await expect(page.locator('#airVital')).toBeVisible({ timeout: 10000 });
      await expect.poll(async () => (await state(page)).cameraView.y, { timeout: 10000 }).toBeLessThan(-0.08);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('underwater.png') });
      if (layout.touch) {
        await page.waitForTimeout(1000);
        const before = await state(page);
        const rect = (await page.locator('#joystick').boundingBox())!;
        const stick = { id: 1, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 - 30 };
        const camera = { id: 2, x: layout.width * 0.53, y: layout.height * 0.47 };
        const movedCamera = { ...camera, y: camera.y + Math.min(140, layout.height * 0.28) };
        const touch = await page.context().newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stick] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stick, camera] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [stick, movedCamera] });
        await page.waitForTimeout(1200);
        const moved = await state(page);
        expect(moved.cameraView.pitch).toBeGreaterThan(before.cameraView.pitch + 0.15);
        expect(Math.hypot(moved.player.x - before.player.x, moved.player.z - before.player.z)).toBeGreaterThan(0.3);
        expect(moved.player.y).toBeLessThan(before.player.y);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
      }
      await page.locator('#pauseButton').click();
      const pausedAir = (await state(page)).diving.air;
      await page.waitForTimeout(1200);
      expect((await state(page)).diving.air).toBeCloseTo(pausedAir, 1);
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await save(page);
      expect(saved.diving?.air).toBeCloseTo(pausedAir, 1);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await state(page)).diving.diving).toBe(true);
      expect((await state(page)).diving.air).toBeLessThanOrEqual(pausedAir);
      if (!layout.touch) {
        await page.waitForTimeout(1200);
        const airBeforeReload = (await state(page)).diving.air;
        await page.reload();
        await page.locator('#continueGame').click();
        await expect.poll(async () => (await state(page)).diving.diving).toBe(true);
        expect((await state(page)).diving.air).toBeLessThanOrEqual(airBeforeReload + 0.1);
        const remaining = (await state(page)).diving.air;
        await page.waitForTimeout((remaining + 1.5) * 1000);
        const injured = await state(page);
        expect(injured.diving.air).toBe(0);
        expect(injured.health).toBeLessThan(100);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect.poll(async () => (await state(page)).diving.diving).toBe(true);
        expect((await state(page)).health).toBeLessThanOrEqual(injured.health);
      }
      const beforeSurface = await state(page);
      if (layout.touch) await page.locator('#jumpButton').tap(); else await page.keyboard.press('v');
      await expect.poll(async () => (await state(page)).player.y, { timeout: 10000 }).toBeGreaterThan(beforeSurface.player.y + 0.3);
      await expect.poll(async () => (await state(page)).diving.diving, { timeout: 10000 }).toBe(false);
      await expect(page.locator('#airVital')).toBeHidden();
      expect((await state(page)).health).toBeLessThanOrEqual(beforeSurface.health);
      expect((await state(page)).diving.air).toBe(30);
    });
  });
}

test('walks from the shore into swimming and back onto land', { tag: ['@input'] }, async ({ page }, info) => {
  test.setTimeout(80000);
  const shaderErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && /shader error|VALIDATE_STATUS/i.test(message.text())) shaderErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const data = await save(page);
  const site = await page.evaluate(async data => {
    const { terrainHeight } = await import('/NewDawn/src/world.ts');
    const dx = -Math.sin(0.78), dz = -Math.cos(0.78);
    for (let z = -100; z <= 100; z += 2) for (let x = -100; x <= 100; x += 2) {
      if (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 25) continue;
      if (Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 20) continue;
      const heights = Array.from({ length: 33 }, (_, i) => terrainHeight(x + dx * i * 0.5, z + dz * i * 0.5, data.seed));
      if (heights[0] < 0.05 || heights[0] > 1 || heights[32] > -1.8) continue;
      if (heights.some((height, i) => i > 0 && Math.abs(height - heights[i - 1]) > 0.3)) continue;
      return { x, z, y: heights[0] };
    }
    throw new Error('No gradual shore found for the fixture');
  }, data);
  data.player = site;
  data.planetPositions!.player = await page.evaluate(async point => {
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    return planetPositionToGeographic(point.x, point.z, point.y);
  }, site);
  data.wildlife = [];
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), data);
  await page.reload();
  await page.locator('#continueGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#resumeGame').click();
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('coastal-water.png') });
  await page.keyboard.down('w');
  await expect.poll(async () => (await state(page)).swimming, { timeout: 15000 }).toBe(true);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await expect.poll(async () => (await state(page)).swimming, { timeout: 15000 }).toBe(false);
  await page.keyboard.up('s');
  await expect.poll(async () => (await state(page)).player.y, { timeout: 10000 }).toBeGreaterThan(-1.3);
  expect(shaderErrors).toEqual([]);
});
