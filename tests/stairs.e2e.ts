import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';
import { expect, test } from '@playwright/test';
import type { SaveData } from '../src/save';

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
test(`a survivor can open a hatch and use stairs between floors in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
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
      if (y < 1 || [-1, 0, 1].some(dx => [-2, 0, 2, 3].some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))
        || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
      site = { x, y, z };
    }
    if (!site) throw new Error('No safe stair site found');
    world.updateChunks(site.x, site.z, true);
    data.version = 11;
    delete data.planetPositions;
    delete data.autonomousNpc;
    data.player = { x: site.x, y: site.y + 0.18, z: site.z - 1.6 };
    data.npc = { x: site.x + 30, z: site.z + 30 };
    data.vehicle = { ...data.vehicle, x: site.x + 35, z: site.z + 35 };
    data.wildlife = [];
    data.buildings = [];
    data.calendar.minute = 720;
    data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
    data.structures = [
      { id: 'stairs', kind: 'stairs', x: site.x, z: site.z, y: site.y, level: 0, rotation: 0, open: false },
      { id: 'west-support', kind: 'wall', x: site.x - 1, z: site.z, y: site.y, level: 0, rotation: 1, open: false },
      { id: 'east-support', kind: 'wall', x: site.x + 1, z: site.z, y: site.y, level: 0, rotation: 1, open: false },
      { id: 'upper', kind: 'floor', x: site.x, z: site.z + 2, y: site.y + 2.4, level: 1, rotation: 0, open: false },
    ];
    data.resources.wood = 10;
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
  await page.reload();
  await page.locator('#continueGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#resumeGame').click();
  const savedHatch = () => page.evaluate(() => new Promise<SaveData['structures'][number] | undefined>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => { db.close(); reject(get.error); };
      get.onsuccess = () => { db.close(); resolve((get.result as SaveData).structures.find(piece => piece.kind === 'hatch')); };
    };
  }));
  await page.locator('[data-tool="build"]').click();
  await selectBuildItem(page, '[data-building="hatch"]');
  await page.locator('#floorUp').click();
  const target = await page.evaluate(({ x: targetX, z: targetZ, touch }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    const status = document.querySelector('#placementStatus')!;
    const coordinates = document.querySelector('#placementCoordinates')!;
    for (let y = 110; y < innerHeight - 80; y += 5) for (let x = 10; x < innerWidth - 10; x += 5) {
      if (document.elementFromPoint(x, y) !== canvas || (touch && document.elementFromPoint(x, y + 55) !== canvas)) continue;
      canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
      const match = /Grid (-?\d+), (-?\d+)/.exec(coordinates.textContent ?? '');
      if (match && Number(match[1]) === targetX && Number(match[2]) === targetZ && status.textContent === 'Ready to place') return { x, y };
    }
    return null;
  }, { ...site, touch: layout.touch });
  expect(target, 'Could not aim at the stair cell').not.toBeNull();
  if (layout.touch) await page.touchscreen.tap(target!.x, target!.y + 55);
  else await page.mouse.move(target!.x, target!.y);
  await expect(page.locator('#placementStatus')).toHaveText('Ready to place');
  if (layout.touch) await page.locator('#actionA').tap();
  else await page.locator('#confirmBuild').click();
  await expect.poll(savedHatch).toMatchObject({ kind: 'hatch', level: 1, open: false });
  if (layout.touch) await page.locator('#actionB').tap();
  else await page.locator('#cancelBuild').click();
  const state = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { x: number; y: number; z: number }; cameraAngle: number };
  }).__newDawnState());
  const walkTo = async (target: { x: number; z: number }, blocked = false) => {
    const touch = layout.touch ? await context.newCDPSession(page) : null;
    const rect = layout.touch ? await page.locator('#joystick').boundingBox() : null;
    for (let attempt = 0; attempt < (blocked ? 18 : 60); attempt++) {
      const current = await state();
      const dx = target.x - current.player.x, dz = target.z - current.player.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.2) {
        await touch?.detach();
        if (blocked) throw new Error('Closed hatch failed to block ascent');
        return;
      }
      const cameraX = dx * Math.cos(current.cameraAngle) - dz * Math.sin(current.cameraAngle);
      const cameraZ = dx * Math.sin(current.cameraAngle) + dz * Math.cos(current.cameraAngle);
      const largest = Math.max(Math.abs(cameraX), Math.abs(cameraZ));
      const keys = [
        ...(Math.abs(cameraX) > largest * 0.4 ? [cameraX > 0 ? 'd' : 'a'] : []),
        ...(Math.abs(cameraZ) > largest * 0.4 ? [cameraZ > 0 ? 's' : 'w'] : []),
      ];
      if (touch && rect) {
        const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        const magnitude = Math.hypot(cameraX, cameraZ);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
          x: center.x + 30 * cameraX / magnitude, y: center.y + 30 * cameraZ / magnitude,
        }] });
      } else for (const key of keys) await page.keyboard.down(key);
      await page.waitForTimeout(Math.min(200, Math.max(50, distance * 150)));
      if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else for (const key of keys) await page.keyboard.up(key);
    }
    await touch?.detach();
    if (blocked) return;
    throw new Error(`Could not walk to ${JSON.stringify(target)}; position ${JSON.stringify((await state()).player)}`);
  };
  const interact = async () => {
    if (layout.touch) await page.locator('#actionB').tap();
    else await page.keyboard.press('e');
  };
  await walkTo({ x: site.x, z: site.z + 2 }, true);
  expect((await state()).player.y).toBeLessThan(site.y + 2);
  await interact();
  await expect(page.locator('#toast')).toHaveText('Hatch opened');
  await walkTo({ x: site.x, z: site.z });
  await interact();
  await expect(page.locator('#toast')).toHaveText('Step clear of the hatch first');
  await expect.poll(savedHatch).toMatchObject({ open: true });
  await walkTo({ x: site.x, z: site.z + 2 });
  await expect.poll(async () => (await state()).player.y).toBeGreaterThan(site.y + 2.4);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('upper-floor.png') });
  await interact();
  await expect(page.locator('#toast')).toHaveText('Hatch closed');
  await walkTo({ x: site.x, z: site.z });
  await expect.poll(async () => (await state()).player.y).toBeGreaterThan(site.y + 2.4);
  await interact();
  await expect(page.locator('#toast')).toHaveText('Hatch opened');
  await expect.poll(savedHatch).toMatchObject({ open: true });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
  expect(await savedHatch()).toMatchObject({ open: true });
  await walkTo({ x: site.x, z: site.z - 1.6 });
  await expect.poll(async () => (await state()).player.y).toBeLessThan(site.y + 0.5);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('stairs-descended.png') });
  } finally { await context.close(); }
});
}
