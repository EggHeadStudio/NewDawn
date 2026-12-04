import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { openRoadTool, selectBuildItem } from './build-menu';
import { planetPositionToGeographic } from '../src/planet';
import { pieceOffset } from '../src/construction';
import { emptyStock } from '../src/storage';
import type { SaveData } from '../src/save';

type Layout = { name: string; width: number; height: number; touch: boolean };
type Point = { x: number; y: number };
type Debug = {
  player: { x: number; y: number; z: number };
  cameraAngle: number;
  grounded: boolean;
  removal: { active: boolean; target: string | null };
  paintTarget: string | null;
  constructionStages: Array<{ key: string; direction: string; phase: string }>;
  serviceStation: NonNullable<SaveData['serviceStation']> | null;
  trees: Array<{ id: string; x: number; z: number; harvest: unknown }>;
};

const layouts: Layout[] = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
];

async function state(page: Page): Promise<Debug> {
  return page.evaluate(() => (window as unknown as { __newDawnState(): Debug }).__newDawnState());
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
  const valid = await page.evaluate(async data => {
    const modulePath = '/NewDawn/src/save.ts';
    return (await import(modulePath)).isSaveData(data) as boolean;
  }, save);
  expect(valid).toBe(true);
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

async function press(page: Page, layout: Layout, selector: string) {
  if (selector.startsWith('[data-building=')) return selectBuildItem(page, selector, layout.touch);
  if (layout.touch) await page.locator(selector).tap();
  else await page.locator(selector).click();
}

async function tapAt(page: Page, layout: Layout, point: Point) {
  if (layout.touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

async function saveWhilePaused(page: Page, layout: Layout) {
  await press(page, layout, '#pauseButton');
  await press(page, layout, '#saveGame');
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  return readSave(page);
}

async function reloadGame(page: Page, layout: Layout) {
  await page.reload();
  await press(page, layout, '#continueGame');
  await expect(page.locator('#pauseButton')).toBeVisible();
}

async function startFixture(page: Page, layout: Layout, initialIron = 0, isolatePopulation = false) {
  await page.goto('./');
  await press(page, layout, '#newGame');
  const save = await saveWhilePaused(page, layout);
  save.resources = { wood: 40, stone: 12, food: 2, water: 2 };
  save.ingots = { iron: initialIron, copper: 0, glass: 1 };
  save.wildlife = [];
  save.calendar.minute = 720;
  if (isolatePopulation) {
    const workers = [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])];
    workers.forEach((worker, index) => {
      if (!worker) return;
      worker.x = save.player.x + 100 + index * 2;
      worker.z = save.player.z + 100;
      worker.order = 'stay';
    });
  }
  await writeSave(page, save);
  await reloadGame(page, layout);
}

function relocate(save: SaveData, position: { x: number; y: number; z: number }) {
  save.player = position;
  save.npc = { x: position.x + 20, z: position.z + 20 };
  save.vehicle = { ...save.vehicle, x: position.x - 20, z: position.z - 20 };
  save.planetPositions!.player = planetPositionToGeographic(position.x, position.z, position.y);
  save.planetPositions!.npc = planetPositionToGeographic(save.npc.x, save.npc.z, position.y);
  save.planetPositions!.vehicle = planetPositionToGeographic(save.vehicle.x, save.vehicle.z, position.y);
}

/** Hover is only a read-only probe; the actual place/remove action is a real click or touch. */
async function findPlacement(page: Page, minDistance: number, maxDistance: number, touch: boolean,
  pavingFixture?: { seed: number; depleted: string[] }, targetGrid?: { x: number; z: number }) {
  return page.evaluate(async ({ minDistance, maxDistance, touch, pavingFixture, targetGrid }) => {
    const debug = window as unknown as { __newDawnState(): Debug;
      __newDawnProject(p: { x: number; y: number; z: number }): { x: number; y: number } };
    const player = debug.__newDawnState().player;
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    const world = pavingFixture ? new (await import('/NewDawn/src/world.ts')).World(pavingFixture.seed) : null;
    if (world && pavingFixture) world.restoreDepleted(pavingFixture.depleted);
    const toolbar = document.querySelector<HTMLElement>('#roadToolbar')!;
    let roadBounds: DOMRect | null = null;
    if (world) {
      toolbar.style.visibility = 'hidden';
      toolbar.classList.remove('hidden');
      roadBounds = toolbar.getBoundingClientRect();
      toolbar.classList.add('hidden');
      toolbar.style.removeProperty('visibility');
    }
    const offsets: Array<{ x: number; z: number; d: number }> = [];
    for (let x = -6; x <= 6; x += 0.75) for (let z = -6; z <= 6; z += 0.75) {
      const d = Math.hypot(x, z);
      if (d >= minDistance && d <= maxDistance + 1) offsets.push({ x, z, d });
    }
    offsets.sort((a, b) => a.d - b.d);
    const probe = (point: Point) => {
      if (point.x < 4 || point.x >= innerWidth - 4 || point.y < 4 || point.y >= innerHeight - 4
        || document.elementFromPoint(point.x, point.y) !== canvas) return null;
      if (touch && (point.y + 55 >= innerHeight - 4 || document.elementFromPoint(point.x, point.y + 55) !== canvas)) return null;
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, pointerType: 'mouse', clientX: point.x, clientY: point.y,
      }));
      if (document.querySelector('#placementStatus')?.textContent !== 'Ready to place') return null;
      const text = document.querySelector('#placementCoordinates')?.textContent ?? '';
      const grid = /Grid (-?\d+), (-?\d+)(?: · Level \d+ · Elev (-?\d+(?:\.\d+)?))?/.exec(text);
      if (!grid) return null;
      const x = Number(grid[1]), z = Number(grid[2]);
      if (targetGrid && (x !== targetGrid.x || z !== targetGrid.z)) return null;
      const distance = Math.hypot(x - player.x, z - player.z);
      if (distance < minDistance || distance > maxDistance) return null;
      let blockers: string[] = [];
      if (world) {
        const paving = { x, z: z + (player.z < z ? -1 : 1) };
        const projected = debug.__newDawnProject({ ...paving, y: Number(grid[3] ?? player.y) });
        if (projected.x < 4 || projected.x >= innerWidth - 4 || projected.y < 4 || projected.y >= innerHeight - 4
          || (roadBounds && projected.x >= roadBounds.left - 4 && projected.x <= roadBounds.right + 4
            && projected.y >= roadBounds.top - 4 && projected.y <= roadBounds.bottom + 4)
          || document.elementFromPoint(projected.x, projected.y) !== canvas) return null;
        const result = world.collisionObstacles({ from: paving, to: paving, radius: Math.SQRT2, limit: 64 });
        if (!result.complete || !result.obstacles.length
          || result.obstacles.some(obstacle => !/^(tree|resource):[^:]+$/.test(obstacle.id))) return null;
        blockers = result.obstacles.map(obstacle => obstacle.id.split(':')[1]);
      }
      return { x: point.x, y: point.y, gridX: x, gridZ: z, elevation: Number(grid[3] ?? player.y), blockers };
    };
    try {
      for (const offset of offsets) {
        const point = debug.__newDawnProject({ x: player.x + offset.x, y: player.y, z: player.z + offset.z });
        const result = probe(point);
        if (result) return result;
      }
      // At narrow aspect ratios a sloping terrain hit can be missed by projections
      // at the player's height. Scan visible canvas pixels for the same valid site.
      for (let y = 16; y < innerHeight - (touch ? 59 : 4); y += 16) {
        for (let x = 16; x < innerWidth - 4; x += 16) {
          const result = probe({ x, y });
          if (result) return result;
        }
      }
      return null;
    } finally { world?.dispose(); }
  }, { minDistance, maxDistance, touch, pavingFixture, targetGrid });
}

async function aimAndPlace(page: Page, layout: Layout, point: Point) {
  if (layout.touch) {
    await page.touchscreen.tap(point.x, point.y + 55);
    await expect(page.locator('#placementStatus')).toHaveText('Ready to place');
    await press(page, layout, '#actionA');
  } else {
    await page.mouse.move(point.x, point.y);
    await press(page, layout, '#confirmBuild');
  }
}

async function aimRemoval(page: Page, label: string, key: string, position: { x: number; y: number; z: number }, touch = false) {
  await page.waitForTimeout(300);
  return page.evaluate(({ label, key, position, touch }) => {
    const debug = window as unknown as { __newDawnState(): Debug;
      __newDawnProject(p: { x: number; y: number; z: number }): Point };
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    const center = debug.__newDawnProject(position);
    const matches = (x: number, y: number) => {
      if (document.elementFromPoint(x, y) !== canvas) return false;
      canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
      const target = debug.__newDawnState().removal.target;
      return document.querySelector('#removeTargetName')?.textContent === label
        && (target === key || (key.endsWith(':') && target?.startsWith(key)));
    };
    for (let radius = 0; radius <= 168; radius += 8) {
      for (let dy = -radius; dy <= radius; dy += 8) for (let dx = -radius; dx <= radius; dx += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = center.x + dx, y = center.y + dy;
        if (x < 2 || x >= innerWidth - 2 || y < 2 || y >= innerHeight - 2
          || document.elementFromPoint(x, y) !== canvas) continue;
        if (touch && [[-20, 0], [20, 0], [0, -20], [0, 20]].some(([ox, oy]) =>
          document.elementFromPoint(x + ox, y + oy) !== canvas)) continue;
        if (matches(x, y) && (!touch
          || ([[ -2, 0 ], [ 2, 0 ], [ 0, -2 ], [ 0, 2 ]].every(([dx, dy]) => matches(x + dx, y + dy))
            && matches(x, y)))) return { x, y };
      }
    }
    return null;
  }, { label, key, position, touch });
}

async function waitForStableProjection(page: Page, position: { x: number; y: number; z: number }) {
  await page.evaluate(async position => {
    const debug = window as unknown as { __newDawnProject(p: typeof position): Point };
    let previous = debug.__newDawnProject(position);
    let stableFrames = 0;
    const start = performance.now();
    while (stableFrames < 6) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const current = debug.__newDawnProject(position);
      stableFrames = Math.hypot(current.x - previous.x, current.y - previous.y) < 0.01 ? stableFrames + 1 : 0;
      previous = current;
      if (performance.now() - start > 3000) throw new Error('The removal target projection did not settle');
    }
  }, position);
}

async function enterRemoveFromHub(page: Page, layout: Layout) {
  await press(page, layout, '#toolHubButton');
  await press(page, layout, '#toolHubRemove');
  await expect(page.locator('#removeToolbar')).toBeVisible();
  expect((await state(page)).removal.active).toBe(true);
}

