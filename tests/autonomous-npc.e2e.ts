import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { EXTRA_WORKERS, newAdditionalWorker } from '../src/systems/npc/workers';
import type { StructuralPiece } from '../src/construction';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';
import { walkTo } from './timber-helpers';
import type { BodyDebugState } from '../src/systems/wildlife/bodies';
import { nearbyLifeRegions } from '../src/systems/settlements/world-sites';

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

test('idle Taru separates from the player and stays separate after reload', { tag: ['@npc'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    try {
      world.updateChunks(data.player.x, data.player.z, true);
      for (let dx = -8; dx <= 8; dx += 2) for (let dz = -8; dz <= 8; dz += 2) {
        const x = data.player.x + dx, z = data.player.z + dz, y = world.heightAt(x, z);
        const result = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 2, limit: 64 });
        if (y > 0.5 && result.complete && result.obstacles.length === 0
          && (!data.serviceStation || Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) > 10)) return { x, y, z };
      }
      throw new Error('No clear site for Taru');
    } finally { world.dispose(); }
  }, saved);
  saved.version = 11;
  delete saved.planetPositions;
  saved.player = site;
  saved.npc = { x: site.x, z: site.z };
  saved.npcState = { recruited: true, job: 'idle', carrying: null };
  saved.vehicle = { ...saved.vehicle, x: site.x + 60, z: site.z + 60 };
  saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x + 50, z: site.z + 50, order: 'stay' };
  saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x + 55, z: site.z + 55, order: 'stay' };
  saved.additionalWorkers = [];
  saved.pendingAdditionalWorkers = [];
  saved.expandedPopulation = true;
  saved.wildlife = [];
  saved.buildings = [];
  saved.structures = [];
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  const separation = () => page.evaluate(() => {
    const state = (window as unknown as { __newDawnState(): { player: { x: number; z: number }; npcVisual: { x: number; z: number } } }).__newDawnState();
    return Math.hypot(state.player.x - state.npcVisual.x, state.player.z - state.npcVisual.z);
  });
  await expect.poll(() => page.evaluate(({ x, z }) => {
    const state = (window as unknown as { __newDawnState(): { player: { x: number; z: number }; npcVisual: { x: number; z: number } } }).__newDawnState();
    return Math.max(Math.hypot(state.player.x - x, state.player.z - z), Math.hypot(state.npcVisual.x - x, state.npcVisual.z - z));
  }, site), { timeout: 15000 }).toBeLessThan(2);
  await expect.poll(separation, { timeout: 15000 }).toBeGreaterThanOrEqual(0.7);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const persisted = await readSave(page);
  expect(Math.hypot(persisted.player.x - persisted.npc.x, persisted.player.z - persisted.npc.z)).toBeGreaterThanOrEqual(0.7);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(separation).toBeGreaterThanOrEqual(0.7);
});

test('overlapping saved workers separate and remain separated after reload', { tag: ['@npc'] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    try {
      world.updateChunks(data.player.x, data.player.z, true);
      for (let dx = -8; dx <= 8; dx += 2) for (let dz = -8; dz <= 8; dz += 2) {
        const x = data.player.x + dx, z = data.player.z + dz, y = world.heightAt(x, z);
        const result = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 1, limit: 64 });
        if (Math.hypot(dx, dz) >= 5 && y > 0.5 && result.complete && result.obstacles.length === 0
          && (!data.serviceStation || Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) > 10)) return { x, y, z };
      }
      throw new Error('No clear site for overlapping workers');
    } finally { world.dispose(); }
  }, saved);
  saved.version = 11;
  delete saved.planetPositions;
  saved.npc = { x: site.x + 50, z: site.z + 50 };
  saved.vehicle = { ...saved.vehicle, x: site.x + 60, z: site.z + 60 };
  saved.autonomousNpc = { ...saved.autonomousNpc!, ...site, order: 'stay', hunger: 100, thirst: 100 };
  saved.secondSurvivor = { ...saved.secondSurvivor!, ...site, order: 'stay', hunger: 100, thirst: 100 };
  saved.additionalWorkers = [];
  saved.pendingAdditionalWorkers = [];
  saved.expandedPopulation = true;
  saved.wildlife = [];
  saved.buildings = [];
  saved.structures = [];
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  const separation = () => page.evaluate(() => {
    const people = (window as unknown as { __newDawnState(): { population: Array<{ id: string; x: number; z: number }> } })
      .__newDawnState().population;
    const a = people.find(person => person.id === 'aino'), b = people.find(person => person.id === 'leena');
    return a && b ? Math.hypot(a.x - b.x, a.z - b.z) : -1;
  });
  await expect.poll(separation, { timeout: 15000 }).toBeGreaterThanOrEqual(0.7);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const persisted = await readSave(page);
  expect(Math.hypot(persisted.autonomousNpc!.x - persisted.secondSurvivor!.x,
    persisted.autonomousNpc!.z - persisted.secondSurvivor!.z)).toBeGreaterThanOrEqual(0.7);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(separation).toBeGreaterThanOrEqual(0.7);
});

