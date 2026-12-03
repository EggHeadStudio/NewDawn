import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';
import type { SaveData } from '../src/save';

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) for (const kind of ['floor', 'stoneFloor'] as const) {
  test(`${kind} blocks jumps and side entry in ${layout.name}, including old-save reload`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const site = await page.evaluate(async kind => {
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
          if (y < 1 || [-2, -1, 0, 1, 2].some(dx => [-1, 0, 1].some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.15))
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
          site = { x, y, z };
        }
        if (!site) throw new Error('No level floor test site');
        world.updateChunks(site.x, site.z, true);
        data.version = 11;
        delete data.planetPositions;
        const workers = [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])];
        workers.forEach((worker, index) => {
          if (worker) Object.assign(worker, { x: site!.x + 50 + index * 3, z: site!.z + 50, order: 'stay' });
        });
        data.pendingAdditionalWorkers = [];
        data.expandedPopulation = true;
        data.player = { x: site.x, y: site.y + 0.18, z: site.z };
        data.npc = { x: site.x + 30, z: site.z + 30 };
        data.vehicle = { ...data.vehicle, x: site.x + 35, z: site.z + 35 };
        data.wildlife = [];
        data.buildings = [];
        data.calendar.minute = 720;
        data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
        data.structures = [
          { id: 'lower', kind: 'floor', x: site.x, z: site.z, y: site.y, level: 0, rotation: 0, open: false },
          { id: 'upper', kind, x: site.x, z: site.z, y: site.y + 2.4, level: 1, rotation: 0, open: false },
        ];
        world.dispose();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(data, 'primary');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        db.close();
        return site;
      }, kind);
      await page.reload();
      await page.locator('#continueGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#cameraFollow').uncheck();
      await page.locator('#resumeGame').click();
      const state = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { player: { x: number; y: number; z: number }; cameraAngle: number; grounded: boolean };
      }).__newDawnState());
      const jump = async () => {
        if (layout.touch) await page.locator('#jumpButton').tap();
        else await page.keyboard.press('v');
      };
      const samples: number[] = [];
      await jump();
      for (let i = 0; i < 30; i++) {
        samples.push((await state()).player.y);
        await page.waitForTimeout(35);
      }
      expect(Math.max(...samples)).toBeGreaterThan(site.y + 0.6);
      expect(Math.max(...samples)).toBeLessThanOrEqual(site.y + 0.76);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('under-floor.png') });
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#menu')).toBeHidden();
      expect((await state()).player.y).toBeLessThan(site.y + 0.3);
      const cdp = layout.touch ? await context.newCDPSession(page) : null;
      const rect = layout.touch ? await page.locator('#joystick').boundingBox() : null;
      const move = async (dx: number, dz: number, ms: number) => {
        const angle = (await state()).cameraAngle;
        const cameraX = dx * Math.cos(angle) - dz * Math.sin(angle);
        const cameraZ = dx * Math.sin(angle) + dz * Math.cos(angle);
        if (cdp && rect) {
          const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
          const magnitude = Math.hypot(cameraX, cameraZ);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
            x: center.x + 30 * cameraX / magnitude, y: center.y + 30 * cameraZ / magnitude,
          }] });
          await page.waitForTimeout(ms);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else {
          const largest = Math.max(Math.abs(cameraX), Math.abs(cameraZ));
          const keys = [
            ...(Math.abs(cameraX) > largest * 0.4 ? [cameraX > 0 ? 'd' : 'a'] : []),
            ...(Math.abs(cameraZ) > largest * 0.4 ? [cameraZ > 0 ? 's' : 'w'] : []),
          ];
          for (const key of keys) await page.keyboard.down(key);
          await page.waitForTimeout(ms);
          for (const key of keys) await page.keyboard.up(key);
        }
      };
      // Move outside the slab, then jump and steer into its edge while airborne.
      for (let i = 0; i < 25 && (await state()).player.x > site.x - 1.42; i++) await move(-1, 0, 60);
      const outside = (await state()).player;
      expect(outside.x).toBeLessThan(site.x - 1.28);
      await page.waitForTimeout(600);
      await jump();
      await page.waitForTimeout(300);
      await move(1, 0, 170);
      const side = (await state()).player;
      expect(side.y).toBeGreaterThan(site.y + 0.9);
      expect(side.x).toBeLessThanOrEqual(site.x - 1.27);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('side-blocked.png') });

      // An upper solid floor directly above stairs must not become a passage.
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await page.evaluate(async ({ site, kind }) => {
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
        data.version = 11;
        delete data.planetPositions;
        data.player = { x: site.x, y: site.y + 0.18, z: site.z - 1.6 };
        data.structures = [
          { id: 'stairs', kind: 'stairs', x: site.x, z: site.z, y: site.y, level: 0, rotation: 0, open: false },
          { id: 'upper', kind, x: site.x, z: site.z, y: site.y + 2.4, level: 1, rotation: 0, open: false },
        ];
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(data, 'primary');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      }, { site, kind });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#menu')).toBeHidden();
      for (let i = 0; i < 20; i++) await move(0, 1, 100);
      const blockedStairs = (await state()).player;
      expect(blockedStairs.y).toBeLessThanOrEqual(site.y + 0.76);
      expect(blockedStairs.z).toBeLessThan(site.z - 0.4);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('stairs-under-solid-floor.png') });
      await cdp?.detach();
    } finally { await context.close(); }
  });
}