for (const { layout, material } of [
  ...layouts.map(layout => ({ layout, material: 'wood' as const })),
  ...layouts.map(layout => ({ layout, material: 'metal' as const })),
]) {
test(`a paid ${material} post is buildable and persists after reload: ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
    hasTouch: layout.touch, isMobile: layout.touch });
  const page = await context.newPage();
  try {
    await startFixture(page, layout, 2, true);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, `[data-building="${material}Post"]`);
    const point = await findPlacement(page, 2, 6, layout.touch);
    expect(point).not.toBeNull();
    await aimAndPlace(page, layout, point!);
    const saved = await saveWhilePaused(page, layout);
    expect(saved.resources.wood).toBe(material === 'wood' ? 38 : 40);
    expect(saved.ingots.iron).toBe(material === 'metal' ? 0 : 2);
    expect(saved.structures).toContainEqual(expect.objectContaining({ kind: `${material}Post`,
      x: point!.gridX, z: point!.gridZ, level: 0 }));
    await reloadGame(page, layout);
    const reloaded = await saveWhilePaused(page, layout);
    expect(reloaded.structures).toEqual(saved.structures);
    expect(reloaded.resources.wood).toBe(saved.resources.wood);
    expect(reloaded.ingots.iron).toBe(saved.ingots.iron);
  } finally {
    await context.close();
  }
});
}

test('automatic roofing leaves bare ground open and a manual roof can cover it', { tag: ['@construction'] }, async ({ browser }, testInfo) => {
  test.setTimeout(150000);
  const layout = layouts[0];
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height } });
  const page = await context.newPage();
  try {
    await startFixture(page, layout, 0, true);
    const save = await saveWhilePaused(page, layout);
    const fixture = await page.evaluate(async data => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      const world = new World(data.seed);
      world.restore(data.terrain);
      let site: { x: number; y: number; z: number } | null = null;
      for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
        const y = Math.round(world.heightAt(x, z) * 4) / 4;
        if (y <= 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 16)
          || [-1, 0, 1, 4].some(dz => [-1, 0, 1, 2, 3].some(dx => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))) continue;
        site = { x, y, z };
      }
      if (!site) throw new Error('No flat courtyard test site');
      world.updateChunks(site.x, site.z, true);
      data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
        .filter(object => object.userData.resourceId).map(object => String(object.userData.resourceId))])];
      const part = (id: string, kind: 'floor' | 'wall', dx: number, dz: number, rotation: 0 | 1 = 0) =>
        ({ id, kind, x: site!.x + dx, y: site!.y, z: site!.z + dz, level: 0, rotation, open: false });
      data.structures = [part('floor', 'floor', 0, 0),
        part('north-1', 'wall', 0, -1), part('north-2', 'wall', 2, -1),
        part('south-1', 'wall', 0, 1), part('south-2', 'wall', 2, 1),
        part('west', 'wall', -1, 0, 1), part('east', 'wall', 3, 0, 1)];
      data.autoRoof = false;
      data.player = { x: site.x + 2, y: world.heightAt(site.x + 2, site.z + 4), z: site.z + 4 };
      data.planetPositions!.player = planetPositionToGeographic(data.player.x, data.player.z, data.player.y);
      data.npc = { x: site.x + 100, z: site.z + 100 };
      data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
      data.vehicle = { ...data.vehicle, x: site.x + 110, z: site.z + 110 };
      data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
      for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
        if (worker) Object.assign(worker, { x: site.x + 120 + index * 2, z: site.z + 120, order: 'stay' });
      }
      world.dispose();
      return { data, site };
    }, save);
    await writeSave(page, fixture.data);
    await reloadGame(page, layout);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, '[data-building="floor"]');
    await page.locator('#autoRoof').check();
    await expect(page.locator('#roofConfirm')).toBeVisible();
    await page.locator('#roofConfirmYes').click();
    await expect.poll(async () => (await readSave(page)).structures!.filter(piece => piece.kind === 'roof').length).toBe(1);
    const afterAuto = await saveWhilePaused(page, layout);
    expect(afterAuto.resources.wood).toBe(38);
    expect(afterAuto.structures).toContainEqual(expect.objectContaining({ kind: 'roof',
      x: fixture.site.x, z: fixture.site.z, automatic: true }));
    expect(afterAuto.structures!.some(piece => piece.kind === 'roof' && piece.x === fixture.site.x + 2)).toBe(false);
    await reloadGame(page, layout);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, '[data-building="roof"]');
    const point = await findPlacement(page, 1, 6, false, undefined, { x: fixture.site.x + 2, z: fixture.site.z });
    expect(point).not.toBeNull();
    expect(point).toMatchObject({ gridX: fixture.site.x + 2, gridZ: fixture.site.z });
    await aimAndPlace(page, layout, point!);
    const afterManual = await saveWhilePaused(page, layout);
    expect(afterManual.resources.wood).toBe(36);
    const manual = afterManual.structures!.find(piece => piece.kind === 'roof'
      && piece.x === fixture.site.x + 2 && piece.z === fixture.site.z);
    expect(manual).toBeDefined();
    expect(manual!.automatic).not.toBe(true);
    await reloadGame(page, layout);
    const reloaded = await saveWhilePaused(page, layout);
    expect(reloaded.structures).toEqual(afterManual.structures);
    expect(reloaded.resources.wood).toBe(36);
    await press(page, layout, '#resumeGame');
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('courtyard-manual-roof.png') });
    const inside = await saveWhilePaused(page, layout);
    inside.player = { x: fixture.site.x + 2, y: fixture.site.y, z: fixture.site.z };
    inside.planetPositions!.player = await page.evaluate(async player => {
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      return planetPositionToGeographic(player.x, player.z, player.y);
    }, inside.player);
    await writeSave(page, inside);
    await reloadGame(page, layout);
    await enterRemoveFromHub(page, layout);
    const floor = { x: fixture.site.x, y: fixture.site.y + 0.1, z: fixture.site.z };
    await waitForStableProjection(page, floor);
    const removalPoint = await aimRemoval(page, 'Wood floor', 'piece:floor', floor);
    expect(removalPoint).not.toBeNull();
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('roof-floor-demolition.png') });
    await tapAt(page, layout, removalPoint!);
    await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
    const afterRemoval = await saveWhilePaused(page, layout);
    expect(afterRemoval.resources.wood).toBe(38);
    expect(afterRemoval.structures!.some(piece => piece.id === 'floor')).toBe(false);
    expect(afterRemoval.structures!.some(piece => piece.kind === 'roof' && piece.automatic)).toBe(false);
    expect(afterRemoval.structures!.some(piece => piece.id === manual!.id)).toBe(true);
    await reloadGame(page, layout);
    const removalReloaded = await saveWhilePaused(page, layout);
    expect(removalReloaded.structures).toEqual(afterRemoval.structures);
    expect(removalReloaded.resources.wood).toBe(38);
  } finally {
    await context.close();
  }
});

for (const { material, rotation } of [
  { material: 'wood', rotation: 0 }, { material: 'wood', rotation: 1 }, { material: 'metal', rotation: 0 },
] as const) {
test(`posts and a paid ${material} beam (${rotation}) support an upper floor across reload and safe demolition`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
  test.setTimeout(150000);
  const layout = layouts[0];
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height } });
  const page = await context.newPage();
  try {
    await startFixture(page, layout, 2, true);
    const save = await saveWhilePaused(page, layout);
    const fixture = await page.evaluate(async ({ data, rotation }) => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      const world = new World(data.seed);
      world.restore(data.terrain);
      let site: { x: number; y: number; z: number } | null = null;
      for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
        const y = Math.round(world.heightAt(x, z) * 4) / 4;
        if (y <= 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 16)
          || [-1, 0, 1, 4].some(dz => [-1, 0, 1].some(dx => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))) continue;
        site = { x, y, z };
      }
      if (!site) throw new Error('No flat post and beam test site');
      world.updateChunks(site.x, site.z, true);
      data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
        .filter(object => object.userData.resourceId).map(object => String(object.userData.resourceId))])];
      data.structures = [];
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
        data.structures.push({ id: `post-${dx}-${dz}`, kind: 'woodPost', x: site.x + dx, y: site.y,
          z: site.z + dz, level: 0, rotation: 0, open: false });
      }
      data.structures.push({ id: 'beam-opposite', kind: 'woodBeam', x: site.x - (rotation === 1 ? 1 : 0), y: site.y,
        z: site.z - (rotation === 0 ? 1 : 0), level: 0, rotation, open: false });
      data.autoRoof = false;
      data.player = { x: site.x, y: world.heightAt(site.x, site.z + 4), z: site.z + 4 };
      data.planetPositions!.player = planetPositionToGeographic(data.player.x, data.player.z, data.player.y);
      data.npc = { x: site.x + 100, z: site.z + 100 };
      data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
      data.vehicle = { ...data.vehicle, x: site.x + 110, z: site.z + 110 };
      data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
      for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
        if (worker) Object.assign(worker, { x: site.x + 120 + index * 2, z: site.z + 120, order: 'stay' });
      }
      world.dispose();
      return { data, site };
    }, { data: save, rotation });
    await writeSave(page, fixture.data);
    await reloadGame(page, layout);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, `[data-building="${material}Beam"]`);
    if (rotation === 1) await press(page, layout, '#rotateBuild');
    const target = { x: fixture.site.x + (rotation === 1 ? 1 : 0), z: fixture.site.z + (rotation === 0 ? 1 : 0) };
    const beamPoint = await findPlacement(page, 1, 6, false, undefined, target);
    expect(beamPoint).not.toBeNull();
    expect(beamPoint).toMatchObject({ gridX: target.x, gridZ: target.z });
    await aimAndPlace(page, layout, beamPoint!);
    const afterBeam = await saveWhilePaused(page, layout);
    expect(afterBeam.resources.wood).toBe(fixture.data.resources.wood - (material === 'wood' ? 2 : 0));
    expect(afterBeam.ingots.iron).toBe(fixture.data.ingots.iron - (material === 'metal' ? 2 : 0));
    expect(afterBeam.structures).toContainEqual(expect.objectContaining({ kind: `${material}Beam`,
      x: target.x, z: target.z, level: 0, rotation }));
    await reloadGame(page, layout);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, '[data-building="floor"]');
    await press(page, layout, '#floorUp');
    const floorPoint = await findPlacement(page, 1, 6, false);
    expect(floorPoint).not.toBeNull();
    expect(floorPoint).toMatchObject({ gridX: fixture.site.x, gridZ: fixture.site.z });
    await aimAndPlace(page, layout, floorPoint!);
    const afterFloor = await saveWhilePaused(page, layout);
    expect(afterFloor.resources.wood).toBe(afterBeam.resources.wood - 2);
    expect(afterFloor.ingots.iron).toBe(afterBeam.ingots.iron);
    expect(afterFloor.structures).toContainEqual(expect.objectContaining({ kind: 'floor',
      x: fixture.site.x, z: fixture.site.z, level: 1 }));
    await reloadGame(page, layout);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('posts-beams-gameplay.png') });
    await enterRemoveFromHub(page, layout);
    const beam = afterFloor.structures!.find(piece => piece.kind === `${material}Beam` && piece.x === target.x && piece.z === target.z)!;
    const position = { x: beam.x, y: beam.y + 2.3, z: beam.z };
    await waitForStableProjection(page, position);
    const point = await aimRemoval(page, material === 'wood' ? 'Wood beam' : 'Metal beam', `piece:${beam.id}`, position);
    expect(point).not.toBeNull();
    await expect(page.locator('#removeStatus')).toHaveText('Remove supported floors before this piece');
    await tapAt(page, layout, point!);
    await expect(page.locator('#removeStatus')).toHaveText('Remove supported floors before this piece');
    const denied = await saveWhilePaused(page, layout);
    expect(denied.structures).toEqual(afterFloor.structures);
    expect(denied.resources).toEqual(afterFloor.resources);
  } finally {
    await context.close();
  }
});
}

for (const layout of [layouts[0], layouts[2]]) for (const upperKind of ['wall', 'porchRailing'] as const) {
test(`a supported upper floor and ${upperKind} prevent removing their supports: ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
  test.setTimeout(150000);
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
    hasTouch: layout.touch, isMobile: layout.touch });
  const page = await context.newPage();
  try {
  await startFixture(page, layout, 0, true);
  const save = await saveWhilePaused(page, layout);
  const fixture = await page.evaluate(async ({ data, upperKind }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const world = new World(data.seed);
    world.restore(data.terrain);
    let site: { x: number; y: number; z: number } | null = null;
    for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
      const y = Math.round(world.heightAt(x, z) * 4) / 4;
      if (y <= 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 16)
        || [-1, 0, 1, 4].some(dz => Math.abs(world.heightAt(x, z + dz) - y) > 0.3)) continue;
      site = { x, y, z };
    }
    if (!site) throw new Error('No flat structural support test site');
    world.updateChunks(site.x, site.z, true);
    data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
      .filter(object => object.userData.resourceId).map(object => String(object.userData.resourceId))])];
    data.structures = [
      { id: 'support-north', kind: 'wall', x: site.x, y: site.y, z: site.z - 1, level: 0, rotation: 0, open: false },
      { id: 'support-south', kind: 'wall', x: site.x, y: site.y, z: site.z + 1, level: 0, rotation: 0, open: false },
      { id: 'supported-upper', kind: 'floor', x: site.x, y: site.y + 2.4, z: site.z, level: 1, rotation: 0, open: false },
      { id: 'upper-wall', kind: upperKind, x: site.x, y: site.y + 2.4, z: site.z - 1, level: 1, rotation: 0, open: false },
    ];
    data.autoRoof = false;
    data.player = { x: site.x, y: world.heightAt(site.x, site.z + 4), z: site.z + 4 };
    data.planetPositions!.player = planetPositionToGeographic(data.player.x, data.player.z, data.player.y);
    data.npc = { x: site.x + 100, z: site.z + 100 };
    data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
    data.vehicle = { ...data.vehicle, x: site.x + 110, z: site.z + 110 };
    data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
    for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
      if (worker) Object.assign(worker, { x: site.x + 120 + index * 2, z: site.z + 120, order: 'stay' });
    }
    world.dispose();
    return { data, site };
  }, { data: save, upperKind });
  await writeSave(page, fixture.data);
  await reloadGame(page, layout);
  await enterRemoveFromHub(page, layout);
  const wall = { x: fixture.site.x, y: fixture.site.y + 1, z: fixture.site.z + 1 };
  await waitForStableProjection(page, wall);
  let point = await aimRemoval(page, 'Wood wall', 'piece:support-south', wall, layout.touch);
  expect(point).not.toBeNull();
  await expect(page.locator('#removeStatus')).toHaveText('Remove supported floors before this piece');
  await tapAt(page, layout, point!);
  await expect(page.locator('#removeStatus')).toHaveText('Remove supported floors before this piece');
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('supported-wall.png') });
  const denied = await saveWhilePaused(page, layout);
  expect(denied.structures).toEqual(fixture.data.structures);
  expect(denied.resources).toEqual(fixture.data.resources);
  await press(page, layout, '#resumeGame');
  const floor = { x: fixture.site.x, y: fixture.site.y + 2.45, z: fixture.site.z };
  await waitForStableProjection(page, floor);
  point = await aimRemoval(page, 'Wood floor', 'piece:supported-upper', floor, layout.touch);
  expect(point).not.toBeNull();
  const edgeRefusal = upperKind === 'wall' ? 'Remove supported walls before this piece' : 'Remove supported edges before this piece';
  await expect(page.locator('#removeStatus')).toHaveText(edgeRefusal);
  await tapAt(page, layout, point!);
  await expect(page.locator('#removeStatus')).toHaveText(edgeRefusal);
  const upperWall = { x: fixture.site.x, y: fixture.site.y + (upperKind === 'wall' ? 3.4 : 3.0), z: fixture.site.z - 1 };
  await waitForStableProjection(page, upperWall);
  point = await aimRemoval(page, upperKind === 'wall' ? 'Wood wall' : 'Porch railing', 'piece:upper-wall', upperWall, layout.touch);
  expect(point).not.toBeNull();
  await tapAt(page, layout, point!);
  await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
  await waitForStableProjection(page, floor);
  point = await aimRemoval(page, 'Wood floor', 'piece:supported-upper', floor, layout.touch);
  expect(point).not.toBeNull();
  await tapAt(page, layout, point!);
  await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
  const afterFloor = await saveWhilePaused(page, layout);
  expect(afterFloor.structures!.some(piece => piece.id === 'supported-upper')).toBe(false);
  expect(afterFloor.resources.wood).toBe(fixture.data.resources.wood + 2);
  await reloadGame(page, layout);
  await enterRemoveFromHub(page, layout);
  await waitForStableProjection(page, wall);
  point = await aimRemoval(page, 'Wood wall', 'piece:support-south', wall, layout.touch);
  expect(point).not.toBeNull();
  await expect(page.locator('#removeStatus')).toHaveText('Click or tap to remove');
  await tapAt(page, layout, point!);
  await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
  const afterWall = await saveWhilePaused(page, layout);
  expect(afterWall.structures!.some(piece => piece.id === 'support-south')).toBe(false);
  expect(afterWall.resources.wood).toBe(fixture.data.resources.wood + 3);
  } finally { await context.close(); }
});
}

