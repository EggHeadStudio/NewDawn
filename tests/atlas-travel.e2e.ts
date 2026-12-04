import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { geographicDistanceMeters } from '../src/geography';
import type { SaveData } from '../src/save';
import { nearbyLifeRegions } from '../src/systems/settlements/world-sites';

type Point = { latitude: number; longitude: number };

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
    const { isSaveData } = await import('/NewDawn/src/save.ts');
    return isSaveData(data);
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

async function chooseWorldPoint(page: Page, point: Point, touch: boolean): Promise<Point> {
  const box = (await page.locator('#atlasCanvas').boundingBox())!;
  const x = Math.round(box.x + (point.longitude + 180) / 360 * box.width);
  const y = Math.round(box.y + (90 - point.latitude) / 180 * box.height);
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  const destination = page.locator('#atlasDestination');
  const latitude = await destination.getAttribute('data-latitude');
  const longitude = await destination.getAttribute('data-longitude');
  expect(latitude).not.toBeNull();
  expect(longitude).not.toBeNull();
  const selected = { latitude: Number(latitude), longitude: Number(longitude) };
  expect(selected.latitude).toBeCloseTo(90 - (y - box.y) / box.height * 180, 5);
  expect(selected.longitude).toBeCloseTo((x - box.x) / box.width * 360 - 180, 5);
  return selected;
}

async function confirmTeleport(page: Page, button: string, touch: boolean) {
  const press = async (selector: string) => touch ? page.locator(selector).tap() : page.locator(selector).click();
  await press(button);
  await expect(page.locator('#atlasTeleportConfirm')).toBeVisible();
  await press('#confirmTeleport');
}

async function prepareOccupiedDestination(page: Page) {
  const save = await readSave(page);
  const fixture = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const world = new World(data.seed);
    let site: { x: number; y: number; z: number } | undefined;
    for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
      const y = world.heightAt(x, z);
      if (y < 1 || Math.hypot(x - data.player.x, z - data.player.z) < 16
        || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)
        || [-1, 0, 1].some(dx => [-1, 0, 1].some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))) continue;
      site = { x, y, z };
    }
    if (!site) throw new Error('No dry occupied-destination site');
    world.updateChunks(site.x, site.z, true);
    data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
      .filter(object => object.userData.resourceId).map(object => String(object.userData.resourceId))])];
    data.buildings = [{ kind: 'shelter', ...site, rotation: 0 }];
    data.structures = [];
    data.wildlife = [];
    data.npc = { x: data.player.x + 100, z: data.player.z + 100 };
    data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
    data.vehicle = { ...data.vehicle, x: data.player.x + 110, z: data.player.z + 110 };
    data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
    if (data.autonomousNpc) Object.assign(data.autonomousNpc, { x: data.player.x + 120, z: data.player.z + 120, order: 'stay' });
    if (data.secondSurvivor) Object.assign(data.secondSurvivor, { x: data.player.x + 125, z: data.player.z + 125, order: 'stay' });
    for (const worker of data.additionalWorkers ?? []) Object.assign(worker, {
      x: data.player.x + 130, z: data.player.z + 130, order: 'stay',
    });
    const geographic = planetPositionToGeographic(site.x, site.z);
    Object.assign(data.atlas!, { centerLatitude: geographic.latitude, centerLongitude: geographic.longitude,
      zoom: 12, detailZoom: 262144, level: 'local' });
    world.dispose();
    return { data, site, geographic };
  }, save);
  await writeSave(page, fixture.data);
  return fixture;
}

