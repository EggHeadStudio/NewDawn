import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';

async function readSave(page: Page): Promise<SaveData> {
  return page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => { db.close(); reject(get.error); };
      get.onsuccess = () => { db.close(); resolve(get.result); };
    };
  }));
}

async function writeSave(page: Page, save: SaveData) {
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), save);
}

test('Aino conserves gathered stone through a reload and delivers it to storage', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const save = await readSave(page);
  expect(save.autonomousNpc?.id).toBe('aino');
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    world.updateChunks(data.player.x, data.player.z, true);
    world.restoreDepleted(data.depleted ?? []);
    for (const stone of world.group.children.filter(object => object.userData.resource === 'stone')) {
      const p = world.resourcePosition(stone);
      if (Math.hypot(p.x - data.player.x, p.z - data.player.z) > 25) continue;
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
        const x = p.x + Math.cos(angle) * 1.15, z = p.z + Math.sin(angle) * 1.15;
        const sx = p.x + Math.cos(angle) * 7, sz = p.z + Math.sin(angle) * 7;
        const y = world.heightAt(x, z), sy = world.heightAt(sx, sz);
        const query = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 0.35, limit: 64 });
        if (y <= 0.6 || sy <= 0.6 || Math.abs(y - sy) > 0.5 || !query.complete || query.obstacles.length
          || Math.hypot(x - data.player.x, z - data.player.z) < 3
          || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 4
          || (data.serviceStation && Math.hypot(sx - data.serviceStation.x, sz - data.serviceStation.z) < 12)) continue;
        const result = { x, z, sx, sz, sy, stone: stone.userData.resourceId as string };
        world.dispose();
        return result;
      }
    }
    world.dispose();
    throw new Error('No safe natural stone test site');
  }, save);
  save.autonomousNpc = { ...save.autonomousNpc!, x: site.x, z: site.z, hunger: 100, carrying: 0, activity: 'waiting' };
  save.calendar.minute = 720;
  save.wildlife = [];
  save.buildings = [{ kind: 'storage', x: site.sx, y: site.sy, z: site.sz, rotation: 0, contents: emptyStock() }];
  await writeSave(page, save);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).autonomousNpc?.carrying, { timeout: 15000 }).toBe(2);
  const carrying = await readSave(page);
  expect(carrying.depleted).toContain(site.stone);
  expect(carrying.buildings[0].contents?.stone).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('aino-carrying.png') });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 30000 }).toBe(2);
  const delivered = await readSave(page);
  expect(delivered.autonomousNpc?.carrying).toBe(0);
  expect(delivered.depleted).toContain(site.stone);
  await page.reload();
  await page.locator('#continueGame').click();
  const reloaded = await readSave(page);
  expect(reloaded.buildings[0].contents?.stone).toBe(2);
  expect(reloaded.autonomousNpc?.id).toBe('aino');
  await page.locator('#pauseButton').click();
  reloaded.autonomousNpc!.hunger = 40;
  reloaded.buildings[0].contents!.food = 1;
  await writeSave(page, reloaded);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food, { timeout: 10000 }).toBe(0);
  const fed = await readSave(page);
  expect(fed.autonomousNpc!.hunger).toBeGreaterThan(69);
  await page.locator('#pauseButton').click();
  fed.autonomousNpc!.carrying = 2;
  fed.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY };
  await writeSave(page, fed);
  await page.reload();
  await page.locator('#continueGame').click();
  await page.waitForTimeout(1500);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const full = await readSave(page);
  expect(full.autonomousNpc).toMatchObject({ carrying: 2, activity: 'waiting' });
  expect(full.buildings[0].contents).toEqual({ ...emptyStock(), wood: STORAGE_CAPACITY });
  await page.reload();
  await page.locator('#continueGame').click();
  expect((await readSave(page)).autonomousNpc?.carrying).toBe(2);
});

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`Aino interaction ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('does not intercept a nearby storage interaction', async ({ page }) => {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      const { x, z, y } = saved.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: x + 0.75, z, activity: 'resting' };
      saved.calendar.minute = 60;
      saved.buildings = [{ kind: 'storage', x: x + 2.6, y: y ?? 0, z, rotation: 0, contents: emptyStock() }];
      saved.npc.x = x + 30;
      saved.npc.z = z + 30;
      saved.vehicle.x = x + 40;
      saved.vehicle.z = z + 40;
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return {
          npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z),
        };
      }, saved);
      saved.planetPositions!.npc = positions.npc;
      saved.planetPositions!.vehicle = positions.vehicle;
      saved.wildlife = [];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText('Storage');
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#storagePanel')).toBeVisible();
    });
  });
}