for (const layout of [layouts[0], layouts[2]]) {
test(`Interact never excavates a supporting floor: ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
    hasTouch: layout.touch, isMobile: layout.touch });
  const page = await context.newPage();
  try {
    await startFixture(page, layout, 0, true);
    const save = await saveWhilePaused(page, layout);
    const fixture = await page.evaluate(async data => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      const world = new World(data.seed);
      world.restore(data.terrain);
      let site: { x: number; z: number } | undefined;
      for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
        if (world.heightAt(x, z) > 1 && (!data.serviceStation || Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) > 16)) {
          site = { x, z };
        }
      }
      if (!site) throw new Error('No dry ground away from the station');
      const { x, z } = site;
      const y = world.heightAt(x, z);
      data.structures = [{ id: 'ground-floor', kind: 'floor', x, y, z, level: 0, rotation: 0, open: false }];
      data.player = { x, y: y + 0.18, z };
      data.planetPositions!.player = planetPositionToGeographic(x, z, y + 0.18);
      data.npc = { x: x + 100, z: z + 100 };
      data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
      data.vehicle = { ...data.vehicle, x: x + 110, z: z + 110 };
      data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
      for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
        if (worker) Object.assign(worker, { x: x + 120 + index * 2, z: z + 120, order: 'stay' });
      }
      world.dispose();
      return data;
    }, save);
    await writeSave(page, fixture);
    await reloadGame(page, layout);
    if (layout.touch) await press(page, layout, '#actionB');
    else await page.keyboard.press('e');
    await expect(page.locator('#toast')).toHaveText('Nothing to interact with');
    const after = await saveWhilePaused(page, layout);
    expect(after.terrain).toEqual(fixture.terrain);
    expect(after.structures).toEqual(fixture.structures);
  } finally { await context.close(); }
});
}

for (const layout of [layouts[0], layouts[2]]) for (const kind of ['woodLadder', 'stairs'] as const) {
test(`an elevated ${kind} protects its supporting floor: ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
  test.setTimeout(150000);
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
    hasTouch: layout.touch, isMobile: layout.touch });
  const page = await context.newPage();
  try {
    await startFixture(page, layout, 0, true);
    const save = await saveWhilePaused(page, layout);
    const fixture = await page.evaluate(async ({ data, kind }) => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      const world = new World(data.seed);
      world.restore(data.terrain);
      let site: { x: number; y: number; z: number } | null = null;
      for (let x = -30; x <= 30 && !site; x += 2) for (let z = -30; z <= 30 && !site; z += 2) {
        const y = Math.round(world.heightAt(x, z) * 4) / 4;
        if (y <= 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 16)
          || [-1, 0, 1, 4].some(dz => Math.abs(world.heightAt(x, z + dz) - y) > 0.3)) continue;
        site = { x, y, z };
      }
      if (!site) throw new Error('No flat structural support test site');
      world.updateChunks(site.x, site.z, true);
      data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children
        .filter(object => object.userData.resourceId).map(object => String(object.userData.resourceId))])];
      data.structures = [
        { id: 'north', kind: 'wall', x: site.x, y: site.y, z: site.z - 1, level: 0, rotation: 0, open: false },
        { id: 'south', kind: 'wall', x: site.x, y: site.y, z: site.z + 1, level: 0, rotation: 0, open: false },
        { id: 'upper', kind: 'floor', x: site.x, y: site.y + 2.4, z: site.z, level: 1, rotation: 0, open: false },
        { id: 'upper-ascent', kind, x: site.x, y: site.y + 2.4, z: site.z, level: 1, rotation: 0, open: false },
      ];
      data.autoRoof = false;
      data.player = { x: site.x, y: world.heightAt(site.x, site.z + 4), z: site.z + 4 };
      data.planetPositions!.player = planetPositionToGeographic(data.player.x, data.player.z, data.player.y);
      data.npc = { x: site.x + 100, z: site.z + 100 };
      data.planetPositions!.npc = planetPositionToGeographic(data.npc.x, data.npc.z);
      data.vehicle = { ...data.vehicle, x: site.x + 110, z: site.z + 110 };
      data.planetPositions!.vehicle = planetPositionToGeographic(data.vehicle.x, data.vehicle.z);
      for (const [index, worker] of [data.autonomousNpc, data.secondSurvivor, ...(data.additionalWorkers ?? [])].entries()) {
        if (worker) Object.assign(worker, { x: site.x + 120 + index * 2, z: site.z + 120, order: 'stay' });
      }
      world.dispose();
      return { data, site };
    }, { data: save, kind });
    await writeSave(page, fixture.data);
    await reloadGame(page, layout);
    await enterRemoveFromHub(page, layout);
    const floor = { x: fixture.site.x, y: fixture.site.y + 2.45, z: fixture.site.z };
    await waitForStableProjection(page, floor);
    let point = await aimRemoval(page, 'Wood floor', 'piece:upper', floor, layout.touch);
    expect(point).not.toBeNull();
    const refusal = kind === 'woodLadder' ? 'Remove the ladder before its supporting floor'
      : 'Remove the stairs before their supporting floor';
    await expect(page.locator('#removeStatus')).toHaveText(refusal);
    await tapAt(page, layout, point!);
    await expect(page.locator('#removeStatus')).toHaveText(refusal);
    const denied = await saveWhilePaused(page, layout);
    expect(denied.structures).toEqual(fixture.data.structures);
    expect(denied.resources).toEqual(fixture.data.resources);
    await press(page, layout, '#resumeGame');
    const ascent = { x: fixture.site.x, y: fixture.site.y + 3.6, z: fixture.site.z };
    await waitForStableProjection(page, ascent);
    point = await aimRemoval(page, kind === 'woodLadder' ? 'Wood ladder' : 'Wood stairs', 'piece:upper-ascent', ascent, layout.touch);
    expect(point).not.toBeNull();
    await tapAt(page, layout, point!);
    await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
    await waitForStableProjection(page, floor);
    point = await aimRemoval(page, 'Wood floor', 'piece:upper', floor, layout.touch);
    expect(point).not.toBeNull();
    await tapAt(page, layout, point!);
    await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
    const after = await saveWhilePaused(page, layout);
    expect(after.structures!.some(piece => piece.id === 'upper' || piece.id === 'upper-ascent')).toBe(false);
    expect(after.resources.wood).toBe(fixture.data.resources.wood + (kind === 'woodLadder' ? 3 : 2));
    await reloadGame(page, layout);
    expect((await saveWhilePaused(page, layout)).structures).toEqual(after.structures);
  } finally { await context.close(); }
});
}

async function aimPaint(page: Page, key: string, position: { x: number; y: number; z: number }, touch = false) {
  return page.evaluate(({ key, position, touch }) => {
    const debug = window as unknown as { __newDawnState(): Debug;
      __newDawnProject(p: { x: number; y: number; z: number }): Point };
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    const center = debug.__newDawnProject(position);
    for (let radius = 0; radius <= 168; radius += 8) {
      for (let dy = -radius; dy <= radius; dy += 8) for (let dx = -radius; dx <= radius; dx += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = center.x + dx, y = center.y + dy;
        if (x < 2 || x >= innerWidth - 2 || y < 2 || y >= innerHeight - 2
          || document.elementFromPoint(x, y) !== canvas) continue;
        if (touch && [[-20, 0], [20, 0], [0, -20], [0, 20]].some(([ox, oy]) =>
          document.elementFromPoint(x + ox, y + oy) !== canvas)) continue;
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        const target = debug.__newDawnState().paintTarget;
        if (target === key || (key.endsWith(':') && target?.startsWith(key))) return { x, y };
      }
    }
    return null;
  }, { key, position, touch });
}