async function selectAtlasCenter(page: Page, touch: boolean): Promise<Point> {
  const box = (await page.locator('#atlasCanvas').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  const destination = page.locator('#atlasDestination');
  await expect(destination).toHaveAttribute('data-latitude');
  await expect(destination).toHaveAttribute('data-longitude');
  return { latitude: Number(await destination.getAttribute('data-latitude')),
    longitude: Number(await destination.getAttribute('data-longitude')) };
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  if (layout.name !== 'landscape') test(`far-island forward movement stays screen-aligned after Atlas travel and Continue: ${layout.name}`,
    { tag: ['@atlas', '@save'] }, async ({ browser }, info) => {
      test.setTimeout(120000);
      const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
        hasTouch: layout.touch, isMobile: layout.touch });
      const page = await context.newPage();
      const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
      try {
        await page.goto('./');
        await page.locator('#introductionChoice').selectOption('free');
        await press('#newGame');
        await press('#pauseButton');
        await press('#saveGame');
        await expect(page.locator('#panelNotification')).toHaveText('World saved');
        const fixture = await page.evaluate(async data => {
          const { World } = await import('/NewDawn/src/world.ts');
          const { geographicToPlanetPosition } = await import('/NewDawn/src/planet.ts');
          const point = geographicToPlanetPosition(-44.67192, -167.02780);
          for (const seed of [data.seed, ...Array.from({ length: 64 }, (_, i) => i + 1)]) {
            const world = new World(seed, 1, false, data.highlandTerrain);
            try {
              const height = world.heightAt(point.x, point.z);
              if (height < 1 || [-12, 0, 12].some(dx => [-12, 0, 12].some(dz =>
                Math.abs(world.heightAt(point.x + dx, point.z + dz) - height) > 0.4))) continue;
              data.seed = seed;
              data.calendar = { day: 15, minute: 720, speed: 0.5 };
              data.buildings = []; data.structures = []; data.wildlife = [];
              world.updateChunks(point.x, point.z, true);
              data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
                .map(object => object.userData.resourceId).filter((id): id is string => typeof id === 'string')])];
              Object.assign(data.atlas!, { centerLatitude: -44.67192, centerLongitude: -167.02780,
                zoom: 12, detailZoom: 262144, level: 'local' });
              return { save: data, point };
            } finally { world.dispose(); }
          }
          throw new Error('No dry controlled seed at the reported island coordinate');
        }, await readSave(page));
        fixture.save.worldLife = { encounters: nearbyLifeRegions(fixture.point, 192).map(region =>
          ({ id: `wildlife:${region.key}`, animals: [] })), settlements: [] };
        await writeSave(page, fixture.save);
        await page.reload();
        await press('#continueGame');
        await press('#pauseButton');
        await page.locator('#legacyCamera').check();
        await page.locator('#cameraFollow').uncheck();
        await press('#resumeGame');
        await press('#minimap');
        const selected = await selectAtlasCenter(page, layout.touch);
        expect(geographicDistanceMeters(selected, { latitude: -44.67192, longitude: -167.02780 })).toBeLessThan(0.1);
        await confirmTeleport(page, '#atlasTeleport', layout.touch);
        await expect(page.locator('#atlasPanel')).toBeHidden();
        type State = { player: { x: number; y: number; z: number; yaw: number }; cameraAngle: number;
          characterVisual: { authored: boolean } };
        const state = () => page.evaluate(() => (window as typeof window & { __newDawnState(): State }).__newDawnState());
        for (let reload = 0; reload < 2; reload++) {
          await expect.poll(async () => (await state()).characterVisual.authored).toBe(true);
          const before = await state();
          if (layout.touch) {
            const stick = (await page.locator('#joystick').boundingBox())!;
            const touch = await context.newCDPSession(page);
            const point = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 2,
              radiusX: 6, radiusY: 6, force: 1 };
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y - 28 }] });
            await page.waitForTimeout(1400);
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await touch.detach();
          } else {
            await page.keyboard.down('KeyW');
            await page.waitForTimeout(1100);
            await page.keyboard.up('KeyW');
          }
          const after = await state();
          const dx = after.player.x - before.player.x, dz = after.player.z - before.player.z;
          const distance = Math.hypot(dx, dz);
          expect(distance).toBeGreaterThan(1.5);
          const direction = { x: -Math.sin(before.cameraAngle), z: -Math.cos(before.cameraAngle) };
          expect(Math.abs(dx * direction.z - dz * direction.x) / distance).toBeLessThan(0.015);
          const onScreen = await page.evaluate(({ before, after }) => {
            const project = (window as typeof window & {
              __newDawnProject(point: { x: number; y: number; z: number }): { x: number; y: number };
            }).__newDawnProject;
            return { before: project({ ...before, y: after.y + 0.8 }), after: project({ ...after, y: after.y + 0.8 }) };
          }, { before: before.player, after: after.player });
          expect(Math.abs(onScreen.after.x - onScreen.before.x)
            / Math.hypot(onScreen.after.x - onScreen.before.x, onScreen.after.y - onScreen.before.y)).toBeLessThan(0.02);
          if (captureScreenshots) await page.screenshot({ path: info.outputPath(`far-island-forward-${reload}.png`) });
          await press('#pauseButton');
          await press('#saveGame');
          await expect(page.locator('#panelNotification')).toHaveText('World saved');
          const saved = await readSave(page);
          expect(geographicDistanceMeters(saved.planetPositions!.player, { latitude: -44.67192, longitude: -167.02780 }))
            .toBeLessThan(30);
          await page.reload();
          await press('#continueGame');
        }
      } finally { await context.close(); }
    });

  test(`Atlas avoids an occupied destination: ${layout.name}`, { tag: ['@atlas'] }, async ({ browser }) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
    try {
      await page.goto('./');
      await press('#newGame');
      await press('#pauseButton');
      await press('#saveGame');
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const fixture = await prepareOccupiedDestination(page);
      await page.reload();
      await press('#continueGame');
      await press('#pauseButton');
      await press('#saveGame');
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const loaded = await readSave(page);
      await press('#resumeGame');
      await press('#minimap');
      const target = await selectAtlasCenter(page, layout.touch);
      expect(geographicDistanceMeters(target, fixture.geographic)).toBeLessThan(0.1);
      await confirmTeleport(page, '#atlasTeleport', layout.touch);
      await expect(page.locator('#atlasPanel')).toBeHidden();
      const landed = (await readSave(page)).planetPositions!.player;
      expect(geographicDistanceMeters(landed, fixture.geographic)).toBeGreaterThan(2);
      expect(geographicDistanceMeters(landed, target)).toBeLessThan(9);
      expect((await readSave(page)).buildings).toEqual(loaded.buildings);
      await page.reload();
      await press('#continueGame');
      expect(geographicDistanceMeters((await readSave(page)).planetPositions!.player, landed)).toBeLessThan(0.1);
    } finally { await context.close(); }
  });

  test(`Atlas travel preserves the world and returns after reload: ${layout.name}`, { tag: ['@atlas', '@smoke'] }, async ({ browser }, testInfo) => {
    test.setTimeout(150000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
    try {
      await page.goto('./');
      await press('#newGame');
      await press('#pauseButton');
      await press('#saveGame');
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await press('#resumeGame');
      await press('#minimap');
      const before = await readSave(page);

      const targets = await page.evaluate(async seed => {
        const { geographicToPlanetPosition } = await import('/NewDawn/src/planet.ts');
        const { terrainHeight } = await import('/NewDawn/src/world.ts');
        const rect = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!.getBoundingClientRect();
        const points: Array<Point & { height: number }> = [];
        for (const latitude of [-50, -30, -10, 10, 30, 50]) {
          for (const longitude of [-150, -90, -45, 45, 90, 150]) {
            const x = Math.round(rect.left + (longitude + 180) / 360 * rect.width);
            const y = Math.round(rect.top + (90 - latitude) / 180 * rect.height);
            const actual = { latitude: 90 - (y - rect.top) / rect.height * 180,
              longitude: (x - rect.left) / rect.width * 360 - 180 };
            const position = geographicToPlanetPosition(actual.latitude, actual.longitude);
            points.push({ latitude, longitude, height: terrainHeight(position.x, position.z, seed) });
          }
        }
        return { land: points.find(point => point.height > 0.6),
          ocean: points.find(point => point.height < -1.5) };
      }, before.seed);
      expect(targets.land).toBeTruthy();
      expect(targets.ocean).toBeTruthy();
      const land = await chooseWorldPoint(page, targets.land!, layout.touch);
      await press('#atlasTeleport');
      await expect(page.locator('#atlasTeleportConfirm')).toBeVisible();
      await press('#cancelTeleport');
      expect((await readSave(page)).planetPositions!.player).toEqual(before.planetPositions!.player);
      await confirmTeleport(page, '#atlasTeleport', layout.touch);
      await expect(page.locator('#atlasPanel')).toBeHidden();
      await expect.poll(async () => geographicDistanceMeters((await readSave(page)).planetPositions!.player, land),
        { timeout: 30000 }).toBeLessThan(9);
      const afterLand = await readSave(page);
      expect(geographicDistanceMeters(afterLand.planetPositions!.vehicle, afterLand.planetPositions!.player)).toBeLessThan(14);
      expect(afterLand.resources).toEqual(before.resources);
      expect(afterLand.seed).toBe(before.seed);
      expect(afterLand.buildings).toEqual(before.buildings);
      const landFrame = await page.evaluate(() => (window as unknown as {
        __newDawnState(): { runtimeFrame: Point };
      }).__newDawnState().runtimeFrame);
      expect(geographicDistanceMeters(landFrame, land)).toBeLessThan(9);
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { cameraView: { distanceToPlayer: number } };
      }).__newDawnState().cameraView.distanceToPlayer)).toBeLessThan(30);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('teleport-land.png') });

      await page.reload();
      await press('#continueGame');
      await press('#minimap');
      await expect(page.locator('#atlasReturn')).toBeEnabled();
      await confirmTeleport(page, '#atlasReturn', layout.touch);
      await expect(page.locator('#atlasPanel')).toBeHidden();
      await expect.poll(async () => geographicDistanceMeters((await readSave(page)).planetPositions!.player,
        before.planetPositions!.player), { timeout: 30000 }).toBeLessThan(9);

      await press('#minimap');
      await page.locator('#atlasLevel').selectOption('world');
      const ocean = await chooseWorldPoint(page, targets.ocean!, layout.touch);
      const roverBeforeOcean = (await readSave(page)).planetPositions!.vehicle;
      await confirmTeleport(page, '#atlasTeleport', layout.touch);
      await expect(page.locator('#atlasPanel')).toBeHidden();
      await expect.poll(async () => geographicDistanceMeters((await readSave(page)).planetPositions!.player, ocean),
        { timeout: 30000 }).toBeLessThan(9);
      expect((await readSave(page)).planetPositions!.vehicle).toEqual(roverBeforeOcean);
      await expect(page.locator('#toast')).toContainText('rover remains');
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { swimming: boolean };
      }).__newDawnState().swimming)).toBe(true);
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { cameraView: { distanceToPlayer: number } };
      }).__newDawnState().cameraView.distanceToPlayer)).toBeLessThan(30);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('teleport-ocean.png') });
      await page.reload();
      await press('#continueGame');
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { swimming: boolean };
      }).__newDawnState().swimming)).toBe(true);
      const state = await page.evaluate(() => (window as unknown as {
        __newDawnState(): { swimming: boolean; player: { y: number } };
      }).__newDawnState());
      expect(state.player.y).toBeGreaterThan(-0.5);
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

