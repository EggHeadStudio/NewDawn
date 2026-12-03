import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';
import { expect, test, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import type { SaveData } from '../src/save';
import { PACK_CAPACITY, POCKET_CAPACITY, STORAGE_CAPACITY, emptyStock, packStock, stockKeys, stockTotal } from '../src/storage';
import { collectTree, sawTree, timberState, walkTo } from './timber-helpers';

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

async function writeSave(page: Page, data: SaveData) {
  expect(await page.evaluate(async data => {
    const { isSaveData } = await import('/NewDawn/src/save.ts');
    return isSaveData(data);
  }, data), 'Storage fixture must be a valid save').toBe(true);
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
}

function contents(save: SaveData) {
  return packStock(save.resources, save.minerals!, { ...save.ingots!, glass: save.ingots!.glass ?? 0 }, save.stones ?? 0);
}

function totals(save: SaveData) {
  const result = contents(save);
  for (const building of save.buildings) for (const key of stockKeys) result[key] += building.contents?.[key] ?? 0;
  return result;
}

async function expectNaturalConservation(page: Page, before: SaveData, after: SaveData) {
  const carried = (save: SaveData) => [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])]
    .reduce<number>((sum, worker) => sum + (worker?.carrying ?? 0), 0);
  const newDepletion = (after.depleted ?? []).filter(id => !(before.depleted ?? []).includes(id));
  expect(new Set(after.depleted).size).toBe((after.depleted ?? []).length);
  for (const id of before.depleted ?? []) expect(after.depleted).toContain(id);
  expect(after.npcState?.carrying).toBe(before.npcState?.carrying);
  const kinds = await page.evaluate(async ({ seed, ids }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(seed);
    try {
      return ids.map(id => {
        const [x, z] = id.split(',').map(Number);
        world.updateChunks(x, z, true);
        return world.group.children.find(object => object.userData.resourceId === id)?.userData.resource;
      });
    } finally { world.dispose(); }
  }, { seed: before.seed, ids: newDepletion });
  expect(kinds).toEqual(newDepletion.map(() => 'stone'));
  const expected = totals(before);
  expected.stone += carried(before) + newDepletion.length * 2;
  const actual = totals(after);
  actual.stone += carried(after);
  expect(actual).toEqual(expected);
}

async function saveGame(page: Page, resume = true) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  if (resume) await page.locator('#resumeGame').click();
}

