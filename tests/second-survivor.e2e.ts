import { captureScreenshots } from './screenshot-policy';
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

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
]) {
  test(`Leena approaches but does not deliver through a constructed wall: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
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
      const saved = await readSave(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
          const x = Math.round((data.player.x + dx) / 2) * 2;
          const z = Math.round((data.player.z + dz - 1) / 2) * 2 + 1;
          const y = world.heightAt(x, z);
          if (y <= 1 || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 10
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 14)) continue;
          if ([-5, -3, 0, 3].some(offset => Math.abs(world.heightAt(x, z + offset) - y) > 0.3)) continue;
          const query = world.collisionObstacles({ from: { x, z: z - 3 }, to: { x, z: z + 3 }, radius: 0.5, limit: 64 });
          if (!query.complete || query.obstacles.length) continue;
          const playerY = world.heightAt(x, z - 5);
          const storageY = world.heightAt(x, z - 3);
          const result = { x, y, z, playerY, storageY, player: planetPositionToGeographic(x, z - 5, playerY) };
          world.dispose();
          return result;
        }
        world.dispose();
        throw new Error('No safe wall fixture site');
      }, saved);
      saved.player = { x: site.x, y: site.playerY, z: site.z - 5 };
      saved.planetPositions!.player = site.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x + 30, z: site.z + 30, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x, z: site.z + 3, hunger: 100, carrying: 2, activity: 'waiting' };
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [{ kind: 'storage', x: site.x, y: site.storageY, z: site.z - 3, rotation: 0, contents: emptyStock() }];
      saved.structures = Array.from({ length: 11 }, (_, i) => ({
        id: `wall-${i}`, kind: 'wall' as const, x: site.x + (i - 5) * 2, z: site.z, y: site.y, level: 0, rotation: 0 as const, open: false,
      }));
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const leena = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { secondSurvivor: { x: number; z: number; carrying: number } | null };
      }).__newDawnState().secondSurvivor);
      await expect.poll(async () => site.z + 3 - ((await leena())?.z ?? site.z + 3), { timeout: 10000 }).toBeGreaterThan(0.5);
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(500);
        expect((await leena())?.z).toBeGreaterThan(site.z + 0.1);
      }
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const blocked = await readSave(page);
      expect(blocked.secondSurvivor?.carrying).toBe(2);
      expect(blocked.buildings[0].contents?.stone).toBe(0);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor?.carrying).toBe(2);
    } finally { await context.close(); }
  });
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

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`Leena recruitment, orders, grudge, death and cargo persist: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(150000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      const yaw = await page.evaluate(() => (window as unknown as {
        __newDawnState(): { player: { yaw: number } };
      }).__newDawnState().player.yaw);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const save = await readSave(page);
      const site = await page.evaluate(async ({ save, yaw }) => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { movePlanetPosition, planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(save.seed);
        world.updateChunks(save.player.x, save.player.z, true);
        for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
          const x = save.player.x + dx, z = save.player.z + dz, y = world.heightAt(x, z);
          const target = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, 3);
          if (y < 1 || Math.abs(y - world.heightAt(target.x, target.z)) > 0.15
            || (save.serviceStation && Math.hypot(x - save.serviceStation.x, z - save.serviceStation.z) < 15)) continue;
          const obstacles = world.collisionObstacles({ from: { x, z }, to: target, radius: 0.7, limit: 64 });
          if (!obstacles.complete || obstacles.obstacles.length) continue;
          world.dispose();
          return { x, y, z, target, geographic: planetPositionToGeographic(x, z, y) };
        }
        world.dispose();
        throw new Error('No clear site for Leena combat');
      }, { save, yaw });
      save.player = { x: site.x, y: site.y, z: site.z };
      save.planetPositions!.player = site.geographic;
      save.npc = { x: site.x + 30, z: site.z + 30 };
      save.vehicle = { ...save.vehicle, x: site.x + 40, z: site.z + 40 };
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return { npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
      }, save);
      save.planetPositions!.npc = positions.npc;
      save.planetPositions!.vehicle = positions.vehicle;
      save.autonomousNpc = { ...save.autonomousNpc!, x: site.x - 2.6, z: site.z, order: 'stay', carrying: 2 };
      save.secondSurvivor = { ...save.secondSurvivor!, x: site.x + 1.5, z: site.z, hunger: 25, carrying: 2, activity: 'waiting' };
      save.calendar.minute = 720;
      save.buildings = [];
      save.structures = [];
      save.wildlife = [];
      save.stones = 10;
      save.selectedWeapon = 'stones';
      save.resources.stone = 0;
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => page.evaluate(() => {
        const state = (window as unknown as { __newDawnState(): {
          player: { x: number; z: number };
          autonomousNpc: { x: number; z: number } | null;
          secondSurvivor: { x: number; z: number } | null;
        } }).__newDawnState();
        if (!state.autonomousNpc || !state.secondSurvivor) return false;
        const aino = Math.hypot(state.autonomousNpc.x - state.player.x, state.autonomousNpc.z - state.player.z);
        const leena = Math.hypot(state.secondSurvivor.x - state.player.x, state.secondSurvivor.z - state.player.z);
        return leena < aino && aino < 3;
      })).toBe(true);
      const interact = async () => {
        await expect(page.locator('#actionB span')).toHaveText('Leena');
        if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
        await expect(page.locator('#ainoPanel')).toBeVisible();
      };
      await interact();
      await page.locator('#ainoRecruit').click();
      await expect(page.locator('#panelNotification')).toHaveText('Leena is too hungry to join');
      await page.locator('#closeAino').click();
      await page.locator('#pauseButton').click();
      const fed = await readSave(page);
      fed.secondSurvivor!.hunger = 100;
      fed.autonomousNpc = { ...fed.autonomousNpc!, x: site.x + 20, z: site.z + 20 };
      await writeSave(page, fed);
      await page.reload();
      await page.locator('#continueGame').click();
      await interact();
      await page.locator('#ainoRecruit').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.order).toBe('stay');
      await page.locator('[data-aino-order="follow"]').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.order).toBe('follow');
      await page.locator('#closeAino').click();
      const positionsNow = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { player: { x: number; z: number }; secondSurvivor: { x: number; z: number } };
      }).__newDawnState());
      const before = await positionsNow();
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          const direction = layout.name === 'landscape' ? { x: center.x + 37, y: center.y } : { x: center.x, y: center.y - 37 };
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...direction, id: 1 }] });
          await page.waitForTimeout(1200);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        await page.keyboard.down('w');
        await page.waitForTimeout(1200);
        await page.keyboard.up('w');
      }
      await expect.poll(async () => {
        const current = await positionsNow();
        return Math.hypot(current.secondSurvivor.x - before.secondSurvivor.x, current.secondSurvivor.z - before.secondSurvivor.z);
      }, { timeout: 15000 }).toBeGreaterThan(0.5);
      await expect.poll(async () => {
        const current = await positionsNow();
        return Math.hypot(current.secondSurvivor.x - current.player.x, current.secondSurvivor.z - current.player.z);
      }, { timeout: 15000 }).toBeLessThan(3);
      await interact();
      await page.locator('[data-aino-order="work"]').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.order).toBe('work');
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.order).toBe('stay');
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor).toMatchObject({ order: 'stay', carrying: 2 });
      await page.locator('#pauseButton').click();
      const combat = await readSave(page);
      combat.player = { x: site.x, y: site.y, z: site.z };
      combat.planetPositions!.player = site.geographic;
      combat.secondSurvivor = { ...combat.secondSurvivor!, x: site.target.x, z: site.target.z };
      await writeSave(page, combat);
      await page.reload();
      await page.locator('#continueGame').click();
      const snapshot = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { health: number; selectedWeapon: string; secondSurvivor: { health?: number; grudgeSeconds?: number } };
      }).__newDawnState());
      const throwStone = async () => {
        if (layout.touch) await page.locator('#weaponButton').tap(); else await page.keyboard.press('c');
      };
      await expect.poll(async () => (await snapshot()).selectedWeapon).toBe('stones');
      await page.waitForTimeout(1000);
      await throwStone();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.health).toBe(75);
      expect((await readSave(page)).secondSurvivor?.order).toBeUndefined();
      await expect.poll(async () => (await snapshot()).health, { timeout: 12000 }).toBeLessThan(100);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      expect((await readSave(page)).secondSurvivor!.grudgeSeconds).toBeGreaterThan(0);
      await page.reload();
      await page.locator('#continueGame').click();
      await interact();
      await expect(page.locator('#ainoStatus')).toHaveText('Leena remembers your attack and refuses to join');
      await expect(page.locator('#ainoRecruit')).toBeDisabled();
      await page.locator('#closeAino').click();
      for (const health of [50, 25, 0]) {
        await page.waitForTimeout(700);
        if (health === 50 && !layout.touch) {
          await page.keyboard.press('1');
          await page.keyboard.press('Space');
        } else await throwStone();
        await expect.poll(async () => (await readSave(page)).secondSurvivor?.health).toBe(health);
      }
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor).toMatchObject({ health: 0, carrying: 2 });
      if (!layout.touch) {
        await page.locator('#pauseButton').click();
        const full = await readSave(page);
        const wood = full.resources.wood;
        full.resources.wood = 120;
        await writeSave(page, full);
        await page.reload();
        await page.locator('#continueGame').click();
        await interact();
        await page.locator('#ainoLoot').click();
        await expect(page.locator('#panelNotification')).toContainText('Pack full');
        expect((await readSave(page)).secondSurvivor?.carrying).toBe(2);
        const freed = await readSave(page);
        freed.resources.wood = wood;
        await writeSave(page, freed);
        await page.reload();
        await page.locator('#continueGame').click();
      }
      await interact();
      await expect(page.locator('#ainoStatus')).toHaveText('Leena has died');
      await page.locator('#ainoLoot').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.carrying).toBe(0);
      expect((await readSave(page)).resources.stone).toBe(2);
      expect((await readSave(page)).autonomousNpc).toMatchObject({ id: 'aino', carrying: 2, order: 'stay' });
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor).toMatchObject({ health: 0, carrying: 0, id: 'leena' });
      expect((await readSave(page)).resources.stone).toBe(2);
    } finally { await context.close(); }
  });
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`a survivor drinks finite station water: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      if (!saved.serviceStation) throw new Error('No station in this world');
      saved.serviceStation.suppliesWater = 1;
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: saved.serviceStation.x, z: saved.serviceStation.z + 4,
        hunger: 100, thirst: 10, carrying: 2, order: 'stay', activity: 'waiting' };
      saved.autonomousNpc = { ...saved.autonomousNpc!, order: 'stay', hunger: 100 };
      saved.buildings = [];
      saved.wildlife = [];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).serviceStation?.suppliesWater).toBe(0);
      const drank = await readSave(page);
      expect(drank.secondSurvivor!.thirst!).toBeGreaterThan(35);
      expect(drank.secondSurvivor!.z).toBeLessThan(saved.serviceStation.z + 2.5);
      expect(drank.secondSurvivor!.carrying).toBe(2);
      expect(drank.serviceStation!.water).toBe(8);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).serviceStation!.suppliesWater).toBe(0);
      await page.locator('#pauseButton').click();
      const repaired = await readSave(page);
      repaired.serviceStation!.part = 'installed';
      repaired.serviceStation!.water = 1;
      repaired.secondSurvivor!.thirst = 10;
      await writeSave(page, repaired);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).serviceStation?.water).toBe(0);
      const pumped = await readSave(page);
      expect(pumped.secondSurvivor!.thirst!).toBeGreaterThan(35);
      expect(pumped.secondSurvivor!.carrying).toBe(2);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).serviceStation!.water).toBe(0);
    } finally { await context.close(); }
  });

  test(`Leena and Aino conserve a contested stone and food across reload: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(150000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      let save = await readSave(page);
      expect(save.autonomousNpc?.id).toBe('aino');
      expect(save.secondSurvivor?.id).toBe('leena');
      expect(save.secondSurvivor?.appearanceSeed).not.toBe(save.autonomousNpc?.appearanceSeed);
      // Loading an older world creates the missing identity without resetting Aino.
      delete save.secondSurvivor;
      save.autonomousNpc = { ...save.autonomousNpc!, carrying: 2, order: 'stay', activity: 'resting' };
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      save = await readSave(page);
      expect(save.autonomousNpc).toMatchObject({ id: 'aino', carrying: 2, order: 'stay' });
      expect(save.secondSurvivor?.id).toBe('leena');
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        world.restoreDepleted(data.depleted ?? []);
        const stones = world.group.children.filter(object => object.userData.resource === 'stone');
        world.setRenderDistance(3);
        world.updateChunks(data.player.x, data.player.z, true);
        const berries = world.group.children.filter(object => object.userData.resource === 'food')
          .map(object => object.userData.resourceId as string);
        for (const stone of stones) {
          const p = world.resourcePosition(stone);
          if (Math.hypot(p.x - data.player.x, p.z - data.player.z) > 25) continue;
          for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
            const dx = Math.cos(angle), dz = Math.sin(angle);
            const x = p.x + dx * 1.15, z = p.z + dz * 1.15;
            const ax = p.x + dx * 2.8, az = p.z + dz * 2.8;
            const sx = p.x + dx * 8, sz = p.z + dz * 8;
            const y = world.heightAt(x, z), sy = world.heightAt(sx, sz);
            const query = world.collisionObstacles({ from: { x, z }, to: { x: ax, z: az }, radius: 0.35, limit: 64 });
            if (y <= 0.6 || sy <= 0.6 || Math.abs(y - sy) > 0.5 || !query.complete || query.obstacles.length
              || Math.hypot(x - data.player.x, z - data.player.z) < 3
              || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 4
              || (data.serviceStation && Math.hypot(sx - data.serviceStation.x, sz - data.serviceStation.z) < 12)) continue;
            const result = { x, z, ax, az, sx, sz, sy, stone: stone.userData.resourceId as string,
              otherStones: stones.filter(other => other !== stone).map(other => other.userData.resourceId as string), berries };
            world.dispose();
            return result;
          }
        }
        world.dispose();
        throw new Error('No safe natural stone test site');
      }, save);
      save.secondSurvivor = { ...save.secondSurvivor!, x: site.x, z: site.z, hunger: 100, carrying: 0, activity: 'waiting' };
      save.autonomousNpc = { ...save.autonomousNpc!, x: site.ax, z: site.az, hunger: 100, carrying: 0, activity: 'waiting', order: 'work' };
      save.calendar.minute = 720;
      save.wildlife = [];
      save.buildings = [{ kind: 'storage', x: site.sx, y: site.sy, z: site.sz, rotation: 0, contents: emptyStock() }];
      save.depleted = [...new Set([...(save.depleted ?? []), ...site.otherStones, ...site.berries])];
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).secondSurvivor?.carrying, { timeout: 15000 }).toBe(2);
      const carrying = await readSave(page);
      expect(carrying.depleted?.filter(id => id === site.stone)).toHaveLength(1);
      expect(carrying.autonomousNpc?.carrying).toBe(0);
      expect(carrying.buildings[0].contents?.stone).toBe(0);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('leena-carrying.png') });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 35000 }).toBe(2);
      const delivered = await readSave(page);
      expect(delivered.secondSurvivor).toMatchObject({ id: 'leena', carrying: 0 });
      expect(delivered.autonomousNpc).toMatchObject({ id: 'aino', carrying: 0, order: 'work' });
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.stone).toBe(2);

      // Both workers have one shared unit of food; only one can consume it.
      await page.locator('#pauseButton').click();
      const hungry = await readSave(page);
      hungry.autonomousNpc = { ...hungry.autonomousNpc!, x: site.sx + 2.1, z: site.sz, hunger: 10, carrying: 0, activity: 'waiting' };
      hungry.secondSurvivor = { ...hungry.secondSurvivor!, x: site.sx - 2.1, z: site.sz, hunger: 10, carrying: 0, activity: 'waiting' };
      hungry.buildings[0].contents!.food = 1;
      await writeSave(page, hungry);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food, { timeout: 12000 }).toBe(0);
      const fed = await readSave(page);
      expect([fed.autonomousNpc!.hunger, fed.secondSurvivor!.hunger].filter(n => n > 35)).toHaveLength(1);
      expect([fed.autonomousNpc!.hunger, fed.secondSurvivor!.hunger].filter(n => n < 20)).toHaveLength(1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.food).toBe(0);
      await page.locator('#pauseButton').click();
      const leenaHungry = await readSave(page);
      leenaHungry.autonomousNpc = { ...leenaHungry.autonomousNpc!, hunger: 100, order: 'stay' };
      leenaHungry.secondSurvivor = { ...leenaHungry.secondSurvivor!, x: site.sx - 2.1, z: site.sz, hunger: 10 };
      leenaHungry.buildings[0].contents!.food = 1;
      await writeSave(page, leenaHungry);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food, { timeout: 12000 }).toBe(0);
      expect((await readSave(page)).secondSurvivor!.hunger).toBeGreaterThan(35);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor!.hunger).toBeGreaterThan(35);

      // A full store cannot accept stone, but its food can still feed a worker retaining cargo.
      await page.locator('#pauseButton').click();
      const hungryWithCargo = await readSave(page);
      hungryWithCargo.autonomousNpc = { ...hungryWithCargo.autonomousNpc!, hunger: 100, carrying: 0, order: 'stay' };
      hungryWithCargo.secondSurvivor = { ...hungryWithCargo.secondSurvivor!, x: site.sx - 2.1, z: site.sz,
        hunger: 10, carrying: 2, activity: 'waiting' };
      hungryWithCargo.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY - 1, food: 1 };
      await writeSave(page, hungryWithCargo);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food, { timeout: 12000 }).toBe(0);
      const fedWithCargo = await readSave(page);
      expect(fedWithCargo.secondSurvivor!.hunger).toBeGreaterThan(35);
      expect(fedWithCargo.secondSurvivor!.carrying).toBe(2);
      expect(fedWithCargo.buildings[0].contents).toMatchObject({ wood: STORAGE_CAPACITY - 1, stone: 0 });
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor).toMatchObject({ carrying: 2 });
      expect((await readSave(page)).buildings[0].contents?.food).toBe(0);

      // Real water is consumed even when the remaining capacity cannot accept her cargo.
      await page.locator('#pauseButton').click();
      const thirstyWithCargo = await readSave(page);
      thirstyWithCargo.autonomousNpc = { ...thirstyWithCargo.autonomousNpc!, hunger: 100, thirst: 100, order: 'stay' };
      thirstyWithCargo.secondSurvivor = { ...thirstyWithCargo.secondSurvivor!, x: site.sx - 2.1, z: site.sz,
        hunger: 100, thirst: 10, carrying: 2, activity: 'waiting' };
      thirstyWithCargo.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY - 1, water: 1 };
      await writeSave(page, thirstyWithCargo);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.water, { timeout: 12000 }).toBe(0);
      const drank = await readSave(page);
      expect(drank.secondSurvivor!.thirst!).toBeGreaterThan(35);
      expect(drank.secondSurvivor!.carrying).toBe(2);
      expect(drank.buildings[0].contents).toMatchObject({ wood: STORAGE_CAPACITY - 1, stone: 0 });
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor!.thirst!).toBeGreaterThan(35);
      expect((await readSave(page)).secondSurvivor!.carrying).toBe(2);
      expect((await readSave(page)).buildings[0].contents?.water).toBe(0);

      // One shared unit can hydrate only one of two thirsty survivors.
      await page.locator('#pauseButton').click();
      const competing = await readSave(page);
      if (competing.serviceStation) competing.serviceStation.suppliesWater = 0;
      competing.autonomousNpc = { ...competing.autonomousNpc!, x: site.sx + 2.1, z: site.sz,
        hunger: 100, thirst: 10, carrying: 0, order: 'stay', activity: 'waiting' };
      competing.secondSurvivor = { ...competing.secondSurvivor!, x: site.sx - 2.1, z: site.sz,
        hunger: 100, thirst: 10, carrying: 0, order: 'stay', activity: 'waiting' };
      competing.buildings[0].contents = { ...emptyStock(), water: 1 };
      await writeSave(page, competing);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.water, { timeout: 12000 }).toBe(0);
      const sharedWater = await readSave(page);
      expect([sharedWater.autonomousNpc!.thirst!, sharedWater.secondSurvivor!.thirst!].filter(n => n > 35)).toHaveLength(1);
      expect([sharedWater.autonomousNpc!.thirst!, sharedWater.secondSurvivor!.thirst!].filter(n => n < 20)).toHaveLength(1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.water).toBe(0);

      // Full storage must retain Leena's cargo until space exists.
      await page.locator('#pauseButton').click();
      const full = await readSave(page);
      full.secondSurvivor = { ...full.secondSurvivor!, x: site.sx - 2.1, z: site.sz, hunger: 100,
        carrying: 2, activity: 'waiting', order: undefined };
      full.autonomousNpc = { ...full.autonomousNpc!, x: site.sx + 2.1, z: site.sz, hunger: 100, carrying: 2, order: 'work' };
      full.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY };
      await writeSave(page, full);
      await page.reload();
      await page.locator('#continueGame').click();
      await page.waitForTimeout(1000);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const blocked = await readSave(page);
      expect(blocked.secondSurvivor).toMatchObject({ carrying: 2, activity: 'waiting' });
      expect(blocked.autonomousNpc).toMatchObject({ carrying: 2, activity: 'waiting' });
      expect(blocked.buildings[0].contents?.wood).toBe(STORAGE_CAPACITY);
      // Exactly one delivery fits; the other worker must keep her cargo.
      blocked.buildings[0].contents!.wood -= 2;
      await writeSave(page, blocked);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 12000 }).toBe(2);
      const oneDelivered = await readSave(page);
      expect(oneDelivered.autonomousNpc?.carrying).toBe(0);
      expect(oneDelivered.secondSurvivor?.carrying).toBe(2);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor?.carrying).toBe(2);
      await page.locator('#pauseButton').click();
      const space = await readSave(page);
      space.buildings[0].contents!.wood -= 2;
      await writeSave(page, space);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 12000 }).toBe(4);
      expect((await readSave(page)).secondSurvivor?.carrying).toBe(0);

      // Put Leena near the player for a real B/E inspection and visual capture.
      await page.locator('#pauseButton').click();
      const inspect = await readSave(page);
      const clearSite = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        world.restoreDepleted(data.depleted ?? []);
        for (let dx = -24; dx <= 24; dx += 3) for (let dz = -24; dz <= 24; dz += 3) {
          const x = data.player.x + dx, z = data.player.z + dz, y = world.heightAt(x, z);
          if (y <= 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 14)
            || [-3.3, 1.5].some(offset => Math.abs(world.heightAt(x + offset, z) - y) > 0.4)) continue;
          const query = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 5, limit: 64 });
          if (!query.complete || query.obstacles.length) continue;
          world.setRenderDistance(3);
          world.updateChunks(x, z, true);
          const berries = world.group.children.filter(object => object.userData.resource === 'food')
            .map(object => object.userData.resourceId as string);
          const result = { x, y, z, geographic: planetPositionToGeographic(x, z, y), berries };
          world.dispose();
          return result;
        }
        world.dispose();
        throw new Error('No clear survivor inspection site');
      }, inspect);
      inspect.player = { x: clearSite.x, y: clearSite.y, z: clearSite.z };
      inspect.planetPositions!.player = clearSite.geographic;
      inspect.secondSurvivor = { ...inspect.secondSurvivor!, x: inspect.player.x + 1.5, z: inspect.player.z,
        activity: 'waiting', hunger: 10, health: 75, inventory: { food: 0 } };
      inspect.autonomousNpc = { ...inspect.autonomousNpc!, x: inspect.player.x - 3.3, z: inspect.player.z,
        activity: 'resting', hunger: 100, order: 'stay' };
      inspect.npc = { x: inspect.player.x + 35, z: inspect.player.z + 35 };
      inspect.vehicle = { ...inspect.vehicle, x: inspect.player.x + 40, z: inspect.player.z + 40 };
      inspect.calendar.minute = 720;
      inspect.buildings = [];
      inspect.depleted = [...new Set([...(inspect.depleted ?? []), ...clearSite.berries])];
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return { npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
      }, inspect);
      inspect.planetPositions!.npc = positions.npc;
      inspect.planetPositions!.vehicle = positions.vehicle;
      await writeSave(page, inspect);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText('Leena');
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { autonomousNpc: { authored: boolean }; secondSurvivor: { authored: boolean; activity: string } };
      }).__newDawnState()), { timeout: 20000 }).toMatchObject({
        autonomousNpc: { authored: true }, secondSurvivor: { authored: true, activity: 'waiting' },
      });
      await page.waitForTimeout(1000);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('leena-nearby.png') });
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText('Leena is waiting');
      await expect(page.locator('#workerDetails')).toHaveText(/Leena · waiting · fullness \d+ · hydration \d+ · stone \d+/);
      await expect(page.locator('#workerDetails')).toContainText('health 75');
      await page.locator('#closeAino').click();
      await page.locator('#pauseButton').click();
      await page.locator('#pausePanel [data-language]').selectOption('fi');
      await page.locator('#resumeGame').click();
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText('Leena odottaa');
      await expect(page.locator('#workerDetails')).toHaveText(/Leena · odottaa · kylläisyys \d+ · nesteytys \d+ · kivi \d+/);
      await expect(page.locator('#workerDetails')).toContainText('terveys 75');
      await expect(page.locator('#ainoGiveWater')).toHaveText('ANNA VETTÄ');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('leena-needs-fi.png') });
      await expect(page.locator('#ainoTitle')).toHaveText('LEENA · SELVIYTYJÄ');
      await page.locator('#closeAino').click();
      if (layout.touch) for (const selector of ['#jumpButton', '#actionA', '#actionB', '#weaponButton']) {
        await expect(page.locator(selector)).toBeVisible();
      }
      await page.locator('#pauseButton').click();
      await page.locator('#pausePanel [data-language]').selectOption('en');
      const resting = await readSave(page);
      resting.secondSurvivor = { ...resting.secondSurvivor!, hunger: 100, activity: 'waiting' };
      resting.calendar.minute = 60;
      await writeSave(page, resting);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { secondSurvivor: { activity: string } | null };
      }).__newDawnState().secondSurvivor?.activity)).toBe('resting');
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      expect((await readSave(page)).secondSurvivor?.activity).toBe('resting');
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor?.id).toBe('leena');
      await page.locator('#pauseButton').click();
      const distant = await readSave(page);
      distant.secondSurvivor = { ...distant.secondSurvivor!, x: distant.player.x + 75, z: distant.player.z,
        hunger: 42, carrying: 2, activity: 'waiting' };
      await writeSave(page, distant);
      await page.reload();
      await page.locator('#continueGame').click();
      const distantState = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { secondSurvivor: { x: number; z: number; hunger: number; carrying: number; visible: boolean } | null };
      }).__newDawnState().secondSurvivor);
      await expect.poll(async () => (await distantState())?.visible).toBe(false);
      const before = await distantState();
      if (!before) throw new Error('Distant survivor was not restored');
      await page.waitForTimeout(1200);
      const after = await distantState();
      expect(after).toMatchObject({ x: before.x, z: before.z, carrying: before.carrying, visible: false });
      expect(after!.hunger).toBeLessThan(before.hunger);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const savedDistant = (await readSave(page)).secondSurvivor!;
      expect(savedDistant.hunger).toBeLessThan(42);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).secondSurvivor).toMatchObject({ id: 'leena', hunger: savedDistant.hunger, carrying: 2 });
    } finally { await context.close(); }
  });
}