test('a completely blocked landing leaves the player and saved return unchanged', { tag: ['@atlas', '@smoke'] }, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const fixture = await prepareOccupiedDestination(page);
  await page.reload();
  await page.locator('#continueGame').click();
  await page.locator('#minimap').click();
  const before = await readSave(page);
  await selectAtlasCenter(page, false);
  await page.evaluate(async site => {
    const { World } = await import('/NewDawn/src/world.ts');
    const original = World.prototype.collisionObstacles;
    (window as unknown as { restoreAtlasCollision(): void }).restoreAtlasCollision = () => {
      World.prototype.collisionObstacles = original;
    };
    World.prototype.collisionObstacles = () => ({ complete: true, obstacles: [{
      type: 'circle', id: 'blocked-landing', position: { x: site.x, z: site.z },
      radius: 20, bottomY: -100, topY: 100,
    }] });
  }, fixture.site);
  try {
    await confirmTeleport(page, '#atlasTeleport', false);
    await expect(page.locator('#atlasPanel')).toBeVisible();
    await expect(page.locator('#panelNotification')).toContainText('No safe landing');
    expect((await readSave(page)).planetPositions!.player).toEqual(before.planetPositions!.player);
    expect((await readSave(page)).atlas?.returnPosition).toEqual(before.atlas?.returnPosition);
  } finally {
    await page.evaluate(() => (window as unknown as { restoreAtlasCollision(): void }).restoreAtlasCollision());
  }
});