for (const { enemyKind, shortWall, variant } of [
  { enemyKind: 'alien', shortWall: false, variant: undefined }, { enemyKind: 'raider', shortWall: false, variant: undefined },
  { enemyKind: 'alien', shortWall: true, variant: undefined }, { enemyKind: 'alien', shortWall: true, variant: 'giant' },
] as const) {
test(`a ${variant ? 'healthy' : 'wounded'} survivor retreats from a visible ${variant ?? enemyKind}${shortWall ? ' around a short wall' : ''}`, { tag: ['@npc', '@aliens'] }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed, 1, false, data.highlandTerrain);
    world.restore(data.terrain);
    for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
      const y = world.heightAt(x, z);
      if (y < 1 || [-2, 0, 3, 9].some(dz => [-1, 0, 1].some(dx =>
        Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))
        || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
      world.updateChunks(x, z, true);
      const depleted = world.group.children.filter(object => object.userData.resourceId)
        .map(object => object.userData.resourceId as string);
      world.dispose();
      return { x, y, z, depleted };
    }
    world.dispose();
    throw new Error('No safe retreat test site');
  }, saved);
  saved.version = 11;
  delete saved.planetPositions;
  saved.player = { x: site.x, y: site.y, z: site.z + 9 };
  saved.npc = { x: site.x + 30, z: site.z + 30 };
  saved.vehicle = { ...saved.vehicle, x: site.x + 35, z: site.z + 35 };
  saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x, z: site.z, health: variant ? 100 : 20,
    carrying: 2, activity: 'waiting', order: 'stay' };
  saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x + 30, z: site.z + 30, order: 'stay' };
  saved.calendar.minute = 720;
  saved.wildlife = [];
  const localRegions = nearbyLifeRegions(saved.player, 192).map(region => `wildlife:${region.key}`);
  saved.worldLife = { settlements: saved.worldLife?.settlements ?? [], encounters: [
    ...(saved.worldLife?.encounters ?? []).filter(encounter => !localRegions.includes(encounter.id)),
    ...localRegions.map(id => ({ id, animals: [] })),
  ] };
  saved.buildings = [];
  saved.structures = shortWall ? [{ id: 'retreat-wall', kind: 'wall', x: site.x, z: site.z - 1,
    y: site.y, level: 0, rotation: 0, open: false }] : [];
  saved.depleted = site.depleted;
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  const state = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { autonomousNpc: { x: number; z: number; health: number; activity: string; order: string; carrying: number } };
  }).__newDawnState());
  await expect.poll(async () => (await state()).autonomousNpc?.z).toBeCloseTo(site.z, 1);
  await page.evaluate(({ x, z, enemyKind, variant }) => {
    (window as Window & { __newDawnSpawnEnemy(kind: string, x: number, z: number, variant?: string): void })
      .__newDawnSpawnEnemy(enemyKind, x, z + 3, variant);
  }, { ...site, enemyKind, variant });
  await expect.poll(async () => (await state()).autonomousNpc?.activity, { timeout: 5000 }).toBe('fleeing');
  await expect.poll(async () => (await state()).autonomousNpc?.z, { timeout: 5000 }).toBeLessThan(site.z - 0.3);
  if (shortWall) {
    let escaped = false;
    const observed = [];
    for (let i = 0; i < 80; i++) {
      await page.waitForTimeout(100);
      const npc = (await state()).autonomousNpc;
      observed.push(npc);
      expect(Math.abs(npc.x - site.x) < 1.3 && Math.abs(npc.z - (site.z - 1)) < 0.3).toBe(false);
      if (npc.z < site.z - 1.4) { escaped = true; break; }
    }
    expect(escaped, JSON.stringify(observed)).toBe(true);
  }
  expect((await state()).autonomousNpc).toMatchObject({ order: 'stay', carrying: 2 });
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('injured-survivor-retreat.png') });
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const duringRetreat = await readSave(page);
  expect(duringRetreat.autonomousNpc).toMatchObject({ activity: 'fleeing', order: 'stay', carrying: 2 });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await state()).autonomousNpc?.activity).toBe('resting');
  expect((await state()).autonomousNpc?.order).toBe('stay');
  expect((await state()).autonomousNpc).toMatchObject({ health: duringRetreat.autonomousNpc!.health, carrying: 2 });
});
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false, worker: 'aino' },
  { name: 'portrait', width: 390, height: 844, touch: true, worker: 'leena' },
  { name: 'landscape', width: 844, height: 390, touch: true, worker: 'sini' },
] as const) {
  test(`follower enters an open floored home but not a closed door in ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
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
      const saved = await readSave(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        try {
          for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
            const y = world.heightAt(x, z);
            if (y < 1 || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)
              || [-3, -2, -1, 0, 1, 2, 3, 4].some(dz => [-1, 0, 1].some(dx =>
                Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.18))) continue;
            world.updateChunks(x, z, true);
            const depleted = world.group.children.filter(object => object.userData.resourceId)
              .map(object => object.userData.resourceId as string);
            return { x, y, z, depleted };
          }
          throw new Error('No level home site');
        } finally { world.dispose(); }
      }, saved);
      const { x, y, z } = site;
      const piece = (id: string, kind: StructuralPiece['kind'], px: number, pz: number,
        rotation: 0 | 1 = 0): StructuralPiece => ({ id, kind, x: px, z: pz, y, level: 0, rotation, open: false });
      saved.version = 11;
      delete saved.planetPositions;
      saved.player = { x, y: y + 0.18, z: z - 1.3 };
      saved.npc = { x: x + 40, z: z + 40 };
      saved.vehicle = { ...saved.vehicle, x: x + 45, z: z + 45 };
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: x + 30, z: z + 30, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: x + 32, z: z + 32, order: 'stay' };
      saved.additionalWorkers = [newAdditionalWorker(saved.seed, EXTRA_WORKERS[0], x + 34, z + 34)];
      saved.pendingAdditionalWorkers = [];
      saved.expandedPopulation = true;
      const follower = layout.worker === 'aino' ? saved.autonomousNpc : layout.worker === 'leena'
        ? saved.secondSurvivor : saved.additionalWorkers[0];
      Object.assign(follower, { x, z: z + 3.5, hunger: 100, thirst: 100, carrying: 0, order: 'follow', activity: 'following' });
      delete follower.y;
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [];
      saved.depleted = site.depleted;
      saved.structures = [
        piece('floor-front', 'floor', x, z), piece('floor-back', 'floor', x, z - 2),
        piece('roof-front', 'roof', x, z), piece('roof-back', 'roof', x, z - 2),
        piece('wall-left-front', 'wall', x - 1, z, 1), piece('wall-right-front', 'wall', x + 1, z, 1),
        piece('wall-left-back', 'wall', x - 1, z - 2, 1), piece('wall-right-back', 'wall', x + 1, z - 2, 1),
        piece('wall-back', 'wall', x, z - 3), piece('door-frame', 'doorframe', x, z + 1),
        piece('door', 'door', x, z + 1),
      ];
      expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), saved)).toBe(true);
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const worker = () => page.evaluate(id => (window as unknown as {
        __newDawnState(): { population: Array<{ id: string; x: number; y: number; z: number }> };
      }).__newDawnState().population.find(person => person.id === id), layout.worker);
      await expect.poll(async () => (await worker())?.z, { timeout: 15000 }).toBeLessThan(z + 2.1);
      await page.waitForTimeout(1200);
      expect((await worker())!.z).toBeGreaterThan(z + 1.25);
      if (layout.touch) await page.locator('#actionB').tap();
      else await page.keyboard.press('e');
      await expect.poll(async () => (await readSave(page)).structures?.find(part => part.id === 'door')?.open).toBe(true);
      await expect.poll(async () => (await worker())?.z, { timeout: 10000, intervals: [50] }).toBeLessThan(z + 1.25);
      if (layout.touch) await page.locator('#actionB').tap();
      else await page.keyboard.press('e');
      await expect(page.locator('#toast')).toHaveText('Someone is in the doorway');
      expect((await readSave(page)).structures?.find(part => part.id === 'door')?.open).toBe(true);
      await walkTo(page, { x, z: z - 2.9 }, layout.touch);
      await expect.poll(async () => (await worker())?.z, { timeout: 20000 }).toBeLessThan(z + 0.65);
      expect((await worker())!.y).toBeCloseTo(y + 0.18, 2);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('follower-on-home-floor.png') });
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const after = await readSave(page);
      const persisted = layout.worker === 'aino' ? after.autonomousNpc : layout.worker === 'leena'
        ? after.secondSurvivor : after.additionalWorkers?.find(person => person.id === 'sini');
      expect(persisted?.y).toBeCloseTo(y + 0.18, 2);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await worker())?.y).toBeCloseTo(y + 0.18, 2);
    } finally { await context.close(); }
  });
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`a deceased worker stays on a saved upper floor in ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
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
      const saved = await readSave(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        try {
          const x = Math.round(data.player.x / 2) * 2, z = Math.round(data.player.z / 2) * 2;
          return { x, z, y: world.heightAt(x, z) + 2.4 };
        } finally { world.dispose(); }
      }, saved);
      saved.version = 11;
      delete saved.planetPositions;
      saved.player = { x: site.x + 0.5, y: site.y + 0.18, z: site.z };
      saved.npc = { x: site.x + 50, z: site.z + 50 };
      saved.vehicle = { ...saved.vehicle, x: site.x + 60, z: site.z + 60 };
      if (saved.serviceStation) Object.assign(saved.serviceStation, { x: site.x + 80, z: site.z + 80 });
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x - 0.5, y: site.y + 0.18, z: site.z,
        health: 0, hunger: 100, thirst: 100, carrying: 2, order: 'stay', activity: 'resting' };
      if (saved.secondSurvivor) Object.assign(saved.secondSurvivor, { x: site.x + 70, z: site.z + 70, order: 'stay' });
      saved.additionalWorkers = (saved.additionalWorkers ?? []).map((worker, i) =>
        ({ ...worker, x: site.x + 90 + i * 2, z: site.z + 90, order: 'stay' }));
      saved.pendingAdditionalWorkers = [];
      saved.expandedPopulation = true;
      saved.wildlife = [];
      saved.calendar.minute = 720;
      saved.structures = [-2, 0, 2].flatMap(dx => [-2, 0, 2].map(dz => ({
        id: `legacy-upper-floor:${dx}:${dz}`, kind: 'floor' as const, x: site.x + dx, z: site.z + dz,
        y: site.y, level: 1, rotation: 0, open: false,
      })));
      expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), saved)).toBe(true);
      await writeSave(page, saved);
      await page.reload();
      await press('#continueGame');
      const worker = () => page.evaluate(() => (window as Window & { __newDawnState(): {
        autonomousNpc: { y: number; health: number; carrying: number };
      } }).__newDawnState().autonomousNpc);
      const body = () => page.evaluate(id => (window as Window & { __newDawnState(): {
        bodies: BodyDebugState[];
      } }).__newDawnState().bodies.find(body => body.workerId === id), saved.autonomousNpc!.id);
      const assertSupportedCorpse = async () => {
        await expect.poll(async () => (await body())?.ragdoll?.sleeping, { timeout: 12000 }).toBe(true);
        const corpse = (await body())!;
        const radii = [0.17, 0.2, 0.09, 0.16, 0.1, 0.075, 0.09, 0.1, 0.075, 0.09, 0.12, 0.1, 0.13, 0.12, 0.1, 0.13];
        const points = radii.map((radius, i) => ({ radius, x: corpse.x + corpse.ragdoll!.points[i * 3],
          y: corpse.y + corpse.ragdoll!.points[i * 3 + 1], z: corpse.z + corpse.ragdoll!.points[i * 3 + 2] }));
        const top = site.y + 0.18;
        const aboveSlab = points.filter(point => saved.structures!.some(piece =>
          Math.abs(point.x - piece.x) < 0.98 && Math.abs(point.z - piece.z) < 0.98));
        expect(aboveSlab.length).toBeGreaterThan(4);
        for (const point of aboveSlab) expect(point.y - point.radius).toBeGreaterThan(top - 0.08);
        expect(aboveSlab.some(point => Math.abs(point.y - point.radius - top) < 0.07),
          'The articulated corpse needs real upward support on the saved floor').toBe(true);
        expect([...points].sort((a, b) => a.y - b.y)[8].y).toBeGreaterThan(top);
        expect((await worker()).y).toBeCloseTo(corpse.y, 2);
      };
      await expect.poll(async () => (await worker())?.health).toBe(0);
      await assertSupportedCorpse();
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('upper-floor-corpse.png') });
      if (layout.touch) await press('#actionB'); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText('Aino has died');
      await press('#ainoLoot');
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.carrying).toBe(0);
      await press('#closeAino');
      await press('#pauseButton');
      await press('#saveGame');
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const persisted = await readSave(page);
      expect(persisted.bodies?.find(body => body.workerId === saved.autonomousNpc!.id)?.ragdoll).toBeDefined();
      expect(persisted.autonomousNpc?.y).toBeCloseTo((await body())!.y, 2);
      await page.reload();
      await press('#continueGame');
      await assertSupportedCorpse();
      expect(await worker()).toMatchObject({ health: 0, carrying: 0 });
    } finally { await context.close(); }
  });
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) for (const survivor of ['aino', 'leena'] as const) for (const scenario of ['fight', 'death', 'wall'] as const) {
  test(`${survivor} and a small alien respect damage and cover in ${layout.name}: ${scenario}`, { tag: ['@npc', '@aliens', '@combat'] }, async ({ browser }, testInfo) => {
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
      const saved = await readSave(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        for (let x = -60; x <= 60; x += 2) for (let z = -59; z <= 59; z += 2) {
          const y = world.heightAt(x, z);
          const playerY = world.heightAt(x, z + 6);
          if (y < 1 || playerY < 1 || [-2, -1, 0, 1, 2].some(dz => [-0.5, 0, 0.5].some(dx =>
            Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
          world.updateChunks(x, z, true);
          const depleted = world.group.children.filter(object => object.userData.resourceId)
            .map(object => object.userData.resourceId as string);
          world.dispose();
          return { x, y, z, playerY, depleted };
        }
        world.dispose();
        throw new Error('No safe alien encounter site');
      }, saved);
      saved.version = 11;
      delete saved.planetPositions;
      saved.player = { x: site.x, y: site.playerY, z: site.z + 6 };
      saved.npc = { x: site.x + 30, z: site.z + 30 };
      saved.vehicle = { ...saved.vehicle, x: site.x + 35, z: site.z + 35 };
      const combatState = { x: site.x, z: site.z - (scenario === 'wall' ? 1.2 : 0.6),
        health: scenario === 'death' ? 10 : 100, carrying: 2 as const, activity: 'waiting' as const, order: 'stay' as const };
      saved.autonomousNpc = { ...saved.autonomousNpc!, ...(survivor === 'aino' ? combatState : { x: site.x + 30, z: site.z + 30, order: 'stay' as const }) };
      saved.secondSurvivor = { ...saved.secondSurvivor!, ...(survivor === 'leena' ? combatState : { x: site.x + 30, z: site.z + 30, order: 'stay' as const }) };
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [];
      saved.depleted = site.depleted;
      saved.structures = scenario === 'wall' ? [{
        id: 'combat-wall', kind: 'wall', x: site.x, z: site.z, y: site.y, level: 0, rotation: 0, open: false,
      }] : [];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const key = survivor === 'aino' ? 'autonomousNpc' : 'secondSurvivor';
      await expect.poll(async () => page.evaluate(key => Boolean((window as unknown as {
        __newDawnState(): { autonomousNpc: unknown; secondSurvivor: unknown };
      }).__newDawnState()[key]), key)).toBe(true);
      await page.evaluate(({ x, z, wall }) => {
        (window as unknown as { __newDawnSpawnEnemy(kind: string, x: number, z: number): void })
          .__newDawnSpawnEnemy('alien', x, z + (wall ? 1.2 : 0.6));
      }, { ...site, wall: scenario === 'wall' });
      const state = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { health: number; autonomousNpc: { health?: number; carrying: number; order?: string; grudgeSeconds?: number };
          secondSurvivor: { health?: number; carrying: number; order?: string; grudgeSeconds?: number };
          enemies: Array<{ kind: string; health: number; target: string; awareness: { mode: string } }> };
      }).__newDawnState());
      if (scenario === 'wall') {
        await page.waitForTimeout(3000);
        const blocked = await state();
        expect(blocked[key].health).toBe(100);
        expect(blocked.enemies.find(enemy => enemy.kind === 'alien')?.health).toBe(3);
      } else {
        await expect.poll(async () => (await state())[key].health, { timeout: 12000 })
          .toBeLessThan(scenario === 'death' ? 1 : 100);
        const attacked = await state();
        expect(attacked.health).toBe(100);
        expect(attacked[key]).toMatchObject({ carrying: 2, order: 'stay' });
        expect(attacked[key].grudgeSeconds ?? 0).toBe(0);
        if (scenario === 'fight') {
          expect(attacked.enemies.find(enemy => enemy.kind === 'alien')?.health).toBeLessThan(3);
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('aino-alien-fight.png') });
          await expect.poll(async () => (await state()).enemies.some(enemy => enemy.kind === 'alien'), { timeout: 15000 }).toBe(false);
          const survivorState = (await state())[key];
          expect(survivorState.health).toBeGreaterThan(0);
          await expect.poll(async () => (await readSave(page))[key]?.health).toBe(survivorState.health);
          await page.reload();
          await page.locator('#continueGame').click();
          await expect.poll(async () => (await state())[key]?.health).toBe(survivorState.health);
          expect((await state())[key]).toMatchObject({ carrying: 2, order: 'stay' });
        } else {
          await expect.poll(async () => {
            const alien = (await state()).enemies.find(enemy => enemy.kind === 'alien');
            return !alien || alien.target === 'player' || alien.awareness.mode !== 'chasing';
          }, { timeout: 5000 }).toBe(true);
          await expect.poll(async () => (await readSave(page))[key]?.health).toBe(0);
          await page.reload();
          await page.locator('#continueGame').click();
          await expect.poll(async () => (await state())[key]).toMatchObject({ health: 0, carrying: 2 });
        }
      }
    } finally { await context.close(); }
  });
}

