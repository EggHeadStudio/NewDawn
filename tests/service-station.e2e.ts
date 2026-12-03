import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import type { SaveData } from '../src/save';
import { planetPositionToGeographic } from '../src/planet';
import { emptyStock } from '../src/storage';
import { walkTo } from './timber-helpers';

type State = { player: { x: number; z: number }; needs: { hunger: number; thirst: number };
  npcVisual: { x: number; z: number };
  stationGrowth: string[];
  stationUtilityLoaded: boolean;
  serviceStation: NonNullable<SaveData['serviceStation']> | null };

async function state(page: Page): Promise<State> {
  return page.evaluate(() => (window as unknown as { __newDawnState(): State }).__newDawnState());
}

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
  expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), save)).toBe(true);
  await page.evaluate(save => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(save, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), save);
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`finite station, needs and reload in ${layout.name}`, { tag: ['@survival'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
    const interact = async () => layout.touch ? press('#actionB') : page.keyboard.press('e');
    await page.goto('./');
    await press('#newGame');
    await expect.poll(async () => (await state(page)).serviceStation).not.toBeNull();
    const initial = (await state(page)).serviceStation!;
    expect(initial.discovered).toBe(false);
    await press('#minimap');
    await expect(page.locator('#atlasMarkerList')).not.toContainText('Old service station');
    await press('#closeAtlas');
    await press('#pauseButton');
    await press('#saveGame');
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    const saved = await readSave(page);
    saved.player = { x: initial.x, y: 1, z: initial.z + 3.8 };
    saved.planetPositions!.player = planetPositionToGeographic(saved.player.x, saved.player.z, 1);
    saved.resources = { wood: 114, stone: 2, food: 2, water: 2 };
    saved.needs = { hunger: 50, thirst: 50 };
    saved.calendar.minute = 720;
    saved.wildlife = [];
    await writeSave(page, saved);
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#pauseButton')).toBeVisible();
    await walkTo(page, { x: initial.x, z: initial.z + 0.9 }, layout.touch);
    await expect.poll(async () => (await state(page)).stationGrowth, { timeout: 30000 }).toEqual(['fern', 'shrub']);
    await expect.poll(async () => (await state(page)).stationUtilityLoaded, { timeout: 30000 }).toBe(true);
    await expect.poll(async () => (await state(page)).serviceStation?.discovered).toBe(true);
    expect((await state(page)).player.z - initial.z).toBeLessThan(2.35);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('station-gameplay.png') });
    const metrics = await page.evaluate(() => new Promise<{ fps: number; p95: number; slow: number }>(resolve => {
      const samples: number[] = [];
      let start = 0, previous = 0;
      const frame = (time: number) => {
        if (!start) start = time;
        if (previous) samples.push(time - previous);
        previous = time;
        if (time - start < 5000) return requestAnimationFrame(frame);
        const sorted = [...samples].sort((a, b) => a - b);
        resolve({ fps: samples.length * 1000 / (time - start),
          p95: sorted[Math.floor(sorted.length * 0.95)], slow: samples.filter(value => value > 50).length });
      };
      requestAnimationFrame(frame);
    }));
    await writeFile(testInfo.outputPath('station-frame-metrics.json'), JSON.stringify(metrics));
    await interact();
    await expect(page.locator('#stationPanel')).toBeVisible();
    await press('#stationPart');
    await expect(page.locator('#panelNotification')).toContainText('Pack full');
    await press('#stationFood');
    await expect(page.locator('#panelNotification')).toContainText('Pack full');
    expect((await state(page)).serviceStation).toMatchObject({ part: 'available', food: 2 });
    await press('#closeStation');
    await press('#toolHubButton');
    await press('#inventoryButton');
    const beforePause = (await state(page)).needs;
    await page.waitForTimeout(1200);
    expect((await state(page)).needs).toEqual(beforePause);
    await press('#eatFood');
    await expect(page.locator('#packCapacity')).toContainText('119/120');
    await press('#closeCraft');
    await interact();
    await press('#stationPart');
    await expect(page.locator('#packHud')).toHaveText('120/120');
    await press('#closeStation');
    await press('#pauseButton');
    await press('#saveGame');
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    expect((await readSave(page)).serviceStation?.part).toBe('carried');
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#pauseButton')).toBeVisible();
    await expect(page.locator('#packHud')).toHaveText('120/120');
    await interact();
    await press('#stationRepair');
    await expect(page.locator('#stationStatus')).toContainText('Water point repaired');
    await press('#stationWater');
    expect((await state(page)).serviceStation).toMatchObject({ part: 'installed', food: 2, water: 7 });
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('station-panel.png') });
    await press('#closeStation');
    await press('#pauseButton');
    await page.locator('#pausePanel [data-language]').selectOption('fi');
    await press('#saveGame');
    await expect(page.locator('#panelNotification')).toHaveText('Maailma tallennettu');
    const repaired = await readSave(page);
    expect(repaired.resources).toEqual({ wood: 110, stone: 0, food: 1, water: 3 });
    expect(repaired.serviceStation).toMatchObject({ discovered: true, part: 'installed', food: 2, water: 7 });
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#pauseButton')).toBeVisible();
    expect((await state(page)).serviceStation).toEqual(repaired.serviceStation);
    await expect(page.locator('#actionB span')).toHaveText('Huoltopiste');
    if (!layout.touch) await expect(page.locator('#controlsHint')).toContainText('E huoltopiste');
    await interact();
    await expect(page.locator('#stationTitle')).toHaveText('VANHA HUOLTOPISTE');
    await expect(page.locator('#stationStatus')).toContainText('Vesipiste korjattu');
    await press('#closeStation');
    await press('#minimap');
    await expect(page.locator('#atlasMarkerList')).toContainText('Vanha huoltopiste');
    await context.close();
  });
}