async function dragCamera(page: Page, layout: Layout, point: Point, button: 'left' | 'right' = 'right', dx = 45, dy = 20) {
  if (!layout.touch) {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down({ button });
    await page.mouse.move(point.x + dx, point.y + dy, { steps: 5 });
    await page.mouse.up({ button });
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: point.x + dx, y: point.y + dy, id: 1 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function cancelTouch(page: Page, point: Point) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function concurrentUiTouch(page: Page, point: Point, canvasFirst: boolean) {
  const box = await page.locator('#jumpButton').boundingBox();
  if (!box) throw new Error('Jump is not visible');
  const ui = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const first = canvasFirst ? point : ui;
  const second = canvasFirst ? ui : point;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...first, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ ...first, id: 1 }, { ...second, id: 2 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...ui, id: canvasFirst ? 2 : 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function moveToward(page: Page, layout: Layout, target: { x: number; z: number }, milliseconds: number) {
  const current = await state(page);
  const dx = target.x - current.player.x, dz = target.z - current.player.z;
  const x = dx * Math.cos(current.cameraAngle) - dz * Math.sin(current.cameraAngle);
  const y = dx * Math.sin(current.cameraAngle) + dz * Math.cos(current.cameraAngle);
  if (layout.touch) {
    const box = await page.locator('#joystick').boundingBox();
    if (!box) throw new Error('Joystick is not visible');
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const length = Math.hypot(x, y);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
        touchPoints: [{ x: center.x + x / length * 37, y: center.y + y / length * 37, id: 1 }] });
      await page.waitForTimeout(milliseconds);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await cdp.detach(); }
    return;
  }
  const largest = Math.max(Math.abs(x), Math.abs(y));
  const keys = [...(Math.abs(x) > largest * 0.4 ? [x > 0 ? 'd' : 'a'] : []),
    ...(Math.abs(y) > largest * 0.4 ? [y > 0 ? 's' : 'w'] : [])];
  for (const key of keys) await page.keyboard.down(key);
  await page.waitForTimeout(milliseconds);
  for (const key of keys) await page.keyboard.up(key);
}

async function walkTo(page: Page, layout: Layout, target: { x: number; z: number }, tolerance = 1.05) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const player = (await state(page)).player;
    const distance = Math.hypot(target.x - player.x, target.z - player.z);
    if (distance < tolerance) return;
    await moveToward(page, layout, target, Math.min(250, Math.max(75, distance * 190)));
  }
  throw new Error(`Could not walk to ${target.x.toFixed(1)},${target.z.toFixed(1)}`);
}

async function closeBuild(page: Page, layout: Layout) {
  if (layout.touch) await press(page, layout, '#actionB');
  else await page.keyboard.press('Escape');
}

async function interact(page: Page, layout: Layout) {
  if (layout.touch) await press(page, layout, '#actionB');
  else await page.keyboard.press('e');
}

