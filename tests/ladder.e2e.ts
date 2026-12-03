import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';
import { expect, test } from '@playwright/test';
import type { SaveData } from '../src/save';

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) for (const kind of ['woodLadder', 'metalLadder'] as const) {
test(`${kind} paid hatch traversal and safe reload in ${layout.name}`, { tag: ['@construction', '@input'] }, async ({ browser }, testInfo) => {
  test.setTimeout(210000);
  const rotation = kind === 'woodLadder'
    ? ({ desktop: 0, portrait: 1, landscape: 2 } as const)[layout.name as 'desktop' | 'portrait' | 'landscape']
    : ({ desktop: 3, portrait: 2, landscape: 1 } as const)[layout.name as 'desktop' | 'portrait' | 'landscape'];
  const axes = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }][rotation];
  const offset = (site: { x: number; z: number }, along: number, across = 0) => ({
    x: site.x + axes.x * along + axes.z * across,
    z: site.z + axes.z * along - axes.x * across,
  });
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
    hasTouch: layout.touch, isMobile: layout.touch });
  const page = await context.newPage();
  page.on('pageerror', error => console.error('Game error:', error));
  try {
    await page.goto('./');
    if (layout.name === 'portrait' && kind === 'metalLadder') {
      await page.locator('#menu [data-language]').selectOption('fi');
      await page.locator('#menuControls').click();
      await expect(page.locator('#controlsGuide')).toContainText('Käännä tikapuut ja luukku');
      await page.locator('#closeControls').click();
      await page.locator('#menu [data-language]').selectOption('en');
      await page.locator('#menuControls').click();
      await expect(page.locator('#controlsGuide')).toContainText('Rotate the ladder and hatch');
      await page.locator('#closeControls').click();
    }
    await page.locator('#newGame').click();
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    const site = await page.evaluate(async axes => {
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
        if (y < 1 || [-1, 0, 1, 2, 3].some(dx => [-1, 0, 1, 2, 3].some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.25))
          || [-1, 1].some(side => Math.abs(world.heightAt(x + axes.z * 2 + (axes.x ? side : 0),
            z - axes.x * 2 + (axes.z ? side : 0)) - y) > 0.3)
          || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
        site = { x, y, z };
      }
      if (!site) throw new Error('No safe ladder site');
      world.updateChunks(site.x, site.z, true);
      data.version = 11;
      delete data.planetPositions;
      data.player = { x: site.x + 3, y: site.y, z: site.z + 0.25 };
      data.npc = { x: site.x + 30, z: site.z + 30 };
      data.vehicle = { ...data.vehicle, x: site.x + 35, z: site.z + 35 };
      if (!data.autonomousNpc || !data.secondSurvivor || data.pendingAdditionalWorkers?.length) {
        throw new Error('Ladder fixture requires the initial survivors to have safe saved positions');
      }
      for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
        worker.x = site.x + 100 + index * 3;
        worker.z = site.z + 100;
        worker.order = 'stay';
      }
      data.wildlife = [];
      data.buildings = [];
      data.calendar.minute = 720;
      data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
      data.structures = [
        { id: 'lower', kind: 'floor', x: site.x, z: site.z, y: site.y, level: 0, rotation: 0, open: false },
        ...[-2, 0, 2].flatMap(dx => [-2, 0, 2].filter(dz => dx !== 0 || dz !== 0).map(dz => ({
          id: `upper:${dx}:${dz}`, kind: 'floor' as const, x: site!.x + dx, z: site!.z + dz,
          y: site!.y + 2.4, level: 1, rotation: 0 as const, open: false,
        }))),
        ...[-1, 1].map(side => ({
          id: `support:${side}`, kind: 'wall' as const,
          x: site!.x + axes.z * 2 + (axes.x ? side : 0),
          z: site!.z - axes.x * 2 + (axes.z ? side : 0),
          y: site!.y, level: 0, rotation: (axes.x ? 1 : 0) as 0 | 1, open: false,
        })),
      ];
      data.resources.wood = 16;
      data.ingots = { iron: 10, copper: 0, glass: 0 };
      data.stones = 3;
      data.selectedWeapon = 'stones';
      world.dispose();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(data, 'primary');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return site;
    }, axes);
    await page.reload();
    await page.locator('#continueGame').click();
    await page.locator('#pauseButton').click();
    await page.locator('#cameraFollow').uncheck();
    if (!layout.touch) await page.locator('#legacyCamera').check();
    await page.locator('#resumeGame').click();
    const saved = () => page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('saves').objectStore('saves').get('primary');
        get.onerror = () => reject(get.error);
        get.onsuccess = () => { db.close(); resolve(get.result as SaveData); };
      };
    }));
    const aimSite = () => page.evaluate(({ x: targetX, z: targetZ, touch }) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
      for (let y = 110; y < innerHeight - 80; y += 5) for (let x = 10; x < innerWidth - 10; x += 5) {
        if (document.elementFromPoint(x, y) !== canvas || (touch && document.elementFromPoint(x, y + 55) !== canvas)) continue;
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        const match = /Grid (-?\d+), (-?\d+)/.exec(document.querySelector('#placementCoordinates')?.textContent ?? '');
        if (match && Number(match[1]) === targetX && Number(match[2]) === targetZ
          && document.querySelector('#placementStatus')?.textContent === 'Ready to place') return { x, y };
      }
      return null;
    }, { ...site, touch: layout.touch });
    await page.locator('[data-tool="build"]').click();
    await selectBuildItem(page, '[data-building="hatch"]');
    await page.locator('#floorUp').click();
    for (let i = 0; i < rotation; i++) {
      if (layout.touch) await page.locator('#rotateBuild').tap();
      else await page.locator('#rotateBuild').click();
    }
    let target = await aimSite();
    expect(target, 'Could not aim hatch cell').not.toBeNull();
    if (layout.touch) await page.touchscreen.tap(target!.x, target!.y + 55);
    else await page.mouse.move(target!.x, target!.y);
    await expect(page.locator('#placementStatus')).toHaveText('Ready to place');
    if (layout.touch) await page.locator('#actionA').tap();
    else await page.locator('#confirmBuild').click();
    await expect.poll(async () => (await saved()).structures?.find(piece => piece.kind === 'hatch'))
      .toMatchObject({ rotation, level: 1, open: false });
    expect((await saved()).resources.wood).toBe(13);
    await page.locator('#changeBuild').click();
    await selectBuildItem(page, `[data-building="${kind}"]`);
    await page.locator('#floorDown').click();
    target = await aimSite();
    expect(target, 'Could not aim at ladder cell').not.toBeNull();
    if (layout.touch) await page.touchscreen.tap(target!.x, target!.y + 55);
    else await page.mouse.move(target!.x, target!.y);
    await expect(page.locator('#placementStatus')).toHaveText('Ready to place');
    if (layout.touch) await page.locator('#actionA').tap();
    else await page.locator('#confirmBuild').click();
    await expect.poll(async () => (await saved()).structures?.find(piece => piece.kind === kind)).toMatchObject({ rotation });
    expect((await saved()).resources.wood).toBe(kind === 'woodLadder' ? 9 : 13);
    expect((await saved()).ingots?.iron).toBe(kind === 'metalLadder' ? 6 : 10);
    if (layout.touch) await page.locator('#actionB').tap();
    else await page.locator('#cancelBuild').click();
    const state = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { player: { x: number; y: number; z: number; yaw: number }; cameraAngle: number; climbing: unknown;
        lastStoneImpact: { kind: string; x: number; z: number } | null };
    }).__newDawnState());
    const cdp = layout.touch ? await context.newCDPSession(page) : null;
    const rect = layout.touch ? await page.locator('#joystick').boundingBox() : null;
    const walkTo = async (target: { x: number; z: number }, tolerance = 0.3) => {
      for (let attempt = 0; attempt < 60; attempt++) {
        const current = await state();
        const dx = target.x - current.player.x, dz = target.z - current.player.z;
        const distance = Math.hypot(dx, dz);
        if (distance < tolerance) return;
        const cameraX = dx * Math.cos(current.cameraAngle) - dz * Math.sin(current.cameraAngle);
        const cameraZ = dx * Math.sin(current.cameraAngle) + dz * Math.cos(current.cameraAngle);
        const largest = Math.max(Math.abs(cameraX), Math.abs(cameraZ));
        const keys = [
          ...(Math.abs(cameraX) > largest * 0.4 ? [cameraX > 0 ? 'd' : 'a'] : []),
          ...(Math.abs(cameraZ) > largest * 0.4 ? [cameraZ > 0 ? 's' : 'w'] : []),
        ];
        if (cdp && rect) {
          const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
          const magnitude = Math.hypot(cameraX, cameraZ);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
            x: center.x + 30 * cameraX / magnitude, y: center.y + 30 * cameraZ / magnitude,
          }] });
        } else for (const key of keys) await page.keyboard.down(key);
        await page.waitForTimeout(Math.min(160, Math.max(15, distance * 100)));
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else for (const key of keys) await page.keyboard.up(key);
      }
      const current = await state();
      const save = await saved();
      const collision = await page.evaluate(async ({ current, target, save }) => {
        const { floorSurface, floorBlocksMove, hatchBlocksBody, pieceBlocks } = await import('/NewDawn/src/construction.ts');
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(save.seed);
        const dx = target.x - current.x, dz = target.z - current.z;
        const length = Math.hypot(dx, dz);
        const x = current.x + dx / length * 0.02, z = current.z + dz / length * 0.02;
        const pieces = save.structures ?? [];
        const y = floorSurface(pieces, x, z, current.y, world.heightAt(x, z));
        const result = {
          next: { x, y, z },
          blockedPieces: pieces.filter(piece => pieceBlocks(piece, x, current.y, z) || hatchBlocksBody(piece, x, y, z)),
          floorBlocked: floorBlocksMove(pieces, current, { x, y, z }, true),
        };
        world.dispose();
        return result;
      }, { current: current.player, target, save });
      throw new Error(`Could not walk to ladder: ${JSON.stringify({ site, target, tolerance, player: current.player, collision })}`);
    };
    const jump = async () => layout.touch ? page.locator('#jumpButton').tap() : page.keyboard.press('v');
    const direction = async (up: boolean, ms: number, untilExit = false) => {
      const wait = async () => {
        if (!untilExit) { await page.waitForTimeout(ms); return; }
        const deadline = Date.now() + ms;
        while (Date.now() < deadline && (await state()).climbing) await page.waitForTimeout(50);
        // Continued climb input must not turn into a camera-relative step off the landing.
        await page.waitForTimeout(350);
      };
      if (cdp && rect) {
        const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x, y: center.y + (up ? -35 : 35) }] });
        await wait();
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.keyboard.down(up ? 'w' : 's');
        await wait();
        await page.keyboard.up(up ? 'w' : 's');
      }
    };
    if (rotation === 1) {
      await walkTo(offset(site, 1.6, -1.5));
      await walkTo(offset(site, 0.2, -1.5), 0.1);
      await walkTo(offset(site, 0.2, 1.5), 0.1);
    }
    await walkTo(offset(site, 0.35), 0.15);
    if (layout.touch) for (const selector of ['#jumpButton', '#actionA', '#actionB', '#weaponButton']) {
      await expect(page.locator(selector)).toBeVisible();
    }
    await expect(page.locator('#jumpButton')).toHaveAttribute('aria-label', 'Grab ladder');
    await jump();
    await expect(page.locator('#toast')).toHaveText('Open the hatch first');
    expect((await state()).climbing).toBeNull();
    if (layout.touch) await page.locator('#actionB').tap();
    else await page.keyboard.press('e');
    await expect(page.locator('#toast')).toHaveText('Hatch opened');
    await jump();
    await expect.poll(async () => Boolean((await state()).climbing)).toBe(true);
    await jump(); // A second jump releases safely at the bottom, without teleporting.
    expect((await state()).climbing).toBeNull();
    await jump();
    await expect.poll(async () => Boolean((await state()).climbing)).toBe(true);
    const anchor = (await state()).player;
    await direction(true, 1000);
    expect((await state()).player.y).toBeGreaterThan(anchor.y + 0.6);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('climbing.png') });
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved · reload returns to the ladder landing');
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#menu')).toBeHidden();
    expect((await state()).player.y).toBeCloseTo(anchor.y, 1);
    await jump();
    await expect.poll(async () => Boolean((await state()).climbing)).toBe(true);
    await direction(true, 5000, true);
    expect((await state()).climbing).toBeNull();
    expect((await state()).player.y).toBeGreaterThan(site.y + 2.5);
    // Close from the landing, then stand where the rotated lid would swing.
    const interact = async () => layout.touch ? page.locator('#actionB').tap() : page.keyboard.press('e');
    await interact();
    await expect(page.locator('#toast')).toHaveText('Hatch closed');
    await walkTo(offset(site, -0.65), 0.06);
    await interact();
    await expect(page.locator('#toast')).toHaveText('Step clear of the hatch first');
    expect((await saved()).structures!.find(piece => piece.kind === 'hatch')?.open).toBe(false);
    await walkTo(offset(site, 1.5));
    await interact();
    await expect(page.locator('#toast')).toHaveText('Hatch opened');
    // Walk around the hole to its hinge side and throw a real stone into the raised lid.
    await walkTo(offset(site, 2, 2));
    await walkTo(offset(site, 0, 2));
    await walkTo(offset(site, -2, 2));
    if (!layout.touch) {
      await page.locator('#pauseButton').click();
      await page.locator('#legacyCamera').check();
      await page.locator('#resumeGame').click();
      const desiredCamera = Math.atan2(-axes.x, -axes.z);
      for (let attempt = 0; attempt < 5; attempt++) {
        const angle = (await state()).cameraAngle;
        const difference = Math.atan2(Math.sin(angle - desiredCamera), Math.cos(angle - desiredCamera));
        if (Math.abs(difference) < 0.02) break;
        const dx = Math.max(-300, Math.min(300, difference / 0.006));
        await page.mouse.move(layout.width / 2, layout.height / 2);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(layout.width / 2 + dx, layout.height / 2, { steps: 5 });
        await page.mouse.up({ button: 'right' });
      }
    }
    let facing: number;
    if (!layout.touch) {
      await walkTo(offset(site, -2.45), 0.08);
      await page.keyboard.down('w');
      await page.waitForTimeout(220);
      await page.keyboard.up('w');
      facing = (await state()).player.yaw;
    } else {
      facing = (await state()).player.yaw;
      for (let attempt = 0; attempt < 3; attempt++) {
        await walkTo(offset(site, -2.45), 0.15);
        await walkTo(offset(site, -1.8), 0.22);
        facing = (await state()).player.yaw;
        if (Math.sin(facing) * axes.x + Math.cos(facing) * axes.z > 0.9) break;
      }
    }
    const facingState = await state();
    expect(Math.sin(facing) * axes.x + Math.cos(facing) * axes.z,
      JSON.stringify({ site, axes, player: facingState.player, cameraAngle: facingState.cameraAngle })).toBeGreaterThan(0.9);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('rotated-lid.png') });
    if (layout.touch) await page.locator('#weaponButton').tap();
    else await page.keyboard.press('c');
    await expect.poll(async () => (await state()).lastStoneImpact?.kind).toBe('structure');
    const impact = (await state()).lastStoneImpact!;
    const along = (impact.x - site.x) * axes.x + (impact.z - site.z) * axes.z;
    const across = (impact.x - site.x) * axes.z - (impact.z - site.z) * axes.x;
    expect(Math.abs(along + 0.98)).toBeLessThan(0.35);
    expect(Math.abs(across)).toBeLessThan(1.15);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('rotated-lid-impact.png') });
    await walkTo(offset(site, -2, 2));
    await walkTo(offset(site, 0, 2));
    await walkTo(offset(site, 2, 2));
    await walkTo(offset(site, 1.15), 0.15);
    await jump();
    await expect.poll(async () => Boolean((await state()).climbing)).toBe(true);
    await direction(false, 1000);
    expect((await state()).player.y).toBeLessThan(site.y + 2.4);
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved · reload returns to the ladder landing');
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#menu')).toBeHidden();
    expect((await state()).climbing).toBeNull();
    await expect.poll(async () => (await state()).player.y).toBeGreaterThan(site.y + 2.5);
    await jump();
    await expect.poll(async () => Boolean((await state()).climbing)).toBe(true);
    await direction(false, 5000, true);
    expect((await state()).climbing).toBeNull();
    expect((await state()).player.y).toBeLessThan(site.y + 0.4);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('descended.png') });
    await page.locator('#toolHubButton').click();
    await page.locator('#toolHubRemove').click();
    await page.waitForTimeout(1200); // Let the follow camera settle after the descent.
    const ladderId = (await saved()).structures!.find(piece => piece.kind === kind)!.id;
    const removal = await page.evaluate(({ x, z, y, ladderId }) => {
      const debug = window as unknown as { __newDawnState(): { removal: { target: string | null } };
        __newDawnProject(p: { x: number; y: number; z: number }): { x: number; y: number } };
      const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
      const center = debug.__newDawnProject({ x, z, y: y + 1.4 });
      for (let radius = 0; radius <= 168; radius += 8) {
        for (let dy = -radius; dy <= radius; dy += 8) for (let dx = -radius; dx <= radius; dx += 8) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const px = center.x + dx, py = center.y + dy;
          if (px < 2 || px >= innerWidth - 2 || py < 2 || py >= innerHeight - 2
            || document.elementFromPoint(px, py) !== canvas) continue;
          canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: px, clientY: py }));
          if (debug.__newDawnState().removal.target === 'piece:' + ladderId) return { x: px, y: py };
        }
      }
      return null;
    }, { ...offset(site, 0.78), y: site.y, ladderId });
    expect(removal, 'ladder should be targetable for removal').not.toBeNull();
    if (layout.touch) await page.touchscreen.tap(removal!.x, removal!.y);
    else {
      await page.mouse.move(removal!.x, removal!.y);
      await expect.poll(async () => page.evaluate(() => (window as any).__newDawnState().removal.target))
        .toBe('piece:' + ladderId);
      await page.mouse.click(removal!.x, removal!.y);
    }
    await expect.poll(async () => (await saved()).structures?.some(piece => piece.kind === kind)).toBe(false);
    expect((await saved()).resources.wood).toBe(kind === 'woodLadder' ? 11 : 13);
    expect((await saved()).ingots?.iron).toBe(kind === 'metalLadder' ? 8 : 10);
    await page.locator('#removeExit').click();
    await page.reload();
    await page.locator('#continueGame').click();
    expect((await saved()).structures?.some(piece => piece.kind === kind)).toBe(false);
    expect((await saved()).resources.wood).toBe(kind === 'woodLadder' ? 11 : 13);
    expect((await saved()).ingots?.iron).toBe(kind === 'metalLadder' ? 8 : 10);
    if (kind === 'woodLadder' && rotation === 0) {
      for (const scenario of ['shortage', 'floor', 'roof'] as const) {
        await page.evaluate(async ({ site, scenario }) => {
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
          delete data.autonomousNpc;
          data.player = { x: site.x + 3, y: site.y, z: site.z + 0.25 };
          data.resources.wood = scenario === 'shortage' ? 3 : 10;
          data.structures = data.structures!.filter(piece => !piece.id.startsWith('obstructing-'));
          if (scenario === 'floor') data.structures.push({
            id: 'obstructing-floor', kind: 'stoneFloor', x: site.x, z: site.z, y: site.y + 1.2,
            level: 1, rotation: 0, open: false,
          });
          if (scenario === 'roof') data.structures!.push({
            id: 'obstructing-roof', kind: 'roof', x: site.x, z: site.z, y: site.y - 1,
            level: 0, rotation: 0, open: false,
          });
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('saves', 'readwrite');
            tx.objectStore('saves').put(data, 'primary');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          db.close();
        }, { site, scenario });
        await page.reload();
        await page.locator('#continueGame').click();
        await page.locator('[data-tool="build"]').click();
        await selectBuildItem(page, '[data-building="woodLadder"]');
        const point = await page.evaluate(({ x: targetX, z: targetZ, touch }) => {
          const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
          for (let y = 110; y < innerHeight - 80; y += 5) for (let x = 10; x < innerWidth - 10; x += 5) {
            if (document.elementFromPoint(x, y) !== canvas || (touch && document.elementFromPoint(x, y + 55) !== canvas)) continue;
            canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
            const match = /Grid (-?\d+), (-?\d+)/.exec(document.querySelector('#placementCoordinates')?.textContent ?? '');
            if (match && Number(match[1]) === targetX && Number(match[2]) === targetZ) return { x, y };
          }
          return null;
        }, { ...site, touch: layout.touch });
        expect(point).not.toBeNull();
        if (layout.touch) await page.touchscreen.tap(point!.x, point!.y + 55);
        else await page.mouse.move(point!.x, point!.y);
        const problem = scenario === 'shortage' ? 'Not enough resources' : 'Ladder passage is blocked';
        await expect(page.locator('#placementStatus')).toHaveText(problem);
        if (layout.touch) await page.locator('#actionA').tap();
        else await page.locator('#confirmBuild').click();
        await expect(page.locator('#toast')).toHaveText(problem);
        expect((await saved()).structures?.some(piece => piece.kind === kind)).toBe(false);
        expect((await saved()).resources.wood).toBe(scenario === 'shortage' ? 3 : 10);
      }
    }
    await cdp?.detach();
  } finally { await context.close(); }
});
}
