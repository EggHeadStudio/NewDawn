import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { planetPositionToGeographic } from '../src/planet';
import type { SaveData } from '../src/save';

test.use({ hasTouch: true, isMobile: true });

type Bounds = { x: number; y: number; width: number; height: number };

function intersects(a: Bounds, b: Bounds) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function bounds(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no visible bounds`);
  return box;
}

async function swipeScroll(page: Page, selector: string) {
  const box = await bounds(page, selector);
  const session = await page.context().newCDPSession(page);
  const x = box.x + box.width * 0.65;
  const point = (y: number) => ({ id: 21, x, y, radiusX: 6, radiusY: 6, force: 1 });
  const from = box.y + box.height * 0.8;
  const to = Math.max(box.y + 15, from - 100);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(from)] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(from + (to - from) * step / 8)] });
    await page.waitForTimeout(20);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
  await page.waitForTimeout(100);
  return page.locator(selector).evaluate(element => element.scrollTop);
}

async function auditSurface(page: Page, selector: string, close: string | null) {
  const surface = page.locator(selector);
  await expect(surface).toBeVisible();
  const viewport = page.viewportSize()!;
  const box = await bounds(page, selector);
  expect(box.x, `${selector} left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${selector} top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${selector} right`).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height, `${selector} bottom`).toBeLessThanOrEqual(viewport.height);
  if (viewport.width > viewport.height) {
    expect(box.height, `${selector} landscape height`).toBeLessThanOrEqual(viewport.height * 0.6 + 1);
  }
  const hud: Array<{ name: string; box: Bounds }> = [];
  for (const control of ['#joystick', '#jumpButton', '#actionA', '#actionB', '#weaponButton']) {
    if (!await page.locator(control).isVisible()) continue;
    const controlBox = await bounds(page, control);
    expect(intersects(box, controlBox), `${selector} overlaps ${control}`).toBe(false);
    for (const previous of hud) {
      expect(intersects(previous.box, controlBox), `${previous.name} overlaps ${control}`).toBe(false);
    }
    hud.push({ name: control, box: controlBox });
  }
  const audit = await surface.evaluate(element => {
    const root = element as HTMLElement;
    const controls = [...root.querySelectorAll<HTMLElement>('button, input:not([type="hidden"]):not([type="file"]), select, summary')]
      .filter(control => {
        const style = getComputedStyle(control);
        return style.display !== 'none' && style.visibility !== 'hidden' && control.getClientRects().length > 0;
      })
      .map(control => ({
        name: control.id || control.getAttribute('aria-label') || control.textContent?.trim() || control.tagName,
        width: control.getBoundingClientRect().width, height: control.getBoundingClientRect().height,
        left: control.getBoundingClientRect().left, right: control.getBoundingClientRect().right,
      }));
    return { clientWidth: root.clientWidth, scrollWidth: root.scrollWidth,
      clientHeight: root.clientHeight, scrollHeight: root.scrollHeight, controls };
  });
  expect(audit.scrollWidth, `${selector} horizontal overflow`).toBeLessThanOrEqual(audit.clientWidth + 1);
  for (const control of audit.controls) {
    expect(control.width, `${selector} ${control.name} width`).toBeGreaterThanOrEqual(44);
    expect(control.height, `${selector} ${control.name} height`).toBeGreaterThanOrEqual(44);
    expect(control.left, `${selector} ${control.name} left`).toBeGreaterThanOrEqual(box.x - 1);
    expect(control.right, `${selector} ${control.name} right`).toBeLessThanOrEqual(box.x + box.width + 1);
  }
  if (close) {
    const closeBox = await bounds(page, close);
    expect(closeBox.x, `${selector} close left`).toBeGreaterThanOrEqual(box.x);
    expect(closeBox.x + closeBox.width, `${selector} close right`).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(closeBox.y, `${selector} close top`).toBeGreaterThanOrEqual(box.y);
    expect(closeBox.y + closeBox.height, `${selector} close bottom`).toBeLessThanOrEqual(box.y + box.height + 1);
  }
  if (audit.scrollHeight > audit.clientHeight + 1) {
    await surface.evaluate(element => { element.scrollTop = 0; });
    expect(await swipeScroll(page, selector), `${selector} scrolls with touch`).toBeGreaterThan(0);
    await surface.evaluate(element => { element.scrollTop = element.scrollHeight; });
    if (close) {
      const closeBox = await bounds(page, close);
      expect(closeBox.y, `${selector} close top after scrolling`).toBeGreaterThanOrEqual(box.y);
      expect(closeBox.y + closeBox.height, `${selector} close bottom after scrolling`).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  }
  if (close) await expect(page.locator(close)).toBeInViewport({ ratio: 1 });
}

async function readSave(page: Page): Promise<SaveData> {
  return page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
    const open = indexedDB.open('new-dawn', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => { db.close(); reject(get.error); };
      get.onsuccess = () => { db.close(); resolve(get.result); };
    };
  }));
}

async function writeSave(page: Page, save: SaveData) {
  expect(await page.evaluate(async data => {
    const { isSaveData } = await import('/NewDawn/src/save.ts');
    return isSaveData(data);
  }, save)).toBe(true);
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('new-dawn', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), save);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
]) {
  test(`touch panels remain accessible at ${viewport.width}x${viewport.height}`, { tag: ['@ui', '@smoke'] }, async ({ page }, testInfo) => {
    test.setTimeout(180000);
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const press = async (selector: string) => page.locator(selector).tap();
    const snap = async (name: string) => (captureScreenshots ? page.screenshot({ path: testInfo.outputPath(`${name}.png`) }) : undefined);
    const saveNow = async () => {
      await press('#pauseButton');
      await press('#saveGame');
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      return readSave(page);
    };

    await page.goto('./');
    await auditSurface(page, '.menu-card', null);
    await snap('main-menu');
    await press('#customizeCharacter');
    await auditSurface(page, '.character-card', '#finishCharacter');
    const options = page.locator('.character-options');
    if (await options.evaluate(element => element.scrollHeight > element.clientHeight + 1)) {
      await options.evaluate(element => { element.scrollTop = 0; });
      expect(await swipeScroll(page, '.character-options')).toBeGreaterThan(0);
    }
    await snap('character');
    await press('#finishCharacter');
    await press('#menuControls');
    await auditSurface(page, '.controls-guide-card', '#closeControls');
    await press('#closeControls');
    await press('#newGame');
    await page.locator('#updatePanel').evaluate(element => element.classList.remove('hidden'));
    await auditSurface(page, '#updatePanel', '#laterUpdate');
    await snap('update-dialog');
    await press('#laterUpdate');

    await press('#toolHubButton');
    await auditSurface(page, '#toolHub', '#closeToolHub');
    await press('#inventoryButton');
    await auditSurface(page, '#craftPanel', '#closeCraft');
    await press('#equipBackpack');
    await expect(page.locator('#equipBackpack')).toHaveAttribute('aria-pressed', 'false');
    await press('#equipBackpack');
    await expect(page.locator('#equipBackpack')).toHaveAttribute('aria-pressed', 'true');
    await snap('inventory');
    await press('#closeCraft');

    await press('[data-tool="build"]');
    await auditSurface(page, '#buildPanel', '#closeBuild');
    await press('[data-build-category="fences"]');
    await press('[data-build-category="fences/wood"]');
    await expect(page.locator('[data-building="woodFenceLow"]')).toBeVisible();
    await auditSurface(page, '#buildPanel', '#closeBuild');
    await snap('build');
    await press('[data-building="woodFenceLow"]');
    await auditSurface(page, '#placementToolbar', '#cancelBuild');
    expect(await page.evaluate(() =>
      document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id)).toBe('game');
    await press('#cancelBuild');

    await press('[data-tool="build"]');
    await press('[data-build-category="roads"]');
    await press('[data-build-road]');
    await auditSurface(page, '#roadToolbar', '#roadExit');
    await press('#roadExit');
    for (const tool of ['terrain', 'paint']) {
      await press('#toolHubButton');
      await press(`[data-hub="${tool}"]`);
      await auditSurface(page, `#${tool}Toolbar`, `#${tool}Exit`);
      await press(`#${tool}Exit`);
    }
    await press('#toolHubButton');
    await press('#toolHubRemove');
    await auditSurface(page, '#removeToolbar', '#removeExit');
    await press('#removeExit');

    await press('#minimap');
    await auditSurface(page, '#atlasPanel', '#closeAtlas');
    const atlasControls = page.locator('.atlas-controls');
    if (await atlasControls.evaluate(element => element.scrollHeight > element.clientHeight + 1)) {
      await atlasControls.evaluate(element => { element.scrollTop = 0; });
      expect(await swipeScroll(page, '.atlas-controls')).toBeGreaterThan(0);
    }
    await snap('atlas');
    await press('#closeAtlas');

    await press('#pauseButton');
    await auditSurface(page, '#pausePanel', '#closePause');
    await snap('settings');
    await press('#pauseControls');
    await auditSurface(page, '.controls-guide-card', '#closeControls');
    await press('#closeControls');
    await page.locator('#buttonSize').selectOption('large');
    await expect(page.locator('body')).toHaveClass(/large-controls/);
    await auditSurface(page, '#pausePanel', '#closePause');
    await press('#closePause');
    await press('#toolHubButton');
    await auditSurface(page, '#toolHub', '#closeToolHub');
    await press('#inventoryButton');
    await auditSurface(page, '#craftPanel', '#closeCraft');
    await press('#closeCraft');
    await press('#minimap');
    await auditSurface(page, '#atlasPanel', '#closeAtlas');
    await snap('atlas-large-controls');
    await press('#closeAtlas');

    const save = await saveNow();
    save.wildlife = [];
    save.npc = { x: save.player.x + 100, z: save.player.z };
    save.vehicle = { ...save.vehicle, x: save.player.x + 120, z: save.player.z };
    save.planetPositions!.npc = planetPositionToGeographic(save.npc.x, save.npc.z);
    save.planetPositions!.vehicle = planetPositionToGeographic(save.vehicle.x, save.vehicle.z);
    save.buildings = [];
    save.autonomousNpc = { ...save.autonomousNpc!, x: save.player.x + 1.5, z: save.player.z, order: 'stay' };
    save.secondSurvivor = { ...save.secondSurvivor!, x: save.player.x + 110, z: save.player.z, order: 'stay' };
    save.additionalWorkers = save.additionalWorkers!.map(worker => ({ ...worker, x: save.player.x + 115,
      z: save.player.z, order: 'stay' }));
    if (save.serviceStation) save.serviceStation = { ...save.serviceStation, x: 90, z: 90 };
    await writeSave(page, save);
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#actionB span')).toHaveText('Aino');
    await press('#actionB');
    await auditSurface(page, '#ainoPanel', '#closeAino');
    await snap('survivor');
    await press('#closeAino');

    const storageSave = await saveNow();
    storageSave.autonomousNpc = { ...storageSave.autonomousNpc!, x: save.player.x + 100, order: 'stay' };
    storageSave.buildings = [{ kind: 'storage', x: save.player.x + 2.5, z: save.player.z, y: save.player.y ?? 0, rotation: 0 }];
    await writeSave(page, storageSave);
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#actionB span')).toHaveText('Storage');
    await press('#actionB');
    await auditSurface(page, '#storagePanel', '#closeStorage');
    await snap('storage');
    await press('#closeStorage');

    const taruSave = await saveNow();
    taruSave.npc = { x: save.player.x + 1.5, z: save.player.z };
    taruSave.planetPositions!.npc = planetPositionToGeographic(taruSave.npc.x, taruSave.npc.z);
    taruSave.buildings = taruSave.buildings.map(building => ({ ...building, x: save.player.x + 130 }));
    await writeSave(page, taruSave);
    await page.reload();
    await press('#continueGame');
    await expect.poll(() => page.evaluate(() => {
      const state = (window as unknown as {
        __newDawnState(): { player: { x: number; z: number }; npcVisual: { x: number; z: number } };
      }).__newDawnState();
      return Math.hypot(state.npcVisual.x - state.player.x, state.npcVisual.z - state.player.z);
    })).toBeLessThan(3);
    await press('#actionB');
    await auditSurface(page, '#npcPanel', '#closeNpc');
    await snap('taru');
    await press('#closeNpc');

    const smelterSave = await saveNow();
    smelterSave.npc = { x: save.player.x + 100, z: save.player.z };
    smelterSave.planetPositions!.npc = planetPositionToGeographic(smelterSave.npc.x, smelterSave.npc.z);
    smelterSave.buildings = [{ kind: 'smelter', x: save.player.x + 2, z: save.player.z,
      y: save.player.y ?? 0, rotation: 0 }];
    await writeSave(page, smelterSave);
    await page.reload();
    await press('#continueGame');
    await press('#actionB');
    await auditSurface(page, '#smelterPanel', '#closeSmelter');
    await snap('smelter');
    await press('#closeSmelter');

    const stationSave = await saveNow();
    stationSave.buildings = [];
    if (!stationSave.serviceStation) throw new Error('Station fixture is missing');
    stationSave.serviceStation = { ...stationSave.serviceStation,
      x: save.player.x, z: save.player.z - 1.8, discovered: true };
    await writeSave(page, stationSave);
    await page.reload();
    await press('#continueGame');
    await expect(page.locator('#actionB span')).toHaveText('Service station');
    await press('#actionB');
    await auditSurface(page, '#stationPanel', '#closeStation');
    await snap('station');
    await press('#closeStation');
    expect(errors).toEqual([]);
  });
}