test('touch pinch changes Atlas scale without selecting a destination', { tag: ['@atlas', '@smoke'] }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto('./');
    await page.locator('#newGame').tap();
    await page.locator('#minimap').tap();
    const box = (await page.locator('#atlasCanvas').boundingBox())!;
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const session = await context.newCDPSession(page);
    const point = (id: number, x: number) => ({ id, x, y: cy, radiusX: 6, radiusY: 6, force: 1 });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(1, cx - 30), point(2, cx + 30)] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(1, cx - 70), point(2, cx + 70)] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#atlasZoom')).not.toHaveText('1×');
    await expect(page.locator('#atlasTeleport')).toBeDisabled();
    await session.detach();
  } finally { await context.close(); }
});

test('Atlas switches languages without translating saved marker names', { tag: ['@atlas'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#minimap').click();
  await page.locator('#atlasMarkerName').fill('Water');
  await page.locator('#atlasAddMarker').click();
  await page.locator('#closeAtlas').click();
  await page.locator('#pauseButton').click();
  await page.locator('#pausePanel [data-language]').selectOption('fi');
  await page.locator('#resumeGame').click();
  await page.locator('#minimap').click();
  await expect(page.locator('#atlasTeleport')).toContainText('SIIRRY');
  await expect(page.locator('#atlasMarkerList')).toContainText('Water');
  await chooseWorldPoint(page, { latitude: 20, longitude: 70 }, false);
  await page.locator('#atlasTeleport').click();
  await expect(page.locator('#confirmTeleport')).toContainText('VAHVISTA');
  await page.locator('#cancelTeleport').click();
  await page.locator('#closeAtlas').click();
  await page.locator('#pauseButton').click();
  await page.locator('#pausePanel [data-language]').selectOption('en');
  await page.locator('#resumeGame').click();
  await page.locator('#minimap').click();
  await expect(page.locator('#atlasTeleport')).toContainText('TRAVEL');
  await expect(page.locator('#atlasMarkerList')).toContainText('Water');
});

test('a failed travel save preserves the previous position and return point', { tag: ['@atlas'] }, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  await page.locator('#resumeGame').click();
  await page.locator('#minimap').click();
  const before = await readSave(page);
  const positionBefore = await page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { x: number; y: number; z: number } };
  }).__newDawnState().player);
  await chooseWorldPoint(page, { latitude: 20, longitude: 70 }, false);
  await page.evaluate(() => {
    const original = indexedDB.open.bind(indexedDB);
    const testWindow = window as Window & { restoreAtlasDatabase?: () => void };
    testWindow.restoreAtlasDatabase = () => { indexedDB.open = original; };
    indexedDB.open = () => { throw new DOMException('Storage blocked for test', 'SecurityError'); };
  });
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeVisible();
  await expect(page.locator('#panelNotification')).toContainText('Could not save');
  const positionAfter = await page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { x: number; y: number; z: number } };
  }).__newDawnState().player);
  expect(positionAfter).toEqual(positionBefore);
  await expect(page.locator('#atlasReturn')).toBeDisabled();
  await page.evaluate(() => (window as unknown as { restoreAtlasDatabase(): void }).restoreAtlasDatabase());
  const persisted = await readSave(page);
  expect(persisted.player).toEqual(before.player);
  expect(persisted.planetPositions!.player).toEqual(before.planetPositions!.player);
  expect(persisted.vehicle).toEqual(before.vehicle);
  expect(persisted.planetPositions!.vehicle).toEqual(before.planetPositions!.vehicle);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  const reloaded = await page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { x: number; y: number; z: number } };
  }).__newDawnState().player);
  expect(reloaded.x).toBeCloseTo(positionBefore.x, 3);
  expect(reloaded.z).toBeCloseTo(positionBefore.z, 3);
});