test('Aino conserves gathered stone through a reload and delivers it to storage', { tag: ['@npc'] }, async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const save = await readSave(page);
  expect(save.autonomousNpc?.id).toBe('aino');
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    world.updateChunks(data.player.x, data.player.z, true);
    world.restoreDepleted(data.depleted ?? []);
    for (const stone of world.group.children.filter(object => object.userData.resource === 'stone')) {
      const p = world.resourcePosition(stone);
      if (Math.hypot(p.x - data.player.x, p.z - data.player.z) > 25) continue;
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
        const x = p.x + Math.cos(angle) * 1.15, z = p.z + Math.sin(angle) * 1.15;
        const sx = p.x + Math.cos(angle) * 7, sz = p.z + Math.sin(angle) * 7;
        const y = world.heightAt(x, z), sy = world.heightAt(sx, sz);
        const query = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 0.35, limit: 64 });
        if (y <= 0.6 || sy <= 0.6 || Math.abs(y - sy) > 0.5 || !query.complete || query.obstacles.length
          || Math.hypot(x - data.player.x, z - data.player.z) < 3
          || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 4
          || (data.serviceStation && Math.hypot(sx - data.serviceStation.x, sz - data.serviceStation.z) < 12)) continue;
        const result = { x, z, sx, sz, sy, stone: stone.userData.resourceId as string };
        world.dispose();
        return result;
      }
    }
    world.dispose();
    throw new Error('No safe natural stone test site');
  }, save);
  save.autonomousNpc = { ...save.autonomousNpc!, x: site.x, z: site.z, hunger: 100, carrying: 0, activity: 'waiting' };
  save.calendar.minute = 720;
  save.wildlife = [];
  save.buildings = [{ kind: 'storage', x: site.sx, y: site.sy, z: site.sz, rotation: 0, contents: emptyStock() }];
  await writeSave(page, save);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).autonomousNpc?.carrying, { timeout: 15000 }).toBe(2);
  const carrying = await readSave(page);
  expect(carrying.depleted).toContain(site.stone);
  expect(carrying.buildings[0].contents?.stone).toBe(0);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('aino-carrying.png') });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 30000 }).toBe(2);
  const delivered = await readSave(page);
  expect(delivered.autonomousNpc?.carrying).toBe(0);
  expect(delivered.depleted).toContain(site.stone);
  await page.reload();
  await page.locator('#continueGame').click();
  const reloaded = await readSave(page);
  expect(reloaded.buildings[0].contents?.stone).toBe(2);
  expect(reloaded.autonomousNpc?.id).toBe('aino');
  await page.locator('#pauseButton').click();
  reloaded.autonomousNpc!.hunger = 40;
  reloaded.buildings[0].contents!.food = 1;
  await writeSave(page, reloaded);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food, { timeout: 10000 }).toBe(0);
  const fed = await readSave(page);
  expect(fed.autonomousNpc!.hunger).toBeGreaterThan(69);
  await page.locator('#pauseButton').click();
  fed.autonomousNpc!.carrying = 2;
  fed.buildings[0].contents = { ...emptyStock(), wood: STORAGE_CAPACITY };
  await writeSave(page, fed);
  await page.reload();
  await page.locator('#continueGame').click();
  await page.waitForTimeout(1500);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const full = await readSave(page);
  expect(full.autonomousNpc).toMatchObject({ carrying: 2, activity: 'waiting' });
  expect(full.buildings[0].contents).toEqual({ ...emptyStock(), wood: STORAGE_CAPACITY });
  await page.reload();
  await page.locator('#continueGame').click();
  expect((await readSave(page)).autonomousNpc?.carrying).toBe(2);
  await page.locator('#pauseButton').click();
  const resumed = await readSave(page);
  resumed.buildings[0].contents = emptyStock();
  resumed.autonomousNpc!.order = 'work';
  await writeSave(page, resumed);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 30000 }).toBe(2);
  const resumedDelivery = await readSave(page);
  expect(resumedDelivery.autonomousNpc).toMatchObject({ order: 'work', carrying: 0 });
  expect(resumedDelivery.depleted.filter(id => id === site.stone)).toHaveLength(1);
  await page.reload();
  await page.locator('#continueGame').click();
  expect((await readSave(page)).buildings[0].contents?.stone).toBe(2);
});