for (const layout of layouts) {
  test(`metal door builds, opens and survives reload in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 8, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="doorframe"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === 'doorframe')).toBe(true);
      const frameSave = await saveWhilePaused(page, layout);
      const frame = frameSave.structures!.find(piece => piece.kind === 'doorframe')!;
      frameSave.npc = { x: frame.x + 30, z: frame.z + 30 };
      frameSave.planetPositions!.npc = planetPositionToGeographic(frameSave.npc.x, frameSave.npc.z, frame.y);
      const frameTrees = (await state(page)).trees.filter(tree => Math.hypot(tree.x - frame.x, tree.z - frame.z) < 12).map(tree => tree.id);
      frameSave.depleted = [...new Set([...(frameSave.depleted ?? []), ...frameTrees])];
      await writeSave(page, frameSave);
      await reloadGame(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="metalDoor"]');
      let doorPoint = await findPlacement(page, 2.5, 5.5, layout.touch, undefined, frame);
      for (const dx of [100, -200, 200, -100]) {
        if (doorPoint) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        doorPoint = await findPlacement(page, 2.5, 5.5, layout.touch, undefined, frame);
      }
      expect(doorPoint).not.toBeNull();
      await aimAndPlace(page, layout, doorPoint!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === 'metalDoor')).toBe(true);
      const built = await saveWhilePaused(page, layout);
      const door = built.structures!.find(piece => piece.kind === 'metalDoor')!;
      expect(door).toMatchObject({ x: frame.x, z: frame.z, rotation: frame.rotation, open: false });
      expect(built.ingots.iron).toBe(4);
      const nearbyTrees = (await state(page)).trees.filter(tree => Math.hypot(tree.x - door.x, tree.z - door.z) < 12).map(tree => tree.id);
      built.depleted = [...new Set([...(built.depleted ?? []), ...nearbyTrees])];
      const side = door.rotation === 0 ? { x: 0, z: 1.8 } : { x: 1.8, z: 0 };
      relocate(built, { x: door.x + side.x, y: door.y, z: door.z + side.z });
      await writeSave(page, built);
      await reloadGame(page, layout);
      await expect(page.locator('#actionB span')).toHaveText('Interact');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('metal-door-closed.png') });
      await interact(page, layout);
      await expect.poll(async () => (await readSave(page)).structures!.find(piece => piece.id === door.id)?.open).toBe(true);
      await reloadGame(page, layout);
      expect((await readSave(page)).structures!.find(piece => piece.id === door.id)?.open).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('metal-door-open.png') });
      await moveToward(page, layout, { x: door.x - side.x, z: door.z - side.z }, 1400);
      const crossed = (await state(page)).player;
      expect((crossed.x - door.x) * side.x + (crossed.z - door.z) * side.z).toBeLessThan(0);
      const afterCrossing = await saveWhilePaused(page, layout);
      const leafStart = pieceOffset(door.rotation, -1.8, -0.7);
      const leafGoal = pieceOffset(door.rotation, 0.1, -0.7);
      relocate(afterCrossing, { x: door.x + leafStart.x, y: door.y, z: door.z + leafStart.z });
      await writeSave(page, afterCrossing);
      await reloadGame(page, layout);
      const beforeLeaf = (await state(page)).player;
      await moveToward(page, layout, { x: door.x + leafGoal.x, z: door.z + leafGoal.z }, 1100);
      const atLeaf = (await state(page)).player;
      const along = door.rotation === 0 ? atLeaf.x - door.x : door.z - atLeaf.z;
      expect(along).toBeLessThan(-0.9);
      expect(Math.hypot(atLeaf.x - beforeLeaf.x, atLeaf.z - beforeLeaf.z)).toBeGreaterThan(0.2);
      const afterLeaf = await saveWhilePaused(page, layout);
      relocate(afterLeaf, { x: door.x + side.x, y: door.y, z: door.z + side.z });
      afterLeaf.wildlife = [{ id: 'sheep-0', species: 'sheep', x: door.x, z: door.z,
        homeX: door.x, homeZ: door.z, heading: 0, health: 3, behavior: 'rest', decisionTimer: 60, attackTimer: 0, decisions: 0 }];
      await writeSave(page, afterLeaf);
      await reloadGame(page, layout);
      await interact(page, layout);
      await expect(page.locator('#toast')).toHaveText('Keep the door swing clear');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('animal-blocks-door.png') });
      expect((await readSave(page)).structures!.find(piece => piece.id === door.id)?.open).toBe(true);
      const afterAnimal = await saveWhilePaused(page, layout);
      afterAnimal.wildlife = [];
      await writeSave(page, afterAnimal);
      await reloadGame(page, layout);
      await interact(page, layout);
      await expect.poll(async () => (await readSave(page)).structures!.find(piece => piece.id === door.id)?.open).toBe(false);
      if (layout.name === 'portrait') {
        const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
          const frames: number[] = [];
          let start = 0, previous = 0;
          const next = (now: number) => {
            if (!start) start = now;
            if (previous) frames.push(now - previous);
            previous = now;
            if (now - start < 5000) return requestAnimationFrame(next);
            const sorted = [...frames].sort((a, b) => a - b);
            resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
              over50: frames.filter(frame => frame > 50).length });
          };
          requestAnimationFrame(next);
        }));
        console.log('Metal door frame sample:', JSON.stringify(sample));
      }
      await press(page, layout, '#toolHubButton');
      await press(page, layout, '[data-hub="paint"]');
      await press(page, layout, '[data-paint="blue"]');
      const position = { x: door.x, y: door.y + 1, z: door.z };
      let paintPoint = await aimPaint(page, `piece:${door.id}`, position, layout.touch);
      for (const dx of [100, -200, 200, -100]) {
        if (paintPoint) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        paintPoint = await aimPaint(page, `piece:${door.id}`, position, layout.touch);
      }
      expect(paintPoint).not.toBeNull();
      await tapAt(page, layout, paintPoint!);
      await expect.poll(async () => (await readSave(page)).paint?.find(value => value.pieceId === door.id)?.wholeColor).toBe('#557d91');
      await press(page, layout, '#paintExit');
      await enterRemoveFromHub(page, layout);
      let removePoint = await aimRemoval(page, 'Metal door', `piece:${door.id}`, position, layout.touch);
      for (const dx of [100, -200, 200, -100]) {
        if (removePoint) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        removePoint = await aimRemoval(page, 'Metal door', `piece:${door.id}`, position, layout.touch);
      }
      expect(removePoint).not.toBeNull();
      await tapAt(page, layout, removePoint!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.id === door.id)).toBe(false);
      expect((await readSave(page)).ingots.iron).toBe(6);
      expect((await readSave(page)).structures?.some(piece => piece.id === frame.id)).toBe(true);
    } finally { await context.close(); }
  });

  test(`reinforced window builds, reloads and returns materials in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 4, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="windowframe"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === 'windowframe')).toBe(true);
      const frameSave = await saveWhilePaused(page, layout);
      const frame = frameSave.structures!.find(piece => piece.kind === 'windowframe')!;
      frameSave.npc = { x: frame.x + 30, z: frame.z + 30 };
      frameSave.planetPositions!.npc = planetPositionToGeographic(frameSave.npc.x, frameSave.npc.z, frame.y);
      const frameTrees = (await state(page)).trees.filter(tree => Math.hypot(tree.x - frame.x, tree.z - frame.z) < 12).map(tree => tree.id);
      frameSave.depleted = [...new Set([...(frameSave.depleted ?? []), ...frameTrees])];
      await writeSave(page, frameSave);
      await reloadGame(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="reinforcedWindow"]');
      let point = await findPlacement(page, 2.5, 5.5, layout.touch, undefined, frame);
      for (const dx of [100, -200, 200, -100]) {
        if (point) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        point = await findPlacement(page, 2.5, 5.5, layout.touch, undefined, frame);
      }
      expect(point).not.toBeNull();
      await aimAndPlace(page, layout, point!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === 'reinforcedWindow')).toBe(true);
      const built = await saveWhilePaused(page, layout);
      const window = built.structures!.find(piece => piece.kind === 'reinforcedWindow')!;
      expect(window).toMatchObject({ x: frame.x, z: frame.z, rotation: frame.rotation });
      expect(built.ingots).toMatchObject({ iron: 2, glass: 0 });
      await reloadGame(page, layout);
      expect((await readSave(page)).structures!.some(piece => piece.id === window.id)).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('reinforced-window.png') });
      await enterRemoveFromHub(page, layout);
      const position = { x: window.x, y: window.y + 1.43, z: window.z };
      let removalPoint = await aimRemoval(page, 'Reinforced window', `piece:${window.id}`, position, layout.touch);
      for (const dx of [100, -200, 200, -100]) {
        if (removalPoint) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        removalPoint = await aimRemoval(page, 'Reinforced window', `piece:${window.id}`, position, layout.touch);
      }
      expect(removalPoint).not.toBeNull();
      await tapAt(page, layout, removalPoint!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.id === window.id)).toBe(false);
      const removed = await readSave(page);
      expect(removed.ingots).toMatchObject({ iron: 3, glass: 1 });
      expect(removed.structures?.some(piece => piece.id === frame.id)).toBe(true);
    } finally { await context.close(); }
  });

  test(`furniture uses supported floors, saves, paints and removes in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 0, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="floor"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === 'floor')).toBe(true);
      const base = await saveWhilePaused(page, layout);
      const floor = base.structures!.find(piece => piece.kind === 'floor')!;
      expect(base.resources.wood).toBe(38);
      await reloadGame(page, layout);
      for (const item of [
        { kind: 'woodTable', name: 'Wood table', cost: 4, refund: 2, height: 0.91 },
        { kind: 'woodBench', name: 'Wood bench', cost: 2, refund: 1, height: 0.66 },
      ]) {
        const before = await readSave(page);
        await press(page, layout, '[data-tool="build"]');
        await press(page, layout, `[data-building="${item.kind}"]`);
        await press(page, layout, '#rotateBuild');
        const point = await findPlacement(page, 2.5, 5.5, layout.touch, undefined, floor);
        expect(point).not.toBeNull();
        await aimAndPlace(page, layout, point!);
        await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === item.kind)).toBe(true);
        const built = await saveWhilePaused(page, layout);
        const furniture = built.structures!.find(piece => piece.kind === item.kind)!;
        expect(furniture.rotation).toBe(1);
        expect(built.resources.wood).toBe(before.resources.wood - item.cost);
        await reloadGame(page, layout);
        expect((await readSave(page)).structures).toContainEqual(furniture);
        await page.waitForTimeout(1000);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath(`${item.kind}.png`) });
        if (layout.name === 'portrait' && item.kind === 'woodTable') {
          const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
            const frames: number[] = [];
            let start = 0, previous = 0;
            const next = (now: number) => {
              if (!start) start = now;
              if (previous) frames.push(now - previous);
              previous = now;
              if (now - start < 5000) return requestAnimationFrame(next);
              const sorted = [...frames].sort((a, b) => a - b);
              resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
                over50: frames.filter(frame => frame > 50).length });
            };
            requestAnimationFrame(next);
          }));
          console.log('Furniture frame sample:', JSON.stringify(sample));
        }
        if (!layout.touch) {
          const startingPoint = (await state(page)).player;
          await walkTo(page, layout, furniture, 0.45);
          await walkTo(page, layout, startingPoint, 0.8);
        }
        await press(page, layout, '#toolHubButton');
        await press(page, layout, '[data-hub="paint"]');
        await press(page, layout, '[data-paint="blue"]');
        const paintPoint = await aimPaint(page, `piece:${furniture.id}`, { x: furniture.x, y: furniture.y + item.height, z: furniture.z }, layout.touch);
        expect(paintPoint).not.toBeNull();
        await tapAt(page, layout, paintPoint!);
        await expect.poll(async () => (await readSave(page)).paint?.find(value => value.pieceId === furniture.id)?.wholeColor).toBe('#557d91');
        await press(page, layout, '#paintExit');
        await enterRemoveFromHub(page, layout);
        let removePoint = await aimRemoval(page, item.name, `piece:${furniture.id}`,
          { x: furniture.x, y: furniture.y + item.height, z: furniture.z }, layout.touch);
        for (const dx of [100, -200, 200, -100]) {
          if (removePoint) break;
          await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
          await page.waitForTimeout(500);
          removePoint = await aimRemoval(page, item.name, `piece:${furniture.id}`,
            { x: furniture.x, y: furniture.y + item.height, z: furniture.z }, layout.touch);
        }
        expect(removePoint).not.toBeNull();
        await tapAt(page, layout, removePoint!);
        await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.id === furniture.id)).toBe(false);
        expect((await readSave(page)).resources.wood).toBe(before.resources.wood - item.cost + item.refund);
        await press(page, layout, '#removeExit');
      }
    } finally { await context.close(); }
  });

  test(`tiles, reloads and removes a clay roof in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      const save = await saveWhilePaused(page, layout);
      const wall = save.structures!.find(piece => piece.kind === 'wall')!;
      const x = Math.round(wall.x / 2) * 2, z = Math.round(wall.z / 2) * 2;
      save.structures = [{ ...wall, id: 'tile-target', kind: 'roof', x, z, automatic: true,
        roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] } }];
      save.buildings = [];
      save.minerals!.clay = 2;
      save.minerals!.coal = 1;
      relocate(save, { x, y: wall.y, z: z + 4 });
      await writeSave(page, save);
      await reloadGame(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="floor"]');
      const point = await page.evaluate(({ x, z, touch }) => {
        const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
        for (let py = 8; py < innerHeight - (touch ? 59 : 8); py += 8) for (let px = 8; px < innerWidth - 8; px += 8) {
          if (document.elementFromPoint(px, py) !== canvas
            || (touch && document.elementFromPoint(px, py + 55) !== canvas)) continue;
          canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: px, clientY: py }));
          if (document.querySelector('#placementCoordinates')?.textContent?.startsWith(`Grid ${x}, ${z} · Level 0`)) return { x: px, y: py };
        }
        return null;
      }, { x, z, touch: layout.touch });
      expect(point, 'Roof cell can be aimed at').not.toBeNull();
      if (layout.touch) await page.touchscreen.tap(point!.x, point!.y + 55);
      else await page.mouse.move(point!.x, point!.y);
      await press(page, layout, '#roofControls summary');
      await press(page, layout, '#tileRoof');
      await expect.poll(async () => (await readSave(page)).structures![0].roofCover).toBe('clay');
      expect((await readSave(page)).minerals).toMatchObject({ clay: 0, coal: 0 });
      await closeBuild(page, layout);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('clay-roof.png') });
      await reloadGame(page, layout);
      expect((await readSave(page)).structures![0].roofCover).toBe('clay');
      await enterRemoveFromHub(page, layout);
      const target = await aimRemoval(page, 'Clay-tiled roof', 'piece:tile-target', { x, y: wall.y + 2.8, z });
      expect(target, 'Tiled roof is removable').not.toBeNull();
      await tapAt(page, layout, target!);
      await expect.poll(async () => (await readSave(page)).structures!.length).toBe(0);
      expect((await readSave(page)).minerals!.clay).toBe(1);
      await reloadGame(page, layout);
      expect((await readSave(page)).minerals!.clay).toBe(1);
    } finally { await context.close(); }
  });
  test(`new structural materials build, reload and demolish in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(300000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const stoneTextures = new Set<string>();
    page.on('response', response => {
      if (response.ok() && response.url().includes('station-concrete-')) stoneTextures.add(response.url().split('/').pop()!);
    });
    try {
      await startFixture(page, layout, 8);
      for (const item of [
        { kind: 'stoneFloor', name: 'Stone floor', resource: 'stone' as const, cost: 4, refund: 2, height: 0.1 },
        { kind: 'stoneWall', name: 'Stone wall', resource: 'stone' as const, cost: 4, refund: 2, height: 1 },
        { kind: 'halfWall', name: 'Wood half wall', resource: 'wood' as const, cost: 2, refund: 1, height: 0.55 },
        { kind: 'porchRailing', name: 'Porch railing', resource: 'wood' as const, cost: 2, refund: 1, height: 0.8 },
        { kind: 'woodFenceLow', name: 'Low wood fence', resource: 'wood' as const, cost: 2, refund: 1, height: 0.6 },
        { kind: 'woodFence', name: 'Tall wood fence', resource: 'wood' as const, cost: 4, refund: 2, height: 1 },
        { kind: 'metalFenceLow', name: 'Low metal fence', resource: 'iron' as const, cost: 2, refund: 1, height: 0.6 },
        { kind: 'metalFence', name: 'Tall metal fence', resource: 'iron' as const, cost: 4, refund: 2, height: 1 },
        { kind: 'stoneBarrierLow', name: 'Low stone boundary', resource: 'stone' as const, cost: 2, refund: 1, height: 0.6 },
        { kind: 'stoneBarrier', name: 'Tall stone boundary', resource: 'stone' as const, cost: 4, refund: 2, height: 1 },
      ]) {
        const before = await readSave(page);
        await press(page, layout, '[data-tool="build"]');
        await press(page, layout, `[data-building="${item.kind}"]`);
        const location = await findPlacement(page, 2.5, 5.5, layout.touch);
        expect(location).not.toBeNull();
        await aimAndPlace(page, layout, location!);
        await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === item.kind)).toBe(true);
        const built = await saveWhilePaused(page, layout);
        const piece = built.structures!.find(piece => piece.kind === item.kind)!;
        const quantity = (save: SaveData) => item.resource === 'iron' ? save.ingots!.iron : save.resources[item.resource];
        expect(quantity(built)).toBe(quantity(before) - item.cost);
        if (item.kind === 'stoneFloor') {
          await expect.poll(() => stoneTextures.has('station-concrete-color.jpg') && stoneTextures.has('station-concrete-normal.jpg')).toBe(true);
        }
        await reloadGame(page, layout);
        expect((await readSave(page)).structures).toContainEqual(piece);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath(`${item.kind}.png`) });
        if (item.kind === 'woodFence' && !layout.touch) {
          await page.waitForTimeout(1000);
          const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
            const frames: number[] = [];
            let start = 0, previous = 0;
            const next = (now: number) => {
              if (!start) start = now;
              if (previous) frames.push(now - previous);
              previous = now;
              if (now - start < 5000) requestAnimationFrame(next);
              else {
                const sorted = [...frames].sort((a, b) => a - b);
                resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
                  over50: frames.filter(frame => frame > 50).length });
              }
            };
            requestAnimationFrame(next);
          }));
          console.log('Fence frame sample:', JSON.stringify(sample));
        }
        await press(page, layout, '#toolHubButton');
        await press(page, layout, '[data-hub="paint"]');
        await press(page, layout, '[data-paint="blue"]');
        const paintPosition = { x: piece.x, y: piece.y + item.height, z: piece.z };
        let paintPoint = await aimPaint(page, `piece:${piece.id}`, paintPosition, layout.touch);
        for (const dx of [100, -200, 200, -100]) {
          if (paintPoint) break;
          await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
          await page.waitForTimeout(500);
          paintPoint = await aimPaint(page, `piece:${piece.id}`, paintPosition, layout.touch);
        }
        expect(paintPoint).not.toBeNull();
        await tapAt(page, layout, paintPoint!);
        await expect.poll(async () => (await readSave(page)).paint?.find(value => value.pieceId === piece.id)?.wholeColor).toBe('#557d91');
        await press(page, layout, '#paintExit');
        await enterRemoveFromHub(page, layout);
        let point = await aimRemoval(page, item.name, `piece:${piece.id}`, { x: piece.x, y: piece.y + item.height, z: piece.z }, layout.touch);
        for (const dx of [100, -200, 200, -100]) {
          if (point) break;
          await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
          await page.waitForTimeout(500);
          point = await aimRemoval(page, item.name, `piece:${piece.id}`, { x: piece.x, y: piece.y + item.height, z: piece.z }, layout.touch);
        }
        expect(point).not.toBeNull();
        await tapAt(page, layout, point!);
        await expect.poll(async () => (await readSave(page)).structures?.some(value => value.id === piece.id)).toBe(false);
        expect(quantity(await readSave(page))).toBe(quantity(before) - item.cost + item.refund);
        await press(page, layout, '#removeExit');
      }
    } finally { await context.close(); }
  });

  for (const kind of ['woodGate', 'metalGate'] as const) {
    test(`${kind} builds, swings safely and survives reload in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
      test.setTimeout(120000);
      const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
        hasTouch: layout.touch, isMobile: layout.touch });
      const page = await context.newPage();
      try {
        await startFixture(page, layout, 8, true);
        const before = await readSave(page);
        await press(page, layout, '[data-tool="build"]');
        await press(page, layout, `[data-building="${kind}"]`);
        const location = await findPlacement(page, 2.5, 5.5, layout.touch);
        expect(location).not.toBeNull();
        await aimAndPlace(page, layout, location!);
        await expect.poll(async () => (await readSave(page)).structures?.some(piece => piece.kind === kind)).toBe(true);
        const built = await saveWhilePaused(page, layout);
        const gate = built.structures!.find(piece => piece.kind === kind)!;
        expect(kind === 'woodGate' ? built.resources.wood : built.ingots!.iron)
          .toBe((kind === 'woodGate' ? before.resources.wood : before.ingots!.iron) - 4);
        expect(gate.open).toBe(false);
        const nearbyTrees = (await state(page)).trees
          .filter(tree => Math.hypot(tree.x - gate.x, tree.z - gate.z) < 12).map(tree => tree.id);
        built.depleted = [...new Set([...(built.depleted ?? []), ...nearbyTrees])];
        const side = gate.rotation === 0 ? { x: 0, z: 1.8 } : { x: 1.8, z: 0 };
        relocate(built, { x: gate.x + side.x, y: gate.y, z: gate.z + side.z });
        await writeSave(page, built);
        await reloadGame(page, layout);
        await expect(page.locator('#actionB span')).toHaveText('Open gate');
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath(`${kind}-closed.png`) });
        await interact(page, layout);
        await expect.poll(async () => (await readSave(page)).structures!.find(piece => piece.id === gate.id)?.open).toBe(true);
        await reloadGame(page, layout);
        await expect(page.locator('#actionB span')).toHaveText('Close gate');
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath(`${kind}-open.png`) });
        if (kind === 'metalGate' && layout.name === 'portrait') {
          const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
            const frames: number[] = [];
            let start = 0, previous = 0;
            const next = (now: number) => {
              if (!start) start = now;
              if (previous) frames.push(now - previous);
              previous = now;
              if (now - start < 5000) requestAnimationFrame(next);
              else {
                const sorted = [...frames].sort((a, b) => a - b);
                resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
                  over50: frames.filter(frame => frame > 50).length });
              }
            };
            requestAnimationFrame(next);
          }));
          console.log('Open gate frame sample:', JSON.stringify(sample));
        }
        await moveToward(page, layout, { x: gate.x - side.x, z: gate.z - side.z }, 1400);
        const crossed = (await state(page)).player;
        expect((crossed.x - gate.x) * side.x + (crossed.z - gate.z) * side.z).toBeLessThan(0);
        await walkTo(page, layout, { x: gate.x + side.x, z: gate.z + side.z });
        await interact(page, layout);
        await expect.poll(async () => (await readSave(page)).structures!.find(piece => piece.id === gate.id)?.open).toBe(false);

        const occupied = await readSave(page);
        relocate(occupied, { x: gate.x - side.x / 2, y: gate.y, z: gate.z - side.z / 2 });
        await writeSave(page, occupied);
        await reloadGame(page, layout);
        await interact(page, layout);
        await expect(page.locator('#toast')).toHaveText('Keep the gate swing clear');
        expect((await readSave(page)).structures!.find(piece => piece.id === gate.id)?.open).toBe(false);
      } finally { await context.close(); }
    });
  }

  test(`whole-object paint, undo and legacy data in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      const save = await saveWhilePaused(page, layout);
      const wall = save.structures!.find(piece => piece.kind === 'wall')!;
      const neighbor = { ...wall, id: 'paint-neighbor', x: wall.x + 2 };
      save.structures!.push(neighbor);
      const legacy = { pieceId: wall.id, surface: 'front' as const, color: '#a94f43',
        strokes: [{ x: 0.5, y: 0.5, color: '#a94f43', size: 0.3 }] };
      save.paint = [legacy];
      relocate(save, { x: wall.x, y: wall.y, z: wall.z + 2 });
      await writeSave(page, save);
      await reloadGame(page, layout);
      await enterRemoveFromHub(page, layout);
      await press(page, layout, '#removeExit');
      await press(page, layout, '#toolHubButton');
      await press(page, layout, '[data-hub="paint"]');
      await press(page, layout, '[data-paint="blue"]');
      let point = await aimPaint(page, `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
      for (const dx of [100, -200, 200, -100]) {
        if (point) break;
        await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
        await page.waitForTimeout(500);
        point = await aimPaint(page, `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
      }
      expect(point).not.toBeNull();
      await tapAt(page, layout, point!);
      await expect.poll(async () => (await readSave(page)).paint?.find(paint => paint.pieceId === wall.id)?.wholeColor).toBe('#557d91');
      let updated = await readSave(page);
      expect(updated.paint!.find(paint => paint.pieceId === wall.id)?.strokes).toEqual(legacy.strokes);
      expect(updated.paint!.some(paint => paint.pieceId === neighbor.id)).toBe(false);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('painted-wall.png') });
      await press(page, layout, '#paintUndo');
      await expect.poll(async () => (await readSave(page)).paint).toEqual([legacy]);
      await tapAt(page, layout, point!);
      await expect.poll(async () => (await readSave(page)).paint?.[0]?.wholeColor).toBe('#557d91');
      await press(page, layout, '#paintPalette');
      await press(page, layout, '#paintErase');
      await tapAt(page, layout, point!);
      await expect.poll(async () => (await readSave(page)).paint?.[0]?.wholeColor).toBeNull();
      updated = await readSave(page);
      expect(updated.paint![0].strokes).toEqual(legacy.strokes);
      await reloadGame(page, layout);
      expect((await readSave(page)).paint).toEqual(updated.paint);
    } finally { await context.close(); }
  });

  test(`paint floor, roof and Storage without affecting other objects in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      const baseline = await saveWhilePaused(page, layout);
      const wall = baseline.structures!.find(piece => piece.kind === 'wall')!;
      const x = Math.round(wall.x / 2) * 2, z = Math.round(wall.z / 2) * 2;
      for (const kind of ['floor', 'roof', 'storage'] as const) {
        const save = structuredClone(baseline);
        save.paint = [];
        save.structures = kind === 'storage' ? [] : [{
          ...wall, id: 'paint-target', kind, x, z,
          ...(kind === 'roof' ? { automatic: true, roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] } as const } : {}),
        }];
        save.buildings = kind === 'storage'
          ? [{ kind: 'storage', x, y: wall.y, z, rotation: 0, charge: 0, contents: { ...emptyStock(), wood: 3 } },
            { kind: 'storage', x: x + 5, y: wall.y, z, rotation: 0, charge: 0 }] : [];
        relocate(save, { x, y: wall.y, z: z + 3 });
        await writeSave(page, save);
        await reloadGame(page, layout);
        await press(page, layout, '#toolHubButton');
        await press(page, layout, '[data-hub="paint"]');
        await press(page, layout, '[data-paint="green"]');
        const key = kind === 'storage' ? 'building:' : 'piece:paint-target';
        const position = { x, y: wall.y + (kind === 'roof' ? 2.8 : kind === 'floor' ? 0.15 : 0.9), z };
        let point = await aimPaint(page, key, position);
        for (const dx of [100, -200, 200, -100]) {
          if (point) break;
          await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
          await page.waitForTimeout(500);
          point = await aimPaint(page, key, position);
        }
        expect(point, `${kind} is visible and targetable`).not.toBeNull();
        await tapAt(page, layout, point!);
        const color = async () => {
          const current = await readSave(page);
          return kind === 'storage' ? current.buildings[0].paintColor : current.paint?.[0]?.wholeColor;
        };
        await expect.poll(color).toBe('#66805a');
        if (kind === 'storage') {
          expect((await readSave(page)).buildings[0].contents?.wood).toBe(3);
          expect((await readSave(page)).buildings[1].paintColor).toBeUndefined();
        }
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath(`painted-${kind}.png`) });
        await reloadGame(page, layout);
        expect(await color()).toBe('#66805a');
        if (kind === 'storage') {
          await press(page, layout, '#toolHubButton');
          await press(page, layout, '[data-hub="paint"]');
          await press(page, layout, '#paintErase');
          point = await aimPaint(page, key, position);
          for (const dx of [100, -200, 200, -100]) {
            if (point) break;
            await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
            await page.waitForTimeout(500);
            point = await aimPaint(page, key, position);
          }
          expect(point).not.toBeNull();
          await tapAt(page, layout, point!);
          await expect.poll(color).toBeUndefined();
          await press(page, layout, '#paintUndo');
          await expect.poll(color).toBe('#66805a');
          expect((await readSave(page)).buildings[0].contents?.wood).toBe(3);
        }
      }
    } finally { await context.close(); }
  });

  test(`persistent removal, stage saves and collision in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 0, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const location = await findPlacement(page, 2.5, 5.5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      const built = await saveWhilePaused(page, layout);
      const wall = built.structures!.find(piece => piece.kind === 'wall')!;
      expect(wall).toBeDefined();
      expect(built.resources.wood).toBe(38);
      expect((await state(page)).constructionStages).toContainEqual(expect.objectContaining({
        key: `piece:${wall.id}`, direction: 'build',
      }));
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('construction-stage.png') });
      built.resources = { wood: 113, stone: 2, food: 2, water: 2 };
      built.ingots = { iron: 0, copper: 0, glass: 0 };
      built.needs = { hunger: 50, thirst: 50 };
      built.serviceStation!.part = 'carried';
      built.serviceStation!.discovered = true;
      relocate(built, { x: wall.x, y: wall.y, z: wall.z + 1.1 });
      await writeSave(page, built);
      await reloadGame(page, layout);
      expect((await state(page)).constructionStages).toEqual([]);

      // Enter without ever choosing a construction type.
      await press(page, layout, '[data-tool="build"]');
      await expect(page.locator('#buildRemove, #removeModePlacement, #removePiece')).toHaveCount(0);
      await press(page, layout, '#closeBuild');
      await enterRemoveFromHub(page, layout);
      let point = await aimRemoval(page, 'Wood wall', `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
      expect(point).not.toBeNull();
      await expect(page.locator('#removeStatus')).toHaveText('Free space in Pack for returned materials');
      await tapAt(page, layout, point!);
      await expect(page.locator('#removeStatus')).toHaveText('Free space in Pack for returned materials');
      expect((await readSave(page)).structures!.some(piece => piece.id === wall.id)).toBe(true);
      if (layout.touch) {
        await press(page, layout, '#actionA');
        await press(page, layout, '#weaponButton');
      }
      await press(page, layout, '#toolHubButton');
      await press(page, layout, '#inventoryButton');
      await expect(page.locator('#packCapacity')).toContainText('120/120');
      await press(page, layout, '#eatFood');
      await expect(page.locator('#packCapacity')).toContainText('119/120');
      await press(page, layout, '#closeCraft');
      point = await aimRemoval(page, 'Wood wall', `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
      expect(point).not.toBeNull();
      await dragCamera(page, layout, point!);
      await page.waitForTimeout(200);
      expect((await readSave(page)).structures!.some(piece => piece.id === wall.id)).toBe(true);
      await press(page, layout, '#removeToolbar strong');
      expect((await readSave(page)).structures!.some(piece => piece.id === wall.id)).toBe(true);
      point = await aimRemoval(page, 'Wood wall', `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
      expect(point).not.toBeNull();
      if (layout.touch) await cancelTouch(page, point!);
      else await dragCamera(page, layout, point!, 'left');
      await page.waitForTimeout(100);
      expect((await readSave(page)).structures!.some(piece => piece.id === wall.id)).toBe(true);

      if (layout.touch) {
        for (const selector of ['#jumpButton', '#actionA', '#actionB', '#weaponButton']) {
          await expect(page.locator(selector)).toBeVisible();
        }
        for (const canvasFirst of [false, true]) {
          point = await aimRemoval(page, 'Wood wall', `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z });
          expect(point).not.toBeNull();
          await concurrentUiTouch(page, point!, canvasFirst);
          await page.waitForTimeout(100);
          expect((await readSave(page)).structures!.some(piece => piece.id === wall.id)).toBe(true);
          await expect.poll(async () => (await state(page)).grounded, { timeout: 5000 }).toBe(true);
        }
        await press(page, layout, '#jumpButton');
        await expect.poll(async () => (await state(page)).grounded).toBe(false);
        await expect.poll(async () => (await state(page)).grounded, { timeout: 5000 }).toBe(true);
        await press(page, layout, '#actionB');
        await expect(page.locator('#removeToolbar')).toBeHidden();
        await enterRemoveFromHub(page, layout);
      }

      await press(page, layout, '#toolHubButton');
      await press(page, layout, '#toolHubRemove');
      await expect(page.locator('#removeToolbar')).toBeHidden();
      await enterRemoveFromHub(page, layout);
      await moveToward(page, layout, { x: wall.x, z: wall.z - 2 }, 450);
      expect((await state(page)).player.z).toBeGreaterThan(wall.z + 0.3);
      const before = await saveWhilePaused(page, layout);
      await press(page, layout, '#resumeGame');
      await waitForStableProjection(page, { x: wall.x, y: wall.y + 1, z: wall.z });
      point = await aimRemoval(page, 'Wood wall', `piece:${wall.id}`, { x: wall.x, y: wall.y + 1, z: wall.z }, layout.touch);
      expect(point).not.toBeNull();
      await tapAt(page, layout, point!);
      await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
      expect((await state(page)).removal.active).toBe(true);
      const removed = await saveWhilePaused(page, layout);
      expect(removed.structures!.some(piece => piece.id === wall.id)).toBe(false);
      expect(removed.resources.wood).toBe(before.resources.wood + 1);
      expect(removed.serviceStation?.part).toBe('carried');
      expect((await state(page)).constructionStages).toContainEqual(expect.objectContaining({
        key: `piece:${wall.id}`, direction: 'remove',
      }));
      await press(page, layout, '#resumeGame');
      await expect.poll(async () => (await state(page)).constructionStages.find(stage => stage.key === `piece:${wall.id}`)?.phase,
        { intervals: [50], timeout: 5000 }).toBe('frame');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('demolition-stage.png') });
      await reloadGame(page, layout);
      expect((await state(page)).constructionStages).toEqual([]);
      expect((await readSave(page)).resources.wood).toBe(removed.resources.wood);
      await moveToward(page, layout, { x: wall.x, z: wall.z - 2 }, 800);
      expect((await state(page)).player.z).toBeLessThan(wall.z - 0.2);
    } finally { await context.close(); }
  });

  test(`storage protection, paid road removal and retained grading in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 0, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="storage"]');
      const location = await findPlacement(page, 2.35, 3.1, layout.touch)
        ?? await findPlacement(page, 2.35, 5, layout.touch);
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      await expect.poll(async () => (await readSave(page)).buildings.some(building => building.kind === 'storage')).toBe(true);
      const storage = (await readSave(page)).buildings.find(building => building.kind === 'storage')!;
      expect((await readSave(page)).resources.wood).toBe(34);
      await closeBuild(page, layout);
      for (let attempt = 0; attempt < 8; attempt++) {
        const player = (await state(page)).player;
        if (Math.hypot(player.x - storage.x, player.z - storage.z) < 3) break;
        await moveToward(page, layout, { x: storage.x, z: storage.z }, 250);
      }
      await interact(page, layout);
      await expect(page.locator('#storagePanel')).toBeVisible();
      await press(page, layout, '[data-deposit="wood"]');
      await press(page, layout, '[data-deposit="glass"]');
      await expect.poll(async () => (await readSave(page)).buildings.find(building => building.kind === 'storage')?.contents)
        .toMatchObject({ wood: 1, glass: 1 });
      await press(page, layout, '#closeStorage');
      await enterRemoveFromHub(page, layout);
      let point = await aimRemoval(page, 'Storage', 'building:', { x: storage.x, y: storage.y + 0.9, z: storage.z });
      expect(point).not.toBeNull();
      await expect(page.locator('#removeStatus')).toHaveText('Empty Storage before removing it');
      await tapAt(page, layout, point!);
      await expect(page.locator('#removeStatus')).toHaveText('Empty Storage before removing it');
      expect((await readSave(page)).buildings.find(building => building.kind === 'storage')?.contents)
        .toMatchObject({ wood: 1, glass: 1 });
      await press(page, layout, '#removeExit');
      await interact(page, layout);
      await press(page, layout, '[data-take="wood"]');
      await press(page, layout, '[data-take="glass"]');
      await press(page, layout, '#closeStorage');
      await enterRemoveFromHub(page, layout);
      point = await aimRemoval(page, 'Storage', 'building:', { x: storage.x, y: storage.y + 0.9, z: storage.z });
      expect(point).not.toBeNull();
      await tapAt(page, layout, point!);
      await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned');
      const removedStorage = await saveWhilePaused(page, layout);
      expect(removedStorage.buildings.some(building => building.kind === 'storage')).toBe(false);
      expect(removedStorage.resources.wood).toBe(37);
      expect(removedStorage.ingots!.glass).toBe(1);
      await press(page, layout, '#resumeGame');
      await expect.poll(async () => (await state(page)).constructionStages.length).toBe(0);
      await press(page, layout, '#removeExit');
      await openRoadTool(page, layout.touch);
      await press(page, layout, '[data-road="gravel"]');
      let placed = false;
      for (const y of [0.55, 0.65, 0.75, 0.45, 0.8]) {
        for (const x of [0.45, 0.35, 0.6, 0.25, 0.7]) {
          const point = { x: Math.round(layout.width * x), y: Math.round(layout.height * y) };
          const world = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id === 'game', point);
          if (!world) continue;
          await tapAt(page, layout, point);
          if (await page.locator('#roadStatus').innerText() === 'gravel road placed') { placed = true; break; }
        }
        if (placed) break;
      }
      expect(placed).toBe(true);
      await expect.poll(async () => (await readSave(page)).roads?.length).toBe(1);
      const builtRoad = await readSave(page);
      expect(builtRoad.resources.stone).toBe(10);
      const road = builtRoad.roads![0];
      await press(page, layout, '#roadExit');
      await enterRemoveFromHub(page, layout);
      point = await aimRemoval(page, 'Gravel road', `road:${road.id}`, { x: road.x, y: road.height + 0.05, z: road.z });
      expect(point).not.toBeNull();
      await tapAt(page, layout, point!);
      await expect(page.locator('#removeStatus')).toHaveText('Road removed; graded ground remains');
      await tapAt(page, layout, point!);
      const removedRoad = await saveWhilePaused(page, layout);
      expect(removedRoad.roads).toEqual([]);
      expect(removedRoad.resources.stone).toBe(11);
      expect(removedRoad.terrain).toEqual(builtRoad.terrain);
      await reloadGame(page, layout);
      expect((await state(page)).constructionStages).toEqual([]);
      expect((await readSave(page)).resources.stone).toBe(11);
    } finally { await context.close(); }
  });

  test(`paving meets a wall and survives reload in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout, 0, true);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const fixture = await readSave(page);
      let location = await findPlacement(page, 2.5, 5.5, layout.touch,
        { seed: fixture.seed, depleted: fixture.depleted ?? [] });
      for (let attempt = 0; !location && attempt < 5; attempt++) {
        await closeBuild(page, layout);
        const cameraPoint = await page.evaluate(() => {
          for (let y = innerHeight * 0.3; y < innerHeight * 0.7; y += 20) {
            for (let x = innerWidth * 0.55; x < innerWidth - 30; x += 20) {
              if (document.elementFromPoint(x, y)?.id === 'game') return { x, y };
            }
          }
          return null;
        });
        expect(cameraPoint).not.toBeNull();
        await dragCamera(page, layout, cameraPoint!, 'right', 120, 10);
        await page.waitForTimeout(300);
        await press(page, layout, '[data-tool="build"]');
        await press(page, layout, '[data-building="wall"]');
        location = await findPlacement(page, 2.5, 5.5, layout.touch,
          { seed: fixture.seed, depleted: fixture.depleted ?? [] });
      }
      expect(location).not.toBeNull();
      await aimAndPlace(page, layout, location!);
      const save = await saveWhilePaused(page, layout);
      const wall = save.structures!.find(piece => piece.kind === 'wall')!;
      const player = (await state(page)).player;
      const x = wall.x + (wall.rotation === 1 ? (player.x < wall.x ? -1 : 1) : 0);
      const z = wall.z + (wall.rotation === 0 ? (player.z < wall.z ? -1 : 1) : 0);
      expect(location!.blockers.length).toBeGreaterThan(0);
      const terrain = await page.evaluate(async ({ x, z, y, seed }) => {
        const path = '/NewDawn/src/world.ts';
        const { terrainHeight } = await import(path) as typeof import('../src/world');
        const changes: Record<string, number> = {};
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          changes[`${x + dx},${z + dz}`] = y - terrainHeight(x + dx, z + dz, seed);
        }
        return changes;
      }, { x, z, y: wall.y, seed: save.seed });
      Object.assign(save.terrain, terrain);
      await writeSave(page, save);
      await reloadGame(page, layout);
      await openRoadTool(page, layout.touch);
      await press(page, layout, '[data-road="paving"]');
      const pavingPoint = async () => {
        for (let attempt = 0; attempt < 8; attempt++) {
          const point = await page.evaluate(({ x, z, y }) => {
            const debug = window as unknown as { __newDawnProject(p: { x: number; y: number; z: number }): Point };
            const point = debug.__newDawnProject({ x, z, y });
            return document.elementFromPoint(point.x, point.y)?.id === 'game' ? point : null;
          }, { x, z, y: wall.y });
          if (point) return point;
          await press(page, layout, '#roadExit');
          const cameraPoint = await page.evaluate(() => {
            for (let y = innerHeight * 0.3; y < innerHeight * 0.7; y += 20) {
              for (let x = innerWidth * 0.55; x < innerWidth - 30; x += 20) {
                if (document.elementFromPoint(x, y)?.id === 'game') return { x, y };
              }
            }
            return null;
          });
          expect(cameraPoint).not.toBeNull();
          await dragCamera(page, layout, cameraPoint!, 'right', 120, 10);
          await page.waitForTimeout(300);
          await openRoadTool(page, layout.touch);
          await press(page, layout, '[data-road="paving"]');
        }
        throw new Error('Paving target remains inaccessible after camera adjustments');
      };
      let point = await pavingPoint();
      await tapAt(page, layout, point);
      const status = await page.locator('#roadStatus').textContent();
      expect(status).toBe('Clear natural obstacles before paving');
      const blocked = await saveWhilePaused(page, layout);
      expect(blocked.roads).toHaveLength(0);
      expect(blocked.resources.stone).toBe(save.resources.stone);
      blocked.depleted = [...new Set([...(blocked.depleted ?? []), ...location!.blockers])];
      await writeSave(page, blocked);
      await reloadGame(page, layout);
      await openRoadTool(page, layout.touch);
      await press(page, layout, '[data-road="paving"]');
      point = await pavingPoint();
      await tapAt(page, layout, point);
      await expect(page.locator('#roadStatus')).toHaveText('paving road placed');
      const built = await saveWhilePaused(page, layout);
      const paving = built.roads!.find(road => road.kind === 'paving')!;
      expect(Math.abs(paving.x - x)).toBe(0);
      expect(Math.abs(paving.z - z)).toBe(0);
      expect(built.resources.stone).toBe(save.resources.stone - 4);
      expect(built.structures).toContainEqual(wall);
      await reloadGame(page, layout);
      expect((await readSave(page)).roads).toContainEqual(paving);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('wall-paving.png') });
      await walkTo(page, layout, { x, z });
      const onPaving = await state(page);
      expect(Math.hypot(onPaving.player.x - x, onPaving.player.z - z)).toBeLessThan(1.05);
      expect(onPaving.grounded).toBe(true);
      expect(onPaving.player.y).toBeCloseTo(paving.height, 1);
      await walkTo(page, layout, player);
      await enterRemoveFromHub(page, layout);
      await page.waitForTimeout(1200); // Let the follow camera settle before targeting the wall edge.
      let target = await aimRemoval(page, 'Paving road', `road:${paving.id}`, { x, y: paving.height + 0.05, z }, layout.touch);
      for (let attempt = 0; !target && attempt < 8; attempt++) {
        const cameraPoint = await page.evaluate(() => {
          for (let y = innerHeight * 0.25; y < innerHeight * 0.65; y += 20) {
            for (let x = innerWidth * 0.52; x < innerWidth - 130; x += 20) {
              if (document.elementFromPoint(x, y)?.id === 'game') return { x, y };
            }
          }
          return null;
        });
        expect(cameraPoint).not.toBeNull();
        await dragCamera(page, layout, cameraPoint!, 'right', 100, 0);
        await page.waitForTimeout(500);
        target = await aimRemoval(page, 'Paving road', `road:${paving.id}`, { x, y: paving.height + 0.05, z }, layout.touch);
      }
      expect(target).not.toBeNull();
      await tapAt(page, layout, target!);
      await expect.poll(async () => (await readSave(page)).roads?.length).toBe(0);
      const removed = await readSave(page);
      expect(removed.resources.stone).toBe(save.resources.stone - 2);
      expect(removed.structures).toContainEqual(wall);
    } finally { await context.close(); }
  });

  test(`door, glass and automatic roof dependencies in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout);
      await press(page, layout, '[data-tool="build"]');
      await press(page, layout, '[data-building="wall"]');
      const location = await findPlacement(page, 3, 5.5, layout.touch);
      expect(location).not.toBeNull();
      const baseline = await saveWhilePaused(page, layout);
      const { gridX: x, gridZ: z, elevation: y } = location!;
      for (const kind of ['door', 'window'] as const) {
        if (kind === 'window') await press(page, layout, '#pauseButton');
        const save = structuredClone(baseline);
        const base = { x, z, y, level: 0, rotation: 0 as const, open: false };
        save.structures = [
          { ...base, id: 'frame', kind: kind === 'door' ? 'doorframe' : 'windowframe' },
          { ...base, id: 'insert', kind },
          { ...base, id: 'north', kind: 'wall', z: z - 2 },
          { ...base, id: 'west', kind: 'wall', x: x - 1, z: z - 1, rotation: 1 },
          { ...base, id: 'east', kind: 'wall', x: x + 1, z: z - 1, rotation: 1 },
          { ...base, id: 'auto-roof', kind: 'roof', z: z - 1, automatic: true },
        ];
        save.autoRoof = false;
        save.pendingRoofs = [];
        save.ingots = { iron: 0, copper: 0, glass: 0 };
        relocate(save, { x, y, z: z + 4 });
        await writeSave(page, save);
        await reloadGame(page, layout);
        await enterRemoveFromHub(page, layout);
        const label = kind === 'door' ? 'Door frame' : 'Window frame';
        const reason = kind === 'door' ? 'Remove the door before its frame' : 'Remove the glass before its frame';
        let point = await aimRemoval(page, label, 'piece:frame', { x, y: y + 1.15, z });
        expect(point).not.toBeNull();
        await expect(page.locator('#removeStatus')).toHaveText(reason);
        await tapAt(page, layout, point!);
        await expect(page.locator('#removeStatus')).toHaveText(reason);
        expect((await readSave(page)).structures!.map(piece => piece.id)).toEqual(expect.arrayContaining(['frame', 'insert', 'auto-roof']));

        await page.waitForTimeout(1200);
        point = await aimRemoval(page, kind === 'door' ? 'Wood door' : 'Glass window', 'piece:insert',
          { x, y: y + (kind === 'door' ? 1 : 1.43), z });
        if (!point) {
          for (const dx of [100, -200, 200, -100]) {
            await dragCamera(page, layout, { x: layout.width * 0.4, y: layout.height * 0.5 }, 'right', dx, 0);
            await page.waitForTimeout(1200);
            point = await aimRemoval(page, kind === 'door' ? 'Wood door' : 'Glass window', 'piece:insert',
              { x, y: y + (kind === 'door' ? 1 : 1.43), z });
            if (point) break;
          }
        }
        expect(point, `Could not aim at the ${kind} after orbiting`).not.toBeNull();
        await tapAt(page, layout, point!);
        await expect.poll(async () => (await readSave(page)).structures!.some(piece => piece.id === 'insert')).toBe(false);
        await expect.poll(async () => (await state(page)).constructionStages.length).toBe(0);
        const afterInsert = await readSave(page);
        expect(afterInsert.resources.wood).toBe(save.resources.wood + (kind === 'door' ? 1 : 0));
        expect(afterInsert.ingots!.glass).toBe(kind === 'window' ? 1 : 0);
        point = await aimRemoval(page, label, 'piece:frame', { x, y: y + 1.15, z });
        expect(point).not.toBeNull();
        await tapAt(page, layout, point!);
        await expect.poll(async () => (await readSave(page)).structures!.some(piece => piece.id === 'frame')).toBe(false);
        const afterFrame = await readSave(page);
        expect(afterFrame.structures!.some(piece => piece.id === 'auto-roof')).toBe(false);
        expect(afterFrame.resources.wood).toBe(afterInsert.resources.wood + 2);
        expect(afterFrame.ingots!.glass).toBe(afterInsert.ingots!.glass);
      }
    } finally { await context.close(); }
  });
}

