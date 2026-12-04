import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';
import { selectSaw, timberAction, timberState, workTree } from './timber-helpers';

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
  }, data)).toBe(true);
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), data);
}

async function saveGame(page: Page, language = 'en', resume = true) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText(language === 'fi' ? 'Maailma tallennettu' : 'World saved');
  if (resume) await page.locator('#resumeGame').click();
}

async function reloadGame(page: Page) {
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
}

function legacyFixture(save: SaveData) {
  save.version = 11;
  delete save.planetPositions;
  save.wildlife = [];
  save.npc = { x: save.player.x + 30, z: save.player.z + 30 };
  save.vehicle = { x: save.player.x + 40, z: save.player.z + 40 };
  save.selectedWeapon = 'fists';
  save.calendar.minute = 720;
  return save;
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`language and ground ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('changes FI/EN live, preserves saves, and translates storage and Taru feedback', { tag: ['@ui'] }, async ({ page }, info) => {
      test.setTimeout(180000);
      page.setDefaultTimeout(15000);
      const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
      await page.goto('./');
      await page.locator('#menu [data-language]').selectOption('fi');
      await expect(page.locator('#newGame')).toHaveText('UUSI MAAILMA');
      await page.locator('#playerName').fill('Test Survivor');
      await page.locator('#newGame').click();
      await expect(page.locator('#objectiveText')).toContainText('Kerää resurssi');
      await page.locator('#toolHubButton').click();
      await press('#inventoryButton');
      await expect(page.locator('#craftPanel')).toContainText('REPPU JA VALMISTUS');
      await expect(page.locator('#craftPanel')).toContainText('Kantokapasiteetti');
      await expect(page.locator('[data-craft="pickaxe"]')).toHaveAttribute('aria-label', 'Valmista hakku, 2 puuta ja 3 kiveä');
      await page.locator('[data-craft="pickaxe"]').click();
      await expect(page.locator('#panelNotification')).toContainText('Resursseja ei ole tarpeeksi');
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('finnish-pack.png') });
      await page.locator('#closeCraft').click();
      await page.locator('#pauseButton').click();
      await page.locator('#pausePanel [data-language]').selectOption('en');
      await expect(page.locator('#resumeGame')).toHaveText('RESUME');
      await page.locator('#resumeGame').click();
      await expect(page.locator('#objectiveText')).toContainText('Gather a resource');
      await page.locator('#toolHubButton').click();
      await page.locator('[data-hub="saw"]').click();
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Open tools, saw selected');
      await page.locator('#pauseButton').click();
      await page.locator('#pausePanel [data-language]').selectOption('fi');
      await page.locator('#resumeGame').click();
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Avaa työkalut, saha valittu');
      await press('#toolHubButton');
      await press('#toolHubRemove');
      await expect(page.locator('#removeToolbar strong')).toHaveText('PURKUTILA');
      await expect(page.locator('#controlsHint')).toHaveText('PURKUTILA · Osoita ja klikkaa · Raahaa kameraa oikealla painikkeella · Esc poistuu');
      await press('#removeExit');
      await saveGame(page, 'fi');
      await reloadGame(page);
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Avaa työkalut, saha valittu');
      const save = legacyFixture(await readSave(page));
      save.resources = { wood: 50, stone: 0, food: 0, water: 0 };
      save.minerals = { clay: 0, sand: 0, coal: 0, copperOre: 0, ironOre: 0, limestone: 0 };
      save.ingots = { iron: 0, copper: 0, glass: 0 };
      save.stones = 0;
      save.backpackEquipped = true;
      save.buildings = [{ kind: 'storage', x: save.player.x + 2.8, y: save.player.y ?? 1, z: save.player.z,
        rotation: 0, contents: { ...emptyStock(), coal: 3 } }];
      await writeSave(page, save);
      await reloadGame(page);
      await expect(page.locator('#menu [data-language]')).toHaveValue('fi');
      expect(await page.evaluate(() => localStorage.getItem('new-dawn-language'))).toBe('fi');
      if (layout.touch) await press('#actionB'); else await page.keyboard.press('e');
      await expect(page.locator('#storagePanel')).toBeVisible();
      await expect(page.locator('#takeAll')).toHaveText('OTA KAIKKI MAHTUVA');
      await press('#takeAll');
      await expect(page.locator('#panelNotification')).toHaveText('Otettu 3 resurssiyksikköä');
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('finnish-storage.png') });
      await page.locator('#closeStorage').click();
      await saveGame(page, 'fi');
      const delivered = legacyFixture(await readSave(page));
      expect(delivered.playerName).toBe('Test Survivor');
      expect(delivered.resources.wood).toBe(50);
      expect(delivered.minerals?.coal).toBe(3);
      expect(delivered.buildings[0].contents?.coal).toBe(0);
      delivered.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY };
      delivered.npc = { x: delivered.player.x + 1.5, z: delivered.player.z };
      delivered.npcState = { recruited: true, job: 'wood', carrying: 'wood', carryingAmount: 3 };
      await writeSave(page, delivered);
      await reloadGame(page);
      if (layout.touch) await press('#actionB'); else await page.keyboard.press('e');
      await expect(page.locator('#npcPanel')).toBeVisible();
      await expect(page.locator('#npcStatus')).toContainText('Kannan 3 puuta');
      await expect(page.locator('#npcStatus')).toContainText('Tavarani eivät mahdu mihinkään varastoon');
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('finnish-taru.png') });
      await page.locator('#closeNpc').click();
      await saveGame(page, 'fi');
      expect((await readSave(page)).npcState?.carryingAmount).toBe(3);
    });

    test('renders a continuous moving snake above terrain in ordinary gameplay and after reload', { tag: ['@ui'] }, async ({ page }, info) => {
      await page.goto('./');
      await page.locator('#newGame').click();
      await saveGame(page);
      const save = legacyFixture(await readSave(page));
      const clearing = await page.evaluate(async () => {
        const { World, biomeAt } = await import('/NewDawn/src/world.ts');
        const world = new World(1847);
        for (let z = -60; z <= 60; z += 4) for (let x = -60; x <= 60; x += 4) {
          if (world.heightAt(x, z) < 1.5 || !['beach', 'desert', 'grass'].includes(biomeAt(x, z, 1847))) continue;
          if (world.group.children.some(item => item.userData.resource
            && world.resourceDistance(item, x, z) < 8)) continue;
          world.dispose();
          return { x, z };
        }
        world.dispose();
        throw new Error('No open natural snake habitat');
      });
      save.player = { ...clearing, y: 1 };
      save.npc = { x: clearing.x + 30, z: clearing.z + 30 };
      save.vehicle = { x: clearing.x + 40, z: clearing.z + 40 };
      const x = clearing.x - Math.sin(0.78) * 2, z = clearing.z - Math.cos(0.78) * 2;
      save.wildlife = [{ id: 'snake-0', species: 'snake', x, z, homeX: x, homeZ: z,
        heading: Math.PI / 2, health: 1, behavior: 'wander', decisionTimer: 30, attackTimer: 0, decisions: 0 }];
      await writeSave(page, save);
      await reloadGame(page);
      const snake = () => page.evaluate(() => {
        const state = (window as Window & { __newDawnState: () => { snakes: Array<{
          rendered: boolean; authored: boolean; minimumClearance: number; bodyTriangles: number; wave: number; x: number; z: number;
        }> } }).__newDawnState();
        return state.snakes[0];
      });
      await expect.poll(async () => (await snake())?.authored).toBe(true);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
      const before = await snake();
      expect(before.minimumClearance).toBeGreaterThan(0);
      expect(before.bodyTriangles).toBeLessThan(1000);
      await expect.poll(async () => Math.abs((await snake()).wave - before.wave)).toBeGreaterThan(0.01);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('snake-gameplay.png') });
      await saveGame(page, 'en', false);
      const persisted = await readSave(page);
      await reloadGame(page);
      await expect.poll(async () => (await snake())?.authored).toBe(true);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
      expect((await snake()).minimumClearance).toBeGreaterThan(0);
      expect((await readSave(page)).wildlife).toEqual(persisted.wildlife);
    });
  });
}

for (const slope of [false, true]) {
  test(`natural ${slope ? 'sloping' : 'flat'} tree and logs keep ground contact, yields and region-return state`, { tag: ['@ui'] }, async ({ page }, info) => {
    test.setTimeout(180000);
    await page.goto('./');
    await page.locator('#newGame').click();
    await saveGame(page);
    const location = await page.evaluate(async slope => {
      const { World } = await import('/NewDawn/src/world.ts');
      const world = new World(1847);
      const trees = world.group.children.filter(item => item.userData.resource === 'wood').map(tree => {
        const p = world.resourceLocation(tree);
        const gradient = (world.heightAt(p.x + 4, p.z) - world.heightAt(p.x, p.z)) / 4;
        return { ...p, id: tree.userData.resourceId as string, gradient };
      }).filter(tree => slope ? Math.abs(tree.gradient) > 0.15 : Math.abs(tree.gradient) < 0.025)
        .filter(tree => !world.group.children.some(item => item.userData.resource
          && item.userData.resourceId !== tree.id && world.resourceDistance(item, tree.x - 0.9, tree.z) < 1.2));
      world.dispose();
      if (!trees.length) throw new Error('No suitable natural terrain fixture');
      return trees[0];
    }, slope);
    const save = legacyFixture(await readSave(page));
    save.player = { x: location.x - 0.9, y: 1, z: location.z };
    save.npc = { x: location.x + 30, z: location.z + 30 };
    save.vehicle = { x: location.x + 40, z: location.z + 40 };
    save.resources = { wood: 0, stone: 0, food: 0, water: 0 };
    save.backpackEquipped = true;
    await writeSave(page, save);
    await reloadGame(page);
    await selectSaw(page);
    for (let i = 0; i < 3; i++) await workTree(page, location.id);
    await expect.poll(async () => (await timberState(page)).trees.find(tree => tree.id === location.id)?.falling).toBe(false);
    const contact = () => page.evaluate(id => {
      const state = (window as Window & { __newDawnState: () => { trees: Array<{
        id: string; contacts: Array<{ bottom: number; ground: number }>; bentVertices: number;
      }> } }).__newDawnState();
      return state.trees.find(tree => tree.id === id)!;
    }, location.id);
    const check = async () => {
      const tree = await contact();
      expect(tree.contacts.length).toBeGreaterThan(0);
      for (const point of tree.contacts) expect(point.bottom - point.ground).toBeGreaterThan(-0.03);
      expect(Math.min(...tree.contacts.map(point => point.bottom - point.ground))).toBeLessThan(0.15);
    };
    await check();
    expect((await contact()).bentVertices).toBeGreaterThan(0);
    await info.attach('terrain-contact', { body: JSON.stringify({ location, tree: await contact() }), contentType: 'application/json' });
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('fallen-gameplay.png') });
    await saveGame(page);
    await reloadGame(page);
    await check();
    await workTree(page, location.id);
    await workTree(page, location.id);
    await check();
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('logs-gameplay.png') });
    await timberAction(page);
    await saveGame(page);
    const partial = await readSave(page);
    expect(partial.resources.wood).toBe(3);
    const away = legacyFixture(structuredClone(partial));
    away.player.x += 160;
    away.player.z += 160;
    await writeSave(page, away);
    await reloadGame(page);
    expect((await timberState(page)).trees.some(tree => tree.id === location.id)).toBe(false);
    await writeSave(page, partial);
    await reloadGame(page);
    await check();
    expect((await readSave(page)).treeHarvest).toEqual(partial.treeHarvest);
    expect((await readSave(page)).resources.wood).toBe(3);
  });
}