test('Atlas relocates the existing rover with its driver and persists a safe reload', { tag: ['@atlas'] }, async ({ page }, testInfo) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const fixture = await prepareOccupiedDestination(page);
  const save = await readSave(page);
  const adjusted = await page.evaluate(async data => {
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    data.vehicle = { ...data.vehicle, x: data.player.x + 1, z: data.player.z };
    data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
    return data;
  }, save);
  await writeSave(page, adjusted);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.locator('#vehicleIndicator')).toBeVisible();
  await page.locator('#minimap').click();
  const target = await selectAtlasCenter(page, false);
  const started = Date.now();
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeHidden();
  console.log(`Atlas rover travel desktop: ${Date.now() - started} ms (UI through save and panel close)`);
  const travelled = await readSave(page);
  expect(geographicDistanceMeters(travelled.planetPositions!.vehicle, target)).toBeLessThan(25);
  expect(geographicDistanceMeters(travelled.planetPositions!.vehicle, travelled.planetPositions!.player)).toBeGreaterThan(3);
  expect(travelled.vehicle.yaw).toBe(adjusted.vehicle.yaw);
  expect(travelled.resources).toEqual(adjusted.resources);
  await expect(page.locator('#vehicleIndicator')).toBeVisible();
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('atlas-rover-driving.png') });
  await page.keyboard.down('w');
  await expect.poll(() => page.evaluate(() => (window as unknown as {
    __newDawnState(): { vehicle: { speed: number } };
  }).__newDawnState().vehicle.speed)).toBeGreaterThan(0.1);
  await page.keyboard.up('w');
  await page.locator('#minimap').click();
  await page.locator('#atlasLevel').selectOption('world');
  const ocean = await page.evaluate(async seed => {
    const { geographicToPlanetPosition } = await import('/NewDawn/src/planet.ts');
    const { terrainHeight } = await import('/NewDawn/src/world.ts');
    const rect = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!.getBoundingClientRect();
    for (const latitude of [-50, -30, -10, 10, 30, 50]) for (const longitude of [-150, -90, -45, 45, 90, 150]) {
      const x = Math.round(rect.left + (longitude + 180) / 360 * rect.width);
      const y = Math.round(rect.top + (90 - latitude) / 180 * rect.height);
      const point = geographicToPlanetPosition(90 - (y - rect.top) / rect.height * 180,
        (x - rect.left) / rect.width * 360 - 180);
      if (terrainHeight(point.x, point.z, seed) < -1.5) return { latitude, longitude };
    }
    throw new Error('No ocean target found');
  }, travelled.seed);
  const mapBox = (await page.locator('#atlasCanvas').boundingBox())!;
  await page.mouse.click(Math.round(mapBox.x + (ocean.longitude + 180) / 360 * mapBox.width),
    Math.round(mapBox.y + (90 - ocean.latitude) / 180 * mapBox.height));
  await expect(page.locator('#atlasTeleport')).toBeEnabled();
  const beforeRefusal = await readSave(page);
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeVisible();
  await expect(page.locator('#panelNotification')).toContainText('No safe landing found for the rover');
  expect((await readSave(page)).planetPositions!.vehicle).toEqual(beforeRefusal.planetPositions!.vehicle);
  expect((await readSave(page)).planetPositions!.player).toEqual(beforeRefusal.planetPositions!.player);
  await page.reload();
  await page.locator('#continueGame').click();
  const reloaded = await readSave(page);
  expect(reloaded.planetPositions!.vehicle).toEqual(beforeRefusal.planetPositions!.vehicle);
  await page.locator('#minimap').click();
  await confirmTeleport(page, '#atlasReturn', false);
  await expect(page.locator('#atlasPanel')).toBeHidden();
  expect(geographicDistanceMeters((await readSave(page)).planetPositions!.player,
    adjusted.planetPositions!.player)).toBeLessThan(9);
  expect(geographicDistanceMeters(target, fixture.geographic)).toBeLessThan(0.1);
});