test('a new world can reach the station entrance from spawn without relocation', { tag: ['@survival'] }, async ({ page }, testInfo) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await expect.poll(async () => (await state(page)).serviceStation).not.toBeNull();
  const station = (await state(page)).serviceStation!;
  await walkTo(page, { x: station.x, z: station.z + 4 });
  await walkTo(page, { x: station.x, z: station.z + 1 });
  await expect.poll(async () => (await state(page)).serviceStation?.discovered).toBe(true);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('station-from-spawn.png') });
  await page.keyboard.press('e');
  await expect(page.locator('#stationPanel')).toBeVisible();
});

test('legacy overflow is preserved and the station avoids a saved building', { tag: ['@survival'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await expect.poll(async () => (await state(page)).serviceStation).not.toBeNull();
  const originalSite = (await state(page)).serviceStation!;
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const legacy = await readSave(page);
  delete legacy.serviceStation;
  delete legacy.needs;
  legacy.resources = { wood: 140, stone: 3, food: 1, water: 1 };
  legacy.buildings.push({ kind: 'storage', x: originalSite.x, z: originalSite.z, y: 1, rotation: 0 });
  await writeSave(page, legacy);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  const station = (await state(page)).serviceStation!;
  expect(Math.hypot(station.x - originalSite.x, station.z - originalSite.z)).toBeGreaterThan(5);
  await expect(page.locator('#packHud')).toHaveText('145/120');
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const migrated = await readSave(page);
  expect(migrated.resources).toEqual(legacy.resources);
  expect(migrated.buildings).toEqual(legacy.buildings.map(building => ({ ...building, charge: 0, powered: false })));
  expect(migrated.needs!.hunger).toBeGreaterThan(99);
  expect(migrated.needs!.thirst).toBeGreaterThan(99);
});

test('shoreline water is usable without repairing the station', { tag: ['@survival'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const shoreline = await page.evaluate(async () => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(1847, 1);
    for (let x = -48; x <= 48; x++) for (let z = -48; z <= 48; z++) {
      if (world.heightAt(x, z) > 0.3 && world.heightAt(x + 3, z) <= 0) {
        world.dispose();
        return { x, z };
      }
    }
    world.dispose();
    throw new Error('No dry shoreline found');
  });
  const saved = await readSave(page);
  saved.player = { ...shoreline, y: 1 };
  saved.planetPositions!.player = planetPositionToGeographic(shoreline.x, shoreline.z, 1);
  saved.resources = { wood: 1, stone: 0, food: 1, water: 0 };
  saved.needs = { hunger: 40, thirst: 40 };
  saved.wildlife = [];
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.locator('#toolHubButton').click();
  await page.locator('#inventoryButton').click();
  await page.locator('#distillWater').click();
  await expect(page.locator('#panelNotification')).toContainText('Distilled 1 water');
  await page.locator('#eatFood').click();
  await page.locator('#drinkWater').click();
  await expect(page.locator('#needsStatus')).toContainText('Fullness 70%');
  await expect(page.locator('#needsStatus')).toContainText('Hydration 70%');
  await page.locator('#closeCraft').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const after = await readSave(page);
  expect(after.resources).toEqual({ wood: 0, stone: 0, food: 0, water: 0 });
  expect(after.serviceStation?.part).toBe('available');
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect((await state(page)).needs.hunger).toBeGreaterThan(69);
  expect((await state(page)).needs.thirst).toBeGreaterThan(69);
});

test('a repaired station keeps its finite supplies after streaming out and returning', { tag: ['@survival'] }, async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  const station = (await state(page)).serviceStation!;
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  saved.serviceStation = { ...station, discovered: true, part: 'installed', food: 1, suppliesWater: 1, water: 5 };
  saved.player = { x: station.x, z: station.z + 0.9, y: 1 };
  saved.planetPositions!.player = planetPositionToGeographic(saved.player.x, saved.player.z, 1);
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await walkTo(page, { x: station.x, z: station.z + 4.5 });
  const destination = await page.evaluate(async station => {
    const { terrainHeight } = await import('/NewDawn/src/world.ts');
    const choices = [-0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8].map(angle => ({
      x: station.x + Math.sin(angle) * 74, z: station.z + Math.cos(angle) * 74,
    }));
    return choices.map(point => {
      let minimum = Infinity;
      for (let step = 0; step <= 20; step++) {
        const t = step / 20;
        minimum = Math.min(minimum, terrainHeight(station.x + (point.x - station.x) * t,
          station.z + 4.5 + (point.z - station.z - 4.5) * t, 1847));
      }
      return { ...point, minimum };
    }).sort((a, b) => b.minimum - a.minimum)[0];
  }, station);
  await walkTo(page, destination);
  expect(Math.hypot((await state(page)).player.x - station.x, (await state(page)).player.z - station.z)).toBeGreaterThan(66);
  await walkTo(page, { x: station.x, z: station.z + 4.5 });
  await walkTo(page, { x: station.x, z: station.z + 0.9 });
  await page.keyboard.press('e');
  await expect(page.locator('#stationPanel')).toBeVisible();
  await expect(page.locator('#stationStatus')).toContainText('Pump water 5');
  await page.locator('#stationWater').click();
  expect((await state(page)).serviceStation).toMatchObject({ part: 'installed', food: 1, suppliesWater: 1, water: 4 });
});

