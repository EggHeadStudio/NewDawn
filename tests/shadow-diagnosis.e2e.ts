import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';

test('high-quality stationary scene uses the visible celestial light for shadows', { tag: ['@environment'] }, async ({ page }, testInfo) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#graphicsQuality').selectOption('high');
  await page.locator('#gameSpeed').fill('0.5');
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('primary');
      get.onsuccess = () => {
        const save = get.result;
        save.calendar.minute = 720;
        save.wildlife = [];
        store.put(save, 'primary');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await page.locator('#continueGame').click();
  await page.waitForTimeout(5000);
  const lighting = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { lighting: { minute: number; day: number; latitude: number; sun: {
      x: number; y: number; z: number; targetX: number; targetY: number; targetZ: number;
      castsShadow: boolean;
    }; moon: { x: number; y: number; z: number; targetX: number; targetY: number; targetZ: number; castsShadow: boolean } } };
  }).__newDawnState().lighting);
  const before = await lighting();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('before.png') });
  await page.waitForTimeout(10000);
  const after = await lighting();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('after.png') });
  expect(after.minute).toBeGreaterThan(before.minute);
  expect(after.sun.castsShadow).toBe(true);
  expect(after.moon.castsShadow).toBe(false);
  const deviation = await page.evaluate(async light => {
    const { celestialState } = await import('/NewDawn/src/sky.ts');
    const expected = celestialState(light.minute, light.day, light.latitude).sun;
    return Math.hypot((light.sun.x - light.sun.targetX) / 50 - expected.x,
      (light.sun.y - light.sun.targetY) / 50 - expected.y,
      (light.sun.z - light.sun.targetZ) / 50 - expected.z);
  }, after);
  expect(deviation).toBeLessThan(0.001);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('primary');
      get.onsuccess = () => {
        const save = get.result;
        save.calendar.day = 16;
        save.calendar.minute = 0;
        store.put(save, 'primary');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await lighting()).moon.castsShadow).toBe(true);
  await page.waitForTimeout(3000);
  const night = await lighting();
  expect(night.sun.castsShadow).toBe(false);
  const moonDeviation = await page.evaluate(async light => {
    const { celestialState } = await import('/NewDawn/src/sky.ts');
    const expected = celestialState(light.minute, light.day, light.latitude).moon;
    return Math.hypot((light.moon.x - light.moon.targetX) / 50 - expected.x,
      (light.moon.y - light.moon.targetY) / 50 - expected.y,
      (light.moon.z - light.moon.targetZ) / 50 - expected.z);
  }, night);
  expect(moonDeviation).toBeLessThan(0.001);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('moon.png') });
});
