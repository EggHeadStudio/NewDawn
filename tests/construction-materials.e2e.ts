import { captureScreenshots } from './screenshot-policy';
import { selectBuildItem } from './build-menu';
import { expect, test, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

type Save = { resources: { wood: number }; structures: Array<{ kind: string; x: number; z: number }> };

async function readSave(page: Page) {
  return page.evaluate(() => new Promise<Save>((resolve, reject) => {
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

test('loads locally bundled house materials after an offline production reload', { tag: ['@construction'] }, async ({ browser, page }, testInfo) => {
  test.setTimeout(180000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('primary');
      get.onsuccess = () => { const data = get.result; data.resources.wood = 10; store.put(data, 'primary'); };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Resource fixture aborted')); };
    };
  }));
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).not.toHaveClass(/active/);
  await page.locator('[data-tool="build"]').click();
  await selectBuildItem(page, '[data-building="floor"]');
  let placed = false;
  for (const y of [0.55, 0.65, 0.75, 0.45, 0.8]) {
    for (const x of [0.5, 0.35, 0.65, 0.25, 0.75]) {
      await page.mouse.move(Math.round(1280 * x), Math.round(720 * y));
      if (await page.locator('#placementStatus').innerText() === 'Ready to place') {
        await page.locator('#confirmBuild').click();
        placed = true;
        break;
      }
    }
    if (placed) break;
  }
  expect(placed, 'No valid floor site').toBe(true);
  await expect.poll(async () => (await readSave(page)).structures.length).toBe(1);
  const saved = await readSave(page);
  expect(saved.resources.wood).toBe(8);
  const stoneFloor = { ...saved.structures[0] };
  stoneFloor.kind = 'stoneFloor';
  stoneFloor.x += 2;
  Object.assign(stoneFloor, { id: 'offline-stone-floor' });
  saved.structures.push(stoneFloor);

  const portServer = createServer();
  await new Promise<void>(done => portServer.listen(0, '127.0.0.1', done));
  const port = (portServer.address() as { port: number }).port;
  await new Promise<void>((done, reject) => portServer.close(error => error ? reject(error) : done()));
  const preview = spawn(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: 'ignore' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const production = await context.newPage();
  const errors: string[] = [];
  production.on('pageerror', error => errors.push(error.message));
  production.on('console', message => {
    if (message.type() === 'error' && /shader|webglprogram|construction texture/i.test(message.text())) errors.push(message.text());
  });
  try {
    await expect.poll(async () => {
      if (preview.exitCode !== null) throw new Error(`Preview exited: ${preview.exitCode}`);
      try { return (await fetch(`http://127.0.0.1:${port}/NewDawn/`)).status; } catch { return 0; }
    }, { timeout: 30000 }).toBe(200);
    await production.goto(`http://127.0.0.1:${port}/NewDawn/`);
    await production.locator('#importSaveFile').setInputFiles({
      name: 'built-floor.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)),
    });
    await expect(production.locator('#toast')).toHaveText('Save imported. Select Continue.');
    await production.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>(done => navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true }));
      }
    });
    await context.setOffline(true);
    await production.reload();
    const roadResponses: Array<{ status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      if (/\/(park_dirt_diff_1k|rocky_terrain_diff_1k)\.jpg$/.test(new URL(response.url()).pathname)) {
        roadResponses.push({ status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const roadTextureSizes = await production.evaluate(async () => Promise.all(
      ['park_dirt_diff_1k.jpg', 'rocky_terrain_diff_1k.jpg'].map(async name => {
        const response = await fetch(`assets/environment/terrain/${name}`);
        const image = await createImageBitmap(await response.blob());
        const size = [image.width, image.height];
        image.close();
        return size;
      }),
    ));
    expect(roadTextureSizes).toEqual([[1024, 1024], [1024, 1024]]);
    expect(roadResponses).toHaveLength(2);
    expect(roadResponses.every(response => response.status === 200 && response.fromWorker)).toBe(true);
    const textures: Array<{ name: string; status: number; fromWorker: boolean }> = [];
    const stoneTextures: Array<{ name: string; status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      const name = new URL(response.url()).pathname.split('/').pop() ?? '';
      if (/^weathered-wood-(color|normal)\.jpg$/.test(name)) {
        textures.push({ name, status: response.status(), fromWorker: response.fromServiceWorker() });
      }
      if (/^station-concrete-(color|normal)\.jpg$/.test(name)) {
        stoneTextures.push({ name, status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    await production.locator('#continueGame').click();
    await expect(production.locator('#menu')).not.toHaveClass(/active/);
    await expect.poll(() => textures.length, { timeout: 30000 }).toBe(2);
    expect(textures.every(texture => texture.status === 200 && texture.fromWorker)).toBe(true);
    await expect.poll(() => new Set(stoneTextures.map(texture => texture.name)).size, { timeout: 30000 }).toBe(2);
    expect(stoneTextures.every(texture => texture.status === 200 && texture.fromWorker)).toBe(true);
    const dimensions = await production.evaluate(async () => {
      const images = await Promise.all(['color', 'normal'].map(async name => {
        const response = await fetch(`assets/environment/construction/weathered-wood-${name}.jpg`);
        const image = await createImageBitmap(await response.blob());
        const size = [image.width, image.height];
        image.close();
        return size;
      }));
      return images;
    });
    expect(dimensions).toEqual([[512, 512], [512, 512]]);
    const stationTextures: Array<{ name: string; status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      const name = new URL(response.url()).pathname.split('/').pop() ?? '';
      if (/^station-concrete-(color|normal)\.jpg$/.test(name)) {
        stationTextures.push({ name, status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const stationDimensions = await production.evaluate(async () => Promise.all(['color', 'normal'].map(async name => {
      const response = await fetch(`assets/environment/construction/station-concrete-${name}.jpg`);
      if (!response.ok) throw new Error(`Offline station texture failed: ${response.status}`);
      const image = await createImageBitmap(await response.blob());
      const size = [image.width, image.height];
      image.close();
      return size;
    })));
    expect(stationDimensions).toEqual([[512, 512], [512, 512]]);
    expect(stationTextures).toHaveLength(2);
    expect(stationTextures.every(texture => texture.status === 200 && texture.fromWorker)).toBe(true);
    const stationAssets: Array<{ name: string; status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      const name = new URL(response.url()).pathname.split('/').pop() ?? '';
      if (/^station-rusted-roof-(color|normal)\.jpg$/.test(name) || name === 'station-utility-box.glb') {
        stationAssets.push({ name, status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const stationAssetSizes = await production.evaluate(async () => Promise.all([
      'station-rusted-roof-color.jpg', 'station-rusted-roof-normal.jpg', 'station-utility-box.glb',
    ].map(async name => {
      const response = await fetch(`assets/environment/construction/${name}`);
      if (!response.ok) throw new Error(`Offline station asset failed: ${response.status}`);
      return (await response.arrayBuffer()).byteLength;
    })));
    expect(stationAssetSizes.every(size => size > 1000)).toBe(true);
    expect(stationAssets).toHaveLength(3);
    expect(stationAssets.every(asset => asset.status === 200 && asset.fromWorker)).toBe(true);
    const alienResponses: Array<{ status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      if (new URL(response.url()).pathname.endsWith('/prompt10-alien-refined-v3.glb')) {
        alienResponses.push({ status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const alienSize = await production.evaluate(async () => {
      const response = await fetch('assets/aliens/prompt10-alien-refined-v3.glb');
      if (!response.ok) throw new Error(`Offline alien asset failed: ${response.status}`);
      return (await response.arrayBuffer()).byteLength;
    });
    expect(alienSize).toBeGreaterThan(1000);
    expect(alienResponses).toEqual([{ status: 200, fromWorker: true }]);
    const denimTextures: Array<{ status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      if (/\/denim-(color|normal)\.jpg$/.test(new URL(response.url()).pathname)) {
        denimTextures.push({ status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const denimDimensions = await production.evaluate(async () => Promise.all(['color', 'normal'].map(async name => {
      const response = await fetch(`assets/characters/equipment/denim-${name}.jpg`);
      if (!response.ok) throw new Error(`Offline denim texture failed: ${response.status}`);
      const image = await createImageBitmap(await response.blob());
      const size = [image.width, image.height];
      image.close();
      return size;
    })));
    expect(denimDimensions).toEqual([[512, 512], [512, 512]]);
    expect(denimTextures).toHaveLength(2);
    expect(denimTextures.every(texture => texture.status === 200 && texture.fromWorker)).toBe(true);
    const fabricTextures: Array<{ status: number; fromWorker: boolean }> = [];
    production.on('response', response => {
      if (/\/field-fabric-(color|normal)\.jpg$/.test(new URL(response.url()).pathname)) {
        fabricTextures.push({ status: response.status(), fromWorker: response.fromServiceWorker() });
      }
    });
    const fabricDimensions = await production.evaluate(async () => Promise.all(['color', 'normal'].map(async name => {
      const response = await fetch(`assets/characters/equipment/field-fabric-${name}.jpg`);
      if (!response.ok) throw new Error(`Offline field fabric texture failed: ${response.status}`);
      const image = await createImageBitmap(await response.blob());
      const size = [image.width, image.height];
      image.close();
      return size;
    })));
    expect(fabricDimensions).toEqual([[512, 512], [512, 512]]);
    expect(fabricTextures).toHaveLength(2);
    expect(fabricTextures.every(texture => texture.status === 200 && texture.fromWorker)).toBe(true);
    expect((await readSave(production)).structures).toEqual(saved.structures);
    if (captureScreenshots) await production.screenshot({ path: testInfo.outputPath('offline-floor.png') });
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false);
    await context.close();
    if (preview.exitCode === null) {
      const exited = new Promise<void>(done => preview.once('exit', () => done()));
      preview.kill('SIGTERM');
      await exited;
    }
  }
});
