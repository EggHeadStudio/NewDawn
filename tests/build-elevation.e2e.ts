import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';
import { expect, test } from '@playwright/test';
import type { SaveData } from '../src/save';

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`lower construction requires clear terrain and survives reload in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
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
      const site = await page.evaluate(async () => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const { newAutonomousNpc } = await import('/NewDawn/src/systems/npc/workers.ts');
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
        let site: { x: number; z: number; y: number; ground: number } | undefined;
        for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
          const heights = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => world.heightAt(x + 2 + dx, z + dz)));
          if (Math.min(...heights) < 1 || Math.max(...heights) - Math.min(...heights) > 0.3
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
          site = { x, z, y: Math.max(...heights), ground: world.heightAt(x + 2, z - 3) };
        }
        if (!site) throw new Error('No construction test site');
        world.updateChunks(site.x, site.z, true);
        data.player = { x: site.x + 2, y: site.ground + 0.18, z: site.z - 3 };
        data.npc = { x: site.x + 30, z: site.z + 30 };
        data.vehicle = { ...data.vehicle, x: site.x + 35, z: site.z + 35 };
        data.planetPositions = { player: planetPositionToGeographic(data.player.x, data.player.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
        data.autonomousNpc = newAutonomousNpc(data.seed, site.x + 100, site.z + 100);
        data.wildlife = [];
        data.buildings = [];
        data.calendar.minute = 720;
        data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
        data.structures = [{ id: 'raised-anchor', kind: 'floor', x: site.x, z: site.z,
          y: site.y + 2.4, level: 0, rotation: 0, open: false }];
        data.terrain = { [`${site.x + 2},${site.z}`]: 1 };
        data.resources.wood = 20;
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
      });

      const aimAtTarget = async (message: string) => {
        const target = await page.evaluate(({ x: targetX, z: targetZ, touch, message }) => {
          const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
          const status = document.querySelector('#placementStatus')!;
          const coordinates = document.querySelector('#placementCoordinates')!;
          const seen = new Set<string>();
          for (let y = 110; y < innerHeight - 80; y += 5) for (let x = 10; x < innerWidth - 10; x += 5) {
            if (document.elementFromPoint(x, y) !== canvas || (touch && document.elementFromPoint(x, y + 55) !== canvas)) continue;
            canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
            const match = /Grid (-?\d+), (-?\d+)/.exec(coordinates.textContent ?? '');
            if (match && Number(match[1]) === targetX + 2 && Number(match[2]) === targetZ) {
              seen.add(status.textContent ?? '');
              if (status.textContent === message) return { x, y, seen: [...seen] };
            }
          }
          return { x: -1, y: -1, seen: [...seen] };
        }, { ...site, touch: layout.touch, message });
        expect(target.x, `Could not aim at target with status ${message}; saw ${target.seen.join(', ')}`).toBeGreaterThanOrEqual(0);
        if (layout.touch) await page.touchscreen.tap(target.x, target.y + 55);
        else await page.mouse.move(target.x, target.y);
        await expect(page.locator('#placementStatus')).toHaveText(message);
      };
      const enterBuild = async () => {
        await page.locator('[data-tool="build"]').click();
        await selectBuildItem(page, '[data-building="floor"]');
        await page.locator('#floorDown').click();
        await expect(page.locator('#floorLevel')).toHaveText('LEVEL -1');
      };
      await page.reload();
      await page.locator('#continueGame').click();
      await enterBuild();
      await aimAtTarget('Clear the ground at this level first');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('blocked.png') });
      if (layout.touch) await page.locator('#actionB').tap();
      else await page.locator('#cancelBuild').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await page.evaluate(async ({ x, z }) => {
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
        delete data.terrain[`${x + 2},${z}`];
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(data, 'primary');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        db.close();
      }, site);
      await page.reload();
      await page.locator('#continueGame').click();
      await enterBuild();
      await aimAtTarget('Ready to place');
      if (layout.touch) await page.locator('#actionA').tap();
      else await page.locator('#confirmBuild').click();
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('placed.png') });
      for (let i = 0; i < 10; i++) await page.locator('#floorUp').click();
      await expect(page.locator('#floorLevel')).toHaveText('LEVEL 8');
      await aimAtTarget('Build supports before placing this floor');
      if (layout.touch) await page.locator('#actionA').tap();
      else await page.locator('#confirmBuild').click();
      if (layout.touch) await page.locator('#actionB').tap();
      else await page.locator('#cancelBuild').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await page.evaluate(async ({ x, z }) => {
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
        const floor = data.structures.find(piece => piece.kind === 'floor' && piece.x === x + 2 && piece.z === z && piece.level === -1);
        if (!floor) throw new Error('Grounded lower floor was not saved');
        if (data.structures.some(piece => piece.kind === 'floor' && piece.x === x + 2 && piece.z === z && piece.level === 8)) {
          throw new Error('Unsupported upper floor was built');
        }
        for (let level = -1; level < 8; level++) {
          const y = floor.y + (level + 1) * 2.4;
          for (const dz of [-1, 1]) data.structures.push({ id: `support-${level}-${dz}`, kind: 'wall',
            x: x + 2, z: z + dz, y, level, rotation: 0, open: false });
          if (level < 7) data.structures.push({ id: `support-floor-${level + 1}`, kind: 'floor',
            x: x + 2, z, y: y + 2.4, level: level + 1, rotation: 0, open: false });
        }
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(data, 'primary');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        db.close();
      }, site);
      await page.reload();
      await page.locator('#continueGame').click();
      await enterBuild();
      for (let i = 0; i < 9; i++) await page.locator('#floorUp').click();
      await expect(page.locator('#floorLevel')).toHaveText('LEVEL 8');
      await aimAtTarget('Ready to place');
      if (layout.touch) await page.locator('#actionA').tap();
      else await page.locator('#confirmBuild').click();
      if (layout.touch) await page.locator('#actionB').tap();
      else await page.locator('#cancelBuild').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
        const request = indexedDB.open('new-dawn', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction('saves').objectStore('saves').get('primary');
          get.onerror = () => { db.close(); reject(get.error); };
          get.onsuccess = () => { db.close(); resolve(get.result as SaveData); };
        };
      }));
      expect(saved.structures).toContainEqual(expect.objectContaining({ kind: 'floor', x: site.x + 2, z: site.z, level: -1 }));
      expect(saved.structures).toContainEqual(expect.objectContaining({ kind: 'floor', x: site.x + 2, z: site.z, level: 8 }));
      expect(saved.resources.wood).toBe(16);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#menu')).toBeHidden();
    } finally {
      await context.close();
    }
  });
}