test('Aino follows without crossing a long wall and walks around a short wall', { tag: ['@npc'] }, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  const site = await page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const world = new World(data.seed);
    world.updateChunks(data.player.x, data.player.z, true);
    for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
      const x = Math.round((data.player.x + dx) / 2) * 2;
      const z = Math.round((data.player.z + dz - 1) / 2) * 2 + 1;
      const y = world.heightAt(x, z);
      if (y <= 1 || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 10
        || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 14)) continue;
      if ([-3, 0, 3].some(offset => Math.abs(world.heightAt(x, z + offset) - y) > 0.3)) continue;
      const query = world.collisionObstacles({ from: { x, z: z - 3 }, to: { x, z: z + 3 }, radius: 0.5, limit: 64 });
      if (!query.complete || query.obstacles.length) continue;
      const playerY = world.heightAt(x, z - 3);
      const position = { x, y, z, playerY, player: planetPositionToGeographic(x, z - 3, playerY) };
      world.dispose();
      return position;
    }
    world.dispose();
    throw new Error('No safe wall-follow test site');
  }, saved);
  saved.player = { x: site.x, y: site.playerY, z: site.z - 3 };
  saved.planetPositions!.player = site.player;
  saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x, z: site.z + 3, hunger: 100, carrying: 0, activity: 'waiting', order: 'follow' };
  saved.calendar.minute = 720;
  saved.wildlife = [];
  saved.buildings = [];
  saved.structures = Array.from({ length: 11 }, (_, i) => ({
    id: `wall-${i}`, kind: 'wall' as const, x: site.x + (i - 5) * 2, z: site.z, y: site.y, level: 0, rotation: 0 as const, open: false,
  }));
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  const snapshot = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { autonomousNpc: { x: number; z: number } | null };
  }).__newDawnState().autonomousNpc);
  await expect.poll(async () => {
    const npc = await snapshot();
    return npc ? site.z + 3 - npc.z : 0;
  }, { timeout: 10000 }).toBeGreaterThan(0.5);
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(500);
    expect((await snapshot())?.z).toBeGreaterThan(site.z + 0.1);
  }

  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const shortWall = await readSave(page);
  Object.assign(shortWall.autonomousNpc!, { x: site.x, z: site.z + 3, order: 'follow', activity: 'waiting' });
  shortWall.structures = [{ id: 'short-wall', kind: 'wall', x: site.x, z: site.z,
    y: site.y, level: 0, rotation: 0, open: false }];
  await writeSave(page, shortWall);
  await page.reload();
  await page.locator('#continueGame').click();
  let arrived = false;
  for (let i = 0; i < 80; i++) {
    await page.waitForTimeout(250);
    const npc = await snapshot();
    expect(npc).not.toBeNull();
    expect(Math.abs(npc!.x - site.x) < 1.3 && Math.abs(npc!.z - site.z) < 0.3).toBe(false);
    if (npc!.z < site.z - 0.4 && Math.hypot(npc!.x - site.x, npc!.z - (site.z - 3)) < 2.4) {
      arrived = true;
      break;
    }
  }
  expect(arrived).toBe(true);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const completed = await readSave(page);
  expect(completed.autonomousNpc!.order).toBe('follow');
  await page.reload();
  await page.locator('#continueGame').click();
  expect((await readSave(page)).autonomousNpc!.order).toBe('follow');
});