test('Taru gathers and delivers wood and stone used to repair the station', { tag: ['@survival'] }, async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  const station = (await state(page)).serviceStation!;
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const site = await page.evaluate(async station => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(1847, 1);
    const tree = world.group.children.find(object => {
      if (object.userData.resource !== 'wood') return false;
      const point = world.resourceLocation(object);
      return Math.hypot(point.x - station.x, point.z - station.z) > 12
        && world.findNearest(point.x + 0.7, point.z, 40, 'wood') === object;
    });
    if (!tree) throw new Error('No suitable natural tree for Taru');
    const point = { ...world.resourceLocation(tree) };
    const storageY = world.heightAt(point.x + 8, point.z);
    world.dispose();
    return { ...point, storageY };
  }, station);
  const saved = await readSave(page);
  saved.npcState = { recruited: true, job: 'wood', carrying: null };
  saved.npc = { x: site.x + 0.7, z: site.z };
  saved.player = { x: site.x + 10, y: 1, z: site.z };
  saved.planetPositions!.npc = planetPositionToGeographic(saved.npc.x, saved.npc.z);
  saved.planetPositions!.player = planetPositionToGeographic(saved.player.x, saved.player.z, 1);
  saved.vehicle = { x: site.x + 40, z: site.z + 40 };
  saved.planetPositions!.vehicle = planetPositionToGeographic(saved.vehicle.x, saved.vehicle.z);
  saved.resources = { wood: 0, stone: 0, food: 3, water: 3 };
  saved.buildings = [{ kind: 'storage', x: site.x + 8, z: site.z, y: site.storageY, rotation: 0, contents: emptyStock() }];
  saved.wildlife = [];
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.wood ?? 0, { timeout: 90000 }).toBeGreaterThanOrEqual(4);
  const waitForTaruAwayFromStorage = async () => {
    await expect.poll(async () => {
      const npc = (await state(page)).npcVisual;
      return Math.hypot(npc.x - (site.x + 8), npc.z - site.z);
    }, { timeout: 30000 }).toBeGreaterThan(3);
  };
  const relocatePlayer = async (target: (current: SaveData) => { x: number; z: number }) => {
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    const current = await readSave(page);
    const position = target(current);
    current.player = { ...position, y: 1 };
    current.planetPositions!.player = planetPositionToGeographic(position.x, position.z, 1);
    await writeSave(page, current);
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#pauseButton')).toBeVisible();
  };
  await waitForTaruAwayFromStorage();
  await relocatePlayer(current => {
    const dx = current.npc.x - (site.x + 8), dz = current.npc.z - site.z;
    const distance = Math.hypot(dx, dz);
    return { x: current.npc.x + dx / distance, z: current.npc.z + dz / distance };
  });
  await page.keyboard.press('e');
  await expect(page.locator('#npcPanel')).toBeVisible();
  await expect(page.locator('#npcStationHint')).toContainText('wood and stone');
  await page.locator('[data-job="stone"]').click();
  await page.locator('#closeNpc').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone ?? 0, { timeout: 90000 }).toBeGreaterThanOrEqual(2);
  await waitForTaruAwayFromStorage();
  await relocatePlayer(current => {
    const dx = current.npc.x - (site.x + 8), dz = current.npc.z - site.z;
    const distance = Math.hypot(dx, dz);
    return { x: site.x + 8 - dx / distance * 2.2, z: site.z - dz / distance * 2.2 };
  });
  await page.keyboard.press('e');
  await expect(page.locator('#storagePanel')).toBeVisible();
  await page.locator('#takeAll').click();
  await page.locator('#closeStorage').click();
  await relocatePlayer(() => ({ x: station.x, z: station.z + 0.9 }));
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const delivered = await readSave(page);
  expect(delivered.resources.wood).toBeGreaterThanOrEqual(4);
  expect(delivered.resources.stone).toBeGreaterThanOrEqual(2);
  await page.locator('#resumeGame').click();
  await page.keyboard.press('e');
  await expect(page.locator('#stationPanel')).toBeVisible();
  await page.locator('#stationPart').click();
  await page.locator('#stationRepair').click();
  await expect(page.locator('#stationStatus')).toContainText('Water point repaired');
  await page.locator('#closeStation').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const repaired = await readSave(page);
  expect(repaired.resources.wood).toBe(delivered.resources.wood - 4);
  expect(repaired.resources.stone).toBe(delivered.resources.stone - 2);
  expect(repaired.serviceStation?.part).toBe('installed');
});
