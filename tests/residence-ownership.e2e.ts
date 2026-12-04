import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { StructuralPiece } from '../src/construction';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';

type Layout = { name: string; width: number; height: number; touch: boolean };
type GameState = {
  terrainReady: boolean;
  player: { x: number; y: number; z: number; yaw: number };
  autonomousNpc: (NonNullable<SaveData['autonomousNpc']> & { visible: boolean }) | null;
  selectedWeapon: string;
  stones: number;
  attackCooldown: number;
  cameraAngle: number;
  homeMarkers: Array<{ x: number; y: number; z: number; rotation: number }>;
  population: Array<{ visible: boolean; health?: number }>;
  wildlife: Array<{ id: string; x: number; z: number; health: number }>;
};

const layouts: Layout[] = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
];

async function activate(control: Locator, touch: boolean) {
  if (touch) await control.tap(); else await control.click();
}

async function state(page: Page): Promise<GameState> {
  return page.evaluate(() => (window as unknown as { __newDawnState(): GameState }).__newDawnState());
}

async function readSave(page: Page): Promise<SaveData> {
  return page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves', 'readonly').objectStore('saves').get('primary');
      get.onerror = () => { db.close(); reject(get.error); };
      get.onsuccess = () => { db.close(); resolve(get.result); };
    };
  }));
}

async function writeSave(page: Page, save: SaveData) {
  expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), save)).toBe(true);
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Fixture transaction aborted')); };
    };
  }), save);
}

async function continueGame(page: Page, touch: boolean) {
  await activate(page.locator('#continueGame'), touch);
  await expect(page.locator('#menu')).not.toHaveClass(/active/, { timeout: 30000 });
  await expect.poll(async () => (await state(page)).terrainReady, { timeout: 30000 }).toBe(true);
}

async function openHome(page: Page, touch: boolean) {
  await activate(page.locator('#toolHubButton'), touch);
  await activate(page.locator('#residenceButton'), touch);
  await expect(page.locator('#residencePanel')).toBeVisible();
}

async function closeHome(page: Page, touch: boolean) {
  await activate(page.locator('#closeResidence'), touch);
  await expect(page.locator('#residencePanel')).toBeHidden();
}

async function reloadGame(page: Page, touch: boolean) {
  await page.reload();
  await continueGame(page, touch);
}

async function savedOwners(page: Page) {
  return (await readSave(page)).structures?.filter(piece => piece.kind === 'floor').map(piece => piece.owner);
}