test('removing a roof preserves another room pending roof through reload', { tag: ['@construction'] }, async ({ browser }) => {
  test.setTimeout(180000);
  const layout = layouts[0];
  const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height } });
  const page = await context.newPage();
  try {
    await startFixture(page, layout);
    await press(page, layout, '[data-tool="build"]');
    await press(page, layout, '[data-building="wall"]');
    const location = await findPlacement(page, 3, 5.5, false);
    expect(location).not.toBeNull();
    const save = await saveWhilePaused(page, layout);
    const { gridX: x, gridZ: z, elevation: y } = location!;
    const base = { x, z, y, level: 0, rotation: 0 as const, open: false };
    save.structures = [
      { ...base, id: 'floor-a', kind: 'floor', z: z - 1 },
      { ...base, id: 'floor-b', kind: 'floor', x: x + 2, z: z - 1 },
      { ...base, id: 'south-a', kind: 'wall' },
      { ...base, id: 'north-a', kind: 'wall', z: z - 2 },
      { ...base, id: 'west-a', kind: 'wall', x: x - 1, z: z - 1, rotation: 1 },
      { ...base, id: 'divider', kind: 'wall', x: x + 1, z: z - 1, rotation: 1 },
      { ...base, id: 'south-b', kind: 'wall', x: x + 2 },
      { ...base, id: 'north-b', kind: 'wall', x: x + 2, z: z - 2 },
      { ...base, id: 'east-b', kind: 'wall', x: x + 3, z: z - 1, rotation: 1 },
      { ...base, id: 'roof-a', kind: 'roof', z: z - 1, automatic: true },
    ];
    save.resources.wood = 0;
    save.autoRoof = true;
    save.pendingRoofs = [{ y, level: 0, style: 'flat' }];
    relocate(save, { x, y, z: z + 4 });
    await writeSave(page, save);
    await reloadGame(page, layout);
    await enterRemoveFromHub(page, layout);
    const point = await aimRemoval(page, 'Wood roof', 'piece:roof-a', { x, y: y + 2.5, z: z - 1 });
    expect(point).not.toBeNull();
    await tapAt(page, layout, point!);
    await expect.poll(async () => (await readSave(page)).structures!.some(piece => piece.id === 'roof-a')).toBe(false);
    let current = await readSave(page);
    expect(current.resources.wood).toBe(1);
    expect(current.pendingRoofs).toEqual([{ y, level: 0, style: 'flat', excludedCells: [{ x, z: z - 1 }] }]);

    await press(page, layout, '#removeExit');
    await saveWhilePaused(page, layout);
    await reloadGame(page, layout);
    current = await saveWhilePaused(page, layout);
    expect(current.resources.wood).toBe(1);
    expect(current.pendingRoofs?.[0].excludedCells).toEqual([{ x, z: z - 1 }]);
    current.resources.wood++;
    await writeSave(page, current);
    await reloadGame(page, layout);
    await expect(page.locator('#roofConfirm')).toBeVisible();
    await page.locator('#roofConfirmYes').click();
    await expect.poll(async () => (await readSave(page)).structures!.filter(piece => piece.kind === 'roof')
      .map(piece => [piece.x, piece.z])).toEqual([[x + 2, z - 1]]);
    current = await readSave(page);
    expect(current.resources.wood).toBe(0);
    expect(current.pendingRoofs ?? []).toEqual([]);
    await reloadGame(page, layout);
    expect((await readSave(page)).structures!.filter(piece => piece.kind === 'roof')
      .map(piece => [piece.x, piece.z])).toEqual([[x + 2, z - 1]]);
  } finally { await context.close(); }
});

