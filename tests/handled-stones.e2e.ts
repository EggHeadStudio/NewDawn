import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { selectBuildItem } from './build-menu';
import { planetPositionToGeographic } from '../src/planet';
import type { SaveData } from '../src/save';
import { nearbyLifeRegions } from '../src/systems/settlements/world-sites';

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
  expect(await page.evaluate(async data => {
    const modulePath = '/NewDawn/src/save.ts';
    return (await import(modulePath)).isSaveData(data) as boolean;
  }, save)).toBe(true);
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

const state = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { stoneHandling: { hand: string | null; heldVisible: boolean; heldParent: string | null;
    dropped: { id: string; x: number; y: number; z: number }[]; targetVisible: boolean; authoredStone: boolean } };
}).__newDawnState().stoneHandling);

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`physical stone ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });

    test('conserves a natural stone through hands, pack, drop, reload and return', { tag: ['@storage', '@input'] }, async ({ page }, testInfo) => {
      test.setTimeout(180000);
      const press = async (selector: string) => {
        const button = page.locator(selector);
        await button.scrollIntoViewIfNeeded();
        if (layout.touch) await button.tap(); else await button.click();
      };
      const openHub = async () => { if (!await page.locator('#toolHub').isVisible()) await press('#toolHubButton'); };
      const closeHub = async () => { if (await page.locator('#toolHub').isVisible()) await press('#closeToolHub'); };
      const action = async (key: string, button: string) => {
        if (layout.touch) { await openHub(); await press(button); }
        else { await closeHub(); await page.keyboard.press(key); }
      };
      const save = async () => {
        await closeHub();
        await press('#pauseButton');
        await press('#saveGame');
        await expect(page.locator('#panelNotification')).toHaveText('World saved');
        const saved = await readSave(page);
        await press('#resumeGame');
        return saved;
      };
      const reload = async () => {
        await page.reload();
        await press('#continueGame');
        await expect(page.locator('#pauseButton')).toBeVisible();
      };

      await page.goto('./');
      await press('#newGame');
      const initial = await save();
      const rock = await page.evaluate(async depleted => {
        const modulePath = '/NewDawn/src/world.ts';
        const { World } = await import(modulePath);
        const world = new World(1847);
        const rock = world.group.children.find((item: { userData: { resource?: string; resourceId?: string } }) =>
          item.userData.resource === 'stone' && item.userData.resourceId && !depleted.includes(item.userData.resourceId));
        if (!rock) throw new Error('No natural stone in starter chunks');
        const result = { x: rock.position.x, z: rock.position.z, id: rock.userData.resourceId as string };
        world.dispose();
        return result;
      }, initial.depleted ?? []);
      initial.player = { x: rock.x + 1, y: 1, z: rock.z };
      initial.npc = { x: rock.x + 20, z: rock.z + 20 };
      initial.vehicle = { x: rock.x + 30, z: rock.z + 30 };
      for (const [index, worker] of [initial.autonomousNpc, initial.secondSurvivor, ...(initial.additionalWorkers ?? [])].entries()) {
        if (worker) Object.assign(worker, { x: rock.x + 100 + index * 3, z: rock.z + 100, order: 'stay' });
      }
      initial.planetPositions!.player = planetPositionToGeographic(initial.player.x, initial.player.z, 1);
      initial.planetPositions!.npc = planetPositionToGeographic(initial.npc.x, initial.npc.z, 1);
      initial.planetPositions!.vehicle = planetPositionToGeographic(initial.vehicle.x, initial.vehicle.z, 1);
      initial.resources = { wood: 116, stone: 1, food: 0, water: 0 };
      initial.stones = 0;
      initial.tools = [];
      initial.selectedWeapon = 'saw';
      initial.torch = { crafted: true, equipped: true, lit: true };
      initial.wildlife = [];
      const localRegions = nearbyLifeRegions(initial.player, 192).map(region => `wildlife:${region.key}`);
      initial.worldLife = { settlements: initial.worldLife?.settlements ?? [], encounters: [
        ...(initial.worldLife?.encounters ?? []).filter(encounter => !localRegions.includes(encounter.id)),
        ...localRegions.map(id => ({ id, animals: [] })),
      ] };
      initial.calendar.minute = 720;
      await writeSave(page, initial);
      await reload();
      await action('f', '#stonePick');
      await expect(page.locator('#toast')).toHaveText('Both hands are occupied; put away a tool or torch');
      expect((await state(page)).hand).toBeNull();
      await openHub();
      await press('[data-hub="fists"]');
      await openHub();
      await expect.poll(async () => (await state(page)).targetVisible).toBe(true);
      await action('f', '#stonePick');
      await expect.poll(async () => (await state(page)).hand).toBe('right');
      await expect.poll(async () => (await state(page)).heldVisible).toBe(true);
      await expect.poll(async () => (await state(page)).authoredStone, { timeout: 30000 }).toBe(true);
      await closeHub();
      if (layout.touch) await press('[data-tool="build"]'); else await page.keyboard.press('b');
      await selectBuildItem(page, '[data-building="floor"]', layout.touch);
      await expect(page.locator('#panelNotification')).toHaveText('Move or put away the stone before building');
      await expect(page.locator('#buildPanel')).toBeVisible();
      await press('#buildBack');
      await press('[data-build-category="roads"]');
      await press('[data-build-road]');
      await expect(page.locator('#roadToolbar')).toBeVisible();
      await press('#roadExit');
      await action('g', '#stoneSwap');
      await expect(page.locator('#toast')).toHaveText('Left hand holds the torch');
      await expect.poll(async () => (await state(page)).hand).toBe('right');
      await action('h', '#stonePack');
      await expect(page.locator('#toast')).toContainText('Pack full');
      await expect.poll(async () => (await state(page)).hand).toBe('right');
      let held = await save();
      expect(held.resources.stone).toBe(2);
      expect(held.stones).toBe(2);
      expect(held.depleted).toContain(rock.id);
      expect(held.torch).toEqual(initial.torch);
      await reload();
      await expect.poll(async () => (await state(page)).hand).toBe('right');
      await expect.poll(async () => (await state(page)).heldVisible).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('held-natural.png') });

      await action('j', '#stoneDrop');
      let dropped = await save();
      expect(dropped.handledStones!.hand).toBeNull();
      expect(dropped.handledStones!.dropped).toHaveLength(1);
      const id = dropped.handledStones!.dropped[0].id;
      await reload();
      expect((await state(page)).dropped[0].id).toBe(id);
      await action('f', '#stonePick');
      expect((await state(page)).dropped).toHaveLength(0);
      await action('j', '#stoneDrop');
      dropped = await save();
      const originalPlayer = dropped.player;
      const originalGeographic = dropped.planetPositions!.player;
      dropped.player = { ...originalPlayer, x: originalPlayer.x + 150 };
      dropped.planetPositions!.player = planetPositionToGeographic(dropped.player.x, dropped.player.z, dropped.player.y);
      await writeSave(page, dropped);
      await reload();
      const away = await save();
      expect(away.handledStones!.dropped).toEqual(dropped.handledStones!.dropped);
      away.player = originalPlayer;
      away.planetPositions!.player = originalGeographic;
      await writeSave(page, away);
      await reload();
      await action('f', '#stonePick');
      await openHub();
      await press('#inventoryButton');
      await press('#equipTorch');
      await press('#closeCraft');
      await action('g', '#stoneSwap');
      await expect.poll(async () => (await state(page)).hand).toBe('left');
      await closeHub();
      if (layout.touch) await press('[data-tool="build"]'); else await page.keyboard.press('b');
      await expect(page.locator('#buildPanel')).toBeVisible();
      await press('#closeBuild');
      await openHub();
      await press('#inventoryButton');
      await press('[data-craft="axe"]');
      await press('#closeCraft');
      await action('h', '#stonePack');
      const packed = await save();
      expect(packed.handledStones!.hand).toBeNull();
      expect(packed.resources.stone).toBe(1);
      expect(packed.stones).toBe(2);
      expect(packed.tools).toContain('axe');
      expect(packed.selectedWeapon).toBe('axe');
      await action('h', '#stonePack');
      await expect.poll(async () => (await state(page)).hand).toBe('left');
      held = await save();
      expect(held.resources.stone).toBe(0);
      expect(held.handledStones!.dropped).toHaveLength(0);
      expect(held.stones).toBe(2);

      const floorX = Math.round(held.player.x / 2) * 2;
      const floorZ = Math.round(held.player.z / 2) * 2;
      const floorY = held.player.y! + 8;
      held.structures = [{ id: 'raised-stone-floor', kind: 'floor', x: floorX, z: floorZ,
        y: floorY, level: 0, rotation: 0, open: false }];
      held.player = { x: floorX, y: floorY + 0.18, z: floorZ };
      held.planetPositions!.player = planetPositionToGeographic(floorX, floorZ, floorY + 0.18);
      await writeSave(page, held);
      await reload();
      await action('j', '#stoneDrop');
      const raised = await save();
      expect(raised.handledStones!.dropped[0].y).toBeCloseTo(floorY + 0.18, 3);
      await reload();
      const raisedReload = await save();
      expect(raisedReload.handledStones!.dropped[0].y).toBeCloseTo(floorY + 0.18, 3);
      raisedReload.player.y = floorY - 8;
      raisedReload.planetPositions!.player = planetPositionToGeographic(floorX, floorZ, floorY - 8);
      await writeSave(page, raisedReload);
      await reload();
      await action('f', '#stonePick');
      expect((await state(page)).dropped).toHaveLength(1);
    });
  });
}