test('touch Atlas moves the driven rover and returns it', { tag: ['@atlas'] }, async ({ browser }, testInfo) => {
  test.setTimeout(150000);
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto('./');
    await page.locator('#newGame').tap();
    await page.locator('#pauseButton').tap();
    await page.locator('#saveGame').tap();
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    await prepareOccupiedDestination(page);
    const save = await readSave(page);
    const adjusted = await page.evaluate(async data => {
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      data.vehicle = { ...data.vehicle, x: data.player.x + 1, z: data.player.z };
      data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
      return data;
    }, save);
    await writeSave(page, adjusted);
    await page.reload();
    await page.locator('#continueGame').tap();
    await expect(page.locator('#pauseButton')).toBeVisible();
    await page.locator('#actionB').tap();
    await expect(page.locator('#vehicleIndicator')).toBeVisible();
    await page.locator('#minimap').tap();
    const target = await selectAtlasCenter(page, true);
    const started = Date.now();
    await confirmTeleport(page, '#atlasTeleport', true);
    await expect(page.locator('#atlasPanel')).toBeHidden();
    console.log(`Atlas rover travel landscape: ${Date.now() - started} ms (UI through save and panel close)`);
    expect(geographicDistanceMeters((await readSave(page)).planetPositions!.vehicle, target)).toBeLessThan(25);
    await expect(page.locator('#vehicleIndicator')).toBeVisible();
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('atlas-rover-landscape.png') });
    await page.locator('#exitVehicle').tap();
    await expect(page.locator('#vehicleIndicator')).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as {
      __newDawnState(): { player: { y: number } };
    }).__newDawnState().player.y)).toBeGreaterThan(0);
    await page.locator('#actionB').tap();
    await expect(page.locator('#vehicleIndicator')).toBeVisible();
    await page.locator('#minimap').tap();
    await confirmTeleport(page, '#atlasReturn', true);
    await expect(page.locator('#atlasPanel')).toBeHidden();
    expect(geographicDistanceMeters((await readSave(page)).planetPositions!.vehicle,
      adjusted.planetPositions!.vehicle)).toBeLessThan(25);
    await expect(page.locator('#vehicleIndicator')).toBeVisible();
  } finally { await context.close(); }
});

