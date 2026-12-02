import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { hierarchicalTileId } from '../src/geography';

async function expectGeneratedTerrain(page: Page, x: number, y: number, centerLongitude: number, zoom: number) {
  const expected = await page.evaluate(async ({ x, y, centerLongitude, zoom }) => {
    const { AtlasDetailCache, atlasTileSamplePosition, visibleAtlasTiles } = await import('/NewDawn/src/systems/atlas/detail.ts');
    const { atlasBiomeColors } = await import('/NewDawn/src/systems/atlas/biomes.ts');
    const { geographicToPlanetPosition } = await import('/NewDawn/src/planet.ts');
    const { World, biomeAt } = await import('/NewDawn/src/world.ts');
    const canvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
    const placement = visibleAtlasTiles(0, centerLongitude, zoom).find(tile =>
      x + 0.5 >= tile.left * canvas.width && x + 0.5 < (tile.left + tile.width) * canvas.width
      && y + 0.5 >= tile.top * canvas.height && y + 0.5 < (tile.top + tile.height) * canvas.height);
    if (!placement) throw new Error('Sample is outside the visible Atlas tiles');
    const tile = new AtlasDetailCache().get(placement.level, placement.x, placement.y, 1847);
    const sampleX = Math.floor((x + 0.5 - placement.left * canvas.width) / (placement.width * canvas.width + 0.5) * 32);
    const sampleY = Math.floor((y + 0.5 - placement.top * canvas.height) / (placement.height * canvas.height + 0.5) * 32);
    const coordinate = atlasTileSamplePosition(tile, sampleY * 32 + sampleX);
    const position = geographicToPlanetPosition(coordinate.latitude, coordinate.longitude);
    const world = new World(1847);
    const ground = world.heightAt(position.x, position.z);
    world.dispose();
    const generated = biomeAt(position.x, position.z, 1847);
    const biome = ground < -0.15 ? 'ocean' : ground < 0.45 ? 'beach'
      : generated === 'ocean' || generated === 'beach' ? 'grass' : generated;
    const shade = Math.max(-12, Math.min(12, ground * 1.2));
    return atlasBiomeColors[biome].match(/[0-9a-f]{2}/gi)!
      .map(value => Math.round(Number.parseInt(value, 16) + shade));
  }, { x, y, centerLongitude, zoom });
  await expect.poll(() => page.locator('#atlasCanvas').evaluate((canvas, point) => {
    const context = (canvas as HTMLCanvasElement).getContext('2d')!;
    return [...context.getImageData(point.x, point.y, 1, 1).data].slice(0, 3);
  }, { x, y }), { timeout: 30000 }).toEqual(expected);
}

async function save(page: Page) {
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.locator('#resumeGame').click();
}

test('opens the world atlas, zooms, marks and restores an explored position', { tag: ['@atlas', '@smoke'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await save(page);
  await page.keyboard.press('m');
  await expect(page.locator('#atlasPanel')).toBeVisible();
  await expect(page.locator('#atlasCanvas')).toBeVisible();
  await expect(page.locator('#atlasCoordinates')).toContainText('REGION');
  await page.locator('#atlasZoomIn').click();
  await expect(page.locator('#atlasZoom')).toHaveText('2×');
  await page.locator('#atlasMarkerName').fill('North Camp');
  await page.locator('#atlasAddMarker').click();
  await expect(page.locator('#atlasMarkerList')).toContainText('North Camp');
  await page.locator('#closeAtlas').click();
  await save(page);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.locator('#atlasMarkerList')).toContainText('North Camp');
  await page.locator('#closeAtlas').click();
  await expect(page.locator('#atlasPanel')).toBeHidden();
  await page.keyboard.press('m');
  await expect(page.locator('#atlasPanel')).toBeVisible();
  const desktopFolder = test.info().outputPath('batch-005a');
  if (captureScreenshots) await mkdir(desktopFolder, { recursive: true });
  if (captureScreenshots) await page.screenshot({ path: join(desktopFolder, 'desktop-atlas.png') });
  await page.locator('#closeAtlas').click();
});

test('world atlas is usable in portrait and landscape viewports', { tag: ['@atlas'] }, async ({ page }) => {
  test.setTimeout(90000);
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await page.locator('#newGame').click();
    await page.keyboard.press('m');
    await expect(page.locator('#atlasPanel')).toBeVisible();
    await expect(page.locator('#atlasCanvas')).toBeVisible();
    const mobileFolder = test.info().outputPath('batch-005a');
    if (captureScreenshots) await mkdir(mobileFolder, { recursive: true });
    if (captureScreenshots) await page.screenshot({ path: join(mobileFolder, viewport.width < viewport.height ? 'mobile-portrait-atlas.png' : 'mobile-landscape-atlas.png') });
    await page.locator('#closeAtlas').click();
  }
});

test('world atlas renders the generated biome even for an unexplored geographic cell', { tag: ['@atlas'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.keyboard.press('m');
  await expect(page.locator('#atlasPanel')).toBeVisible();
  await expectGeneratedTerrain(page, 666, 446, 0, 1);
  await page.locator('#closeAtlas').click();
  await save(page);
  const explored = await page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => reject(get.error);
      get.onsuccess = () => { resolve(get.result.atlas.explored); db.close(); };
    };
  }));
  expect(explored).not.toContain(hierarchicalTileId(-39.5, 80.5, 4));
  await page.locator('#minimap').click();
  const review = test.info().outputPath('batch-005c');
  if (captureScreenshots) await mkdir(review, { recursive: true });
  if (captureScreenshots) await page.screenshot({ path: join(review, 'atlas-shared-world.png') });
});

test('wraps the atlas across the dateline and preserves legacy exploration and markers', { tag: ['@atlas'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await save(page);
  const marker = { id: 'legacy-home', name: 'Old home', latitude: 12, longitude: -179.7, altitude: 0, kind: 'home' };
  const explored = ['4/1/1', '4/5/7'];
  await page.evaluate(({ marker, explored }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('primary');
      get.onsuccess = () => {
        const save = get.result;
        save.atlas = { explored, markers: [marker], centerLatitude: 0, centerLongitude: 179, zoom: 4, level: 'region' };
        store.put(save, 'primary');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), { marker, explored });
  await page.reload();
  await page.locator('#continueGame').click();
  await page.locator('#minimap').click();
  await expect(page.locator('#atlasMarkerList')).toContainText('Old home');
  await expect(page.locator('#atlasZoom')).toHaveText('4×');
  await expectGeneratedTerrain(page, 444, 234, 179, 4);
  await expectGeneratedTerrain(page, 475, 234, 179, 4);
  const bounds = (await page.locator('#atlasCanvas').boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 2 / 3, bounds.y + bounds.height / 2);
  await page.mouse.up();
  await page.locator('#closeAtlas').click();
  await save(page);
  const persisted = await page.evaluate(() => new Promise<{ explored: string[]; markers: unknown[]; centerLongitude: number }>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => reject(get.error);
      get.onsuccess = () => { resolve(get.result.atlas); db.close(); };
    };
  }));
  expect(persisted.explored).toEqual(expect.arrayContaining(explored));
  expect(persisted.markers).toContainEqual(marker);
  expect(persisted.centerLongitude).toBeCloseTo(164, 1);
});