async function continueGame(page: Page) {
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`storage ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });

    test('extends legacy Storage and accepts real follower and player deposits above 600', { tag: ['@storage'] }, async ({ page }, testInfo) => {
      test.setTimeout(180000);
      const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
      await page.goto('./');
      await press('#newGame');
      await saveGame(page, false);
      const legacy = await readSave(page);
      legacy.version = 11;
      delete legacy.planetPositions;
      legacy.npcState = { recruited: true, job: 'wood', carrying: 'wood', carryingAmount: 3 };
      legacy.npc = { x: legacy.player.x - 3.3, z: legacy.player.z - 3.3 };
      legacy.vehicle = { x: legacy.player.x + 30, z: legacy.player.z + 30 };
      legacy.resources = { wood: PACK_CAPACITY, stone: 0, food: 0, water: 0 };
      legacy.wildlife = [];
      legacy.calendar.minute = 720;
      legacy.additionalWorkers ??= [];
      legacy.pendingAdditionalWorkers = [];
      legacy.expandedPopulation = true;
      for (const worker of [legacy.autonomousNpc, legacy.secondSurvivor, ...legacy.additionalWorkers]) {
        if (worker) { worker.x = legacy.player.x + 20; worker.z = legacy.player.z + 20; }
      }
      const shed = { x: legacy.player.x - 1.8, z: legacy.player.z - 1.8 };
      const clearing = await page.evaluate(async ({ seed, shed }) => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(seed);
        try {
          return {
            depleted: world.group.children.filter(object => object.userData.resourceId)
              .map(object => object.userData.resourceId as string),
            height: world.heightAt(shed.x, shed.z),
          };
        } finally { world.dispose(); }
      }, { seed: legacy.seed, shed });
      legacy.depleted = clearing.depleted;
      legacy.buildings = [{ kind: 'storage', ...shed, y: clearing.height, rotation: Math.PI / 4,
        contents: { ...emptyStock(), wood: 600 } }];
      await writeSave(page, legacy);
      await continueGame(page);
      await expect.poll(async () => (await readSave(page)).buildings[0]?.contents?.wood).toBe(603);
      expect((await readSave(page)).npcState?.carrying).toBeNull();
      const visibleStock = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { storageVisuals: Array<{ counts: number[] }> };
      }).__newDawnState().storageVisuals[0]?.counts);
      const openStorage = async () => {
        if (layout.touch) await press('#actionB');
        else await page.keyboard.press('e');
        await expect(page.locator('#storagePanel')).toBeVisible();
      };
      await expect.poll(visibleStock).toEqual([5, 0, 0]);
      await openStorage();
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage 603/${STORAGE_CAPACITY} units`);
      await press('#depositAll');
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage 723/${STORAGE_CAPACITY} units`);
      await expect.poll(visibleStock).toEqual([6, 0, 0]);
      await press('#closeStorage');
      await expect.poll(visibleStock).toEqual([6, 0, 0]);
      await openStorage();
      await press('#takeAll');
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage 603/${STORAGE_CAPACITY} units`);
      await expect.poll(visibleStock).toEqual([5, 0, 0]);
      await press('#closeStorage');
      await expect.poll(visibleStock).toEqual([5, 0, 0]);
      await openStorage();
      await press('#depositAll');
      await press('#closeStorage');
      await expect.poll(visibleStock).toEqual([6, 0, 0]);
      await saveGame(page);
      const stored = await readSave(page);
      expect(stored.buildings[0].contents?.wood).toBe(723);
      expect(stored.resources.wood).toBe(0);
      await continueGame(page);
      await expect.poll(visibleStock).toEqual([6, 0, 0]);
      await saveGame(page);
      expect((await readSave(page)).buildings[0].contents).toEqual(stored.buildings[0].contents);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-expanded-gameplay.png') });
    });

    test('preserves overflowing legacy resources, transfers each stock, and refuses full-pack mining', { tag: ['@storage'] }, async ({ page }, testInfo) => {
      test.setTimeout(180000);
      const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
      await page.goto('./');
      await press('#newGame');
      await saveGame(page);
      const location = await page.evaluate(async () => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(1847);
        const deposit = world.group.children.find(item => item.userData.depositId && item.userData.mineral === 'ironOre');
        if (!deposit) throw new Error('No natural starter iron deposit');
        const point = { x: deposit.position.x, z: deposit.position.z, id: deposit.userData.depositId as string };
        world.dispose();
        return point;
      });
      const legacy = await readSave(page);
      legacy.version = 11;
      delete legacy.planetPositions;
      legacy.player = { x: location.x, y: 1, z: location.z };
      legacy.npc = { x: location.x + 30, z: location.z + 30 };
      legacy.vehicle = { x: location.x + 40, z: location.z + 40 };
      legacy.wildlife = [];
      legacy.resources = { wood: PACK_CAPACITY + 20, stone: 3, food: 3, water: 3 };
      legacy.minerals = { clay: 1, sand: 1, coal: 1, copperOre: 1, ironOre: 1, limestone: 1 };
      legacy.ingots = { iron: 1, copper: 1, glass: 1 };
      legacy.stones = 2;
      legacy.tools = ['axe', 'pickaxe'];
      legacy.selectedWeapon = 'fists';
      legacy.torch = { crafted: true, equipped: true, lit: true };
      legacy.buildings = [
        { kind: 'storage', x: location.x + 3, z: location.z, y: 1, rotation: 0 },
        { kind: 'storage', x: location.x + 15, z: location.z, y: 1, rotation: 0, contents: { ...emptyStock(), coal: 7 } },
      ];
      await writeSave(page, legacy);
      await continueGame(page);
      await press('#toolHubButton');
      await press('[data-hub="pickaxe"]');
      await saveGame(page);
      const loaded = await readSave(page);
      expect(contents(loaded)).toEqual(contents(legacy));
      await press('#toolHubButton');
      await press('#inventoryButton');
      await expect(page.locator('#packCapacity')).toContainText('Over capacity');
      await expect(page.locator('#packFill')).toHaveAttribute('max', String(PACK_CAPACITY));
      await press('#closeCraft');
      const primary = async () => layout.touch ? page.locator('#actionA').tap() : page.keyboard.press('Space');
      await primary();
      await expect(page.locator('#toast')).toContainText('Pack full');
      await saveGame(page);
      const blocked = await readSave(page);
      expect(blocked.mining).toEqual(loaded.mining);
      expect(contents(blocked)).toEqual(contents(loaded));
      const interact = async () => layout.touch ? page.locator('#actionB').tap() : page.keyboard.press('e');
      await interact();
      await expect(page.locator('#storagePanel')).toBeVisible();
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage 0/${STORAGE_CAPACITY} units`);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-overflow.png') });
      await press('[data-deposit="wood"]');
      await expect(page.locator('[data-stock="wood"] [data-count]')).toHaveText(`Pack ${legacy.resources.wood - 1} · Stored 1`);
      await expect(page.locator('[data-take="wood"]')).toBeDisabled();
      if (layout.touch) await press('#depositAll');
      else {
        await page.locator('#depositAll').focus();
        await page.keyboard.press('Enter');
      }
      await expect(page.locator('#storagePackCapacity')).toHaveText(`Pack 0/${PACK_CAPACITY} units`);
      await press('#closeStorage');
      await saveGame(page);
      const deposited = await readSave(page);
      expect(deposited.buildings[0].contents).toEqual(contents(legacy));
      expect(deposited.buildings[1].contents).toEqual(legacy.buildings[1].contents);
      expect(totals(deposited)).toEqual(totals(loaded));
      expect(deposited.selectedWeapon).toBe('pickaxe');
      expect(deposited.torch).toEqual(legacy.torch);
      await continueGame(page);
      await interact();
      for (const key of stockKeys) await press(`[data-take="${key}"]`);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-transfers.png') });
      await press('#closeStorage');
      await saveGame(page);
      const withdrawn = await readSave(page);
      for (const key of stockKeys) expect(contents(withdrawn)[key]).toBe(1);
      expect(totals(withdrawn)).toEqual(totals(loaded));
      await primary();
      await expect.poll(async () => (await readSave(page)).mining?.[location.id]).toBe(1);
      await continueGame(page);
      await saveGame(page);
      const mined = await readSave(page);
      expect(mined.minerals!.ironOre).toBe(withdrawn.minerals!.ironOre + 1);
      expect(mined.buildings).toEqual(withdrawn.buildings);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-reloaded.png') });

      const almostFullPack = await readSave(page);
      almostFullPack.resources.wood += PACK_CAPACITY - 1 - stockTotal(contents(almostFullPack));
      await writeSave(page, almostFullPack);
      await continueGame(page);
      await interact();
      await press('[data-take="wood"]');
      await expect(page.locator('#storagePackCapacity')).toHaveText(`Pack ${PACK_CAPACITY}/${PACK_CAPACITY} units`);
      await expect(page.locator('[data-take="wood"]')).toBeDisabled();
      await press('#closeStorage');
      await saveGame(page);
      const exactlyFull = await readSave(page);
      expect(totals(exactlyFull)).toEqual(totals(almostFullPack));
      await primary();
      await expect(page.locator('#toast')).toContainText('Pack full');
      await saveGame(page);
      expect((await readSave(page)).mining).toEqual(exactlyFull.mining);
      expect(contents(await readSave(page))).toEqual(contents(exactlyFull));

      const nearFull = await readSave(page);
      nearFull.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY - 1 };
      await writeSave(page, nearFull);
      await continueGame(page);
      await interact();
      await press('#depositAll');
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage ${STORAGE_CAPACITY}/${STORAGE_CAPACITY} units`);
      await expect(page.locator('#depositAll')).toBeDisabled();
      await press('#closeStorage');
      await saveGame(page);
      const full = await readSave(page);
      expect(stockTotal(contents(full))).toBe(stockTotal(contents(nearFull)) - 1);
      expect(totals(full)).toEqual(totals(nearFull));
    });

    test('uses pockets, guards backpack removal and bulk-retrieves exact saved resource types', { tag: ['@storage'] }, async ({ page }, testInfo) => {
      test.setTimeout(180000);
      const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
      const pack = async () => { await press('#toolHubButton'); await press('#inventoryButton'); };
      const interact = async () => layout.touch ? page.locator('#actionB').tap() : page.keyboard.press('e');
      await page.goto('./');
      await press('#newGame');
      await saveGame(page, false);
      const legacy = await readSave(page);
      const deposit = await page.evaluate(async () => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(1847);
        try {
          const deposit = world.group.children.find(item => item.userData.depositId && item.userData.mineral === 'ironOre');
          if (!deposit) throw new Error('No starter iron deposit');
          return { x: deposit.position.x, z: deposit.position.z };
        } finally { world.dispose(); }
      });
      legacy.player = { x: deposit.x, y: 1, z: deposit.z };
      legacy.version = 11;
      delete legacy.planetPositions;
      legacy.backpackEquipped = false;
      legacy.resources = { wood: 48, stone: 2, food: 2, water: 2 };
      legacy.minerals = { clay: 1, sand: 1, coal: 1, copperOre: 1, ironOre: 1, limestone: 1 };
      legacy.ingots = { iron: 1, copper: 1, glass: 1 };
      legacy.stones = 2;
      legacy.tools = ['axe', 'pickaxe'];
      legacy.selectedWeapon = 'fists';
      legacy.npc = { x: legacy.player.x + 30, z: legacy.player.z + 30 };
      legacy.vehicle = { x: legacy.player.x + 40, z: legacy.player.z + 40 };
      legacy.wildlife = [];
      legacy.buildings = [{ kind: 'storage', x: legacy.player.x + 3, z: legacy.player.z, y: 1, rotation: 0 }];
      await writeSave(page, legacy);
      await continueGame(page);
      await expect(page.locator('#packHud')).toHaveText(`${stockTotal(contents(legacy))}/${POCKET_CAPACITY}`);
      await pack();
      await expect(page.locator('#packCapacity')).toContainText(`/${POCKET_CAPACITY} units`);
      await expect(page.locator('#packCapacity')).toContainText('Over capacity');
      await expect(page.locator('#packFill')).toHaveAttribute('max', String(POCKET_CAPACITY));
      await press('#equipBackpack');
      await expect(page.locator('#equipBackpack')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#packCapacity')).toContainText(`/${PACK_CAPACITY} units`);
      await expect(page.locator('#packHud')).toHaveText(`${stockTotal(contents(legacy))}/${PACK_CAPACITY}`);
      await press('#equipBackpack');
      await expect(page.locator('#panelNotification')).toContainText('Cannot remove backpack');
      await expect(page.locator('#equipBackpack')).toHaveAttribute('aria-pressed', 'true');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backpack-removal-blocked.png') });
      await press('#closeCraft');
      await saveGame(page);
      expect(contents(await readSave(page))).toEqual(contents(legacy));
      await interact();
      await press('#depositAll');
      await press('#closeStorage');
      await pack();
      await press('#equipBackpack');
      await expect(page.locator('#packHud')).toHaveText(`0/${POCKET_CAPACITY}`);
      await expect(page.locator('#packFill')).toHaveAttribute('max', String(POCKET_CAPACITY));
      await press('#closeCraft');
      await interact();
      if (layout.touch) await press('#takeAll');
      else { await page.locator('#takeAll').focus(); await page.keyboard.press('Enter'); }
      await expect(page.locator('#storagePackCapacity')).toHaveText(`Pack ${POCKET_CAPACITY}/${POCKET_CAPACITY} units`);
      await expect(page.locator('#takeAll')).toBeDisabled();
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('pockets-full.png') });
      await press('#closeStorage');
      await saveGame(page);
      const pockets = await readSave(page);
      expect(pockets.backpackEquipped).toBe(false);
      expect(stockTotal(contents(pockets))).toBe(POCKET_CAPACITY);
      expect(totals(pockets)).toEqual(contents(legacy));
      await continueGame(page);
      await expect(page.locator('#packHud')).toHaveText(`40/${POCKET_CAPACITY}`);
      await press('#toolHubButton');
      await press('[data-hub="pickaxe"]');
      await saveGame(page);
      const beforeMining = await readSave(page);
      if (layout.touch) await press('#actionA');
      else await page.keyboard.press('Space');
      await expect(page.locator('#toast')).toContainText('Pack full');
      await saveGame(page);
      expect((await readSave(page)).mining).toEqual(beforeMining.mining);
      expect(contents(await readSave(page))).toEqual(contents(beforeMining));
      await pack();
      await press('#equipBackpack');
      await expect(page.locator('#packHud')).toHaveText(`40/${PACK_CAPACITY}`);
      await press('#closeCraft');
      await interact();
      await press('#takeAll');
      await expect(page.locator('#storageCapacity')).toHaveText(`Storage 0/${STORAGE_CAPACITY} units`);
      await press('#closeStorage');
      await saveGame(page);
      expect(contents(await readSave(page))).toEqual(contents(legacy));
      await continueGame(page);
      await saveGame(page);
      const reloaded = await readSave(page);
      expect(contents(reloaded)).toEqual(contents(legacy));
      expect(reloaded.backpackEquipped).toBe(true);
      await pack();
      await press('#equipBackpack');
      await expect(page.locator('#panelNotification')).toContainText('Cannot remove backpack');
      await press('#closeCraft');
      await interact();
      const excess = stockTotal(contents(legacy)) - POCKET_CAPACITY;
      for (let i = 0; i < excess; i++) await press('[data-deposit="wood"]');
      await press('#closeStorage');
      await pack();
      await press('#equipBackpack');
      await expect(page.locator('#equipBackpack')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#packHud')).toHaveText(`40/${POCKET_CAPACITY}`);
      await press('#closeCraft');
      await saveGame(page);
      expect(totals(await readSave(page))).toEqual(contents(legacy));
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backpack-gameplay.png') });
    });
  });
}