test('Atlas rover aid preserves a version 11 rover through travel and reload', { tag: ['@atlas'] }, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  await prepareOccupiedDestination(page);
  const legacy = await readSave(page);
  legacy.version = 11;
  delete legacy.planetPositions;
  await writeSave(page, legacy);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.locator('#minimap').click();
  const target = await selectAtlasCenter(page, false);
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeHidden();
  const saved = await readSave(page);
  expect(saved.version).toBeGreaterThan(11);
  expect(geographicDistanceMeters(saved.planetPositions!.vehicle, target)).toBeLessThan(25);
  expect(saved.vehicle.yaw).toBe(legacy.vehicle.yaw);
  expect(saved.resources).toEqual(legacy.resources);
  await page.reload();
  await page.locator('#continueGame').click();
  expect((await readSave(page)).planetPositions!.vehicle).toEqual(saved.planetPositions!.vehicle);
});

test('Atlas travel refuses an active construction tool without cancelling it', { tag: ['@atlas'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('[data-tool="build"]').click();
  await page.locator('[data-build-category="floors"]').click();
  await page.locator('[data-building="floor"]').click();
  await expect(page.locator('#placementToolbar')).toBeVisible();
  await page.keyboard.press('m');
  await chooseWorldPoint(page, { latitude: 20, longitude: 70 }, false);
  await page.locator('#atlasTeleport').click();
  await expect(page.locator('#atlasTeleportConfirm')).toBeHidden();
  await expect(page.locator('#panelNotification')).toContainText('Exit');
  await page.locator('#closeAtlas').click();
  await expect(page.locator('#placementToolbar')).toBeVisible();
});

test('unavailable collision data refuses travel without changing the saved location', { tag: ['@atlas'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  await page.locator('#resumeGame').click();
  await page.locator('#minimap').click();
  const before = await readSave(page);
  await chooseWorldPoint(page, { latitude: 20, longitude: 70 }, false);
  await page.evaluate(async () => {
    const { World } = await import('/NewDawn/src/world.ts');
    const original = World.prototype.collisionObstacles;
    (window as unknown as { restoreAtlasCollision(): void }).restoreAtlasCollision = () => {
      World.prototype.collisionObstacles = original;
    };
    World.prototype.collisionObstacles = () => ({ complete: false, reason: 'unavailable' });
  });
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeVisible();
  await expect(page.locator('#panelNotification')).toContainText('collision data could not be verified');
  expect((await readSave(page)).planetPositions!.player).toEqual(before.planetPositions!.player);
  await expect(page.locator('#atlasReturn')).toBeDisabled();
  await page.evaluate(() => (window as unknown as { restoreAtlasCollision(): void }).restoreAtlasCollision());
});

test('return after reload restores a safe upper-floor position', { tag: ['@atlas'] }, async ({ page }) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const save = await readSave(page);
  const fixture = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const world = new World(data.seed);
    let location: { x: number; y: number; z: number } | undefined;
    for (let x = -30; x <= 30 && !location; x += 2) for (let z = -30; z <= 30 && !location; z += 2) {
      const y = world.heightAt(x, z);
      if (y < 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
      location = { x, y, z };
    }
    if (!location) throw new Error('No dry upper-floor site');
    world.updateChunks(location.x, location.z, true);
    const floorBase = location.y + 2.4;
    const altitude = floorBase + 0.18;
    data.player = { x: location.x, y: altitude, z: location.z };
    data.planetPositions!.player = planetPositionToGeographic(location.x, location.z, altitude);
    data.npc = { x: location.x + 100, z: location.z + 100 };
    data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
    data.vehicle = { ...data.vehicle, x: location.x + 110, z: location.z + 110 };
    data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
    data.wildlife = [];
    data.buildings = [];
    data.structures = [{ id: 'atlas-upper-floor', kind: 'floor', x: location.x, z: location.z,
      y: floorBase, level: 1, rotation: 0, open: false }];
    data.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
    if (data.autonomousNpc) Object.assign(data.autonomousNpc, { x: location.x + 120, z: location.z + 120, order: 'stay' });
    if (data.secondSurvivor) Object.assign(data.secondSurvivor, { x: location.x + 125, z: location.z + 125, order: 'stay' });
    for (const worker of data.additionalWorkers ?? []) Object.assign(worker, { x: location.x + 130, z: location.z + 130, order: 'stay' });
    world.dispose();
    return { data, site: { ...location, altitude } };
  }, save);
  await writeSave(page, fixture.data);
  await page.reload();
  await page.locator('#continueGame').click();
  const state = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { x: number; y: number; z: number } };
  }).__newDawnState());
  await expect.poll(async () => (await state()).player.y).toBeCloseTo(fixture.site.altitude, 1);
  await page.locator('#minimap').click();
  await page.locator('#atlasLevel').selectOption('world');
  await chooseWorldPoint(page, { latitude: 20, longitude: 70 }, false);
  await confirmTeleport(page, '#atlasTeleport', false);
  await expect(page.locator('#atlasPanel')).toBeHidden();
  await page.reload();
  await page.locator('#continueGame').click();
  await page.locator('#minimap').click();
  await confirmTeleport(page, '#atlasReturn', false);
  await expect(page.locator('#atlasPanel')).toBeHidden();
  await expect.poll(async () => (await state()).player.y).toBeCloseTo(fixture.site.altitude, 1);
  expect(Math.hypot((await state()).player.x - fixture.site.x, (await state()).player.z - fixture.site.z)).toBeLessThan(1);
});