// Controlled v11-style house; it is not evidence of natural building or navigation.
async function prepareHouse(page: Page, layout: Layout, options: {
  roof: boolean; recipient: 'inside' | 'outside'; health: 25 | 50 | 100;
}) {
  await page.goto('./');
  await page.locator('#worldSeed').fill('1847');
  await page.locator('#playerName').fill('Player');
  await page.locator('#introductionChoice').selectOption('free');
  await activate(page.locator('#newGame'), layout.touch);
  await expect.poll(async () => (await state(page)).terrainReady, { timeout: 30000 }).toBe(true);
  const yaw = (await state(page)).player.yaw;
  await activate(page.locator('#pauseButton'), layout.touch);
  await activate(page.locator('#saveGame'), layout.touch);
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const legacy = await readSave(page);
  if (!legacy.autonomousNpc) throw new Error('The seeded world did not create Aino');

  const site = await page.evaluate(async save => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(save.seed);
    try {
      for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
        const y = world.heightAt(x, z);
        if (y < 1 || (save.serviceStation && Math.hypot(x - save.serviceStation.x, z - save.serviceStation.z) < 22)
          || [-1, 0, 1].some(dx => [-3, -2, -1, 0, 1, 2].some(dz =>
            Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.18))) continue;
        const storageY = world.heightAt(x + 14, z + 14);
        if (storageY < 1) continue;
        world.updateChunks(x, z, true);
        const depleted = world.group.children
          .filter((object: { userData: { resourceId?: unknown } }) => typeof object.userData.resourceId === 'string')
          .map((object: { userData: { resourceId?: unknown } }) => object.userData.resourceId as string);
        return { x, y, z, storageY, depleted };
      }
      throw new Error('No level site for the controlled house');
    } finally { world.dispose(); }
  }, legacy);
  const { x, y, z } = site;
  const piece = (id: string, kind: StructuralPiece['kind'], px: number, pz: number,
    rotation: 0 | 1 = 0): StructuralPiece => ({ id, kind, x: px, z: pz, y, level: 0, rotation, open: false });
  const pieces: StructuralPiece[] = [];
  for (const dz of [0, -2]) {
    pieces.push(piece(`floor-${dz}`, 'floor', x, z + dz));
    if (options.roof) pieces.push(piece(`roof-${dz}`, 'roof', x, z + dz));
  }
  for (const dz of [0, -2]) {
    pieces.push(piece(`left-${dz}`, 'wall', x - 1, z + dz, 1), piece(`right-${dz}`, 'wall', x + 1, z + dz, 1));
  }
  pieces.push(piece('back', 'wall', x, z - 3), piece('frame', 'doorframe', x, z + 1),
    piece('door', 'door', x, z + 1));

  legacy.version = 11;
  delete legacy.planetPositions;
  legacy.player = options.recipient === 'inside'
    ? { x: x - Math.sin(yaw), y: y + 0.18, z: z - 1 - Math.cos(yaw) }
    : { x, y: y + 0.18, z };
  legacy.npc = { x: x + 40, z: z + 40 };
  legacy.vehicle = { ...legacy.vehicle, x: x + 45, z: z + 45 };
  legacy.autonomousNpc = {
    id: 'aino', name: 'Aino', appearanceSeed: legacy.autonomousNpc.appearanceSeed,
    x: options.recipient === 'inside' ? x + Math.sin(yaw) : x,
    z: options.recipient === 'inside' ? z - 1 + Math.cos(yaw) : z + 1.6,
    health: options.health, hunger: 100, thirst: 100, carrying: 2, activity: 'waiting', order: 'stay',
  };
  if (legacy.secondSurvivor) {
    legacy.secondSurvivor = { ...legacy.secondSurvivor, x: x + 60, z: z + 60, order: 'stay' };
  }
  legacy.additionalWorkers = (legacy.additionalWorkers ?? []).map((worker, i) => ({
    ...worker, x: x + 75 + i * 3, z: z + 75, order: 'stay',
  }));
  legacy.pendingAdditionalWorkers = [];
  legacy.expandedPopulation = true;
  legacy.wildlife = [];
  legacy.calendar = { day: 15, minute: 720, speed: 0.5 };
  legacy.autoRoof = false;
  legacy.pendingRoofs = [];
  legacy.structures = pieces;
  legacy.buildings = [{ kind: 'storage', x: x + 14, y: site.storageY, z: z + 14, rotation: 0,
    contents: { ...emptyStock(), wood: STORAGE_CAPACITY } }];
  legacy.depleted = [...new Set([...(legacy.depleted ?? []), ...site.depleted])];
  legacy.stones = 4;
  legacy.selectedWeapon = 'stones';
  await writeSave(page, legacy);
  await reloadGame(page, layout.touch);
  return { x, y, z, legacy };
}

async function assertHomeBounds(page: Page, layout: Layout) {
  const panel = await page.locator('#residencePanel').boundingBox();
  const close = await page.locator('#closeResidence').boundingBox();
  expect(panel).not.toBeNull();
  expect(close).not.toBeNull();
  expect(panel!.x).toBeGreaterThanOrEqual(0);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(layout.width);
  expect(panel!.y + panel!.height).toBeLessThanOrEqual(layout.height);
  expect(close!.y).toBeGreaterThanOrEqual(0);
  expect(close!.y + close!.height).toBeLessThanOrEqual(layout.height);
  if (layout.touch) {
    expect(close!.width).toBeGreaterThanOrEqual(44);
    expect(close!.height).toBeGreaterThanOrEqual(44);
  }
  if (layout.name === 'landscape') expect(panel!.height).toBeLessThanOrEqual(layout.height * 0.6 + 1);
}