async function protectedPoint(page: Page, kind: 'station' | 'nature', position: { x: number; y: number; z: number }) {
  return page.evaluate(({ kind, position }) => {
    const debug = window as unknown as {
      __newDawnProject(p: { x: number; y: number; z: number }): Point;
      __newDawnProtectedRay(x: number, y: number): { station: number | null; nature: number | null };
    };
    const canvas = document.querySelector('#game')!;
    const center = debug.__newDawnProject(position);
    for (let radius = 0; radius <= 112; radius += 16) {
      for (let dy = -radius; dy <= radius; dy += 16) for (let dx = -radius; dx <= radius; dx += 16) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = center.x + dx, y = center.y + dy;
        if (x < 2 || x >= innerWidth - 2 || y < 2 || y >= innerHeight - 2
          || document.elementFromPoint(x, y) !== canvas) continue;
        const hits = debug.__newDawnProtectedRay(x, y);
        const distance = hits[kind], other = hits[kind === 'station' ? 'nature' : 'station'];
        if (distance !== null && (other === null || distance < other)) return { x, y };
      }
    }
    return null;
  }, { kind, position });
}

for (const layout of layouts) {
  test(`natural objects and the old station cannot be dismantled in ${layout.name}`, { tag: ['@construction'] }, async ({ browser }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await startFixture(page, layout);
      const initial = await saveWhilePaused(page, layout);
      const station = initial.serviceStation!;
      expect(station).toBeDefined();
      relocate(initial, { x: station.x, y: initial.player.y ?? 1, z: station.z + 5.3 });
      await writeSave(page, initial);
      await reloadGame(page, layout);
      await enterRemoveFromHub(page, layout);
      const playerY = (await state(page)).player.y;
      const point = await protectedPoint(page, 'station', { x: station.x + 1.6, y: playerY + 1.1, z: station.z + 2.35 });
      expect(point).not.toBeNull();
      const before = (await state(page)).serviceStation!;
      await tapAt(page, layout, point!);
      await page.waitForTimeout(150);
      expect((await state(page)).removal.target).toBeNull();
      expect((await state(page)).serviceStation).toMatchObject({
        part: before.part, food: before.food, water: before.water, suppliesWater: before.suppliesWater,
      });
      await press(page, layout, '#removeExit');
      await walkTo(page, layout, { x: station.x, z: station.z + 0.9 });
      await interact(page, layout);
      await expect(page.locator('#stationPanel')).toBeVisible();
      await press(page, layout, '#closeStation');
      await enterRemoveFromHub(page, layout);
      const current = await state(page);
      const trees = current.trees.filter(tree => Math.hypot(tree.x - current.player.x, tree.z - current.player.z) < 24)
        .sort((a, b) => Math.hypot(a.x - current.player.x, a.z - current.player.z)
          - Math.hypot(b.x - current.player.x, b.z - current.player.z));
      let natural: Point | null = null;
      for (const tree of trees.slice(0, 12)) {
        natural = await protectedPoint(page, 'nature', { x: tree.x, y: current.player.y + 2.5, z: tree.z });
        if (natural) break;
      }
      expect(natural).not.toBeNull();
      const beforeTrees = (await state(page)).trees.map(tree => ({ id: tree.id, harvest: tree.harvest }));
      await tapAt(page, layout, natural!);
      await page.waitForTimeout(150);
      const afterTrees = (await state(page)).trees.map(tree => ({ id: tree.id, harvest: tree.harvest }));
      expect(afterTrees).toEqual(beforeTrees);
      expect((await state(page)).serviceStation).toMatchObject({
        part: before.part, food: before.food, water: before.water, suppliesWater: before.suppliesWater,
      });
    } finally { await context.close(); }
  });
}