test('Taru retains a blocked delivery through reload and delivers when storage space is freed', { tag: ['@storage'] }, async ({ page }, testInfo) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await saveGame(page);
  const fixture = await readSave(page);
  fixture.version = 11;
  delete fixture.planetPositions;
  fixture.npcState = { recruited: true, job: 'wood', carrying: 'wood', carryingAmount: 3 };
  fixture.npc = { x: fixture.player.x + 1, z: fixture.player.z };
  fixture.vehicle = { x: fixture.player.x + 30, z: fixture.player.z + 30 };
  fixture.resources = { wood: 0, stone: 0, food: 0, water: 0 };
  fixture.wildlife = [];
  fixture.buildings = [{ kind: 'storage', x: fixture.player.x + 2.5, z: fixture.player.z, y: 1, rotation: 0,
    contents: { ...emptyStock(), wood: STORAGE_CAPACITY } }];
  await writeSave(page, fixture);
  await continueGame(page);
  await page.keyboard.press('e');
  await expect(page.locator('#npcPanel')).toBeVisible();
  await expect(page.locator('#npcStatus')).toContainText('No Storage has room for my delivery');
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('taru-waiting.png') });
  await page.locator('#closeNpc').click();
  await saveGame(page);
  expect((await readSave(page)).npcState).toEqual(fixture.npcState);
  await continueGame(page);
  await page.keyboard.press('e');
  await expect(page.locator('#npcStatus')).toContainText('No Storage has room');
  await page.locator('#closeNpc').click();
  await page.locator('#pauseButton').click();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#resumeGame').click();
  await walkTo(page, { x: fixture.player.x, z: fixture.player.z + 3 });
  await walkTo(page, { x: fixture.player.x + 3, z: fixture.player.z + 2.5 });
  await page.keyboard.press('e');
  await expect(page.locator('#storagePanel')).toBeVisible();
  const before = await readSave(page);
  await page.locator('#takeAll').click();
  await page.locator('#closeStorage').click();
  await expect.poll(async () => (await readSave(page)).npcState?.carrying).toBeNull();
  await saveGame(page);
  const delivered = await readSave(page);
  expect(stockTotal(contents(delivered))).toBe(PACK_CAPACITY);
  expect(delivered.buildings[0].contents!.wood).toBe(STORAGE_CAPACITY - PACK_CAPACITY + 3);
  expect(totals(delivered).wood).toBe(totals(before).wood + 3);
  await continueGame(page);
  await saveGame(page);
  expect((await readSave(page)).buildings).toEqual(delivered.buildings);
  expect((await readSave(page)).npcState?.carrying).toBeNull();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('taru-delivery-reloaded.png') });
});