async function shootAino(page: Page, layout: Layout, health: number) {
  await expect.poll(async () => (await state(page)).attackCooldown).toBe(0);
  const now = await state(page);
  const worker = now.autonomousNpc!;
  expect(worker).toMatchObject({ id: 'aino', health, visible: true });
  expect(now.selectedWeapon).toBe('stones');
  expect(now.stones).toBeGreaterThan(0);
  const dx = worker.x - now.player.x, dz = worker.z - now.player.z;
  const distance = Math.hypot(dx, dz);
  expect(distance).toBeGreaterThan(0.8);
  expect(distance).toBeLessThan(3);
  expect((dx * Math.sin(now.player.yaw) + dz * Math.cos(now.player.yaw)) / distance).toBeGreaterThan(0.98);
  if (layout.touch) await page.locator('#weaponButton').tap(); else await page.keyboard.press('c');
  await expect.poll(async () => (await state(page)).autonomousNpc?.health, { timeout: 15000 }).toBe(health - 25);
}

for (const layout of layouts) test.describe(`residence ownership ${layout.name}`, () => {
  test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
  test.describe.configure({ timeout: 180000 });

  test('claims a legacy house, gifts it, persists trust and vacates it on death', { tag: ['@ownership', '@npc', '@save', '@smoke'] }, async ({ page }, info) => {
    const site = await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 25 });
    await expect.poll(async () => (await state(page)).autonomousNpc?.y, { timeout: 15000 }).toBeCloseTo(site.y + 0.18, 1);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('home-before.png') });
    await openHome(page, layout.touch);
    await assertHomeBounds(page, layout);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Unclaimed');
    await expect(page.locator('#residenceSecurity')).toHaveText('Shell: Closed');
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect.poll(() => savedOwners(page)).toEqual(['player', 'player']);
    await expect.poll(async () => (await state(page)).homeMarkers.length).toBe(1);
    await activate(page.locator('#residenceGifts [data-recipient="aino"]'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Aino');
    await expect.poll(() => savedOwners(page)).toEqual(['aino', 'aino']);
    expect((await readSave(page)).autonomousNpc?.trust).toBe(70);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('home-gift.png') });
    await closeHome(page, layout.touch);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Aino');
    await expect(page.locator('#claimResidence')).toBeHidden();
    await closeHome(page, layout.touch);
    expect((await readSave(page)).autonomousNpc?.trust).toBe(70);

    await shootAino(page, layout, 25);
    await expect.poll(() => savedOwners(page)).toEqual(['vacant', 'vacant']);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Vacant');
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect.poll(() => savedOwners(page)).toEqual(['player', 'player']);
    await closeHome(page, layout.touch);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    const saved = await readSave(page);
    expect(saved.autonomousNpc).toMatchObject({ id: 'aino', health: 0, trust: 70, carrying: 2 });
    expect(saved.seed).toBe(site.legacy.seed);
    expect(saved.buildings[0].contents?.wood).toBe(STORAGE_CAPACITY);
    expect(saved.structures?.map(({ id, kind }) => ({ id, kind })))
      .toEqual(site.legacy.structures?.map(({ id, kind }) => ({ id, kind })));
  });

  test('does not claim an incomplete house', { tag: ['@ownership'] }, async ({ page }) => {
    await prepareHouse(page, layout, { roof: false, recipient: 'inside', health: 100 });
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toContainText('complete floor, walls and roof');
    await expect(page.locator('#claimResidence')).toBeHidden();
    expect(await savedOwners(page)).toEqual([undefined, undefined]);
  });

  test('saves an owned extension when its delayed automatic roof is completed', { tag: ['@ownership', '@construction', '@save'] }, async ({ page }) => {
    const site = await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 100 });
    const fixture = await readSave(page);
    fixture.structures = fixture.structures!.filter(piece => piece.id !== 'roof--2').map(piece =>
      piece.id === 'floor-0' ? { ...piece, owner: 'player' } : piece);
    fixture.autoRoof = true;
    fixture.pendingRoofs = [{ y: site.y, level: 0 }];
    fixture.resources.wood = 2;
    await writeSave(page, fixture);
    await reloadGame(page, layout.touch);
    await expect(page.locator('#roofConfirm')).toBeVisible();
    await activate(page.locator('#roofConfirmYes'), layout.touch);
    await expect.poll(async () => (await readSave(page)).structures?.some(piece =>
      piece.kind === 'roof' && piece.automatic && piece.x === site.x && piece.z === site.z - 2)).toBe(true);
    expect(await savedOwners(page)).toEqual(['player', 'player']);
    expect((await readSave(page)).resources.wood).toBe(0);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    expect(await savedOwners(page)).toEqual(['player', 'player']);
  });

  test('can give a home to Taru standing just below its raised floor', { tag: ['@ownership', '@npc', '@save'] }, async ({ page }) => {
    const site = await prepareHouse(page, layout, { roof: true, recipient: 'outside', health: 100 });
    const fixture = await readSave(page);
    fixture.version = 11;
    delete fixture.planetPositions;
    fixture.player = { x: site.x, y: site.y + 0.68, z: site.z - 1 };
    fixture.npc = { x: site.x, z: site.z };
    fixture.autonomousNpc = { ...fixture.autonomousNpc!, x: site.x + 60, z: site.z + 60, order: 'stay' };
    fixture.structures = fixture.structures!.map(piece => ({ ...piece, y: piece.y + 0.5 }));
    await writeSave(page, fixture);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect(page.locator('#residenceGifts [data-recipient="taru"]')).toHaveCount(0);
    const lowerFloor = await readSave(page);
    lowerFloor.version = 11;
    delete lowerFloor.planetPositions;
    lowerFloor.player = { x: site.x, y: site.y + 0.28, z: site.z - 1 };
    lowerFloor.structures = lowerFloor.structures!.map(piece => ({ ...piece, y: piece.y - 0.4 }));
    await writeSave(page, lowerFloor);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect(page.locator('#residenceGifts [data-recipient="taru"]')).toBeVisible();
    await activate(page.locator('#residenceGifts [data-recipient="taru"]'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Taru');
    expect(await savedOwners(page)).toEqual(['taru', 'taru']);
    expect((await readSave(page)).npcState?.trust).toBe(70);
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Taru');
    expect((await readSave(page)).npcState?.trust).toBe(70);
  });

  test('does not offer a nearby survivor outside the house as a gift recipient', { tag: ['@ownership', '@npc'] }, async ({ page }) => {
    await prepareHouse(page, layout, { roof: true, recipient: 'outside', health: 100 });
    const worker = (await state(page)).autonomousNpc!;
    expect(worker.health).toBe(100);
    await openHome(page, layout.touch);
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect(page.locator('#residenceGifts [data-recipient="aino"]')).toHaveCount(0);
    await expect(page.locator('#residenceOccupants')).toHaveText('Bring a survivor inside to give them this home');
    expect((await readSave(page)).autonomousNpc?.trust).toBeUndefined();
  });

  test('a hungry recipient with increased trust can be recruited and given a follow order', { tag: ['@ownership', '@npc'] }, async ({ page }) => {
    const site = await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 100 });
    await openHome(page, layout.touch);
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await activate(page.locator('#residenceGifts [data-recipient="aino"]'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Aino');
    const hungry = await readSave(page);
    hungry.version = 11;
    delete hungry.planetPositions;
    hungry.player = { x: site.x, y: site.y + 0.18, z: site.z - 1.6 };
    Object.assign(hungry.autonomousNpc!, { x: site.x, y: site.y + 0.18, z: site.z - 2.6, hunger: 0 });
    delete hungry.autonomousNpc!.order;
    await writeSave(page, hungry);
    await reloadGame(page, layout.touch);
    if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
    await expect(page.locator('#ainoPanel')).toBeVisible();
    await expect(page.locator('#workerTrust')).toHaveText('Trust: 70');
    await expect(page.locator('#workerDetails')).toContainText('fullness 0');
    await expect(page.locator('#ainoRecruit')).toBeEnabled();
    await activate(page.locator('#ainoRecruit'), layout.touch);
    await expect(page.locator('#ainoRecruit')).toBeDisabled();
    await activate(page.locator('[data-aino-order="follow"]'), layout.touch);
    await expect(page.locator('[data-aino-order="follow"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await readSave(page)).autonomousNpc?.order).toBe('follow');
  });

  test('a real attack prevents gifting to a resentful survivor after reload', { tag: ['@ownership', '@npc', '@combat', '@save'] }, async ({ page }) => {
    await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 50 });
    await openHome(page, layout.touch);
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await closeHome(page, layout.touch);
    await shootAino(page, layout, 50);
    await expect.poll(async () => (await readSave(page)).autonomousNpc?.grudgeSeconds ?? 0).toBeGreaterThan(0);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceGifts [data-recipient="aino"]')).toBeDisabled();
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceGifts [data-recipient="aino"]')).toBeDisabled();
    expect((await readSave(page)).autonomousNpc?.trust).toBeUndefined();
  });

  test('reports an open exterior door without losing ownership', { tag: ['@ownership'] }, async ({ page }) => {
    const site = await prepareHouse(page, layout, { roof: true, recipient: 'outside', health: 100 });
    await openHome(page, layout.touch);
    await activate(page.locator('#claimResidence'), layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await closeHome(page, layout.touch);
    const fixture = await readSave(page);
    fixture.version = 11;
    delete fixture.planetPositions;
    fixture.player = { x: site.x + 0.5, y: site.y + 0.18, z: site.z - 0.6 };
    if (fixture.autonomousNpc) Object.assign(fixture.autonomousNpc, { x: site.x + 60, z: site.z + 60, order: 'stay' });
    await writeSave(page, fixture);
    await reloadGame(page, layout.touch);
    if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
    await expect.poll(async () => (await readSave(page)).structures?.find(piece => piece.id === 'door')?.open).toBe(true);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect(page.locator('#residenceSecurity')).toHaveText('Shell: An exterior door or hatch is open');
    await reloadGame(page, layout.touch);
    await openHome(page, layout.touch);
    await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
    await expect(page.locator('#residenceSecurity')).toHaveText('Shell: An exterior door or hatch is open');
  });

  test('samples gameplay with several owned homes, workers and wildlife', { tag: ['@ownership', '@npc', '@wildlife', '@performance'] }, async ({ page }, info) => {
    await page.goto('./');
    await activate(page.locator('#newGame'), layout.touch);
    await expect.poll(async () => (await state(page)).population.filter(person => person.visible).length,
      { timeout: 30000 }).toBeGreaterThanOrEqual(8);
    await activate(page.locator('#pauseButton'), layout.touch);
    await activate(page.locator('#saveGame'), layout.touch);
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
    const saved = await readSave(page);
    const sites = await page.evaluate(async data => {
      const { World } = await import('/NewDawn/src/world.ts');
      const world = new World(data.seed);
      try {
        const x = Math.round(data.player.x / 2) * 2, z = Math.round(data.player.z / 2) * 2;
        return [[20, 0], [-20, 0], [0, 20], [0, -20]]
          .map(([dx, dz]) => ({ x: x + dx, z: z + dz, y: world.heightAt(x + dx, z + dz) }));
      } finally { world.dispose(); }
    }, saved);
    const owners: NonNullable<StructuralPiece['owner']>[] = ['player', 'aino', 'leena', 'sini'];
    saved.structures = sites.flatMap(({ x, y, z }, i) => {
      const piece = (id: string, kind: StructuralPiece['kind'], px: number, pz: number,
        rotation: 0 | 1 = 0): StructuralPiece => ({ id: `${i}-${id}`, kind, x: px, y, z: pz, level: 0, rotation, open: false });
      return [
        { ...piece('floor', 'floor', x, z), owner: owners[i] }, piece('roof', 'roof', x, z),
        piece('left', 'wall', x - 1, z, 1), piece('right', 'wall', x + 1, z, 1),
        piece('back', 'wall', x, z - 1), piece('frame', 'doorframe', x, z + 1),
        piece('door', 'door', x, z + 1),
      ];
    });
    saved.autoRoof = false;
    saved.pendingRoofs = [];
    await writeSave(page, saved);
    await reloadGame(page, layout.touch);
    await expect.poll(async () => (await state(page)).homeMarkers.length).toBe(4);
    const initial = await state(page);
    const sample = await page.evaluate(() => new Promise<{
      fps: number; p95: number; over50: number; population: number;
      wildlife: Array<{ id: string; x: number; z: number; health: number }>; player: { x: number; z: number };
    }>(resolve => {
      const get = (window as unknown as { __newDawnState(): GameState }).__newDawnState;
      const frames: number[] = [];
      let start = 0, previous = 0;
      function tick(now: number) {
        if (!start) start = now;
        if (previous) frames.push(now - previous);
        previous = now;
        if (now - start < 6000) { requestAnimationFrame(tick); return; }
        const sorted = [...frames].sort((a, b) => a - b);
        const current = get();
        resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
          over50: frames.filter(time => time > 50).length,
          population: current.population.filter(person => person.visible && (person.health ?? 100) > 0).length,
          wildlife: current.wildlife, player: current.player });
      }
      requestAnimationFrame(tick);
    }));
    const movingNearby = sample.wildlife.filter(animal => {
      const previous = initial.wildlife.find(candidate => candidate.id === animal.id);
      return previous && animal.health > 0 && Math.hypot(animal.x - sample.player.x, animal.z - sample.player.z) < 60
        && Math.hypot(animal.x - previous.x, animal.z - previous.z) > 0.05;
    }).length;
    const result = { fps: sample.fps, p95: sample.p95, over50: sample.over50, people: sample.population,
      wildlifeRecords: sample.wildlife.length, movingNearby, ownedHomes: 4 };
    console.log(`${layout.name} owned-home performance sample: ${JSON.stringify(result)}`);
    expect(result.people).toBeGreaterThanOrEqual(8);
    expect(result.movingNearby).toBeGreaterThan(0);
    await info.attach('performance', { body: JSON.stringify(result), contentType: 'application/json' });
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('population-and-homes.png') });
  });
});