test('a wall blocks a stone and prevents an angry Aino from attacking through it', { tag: ['@npc'] }, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#newGame').click();
  const yaw = await page.evaluate(() => (window as unknown as {
    __newDawnState(): { player: { yaw: number } };
  }).__newDawnState().player.yaw);
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const saved = await readSave(page);
  const site = await page.evaluate(async ({ save, yaw }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { movePlanetPosition, planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const world = new World(save.seed);
    world.updateChunks(save.player.x, save.player.z, true);
    for (let x = -20; x <= 20; x += 2) for (let z = -19; z <= 21; z += 2) {
      const wallY = world.heightAt(x, z);
      const from = { x: x + 1.24, z: z + 1.25 };
      const target = movePlanetPosition(from, yaw * 180 / Math.PI, 3.5);
      const y = world.heightAt(from.x, from.z), targetY = world.heightAt(target.x, target.z);
      if (wallY < 1 || Math.max(Math.abs(y - wallY), Math.abs(targetY - wallY)) > 0.2
        || (save.serviceStation && Math.hypot(x - save.serviceStation.x, z - save.serviceStation.z) < 15)) continue;
      const obstacles = world.collisionObstacles({ from, to: target, radius: 0.7, limit: 64 });
      if (!obstacles.complete || obstacles.obstacles.length) continue;
      world.dispose();
      return { x, z, y, wallY, from, target, geographic: planetPositionToGeographic(from.x, from.z, y) };
    }
    world.dispose();
    throw new Error('No clear wall combat site');
  }, { save: saved, yaw });
  saved.player = { ...site.from, y: site.y };
  saved.planetPositions!.player = site.geographic;
  saved.npc = { x: site.x + 30, z: site.z + 30 };
  saved.vehicle = { ...saved.vehicle, x: site.x + 40, z: site.z + 40 };
  const positions = await page.evaluate(async data => {
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    return { npc: planetPositionToGeographic(data.npc.x, data.npc.z),
      vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
  }, saved);
  saved.planetPositions!.npc = positions.npc;
  saved.planetPositions!.vehicle = positions.vehicle;
  saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.target.x, z: site.target.z,
    carrying: 0, hunger: 100, activity: 'resting', order: 'stay' };
  saved.structures = [{ id: 'combat-wall', kind: 'wall', x: site.x, z: site.z, y: site.wallY,
    level: 0, rotation: 0, open: false }];
  saved.buildings = [];
  saved.wildlife = [];
  saved.calendar.minute = 720;
  saved.stones = 2;
  saved.selectedWeapon = 'stones';
  await writeSave(page, saved);
  await page.reload();
  await page.locator('#continueGame').click();
  const snapshot = () => page.evaluate(() => (window as unknown as {
    __newDawnState(): { health: number; selectedWeapon: string; lastStoneImpact: { kind: string } | null;
      autonomousNpc: { x: number; z: number; health?: number; grudgeSeconds?: number } };
  }).__newDawnState());
  await expect.poll(async () => (await snapshot()).selectedWeapon).toBe('stones');
  await page.keyboard.press('c');
  await expect.poll(async () => (await snapshot()).lastStoneImpact?.kind).toBe('structure');
  expect((await snapshot()).autonomousNpc.health).toBeUndefined();
  expect((await snapshot()).autonomousNpc.grudgeSeconds).toBeUndefined();
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  const angry = await readSave(page);
  angry.autonomousNpc!.health = 75;
  angry.autonomousNpc!.grudgeSeconds = 30;
  delete angry.autonomousNpc!.order;
  await writeSave(page, angry);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(async () => (await snapshot()).autonomousNpc?.grudgeSeconds).toBeLessThan(30);
  const before = await snapshot();
  await page.waitForTimeout(5000);
  const after = await snapshot();
  expect(after.health).toBe(before.health);
  expect(after.autonomousNpc.z).toBeLessThan(site.z);
  expect(Math.hypot(after.autonomousNpc.x - before.autonomousNpc.x, after.autonomousNpc.z - before.autonomousNpc.z)).toBeLessThan(0.1);
});

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`Aino remembers a stone attack, defends herself and stays dead in ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      const yaw = await page.evaluate(() => (window as unknown as {
        __newDawnState(): { player: { yaw: number } };
      }).__newDawnState().player.yaw);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      const site = await page.evaluate(async ({ save, yaw }) => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { movePlanetPosition, planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(save.seed);
        world.updateChunks(save.player.x, save.player.z, true);
        for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
          const x = save.player.x + dx, z = save.player.z + dz, y = world.heightAt(x, z);
          const target = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, 3);
          const ty = world.heightAt(target.x, target.z);
          if (y < 1 || Math.abs(y - ty) > 0.15
            || (save.serviceStation && Math.hypot(x - save.serviceStation.x, z - save.serviceStation.z) < 15)) continue;
          const obstacles = world.collisionObstacles({ from: { x, z }, to: target, radius: 0.7, limit: 64 });
          if (!obstacles.complete || obstacles.obstacles.length) continue;
          world.dispose();
          return { x, y, z, target, geographic: planetPositionToGeographic(x, z, y) };
        }
        world.dispose();
        throw new Error('No clear site for Aino combat');
      }, { save: saved, yaw });
      saved.player = { x: site.x, y: site.y, z: site.z };
      saved.planetPositions!.player = site.geographic;
      saved.npc = { x: site.x + 30, z: site.z + 30 };
      saved.vehicle = { ...saved.vehicle, x: site.x + 40, z: site.z + 40 };
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return { npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
      }, saved);
      saved.planetPositions!.npc = positions.npc;
      saved.planetPositions!.vehicle = positions.vehicle;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.target.x, z: site.target.z, carrying: 2, hunger: 100,
        activity: 'resting', order: 'stay', inventory: { food: 1 } };
      saved.calendar.minute = 720;
      saved.buildings = [];
      saved.structures = [];
      saved.wildlife = [];
      saved.stones = 10;
      saved.selectedWeapon = 'stones';
      saved.resources.stone = 0;
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const snapshot = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { health: number; selectedWeapon: string;
          player: { x: number; z: number; yaw: number }; autonomousNpc: { x: number; z: number; health?: number; grudgeSeconds?: number; carrying: number } };
      }).__newDawnState());
      const throwStone = async () => {
        if (layout.touch) await page.locator('#weaponButton').tap();
        else await page.keyboard.press('c');
      };
      await expect.poll(async () => (await snapshot()).selectedWeapon).toBe('stones');
      await throwStone();
      await page.waitForTimeout(1000);
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.health).toBe(75);
      expect((await readSave(page)).autonomousNpc).toMatchObject({ carrying: 2 });
      expect((await readSave(page)).autonomousNpc?.order).toBeUndefined();
      await expect.poll(async () => (await snapshot()).health, { timeout: 12000 }).toBeLessThan(100);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const hurt = await readSave(page);
      expect(hurt.autonomousNpc!.grudgeSeconds).toBeGreaterThan(0);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText('Aino');
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText('Aino remembers your attack and refuses to join');
      await expect(page.locator('#ainoRecruit')).toBeDisabled();
      await page.locator('#closeAino').click();
      for (const health of [50, 25, 0]) {
        await page.waitForTimeout(700);
        if (health === 50 && !layout.touch) {
          await page.keyboard.press('1');
          await page.keyboard.press('Space');
        } else await throwStone();
        await expect.poll(async () => (await readSave(page)).autonomousNpc?.health).toBe(health);
      }
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('aino-dead.png') });
      const deadSave = await readSave(page);
      const previousWood = deadSave.resources.wood;
      if (!layout.touch) {
        deadSave.resources.wood = 120;
        await writeSave(page, deadSave);
      }
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).autonomousNpc).toMatchObject({ health: 0, carrying: 2 });
      await expect(page.locator('#actionB span')).toHaveText('Aino');
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText('Aino has died');
      if (!layout.touch) {
        await page.locator('#ainoLoot').click();
        await expect(page.locator('#panelNotification')).toContainText('Pack full');
        expect((await readSave(page)).autonomousNpc?.carrying).toBe(2);
        await page.locator('#ainoLootFood').click();
        await expect(page.locator('#panelNotification')).toContainText('Pack full');
        expect((await readSave(page)).autonomousNpc?.inventory?.food).toBe(1);
        const freedSave = await readSave(page);
        freedSave.resources.wood = previousWood;
        await writeSave(page, freedSave);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect(page.locator('#actionB span')).toHaveText('Aino');
        await page.keyboard.press('e');
        await expect(page.locator('#ainoPanel')).toBeVisible();
      }
      await page.locator('#ainoLoot').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.carrying).toBe(0);
      expect((await readSave(page)).resources.stone).toBe(2);
      await page.locator('#ainoLootFood').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.inventory?.food).toBe(0);
      expect((await readSave(page)).resources.food).toBe(deadSave.resources.food + 1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).autonomousNpc).toMatchObject({ health: 0, carrying: 0 });
      expect((await readSave(page)).resources.stone).toBe(2);
      expect((await readSave(page)).resources.food).toBe(deadSave.resources.food + 1);
    } finally { await context.close(); }
  });
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`Aino interaction ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('can refuse, then follow and stay without losing her cargo across reload', { tag: ['@npc'] }, async ({ page }, testInfo) => {
      test.setTimeout(120000);
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      const { x, z } = saved.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: x + 1.5, z, hunger: 25, carrying: 2, activity: 'waiting' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: x + 100, z, hunger: 100, thirst: 100, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => ({
        ...worker, x: x + 110, z, hunger: 100, thirst: 100, order: 'stay',
      }));
      saved.calendar.minute = 720;
      saved.buildings = [];
      saved.wildlife = [];
      saved.npc = { x: x + 30, z: z + 30 };
      saved.vehicle = { ...saved.vehicle, x: x + 40, z: z + 40 };
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return {
          npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z),
        };
      }, saved);
      saved.planetPositions!.npc = positions.npc;
      saved.planetPositions!.vehicle = positions.vehicle;
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const interact = async () => {
        await expect(page.locator('#actionB span')).toHaveText('Aino');
        if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
        await expect(page.locator('#ainoPanel')).toBeVisible();
      };
      await interact();
      await page.locator('#ainoRecruit').click();
      await expect(page.locator('#panelNotification')).toHaveText('Aino is too hungry to join');
      expect((await readSave(page)).autonomousNpc?.order).toBeUndefined();
      await page.locator('#closeAino').click();
      await page.locator('#pauseButton').click();
      const fed = await readSave(page);
      fed.autonomousNpc!.hunger = 100;
      await writeSave(page, fed);
      await page.reload();
      await page.locator('#continueGame').click();
      await interact();
      await page.locator('#ainoRecruit').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.order).toBe('stay');
      await page.locator('[data-aino-order="follow"]').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.order).toBe('follow');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('aino-orders.png') });
      await page.locator('#closeAino').click();
      const snapshot = () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { player: { x: number; z: number }; autonomousNpc: { x: number; z: number; activity: string } };
      }).__newDawnState());
      const before = await snapshot();
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await page.context().newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          const direction = layout.name === 'landscape' ? { x: center.x + 37, y: center.y } : { x: center.x, y: center.y - 37 };
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...direction, id: 1 }] });
          await page.waitForTimeout(1200);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        await page.keyboard.down('w');
        await page.waitForTimeout(1200);
        await page.keyboard.up('w');
      }
      expect(Math.hypot((await snapshot()).player.x - before.player.x, (await snapshot()).player.z - before.player.z)).toBeGreaterThan(1);
      await expect.poll(async () => {
        const aino = (await snapshot()).autonomousNpc;
        return Math.hypot(aino.x - before.autonomousNpc.x, aino.z - before.autonomousNpc.z);
      }, { timeout: 15000 }).toBeGreaterThan(0.5);
      await expect.poll(async () => {
        const current = await snapshot();
        return Math.hypot(current.player.x - current.autonomousNpc.x, current.player.z - current.autonomousNpc.z);
      }, { timeout: 15000 }).toBeLessThan(3);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const followed = await readSave(page);
      expect(followed.autonomousNpc).toMatchObject({ order: 'follow', carrying: 2 });
      await page.reload();
      await page.locator('#continueGame').click();
      await interact();
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.order).toBe('stay');
      await page.locator('#closeAino').click();
      const staying = (await snapshot()).autonomousNpc;
      await page.waitForTimeout(1500);
      const after = (await snapshot()).autonomousNpc;
      expect(Math.hypot(after.x - staying.x, after.z - staying.z)).toBeLessThan(0.05);
      expect((await readSave(page)).autonomousNpc).toMatchObject({ order: 'stay', carrying: 2 });
      if (layout.name === 'landscape') {
        await page.evaluate(() => localStorage.setItem('new-dawn-language', 'fi'));
        await page.reload();
        await page.locator('#continueGame').click();
      }
      await interact();
      if (layout.name === 'landscape') {
        await expect(page.locator('#ainoTitle')).toHaveText('AINO · SELVIYTYJÄ');
        await expect(page.locator('[data-aino-order="work"]')).toHaveText('TYÖSKENTELE ITSENÄISESTI');
        await expect(page.locator('#closeAino')).toHaveAttribute('aria-label', 'Sulje Ainon valikko');
      }
      await page.locator('[data-aino-order="work"]').click();
      await expect.poll(async () => (await readSave(page)).autonomousNpc?.order).toBe('work');
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).autonomousNpc).toMatchObject({ order: 'work', carrying: 2 });
    });

    test('does not intercept a nearby storage interaction', { tag: ['@npc'] }, async ({ page }) => {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      const { x, z, y } = saved.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: x + 0.75, z, activity: 'resting' };
      saved.calendar.minute = 60;
      saved.buildings = [{ kind: 'storage', x: x + 2.6, y: y ?? 0, z, rotation: 0, contents: emptyStock() }];
      saved.npc.x = x + 30;
      saved.npc.z = z + 30;
      saved.vehicle.x = x + 40;
      saved.vehicle.z = z + 40;
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return {
          npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z),
        };
      }, saved);
      saved.planetPositions!.npc = positions.npc;
      saved.planetPositions!.vehicle = positions.vehicle;
      saved.wildlife = [];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText('Storage');
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#storagePanel')).toBeVisible();
    });
  });
}