test('normally harvests timber, pays for Storage, deposits and retrieves resources offline', { tag: ['@storage'] }, async ({ page, browser }, testInfo) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#legacyCamera').check();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#resumeGame').click();
  const nature = () => page.evaluate(() => (window as Window & { __newDawnState: () => {
    player: { x: number; z: number };
    trees: Array<{ id: string; x: number; z: number; harvest: unknown }>;
    deposits: Array<{ x: number; z: number }>;
  } }).__newDawnState());
  const start = await nature();
  const tree = start.trees.filter(item => !item.harvest && start.deposits.every(deposit =>
    Math.hypot(deposit.x - item.x, deposit.z - item.z) > 2))
    .sort((a, b) => Math.hypot(a.x - start.player.x, a.z - start.player.z) - Math.hypot(b.x - start.player.x, b.z - start.player.z))[0];
  expect(tree).toBeDefined();
  await walkTo(page, tree);
  await sawTree(page, tree.id);
  await collectTree(page, tree.id);
  await saveGame(page);
  const before = await readSave(page);
  expect(before.resources.wood).toBeGreaterThanOrEqual(6);
  await page.locator('[data-tool="build"]').click();
  await selectBuildItem(page, '[data-building="storage"]');
  const aim = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    for (let y = 170; y < innerHeight - 90; y += 12) for (let x = 70; x < innerWidth - 60; x += 16) {
      if (document.elementFromPoint(x, y) !== canvas) continue;
      canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
      if (document.querySelector('#placementStatus')!.textContent === 'Ready to place') return { x, y };
    }
    return null;
  });
  expect(aim, 'No valid normal storage build site').not.toBeNull();
  await page.mouse.move(aim!.x, aim!.y);
  await page.locator('#confirmBuild').click();
  await expect.poll(async () => (await readSave(page)).buildings.length).toBe(1);
  const built = await readSave(page);
  expect(built.resources.wood).toBe(before.resources.wood - 6);
  expect(built.buildings[0].kind).toBe('storage');
  await page.keyboard.press('Escape');
  const storage = built.buildings[0];
  const player = (await timberState(page)).player;
  const distance = Math.hypot(player.x - storage.x, player.z - storage.z);
  await walkTo(page, { x: storage.x + (player.x - storage.x) / distance * 2, z: storage.z + (player.z - storage.z) / distance * 2 });
  expect(Math.hypot((await timberState(page)).player.x - storage.x, (await timberState(page)).player.z - storage.z)).toBeLessThan(3.2);
  await page.keyboard.press('e');
  await expect(page.locator('#storagePanel')).toBeVisible();
  await page.locator('#depositAll').click();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('naturally-built-storage.png') });
  await page.locator('[data-take="wood"]').click();
  await page.locator('#closeStorage').click();
  await saveGame(page);
  const final = await readSave(page);
  expect(final.resources.wood).toBe(1);
  await expectNaturalConservation(page, built, final);
  await continueGame(page);
  await saveGame(page);
  await expectNaturalConservation(page, built, await readSave(page));
  const portServer = createServer();
  await new Promise<void>(resolve => portServer.listen(0, '127.0.0.1', resolve));
  const port = (portServer.address() as { port: number }).port;
  await new Promise<void>((resolve, reject) => portServer.close(error => error ? reject(error) : resolve()));
  const preview = spawn(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: 'ignore' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await expect.poll(async () => {
      if (preview.exitCode !== null) throw new Error(`Preview exited: ${preview.exitCode}`);
      try { return (await fetch(`http://127.0.0.1:${port}/NewDawn/`)).status; } catch { return 0; }
    }, { timeout: 30000 }).toBe(200);
    const production = await context.newPage();
    await production.goto(`http://127.0.0.1:${port}/NewDawn/`);
    await production.locator('#importSaveFile').setInputFiles({
      name: 'naturally-built-storage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(final)),
    });
    await expect(production.locator('#toast')).toHaveText('Save imported. Select Continue.');
    await production.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise<void>(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    });
    await context.setOffline(true);
    await production.reload();
    await production.locator('#continueGame').tap();
    await production.locator('#actionB').tap();
    await expect(production.locator('#storagePanel')).toBeVisible();
    await production.locator('[data-take="water"]').tap();
    await production.locator('#depositAll').tap();
    if (captureScreenshots) await production.screenshot({ path: testInfo.outputPath('storage-offline.png') });
    await production.locator('#closeStorage').tap();
    await saveGame(production);
    await expectNaturalConservation(page, final, await readSave(production));
    await continueGame(production);
    await saveGame(production);
    await expectNaturalConservation(page, final, await readSave(production));
  } finally {
    await context.setOffline(false);
    await context.close();
    if (preview.exitCode === null) {
      preview.kill('SIGTERM');
      await new Promise<void>(resolve => preview.once('exit', () => resolve()));
    }
  }
});