test('shows the saved owner on an exterior plaque at normal gameplay distance', { tag: ['@ownership'] }, async ({ page }, info) => {
  test.setTimeout(180000);
  const layout = layouts[0];
  await page.setViewportSize({ width: layout.width, height: layout.height });
  const site = await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 100 });
  await openHome(page, false);
  await activate(page.locator('#claimResidence'), false);
  await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
  await activate(page.locator('#residenceGifts [data-recipient="aino"]'), false);
  await expect(page.locator('#residenceStatus')).toHaveText('Owner: Aino');
  const marker = (await state(page)).homeMarkers[0];
  expect(marker).toBeDefined();
  const outside = await readSave(page);
  outside.version = 11;
  delete outside.planetPositions;
  outside.player = {
    x: marker.x + Math.sin(marker.rotation) * 3,
    y: site.y,
    z: marker.z + Math.cos(marker.rotation) * 3,
  };
  await writeSave(page, outside);
  await reloadGame(page, false);
  await expect.poll(async () => (await state(page)).homeMarkers.length).toBe(1);
  await page.locator('#pauseButton').click();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#legacyCamera').check();
  await page.locator('#cameraDistance').fill('5');
  await page.locator('#resumeGame').click();
  const angle = (await state(page)).cameraAngle;
  const delta = Math.atan2(Math.sin(marker.rotation - angle), Math.cos(marker.rotation - angle));
  await page.mouse.move(700, 450);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(700 - delta / 0.006, 450, { steps: 12 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => Math.abs(Math.atan2(
    Math.sin((await state(page)).cameraAngle - marker.rotation),
    Math.cos((await state(page)).cameraAngle - marker.rotation),
  ))).toBeLessThan(0.1);
  await page.waitForTimeout(800);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('exterior-owner-plaque.png') });
});

test('a failed gift remains visible as an error and does not change the saved or live home', { tag: ['@ownership', '@npc', '@save'] }, async ({ page }) => {
  test.setTimeout(180000);
  const layout = layouts[0];
  await page.setViewportSize({ width: layout.width, height: layout.height });
  await prepareHouse(page, layout, { roof: true, recipient: 'inside', health: 100 });
  await openHome(page, false);
  await activate(page.locator('#claimResidence'), false);
  await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
  const before = await readSave(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === 'primary') throw new DOMException('Simulated storage failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await activate(page.locator('#residenceGifts [data-recipient="aino"]'), false);
  await expect(page.locator('#panelNotification')).toHaveText('Could not save world. Check browser storage and console.');
  await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
  expect((await readSave(page)).structures).toEqual(before.structures);
  expect((await readSave(page)).autonomousNpc?.trust).toBeUndefined();
  await reloadGame(page, false);
  await openHome(page, false);
  await expect(page.locator('#residenceStatus')).toHaveText('Owner: Player');
});