for (const latitude of [89, -89]) {
  test(`Atlas travel handles ${latitude > 0 ? 'northern' : 'southern'} polar terrain safely`, { tag: ['@atlas'] }, async ({ page }, testInfo) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    await page.locator('#newGame').click();
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    await page.locator('#resumeGame').click();
    await page.locator('#minimap').click();
    const before = await readSave(page);
    const target = await chooseWorldPoint(page, { latitude, longitude: 70 }, false);
    await confirmTeleport(page, '#atlasTeleport', false);
    await expect.poll(() => page.evaluate(() => {
      if (document.querySelector('#atlasPanel')!.classList.contains('hidden')) return 'travelled';
      const notice = document.querySelector('#panelNotification')?.textContent;
      return notice?.includes('safe') || notice?.includes('unavailable') ? 'refused' : 'pending';
    }), { timeout: 30000 }).not.toBe('pending');
    if (await page.locator('#atlasPanel').isHidden()) {
      await expect.poll(async () => geographicDistanceMeters((await readSave(page)).planetPositions!.player, target),
        { timeout: 30000 }).toBeLessThan(9);
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { cameraView: { distanceToPlayer: number } };
      }).__newDawnState().cameraView.distanceToPlayer)).toBeLessThan(30);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('polar-landing.png') });
      await page.reload();
      await page.locator('#continueGame').click();
      expect(geographicDistanceMeters((await readSave(page)).planetPositions!.player, target)).toBeLessThan(9);
    } else {
      await expect(page.locator('#panelNotification')).toBeVisible();
      expect((await readSave(page)).planetPositions!.player).toEqual(before.planetPositions!.player);
      await expect(page.locator('#atlasReturn')).toBeDisabled();
    }
  });
}
