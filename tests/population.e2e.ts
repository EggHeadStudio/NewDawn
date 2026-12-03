import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';

async function readSave(page: Page): Promise<SaveData> {
  return page.evaluate(() => new Promise<SaveData>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onerror = () => reject(get.error);
      get.onsuccess = () => { db.close(); resolve(get.result); };
    };
  }));
}

async function writeSave(page: Page, save: SaveData) {
  if (!await page.locator('#resumeGame').isVisible()) {
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#panelNotification')).toHaveText('World saved');
  }
  await page.evaluate(data => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(data, 'primary');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), save);
}

type Person = { id: string; x: number; z: number; hunger: number; thirst?: number; carrying: number; activity: string; order?: string;
  grudgeSeconds?: number; visible: boolean };
async function samplePopulationPerformance(page: Page) {
  return page.evaluate(() => new Promise<{
    fps: number; p95: number; over50: number; people: number; animals: number;
  }>(resolve => {
    const state = (window as unknown as { __newDawnState(): {
      population: Person[]; wildlife: unknown[];
    } }).__newDawnState();
    const frames: number[] = [];
    let start = 0, previous = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      if (previous) frames.push(now - previous);
      previous = now;
      if (now - start < 5000) { requestAnimationFrame(tick); return; }
      const sorted = [...frames].sort((a, b) => a - b);
      resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
        over50: frames.filter(time => time > 50).length, people: state.population.length, animals: state.wildlife.length });
    };
    requestAnimationFrame(tick);
  }));
}
const layouts = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
];
const founderIds = ['aino', 'leena', 'sini', 'kaisa', 'elias', 'maija', 'onni', 'helmi', 'ville', 'aava'];

for (const layout of layouts) {
  test(`thirsty population with wood stores performance sample: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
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
      const sites = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        try {
          return Array.from({ length: 12 }, (_, i) => {
            const angle = i * Math.PI / 6;
            const x = data.player.x + Math.cos(angle) * 20, z = data.player.z + Math.sin(angle) * 20;
            return { x, y: world.heightAt(x, z), z };
          });
        } finally { world.dispose(); }
      }, saved);
      saved.buildings = sites.map(site => ({ kind: 'storage', ...site, rotation: 0,
        contents: { ...emptyStock(), wood: 3 } }));
      if (saved.serviceStation) saved.serviceStation.suppliesWater = 0;
      saved.autonomousNpc = { ...saved.autonomousNpc!, hunger: 100, thirst: 10, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, hunger: 100, thirst: 10, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => ({ ...worker, hunger: 100, thirst: 10, order: 'stay' }));
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population.length)).toBe(10);
      const sample = await samplePopulationPerformance(page);
      console.log(`${layout.name} thirsty population and 12 stores: ${JSON.stringify(sample)}`);
      expect(sample.people).toBe(10);
      await testInfo.attach('thirst-performance', { body: JSON.stringify(sample), contentType: 'application/json' });
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('thirst-performance.png') });
    } finally { await context.close(); }
  });

  test(`natural population performance sample: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population.length)).toBe(10);
      const sample = await samplePopulationPerformance(page);
      console.log(`${layout.name} natural sample: ${JSON.stringify(sample)}`);
      await testInfo.attach('natural-performance', { body: JSON.stringify(sample), contentType: 'application/json' });
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('natural-performance.png') });
    } finally { await context.close(); }
  });

  test(`replacement population performance sample: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const save = await readSave(page);
      save.autonomousNpc = { ...save.autonomousNpc!, health: 0, replacement: { remaining: 0 } };
      save.secondSurvivor = { ...save.secondSurvivor!, hunger: 40, order: 'stay' };
      save.additionalWorkers = save.additionalWorkers!.map(worker => ({ ...worker, hunger: 40, order: 'stay' }));
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population.some(person => person.id === 'wanderer-1'))).toBe(true);
      const sample = await samplePopulationPerformance(page);
      console.log(`${layout.name} replacement sample: ${JSON.stringify(sample)}`);
      await testInfo.attach('replacement-performance', { body: JSON.stringify(sample), contentType: 'application/json' });
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('replacement-performance.png') });
    } finally { await context.close(); }
  });

  test(`natural population, reload and legacy migration: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const population = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { population: Person[] };
    }).__newDawnState().population);
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await expect.poll(async () => (await population()).length).toBe(10);
      const start = await population();
      expect(start.map(p => p.id)).toEqual(founderIds);
      await expect.poll(async () => {
        const now = await population();
        return Math.max(...now.slice(2).map((p, i) => Math.hypot(p.x - start[i + 2].x, p.z - start[i + 2].z)));
      }, { timeout: 20000 }).toBeGreaterThan(0.5);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('natural-population.png') });
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      expect(saved.additionalWorkers?.map(p => p.id)).toEqual(founderIds.slice(2));
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).length).toBe(10);
      const loaded = await population();
      for (const person of saved.additionalWorkers!) {
        const current = loaded.find(p => p.id === person.id)!;
        expect(Math.hypot(current.x - person.x, current.z - person.z)).toBeLessThan(0.5);
        expect(current.carrying).toBe(person.carrying);
      }

      // An older save can have Leena but no Aino; her saved position must be reserved before Aino spawns.
      const missingAino = structuredClone(saved);
      delete missingAino.autonomousNpc;
      missingAino.secondSurvivor = { ...missingAino.secondSurvivor!, x: saved.player.x + 100,
        z: saved.player.z + 100, order: 'stay' };
      missingAino.calendar.minute = 60;
      await writeSave(page, missingAino);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).some(p => p.id === 'aino')).toBe(true);
      const spawn = (await population()).find(p => p.id === 'aino')!;
      missingAino.secondSurvivor = { ...missingAino.secondSurvivor!, x: spawn.x, z: spawn.z };
      await writeSave(page, missingAino);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => {
        const people = await population();
        const aino = people.find(p => p.id === 'aino');
        const leena = people.find(p => p.id === 'leena');
        return aino && leena ? Math.hypot(aino.x - leena.x, aino.z - leena.z) : 0;
      }).toBeGreaterThanOrEqual(1.99);

      const waiting = structuredClone(saved);
      waiting.additionalWorkers = waiting.additionalWorkers!.filter(p => p.id !== 'kaisa');
      waiting.pendingAdditionalWorkers = ['kaisa'];
      waiting.autonomousNpc = { ...waiting.autonomousNpc!, health: 0, replacement: { remaining: 0 } };
      const sea = await page.evaluate(async seed => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { movePlanetPosition, planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(seed);
        for (let x = -19000000; x <= 19000000; x += 1000000) for (let z = -9000000; z <= 9000000; z += 1000000) {
          if (world.heightAt(x, z) > -1) continue;
          const center = { x, z }, geographic = planetPositionToGeographic(x, z);
          let water = true;
          for (let radius = 4; radius <= 30 && water; radius += 2) for (let angle = 0; angle < 360; angle += 30) {
            const point = movePlanetPosition(center, angle, radius, geographic);
            if (world.heightAt(point.x, point.z) > 0.6) { water = false; break; }
          }
          if (water) {
            const y = world.heightAt(x, z);
            world.dispose();
            return { x, z, y, geographic: planetPositionToGeographic(x, z, y) };
          }
        }
        world.dispose();
        throw new Error('No sea site found for the blocked spawn test');
      }, waiting.seed);
      waiting.player = { x: sea.x, z: sea.z, y: sea.y };
      waiting.planetPositions!.player = sea.geographic;
      await writeSave(page, waiting);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).length).toBe(9);
      await page.waitForTimeout(16000);
      expect((await population()).some(p => p.id === 'kaisa')).toBe(false);
      expect((await population()).some(p => p.id === 'wanderer-1')).toBe(false);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const blocked = await readSave(page);
      expect(blocked.pendingAdditionalWorkers).toEqual(['kaisa']);
      expect(blocked.additionalWorkers!.some(p => p.id === 'kaisa')).toBe(false);
      expect(blocked.autonomousNpc?.replacement).toEqual({ remaining: 0 });
      blocked.player = saved.player;
      blocked.planetPositions!.player = saved.planetPositions!.player;
      await writeSave(page, blocked);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).filter(p => p.id === 'kaisa').length).toBe(1);
      await expect.poll(async () => (await population()).filter(p => p.id === 'wanderer-1').length).toBe(1);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const arrived = await readSave(page);
      expect(arrived.pendingAdditionalWorkers).toEqual([]);
      expect(arrived.additionalWorkers!.filter(p => p.id === 'kaisa')).toHaveLength(1);
      expect(arrived.autonomousNpc?.replacement).toEqual({ remaining: 0, successor: 'wanderer-1' });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).filter(p => p.id === 'kaisa').length).toBe(1);

      // Simulate an existing pre-population save, preserving both original people.
      delete saved.additionalWorkers;
      delete saved.pendingAdditionalWorkers;
      delete saved.expandedPopulation;
      saved.autonomousNpc!.carrying = 2;
      saved.autonomousNpc!.health = 75;
      saved.autonomousNpc!.order = 'stay';
      saved.secondSurvivor!.health = 0;
      saved.secondSurvivor!.carrying = 2;
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).length).toBe(10);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const migrated = await readSave(page);
      expect(migrated.autonomousNpc).toMatchObject({ carrying: 2, health: 75, order: 'stay' });
      expect(migrated.secondSurvivor).toMatchObject({ carrying: 2, health: 0 });
      expect(migrated.additionalWorkers?.map(p => p.id)).toEqual(founderIds.slice(2));
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).map(p => p.id)).toEqual(founderIds);
      const distant = await readSave(page);
      distant.additionalWorkers = distant.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: distant.player.x + 100, z: distant.player.z, carrying: 2, order: 'stay', health: 75,
          hunger: 80, thirst: 70, grudgeSeconds: 100 }
        : worker);
      await writeSave(page, distant);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).find(p => p.id === 'sini')?.visible).toBe(false);
      const away = (await population()).find(p => p.id === 'sini')!;
      await page.waitForTimeout(1000);
      const later = (await population()).find(p => p.id === 'sini')!;
      expect(later).toMatchObject({ x: away.x, z: away.z, carrying: 2 });
      expect(later.grudgeSeconds!).toBeLessThan(away.grudgeSeconds!);
      expect(later.hunger).toBeLessThan(away.hunger);
      expect(later.thirst!).toBeLessThan(away.thirst!);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const returned = await readSave(page);
      expect(returned.additionalWorkers!.find(p => p.id === 'sini')!.grudgeSeconds!).toBeLessThan(100);
      expect(returned.additionalWorkers!.find(p => p.id === 'sini')!.hunger).toBeLessThan(80);
      expect(returned.additionalWorkers!.find(p => p.id === 'sini')!.thirst!).toBeLessThan(70);
      const location = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        const y = world.heightAt(data.x, data.z);
        world.dispose();
        return { y, geographic: planetPositionToGeographic(data.x, data.z, y) };
      }, { seed: returned.seed, x: away.x, z: away.z });
      returned.player = { x: away.x, z: away.z, y: location.y };
      returned.planetPositions!.player = location.geographic;
      await writeSave(page, returned);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).find(p => p.id === 'sini')?.visible).toBe(true);
      expect((await population()).find(p => p.id === 'sini')).toMatchObject({ carrying: 2, order: 'stay', health: 75 });
      expect((await population()).filter(p => p.id === 'sini')).toHaveLength(1);
    } finally { await context.close(); }
  });

  test(`a deceased survivor is retained when a new wanderer arrives: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(90000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const population = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { population: Person[] };
    }).__newDawnState().population);
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const saved = await readSave(page);
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.autonomousNpc = { ...saved.autonomousNpc!, health: 0, carrying: 2, order: 'stay',
        grudgeSeconds: 30, replacement: { remaining: 1 } };
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).filter(person => person.id === 'wanderer-1').length,
        { timeout: 15000 }).toBe(1);
      const arrived = await readSave(page);
      expect(arrived.autonomousNpc).toMatchObject({ id: 'aino', health: 0, carrying: 2,
        grudgeSeconds: 30, replacement: { remaining: 0, successor: 'wanderer-1' } });
      expect(arrived.additionalWorkers!.find(worker => worker.id === 'wanderer-1')).toMatchObject({
        name: 'Wanderer 1', replacementOf: 'aino', carrying: 0,
      });
      expect(arrived.additionalWorkers!.find(worker => worker.id === 'wanderer-1')!.order).toBeUndefined();
      expect(arrived.additionalWorkers!.find(worker => worker.id === 'wanderer-1')!.grudgeSeconds).toBeUndefined();
      const start = (await population()).find(person => person.id === 'wanderer-1')!;
      await expect.poll(async () => {
        const now = (await population()).find(person => person.id === 'wanderer-1')!;
        return Math.hypot(now.x - start.x, now.z - start.z);
      }, { timeout: 20000 }).toBeGreaterThan(0.3);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('wanderer-in-game.png') });
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).filter(person => person.id === 'wanderer-1').length).toBe(1);
      const reloaded = await readSave(page);
      expect(reloaded.autonomousNpc).toMatchObject({ health: 0, carrying: 2,
        replacement: { successor: 'wanderer-1' } });
      expect(reloaded.additionalWorkers!.filter(worker => worker.id === 'wanderer-1')).toHaveLength(1);

      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const interaction = await readSave(page);
      interaction.autonomousNpc = { ...interaction.autonomousNpc!, x: interaction.player.x + 100, z: interaction.player.z };
      interaction.secondSurvivor = { ...interaction.secondSurvivor!, x: interaction.player.x + 110,
        z: interaction.player.z, order: 'stay' };
      interaction.additionalWorkers = interaction.additionalWorkers!.map(worker => worker.id === 'wanderer-1'
        ? { ...worker, x: interaction.player.x + 1.5, z: interaction.player.z, hunger: 100, thirst: 100 }
        : { ...worker, x: interaction.player.x + 120, z: interaction.player.z, order: 'stay' });
      const name = interaction.additionalWorkers.find(worker => worker.id === 'wanderer-1')!.generatedIdentity!.displayName;
      await writeSave(page, interaction);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SURVIVOR`);
      await page.locator('#ainoRecruit').click();
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(worker => worker.id === 'wanderer-1')?.order).toBe('stay');
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers?.find(worker => worker.id === 'wanderer-1')?.order).toBe('stay');
    } finally { await context.close(); }
  });

  test(`simultaneous deaths have unique replacement lineages across reload: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const save = await readSave(page);
      save.autonomousNpc = { ...save.autonomousNpc!, health: 0, replacement: { remaining: 0 } };
      save.secondSurvivor = { ...save.secondSurvivor!, health: 0, replacement: { remaining: 0 } };
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.some(person => person.id === 'wanderer-1'))
        .toBe(true);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const first = await readSave(page);
      expect(first.autonomousNpc?.replacement?.successor).toBe('wanderer-1');
      expect(first.secondSurvivor?.replacement).toEqual({ remaining: 0 });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.some(person => person.id === 'wanderer-2'))
        .toBe(true);
      const both = await readSave(page);
      expect(both.autonomousNpc?.replacement?.successor).toBe('wanderer-1');
      expect(both.secondSurvivor?.replacement?.successor).toBe('wanderer-2');
      expect(both.additionalWorkers!.filter(person => person.id === 'wanderer-1')).toHaveLength(1);
      expect(both.additionalWorkers!.filter(person => person.id === 'wanderer-2')).toHaveLength(1);
      expect(both.additionalWorkers!.find(person => person.id === 'wanderer-1')?.replacementOf).toBe('aino');
      expect(both.additionalWorkers!.find(person => person.id === 'wanderer-2')?.replacementOf).toBe('leena');
      await page.reload();
      await page.locator('#continueGame').click();
      const reloaded = await readSave(page);
      expect(reloaded.additionalWorkers!.filter(person => person.id === 'wanderer-1')).toHaveLength(1);
      expect(reloaded.additionalWorkers!.filter(person => person.id === 'wanderer-2')).toHaveLength(1);
    } finally { await context.close(); }
  });

  test(`hungry workers gather finite berries and keep their own food: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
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
          world.setRenderDistance(3);
          world.updateChunks(data.player.x, data.player.z, true);
          world.restoreDepleted(data.depleted ?? []);
          const bushes = world.group.children.filter(object => object.userData.resource === 'food');
          for (const bush of bushes) {
            const point = world.resourcePosition(bush);
            if (Math.hypot(point.x - data.player.x, point.z - data.player.z) > 25) continue;
            for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
              const x = point.x + Math.cos(angle) * 1.15, z = point.z + Math.sin(angle) * 1.15;
              const y = world.heightAt(x, z);
              const query = world.collisionObstacles({ from: { x, z }, to: { x, z }, radius: 0.35, limit: 64 });
              if (y <= 1 || Math.abs(y - world.heightAt(point.x, point.z)) > 0.4 || !query.complete || query.obstacles.length
                || Math.hypot(x - data.player.x, z - data.player.z) < 3
                || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 4
                || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 12)) continue;
              const id = bush.userData.resourceId as string;
              return { x, z, storageY: world.heightAt(x + 20, z), id, otherFood: bushes.map(other => other.userData.resourceId as string)
                .filter(otherId => otherId !== id) };
            }
          }
          throw new Error('No safe natural berry test site');
        } finally { world.dispose(); }
      }, saved);
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [{ kind: 'storage', x: site.x + 20, y: site.storageY, z: site.z, rotation: 0,
        contents: { ...emptyStock(), wood: STORAGE_CAPACITY - 1, food: 1 } }];
      saved.depleted = [...new Set([...(saved.depleted ?? []), ...site.otherFood])];
      saved.autonomousNpc = { ...saved.autonomousNpc!, order: 'stay', hunger: 100 };
      saved.secondSurvivor = { ...saved.secondSurvivor!, order: 'stay', hunger: 100 };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => ({ ...worker, x: site.x, z: site.z,
        hunger: 40, thirst: 100, carrying: 2, order: 'stay',
        ...(worker.id === 'sini' ? { inventory: { food: 0, water: 1 } } : {}) }));
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).depleted?.includes(site.id), { timeout: 15000 }).toBe(true);
      const gathered = await readSave(page);
      const worker = gathered.additionalWorkers!.find(person => person.id === 'sini')!;
      expect(worker.hunger).toBeGreaterThan(69);
      expect(worker).toMatchObject({ carrying: 2, inventory: { food: 1, water: 1 } });
      expect(gathered.additionalWorkers!.find(person => person.id === 'kaisa')!).toMatchObject({ carrying: 2 });
      expect(gathered.additionalWorkers!.find(person => person.id === 'kaisa')!.hunger).toBeLessThan(41);
      expect(gathered.additionalWorkers!.find(person => person.id === 'kaisa')!.inventory).toBeUndefined();
      expect(gathered.resources.food).toBe(saved.resources.food);
      expect(gathered.buildings[0].contents?.food).toBe(1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers!.find(person => person.id === 'sini'))
        .toMatchObject({ carrying: 2, inventory: { food: 1, water: 1 } });

      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const distant = await readSave(page);
      distant.additionalWorkers = distant.additionalWorkers!.map(person => person.id === 'sini'
        ? { ...person, x: distant.player.x + 100, z: distant.player.z, hunger: 10 }
        : person);
      await writeSave(page, distant);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(person => person.id === 'sini')?.inventory?.food)
        .toBe(0);
      const eaten = (await readSave(page)).additionalWorkers!.find(person => person.id === 'sini')!;
      expect(eaten.hunger).toBeGreaterThan(39);
      expect(eaten.carrying).toBe(2);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers!.find(person => person.id === 'sini'))
        .toMatchObject({ carrying: 2, inventory: { food: 0, water: 1 } });
    } finally { await context.close(); }
  });

  test(`additional worker gathers, delivers and accepts an order: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(layout.touch ? 120000 : 240000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const save = await readSave(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        world.restoreDepleted(data.depleted ?? []);
        const stones = world.group.children.filter(o => o.userData.resource === 'stone');
        for (const stone of stones) {
          const p = world.resourcePosition(stone);
          if (Math.hypot(p.x - data.player.x, p.z - data.player.z) > 25) continue;
          for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
            const dx = Math.cos(angle), dz = Math.sin(angle);
            const x = p.x + dx * 1.15, z = p.z + dz * 1.15;
            const sx = p.x + dx * 8, sz = p.z + dz * 8;
            const y = world.heightAt(x, z), sy = world.heightAt(sx, sz);
            const query = world.collisionObstacles({ from: { x, z }, to: { x: sx, z: sz }, radius: 0.35, limit: 64 });
            if (y <= 0.6 || sy <= 0.6 || Math.abs(y - sy) > 0.5 || !query.complete || query.obstacles.length
              || Math.hypot(x - data.player.x, z - data.player.z) < 3
              || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 4
              || (data.serviceStation && Math.hypot(sx - data.serviceStation.x, sz - data.serviceStation.z) < 12)) continue;
            const result = { x, z, sx, sz, sy, stone: stone.userData.resourceId as string,
              otherStones: stones.filter(other => other !== stone).map(other => other.userData.resourceId as string) };
            world.dispose();
            return result;
          }
        }
        world.dispose();
        throw new Error('No safe natural stone test site');
      }, save);
      save.autonomousNpc = { ...save.autonomousNpc!, order: 'stay', carrying: 0 };
      save.secondSurvivor = { ...save.secondSurvivor!, order: 'stay', carrying: 0 };
      save.additionalWorkers = save.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: site.x, z: site.z, hunger: 100, carrying: 0, activity: 'waiting' }
        : { ...worker, order: 'stay', carrying: 0 });
      save.calendar.minute = 720;
      save.wildlife = [];
      save.buildings = [{ kind: 'storage', x: site.sx, y: site.sy, z: site.sz, rotation: 0, contents: emptyStock() }];
      save.depleted = [...new Set([...(save.depleted ?? []), ...site.otherStones])];
      await writeSave(page, save);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.carrying,
        { timeout: 15000 }).toBe(2);
      const carrying = await readSave(page);
      expect(carrying.depleted?.filter(id => id === site.stone)).toHaveLength(1);
      expect(carrying.buildings[0].contents?.stone).toBe(0);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone, { timeout: 35000 }).toBe(2);
      const delivered = await readSave(page);
      expect(delivered.additionalWorkers?.find(p => p.id === 'sini')?.carrying).toBe(0);
      expect(delivered.depleted?.filter(id => id === site.stone)).toHaveLength(1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.stone).toBe(2);
      expect((await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.carrying).toBe(0);

      // Reposition a saved worker for an unambiguous real E/B interaction.
      const interaction = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
          const x = data.player.x + dx, z = data.player.z + dz, y = world.heightAt(x, z);
          const target = { x: x + 1.8, z };
          const query = world.collisionObstacles({ from: { x, z }, to: target, radius: 0.5, limit: 64 });
          if (y <= 1 || Math.abs(y - world.heightAt(target.x, target.z)) > 0.3 || !query.complete || query.obstacles.length
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 15)) continue;
          world.dispose();
          return { x, y, z, target, geographic: planetPositionToGeographic(x, z, y) };
        }
        world.dispose();
        throw new Error('No clear interaction site');
      }, delivered);
      delivered.player = { x: interaction.x, y: interaction.y, z: interaction.z };
      delivered.planetPositions!.player = interaction.geographic;
      delivered.npc = { x: interaction.x + 30, z: interaction.z + 30 };
      delivered.vehicle = { ...delivered.vehicle, x: interaction.x + 40, z: interaction.z + 40 };
      const positions = await page.evaluate(async data => {
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        return { npc: planetPositionToGeographic(data.npc.x, data.npc.z),
          vehicle: planetPositionToGeographic(data.vehicle.x, data.vehicle.z) };
      }, delivered);
      delivered.planetPositions!.npc = positions.npc;
      delivered.planetPositions!.vehicle = positions.vehicle;
      delivered.autonomousNpc = { ...delivered.autonomousNpc!, x: interaction.x + 20, z: interaction.z + 20, order: 'stay' };
      delivered.secondSurvivor = { ...delivered.secondSurvivor!, x: interaction.x + 22, z: interaction.z + 22, order: 'stay' };
      delivered.additionalWorkers = delivered.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, ...interaction.target, hunger: 100, order: undefined, activity: 'waiting' }
        : { ...worker, x: interaction.x + 24, z: interaction.z + 24, order: 'stay' });
      const name = delivered.additionalWorkers.find(worker => worker.id === 'sini')!.generatedIdentity!.displayName;
      delivered.buildings = [];
      delivered.structures = [];
      await writeSave(page, delivered);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SURVIVOR`);
      await page.locator('#ainoRecruit').click();
      await page.locator('[data-aino-order="follow"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.order).toBe('follow');
      await page.locator('[data-aino-order="work"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.order).toBe('work');
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.order).toBe('stay');
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.order).toBe('stay');
      // Controlled combat fixture; cargo is set explicitly, rather than claimed as naturally gathered.
      const combat = await readSave(page);
      const target = await page.evaluate(async () => {
        const { movePlanetPosition } = await import('/NewDawn/src/planet.ts');
        const state = (window as unknown as { __newDawnState(): { player: { x: number; z: number; yaw: number } } }).__newDawnState();
        return movePlanetPosition(state.player, state.player.yaw * 180 / Math.PI, 3);
      });
      combat.additionalWorkers = combat.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: target.x, z: target.z, carrying: 2, order: 'stay', health: 100, inventory: { food: 1 } } : worker);
      combat.stones = 10;
      combat.selectedWeapon = 'stones';
      combat.resources.stone = 0;
      await writeSave(page, combat);
      await page.reload();
      await page.locator('#continueGame').click();
      const throwStone = async () => {
        if (layout.touch) await page.locator('#weaponButton').tap(); else await page.keyboard.press('c');
      };
      await page.waitForTimeout(1000);
      await throwStone();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.health).toBe(75);
      expect((await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.order).toBeUndefined();
      for (const health of [50, 25, 0]) {
        await page.waitForTimeout(700);
        await throwStone();
        await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.health).toBe(health);
      }
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')).toMatchObject({ health: 0, carrying: 2 });
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoStatus')).toHaveText(`${name} has died`);
      await page.locator('#ainoLoot').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.carrying).toBe(0);
      expect((await readSave(page)).resources.stone).toBe(2);
      await expect(page.locator('#ainoLootFood')).toBeVisible();
      await page.locator('#ainoLootFood').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.inventory?.food).toBe(0);
      expect((await readSave(page)).resources.food).toBe(combat.resources.food + 1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')).toMatchObject({ health: 0, carrying: 0 });
      expect((await readSave(page)).resources.stone).toBe(2);
      expect((await readSave(page)).resources.food).toBe(combat.resources.food + 1);
      if (!layout.touch) {
        await expect.poll(async () => (await readSave(page)).additionalWorkers?.find(p => p.id === 'sini')?.replacement?.remaining,
          { timeout: 15000 }).toBeLessThan(90);
        await page.locator('#pauseButton').click();
        await page.locator('#saveGame').click();
        await expect(page.locator('#panelNotification')).toHaveText('World saved');
        const paused = (await readSave(page)).additionalWorkers!.find(p => p.id === 'sini')!.replacement!.remaining;
        await page.waitForTimeout(1500);
        expect((await readSave(page)).additionalWorkers!.find(p => p.id === 'sini')!.replacement!.remaining).toBe(paused);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect.poll(async () => (await readSave(page)).additionalWorkers?.filter(p => p.id === 'wanderer-1').length,
          { timeout: 160000, intervals: [1000] }).toBe(1);
        const replacement = await readSave(page);
        expect(replacement.additionalWorkers!.find(p => p.id === 'sini')).toMatchObject({
          health: 0, carrying: 0, replacement: { remaining: 0, successor: 'wanderer-1' },
        });
        expect(replacement.additionalWorkers!.find(p => p.id === 'wanderer-1')!.replacementOf).toBe('sini');
      }
    } finally { await context.close(); }
  });

  test(`additional worker cannot deliver through a wall: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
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
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) {
          const x = Math.round((data.player.x + dx) / 2) * 2;
          const z = Math.round((data.player.z + dz - 1) / 2) * 2 + 1;
          const y = world.heightAt(x, z);
          if (y <= 1 || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 10
            || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 14)) continue;
          if ([-5, -3, 0, 3].some(offset => Math.abs(world.heightAt(x, z + offset) - y) > 0.3)) continue;
          const query = world.collisionObstacles({ from: { x, z: z - 3 }, to: { x, z: z + 3 }, radius: 0.5, limit: 64 });
          if (!query.complete || query.obstacles.length) continue;
          const playerY = world.heightAt(x, z - 5);
          const storageY = world.heightAt(x, z - 3);
          const result = { x, y, z, playerY, storageY, player: planetPositionToGeographic(x, z - 5, playerY) };
          world.dispose();
          return result;
        }
        world.dispose();
        throw new Error('No safe wall fixture site');
      }, saved);
      saved.player = { x: site.x, y: site.playerY, z: site.z - 5 };
      saved.planetPositions!.player = site.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x + 30, z: site.z + 30, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x + 32, z: site.z + 32, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: site.x, z: site.z + 3, hunger: 100, carrying: 2, activity: 'waiting' }
        : { ...worker, x: site.x + 34, z: site.z + 34, order: 'stay' });
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [{ kind: 'storage', x: site.x, y: site.storageY, z: site.z - 3, rotation: 0, contents: emptyStock() }];
      saved.structures = Array.from({ length: 11 }, (_, i) => ({
        id: `wall-${i}`, kind: 'wall' as const, x: site.x + (i - 5) * 2, z: site.z, y: site.y, level: 0, rotation: 0 as const, open: false,
      }));
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population.some(person => person.id === 'sini'))).toBe(true);
      const sini = async () => (await page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population)).find(person => person.id === 'sini')!;
      await expect.poll(async () => site.z + 3 - (await sini()).z, { timeout: 10000 }).toBeGreaterThan(0.5);
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(500);
        expect((await sini()).z).toBeGreaterThan(site.z + 0.1);
      }
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const blocked = await readSave(page);
      expect(blocked.additionalWorkers?.find(worker => worker.id === 'sini')?.carrying).toBe(2);
      expect(blocked.buildings[0].contents?.stone).toBe(0);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).additionalWorkers?.find(worker => worker.id === 'sini')?.carrying).toBe(2);
    } finally { await context.close(); }
  });

  test(`distant workers share nearby finite stock without crossing a wall: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const population = () => page.evaluate(() => (window as unknown as {
      __newDawnState(): { population: Person[] };
    }).__newDawnState().population);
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
          for (let dx = 100; dx <= 160; dx += 2) for (let dz = -30; dz <= 30; dz += 2) {
            const x = Math.round((data.player.x + dx) / 2) * 2;
            const z = Math.round((data.player.z + dz - 1) / 2) * 2 + 1;
            const y = world.heightAt(x, z);
            if (y <= 1 || [-1, 1].some(offset => Math.abs(world.heightAt(x, z + offset) - y) > 0.2)) continue;
            return { x, y, z };
          }
          throw new Error('No dry distant storage test site');
        } finally { world.dispose(); }
      }, saved);
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [{ kind: 'storage', x: site.x, y: site.y, z: site.z - 1, rotation: 0,
        contents: { ...emptyStock(), water: 1 } }];
      saved.structures = [];
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => worker.id === 'sini' || worker.id === 'kaisa'
        ? { ...worker, x: site.x, z: site.z + 1, hunger: 100, thirst: 10, carrying: 0, order: 'stay',
          health: 100, grudgeSeconds: 0, activity: 'waiting' }
        : { ...worker, x: site.x + 100, z: site.z, hunger: 100, thirst: 100, order: 'stay' });
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.water).toBe(0);
      const consumed = await readSave(page);
      const workers = consumed.additionalWorkers!.filter(worker => worker.id === 'sini' || worker.id === 'kaisa');
      expect(workers.filter(worker => worker.thirst! > 39)).toHaveLength(1);
      expect(workers.filter(worker => worker.thirst! < 11)).toHaveLength(1);
      expect(consumed.additionalWorkers!.filter(worker => worker.id !== 'sini' && worker.id !== 'kaisa'
        && worker.thirst! > 99)).toHaveLength(6);
      expect((await population()).filter(person => person.id === 'sini' || person.id === 'kaisa')
        .every(person => !person.visible)).toBe(true);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.water).toBe(0);
      expect((await readSave(page)).additionalWorkers!.filter(worker =>
        (worker.id === 'sini' || worker.id === 'kaisa') && worker.thirst! > 39)).toHaveLength(1);

      const food = structuredClone(saved);
      food.buildings[0].contents = { ...emptyStock(), food: 1 };
      food.additionalWorkers = food.additionalWorkers!.map(worker => worker.id === 'sini' || worker.id === 'kaisa'
        ? { ...worker, hunger: 10, thirst: 100 } : worker);
      await writeSave(page, food);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.food).toBe(0);
      const fed = await readSave(page);
      const fedWorkers = fed.additionalWorkers!.filter(worker => worker.id === 'sini' || worker.id === 'kaisa');
      expect(fedWorkers.filter(worker => worker.hunger > 39)).toHaveLength(1);
      expect(fedWorkers.filter(worker => worker.hunger < 11)).toHaveLength(1);
      expect(fed.additionalWorkers!.filter(worker => worker.id !== 'sini' && worker.id !== 'kaisa'
        && worker.hunger > 99)).toHaveLength(6);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.food).toBe(0);

      const angry = structuredClone(saved);
      angry.additionalWorkers = angry.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, grudgeSeconds: 30 } : { ...worker, health: 0 });
      await writeSave(page, angry);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).find(person => person.id === 'sini')?.visible).toBe(false);
      await page.waitForTimeout(1200);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const refused = await readSave(page);
      expect(refused.buildings[0].contents?.water).toBe(1);
      expect(refused.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeLessThan(11);
      expect(refused.additionalWorkers!.find(worker => worker.id === 'kaisa')!.thirst).toBe(10);

      const alternateWater = structuredClone(saved);
      alternateWater.buildings = [
        { kind: 'storage', x: site.x, y: site.y, z: site.z - 1, rotation: 0,
          contents: { ...emptyStock(), water: 1 } },
        { kind: 'storage', x: site.x, y: site.y, z: site.z + 3.3, rotation: 0,
          contents: { ...emptyStock(), water: 1 } },
      ];
      alternateWater.structures = [{ id: 'remote-water-wall', kind: 'wall', x: site.x, z: site.z, y: site.y,
        level: 0, rotation: 0, open: false }];
      alternateWater.additionalWorkers = alternateWater.additionalWorkers!.map(worker => worker.id === 'sini'
        ? worker : { ...worker, x: site.x + 100, z: site.z, hunger: 100, thirst: 100 });
      await writeSave(page, alternateWater);
      await page.reload();
      await page.locator('#continueGame').click();
      const sight = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { enemySightBlocked } = await import('/NewDawn/src/enemy-awareness.ts');
        const world = new World(data.seed);
        const worker = data.additionalWorkers!.find(person => person.id === 'sini')!;
        try {
          return data.buildings.map((building, index) => enemySightBlocked(
            { x: worker.x, y: world.heightAt(worker.x, worker.z) + 0.9, z: worker.z },
            { x: building.x, y: building.y + 0.9, z: building.z }, data.structures,
            data.buildings.filter((_, other) => other !== index), (x, z) => world.heightAt(x, z)));
        } finally { world.dispose(); }
      }, alternateWater);
      expect(sight).toEqual([true, false]);
      await expect.poll(async () => (await readSave(page)).buildings[1].contents?.water).toBe(0);
      const alternativeUsed = await readSave(page);
      expect(alternativeUsed.buildings[0].contents?.water).toBe(1);
      expect(alternativeUsed.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings.map(building => building.contents?.water)).toEqual([1, 0]);

      await page.locator('#pauseButton').click();
      const nearbyAlternative = structuredClone(alternateWater);
      const playerSite = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        try {
          const x = data.site.x + 5, z = data.site.z + 1, y = world.heightAt(x, z);
          return { x, y, z, geographic: planetPositionToGeographic(x, z, y) };
        } finally { world.dispose(); }
      }, { seed: saved.seed, site });
      nearbyAlternative.player = { x: playerSite.x, y: playerSite.y, z: playerSite.z };
      nearbyAlternative.planetPositions!.player = playerSite.geographic;
      await writeSave(page, nearbyAlternative);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[1].contents?.water).toBe(0);
      const nearbyUsed = await readSave(page);
      expect(nearbyUsed.buildings[0].contents?.water).toBe(1);
      expect(nearbyUsed.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);

      await page.locator('#pauseButton').click();
      const blocked = structuredClone(saved);
      blocked.structures = [{ id: 'remote-wall', kind: 'wall', x: site.x, z: site.z, y: site.y,
        level: 0, rotation: 0, open: false }];
      blocked.additionalWorkers = blocked.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, carrying: 2, hunger: 100, thirst: 100, order: 'work' } : { ...worker, health: 0 });
      blocked.buildings[0].contents = emptyStock();
      await writeSave(page, blocked);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await population()).find(person => person.id === 'sini')?.visible).toBe(false);
      await page.waitForTimeout(1500);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const stillBlocked = await readSave(page);
      expect(stillBlocked.additionalWorkers!.find(worker => worker.id === 'sini')?.carrying).toBe(2);
      expect(stillBlocked.buildings[0].contents?.stone).toBe(0);
      stillBlocked.structures = [];
      await writeSave(page, stillBlocked);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.stone).toBe(2);
      expect((await readSave(page)).additionalWorkers!.find(worker => worker.id === 'sini')?.carrying).toBe(0);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.stone).toBe(2);
      expect((await readSave(page)).additionalWorkers!.find(worker => worker.id === 'sini')?.carrying).toBe(0);
    } finally { await context.close(); }
  });

  test(`workers distil finite storage wood at the shore: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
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
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        world.updateChunks(data.player.x, data.player.z, true);
        try {
          const shore = (x: number, z: number) => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]
            .some(([dx, dz]) => world.heightAt(x + dx, z + dz) <= 0);
          for (let dx = -36; dx <= 36; dx += 2) for (let dz = -36; dz <= 36; dz += 2) {
            const x = data.player.x + dx, z = data.player.z + dz, y = world.heightAt(x, z);
            if (Math.hypot(dx, dz) < 6 || Math.hypot(dx, dz) > 40 || y <= 0.1 || !shore(x, z)
              || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 8)) continue;
            for (const [ox, oz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
              const wx = x + ox, wz = z + oz;
              if (world.heightAt(wx, wz) <= 0.1 || !shore(wx, wz)) continue;
              const query = world.collisionObstacles({ from: { x: wx, z: wz }, to: { x: wx, z: wz }, radius: 0.35, limit: 64 });
              if (!query.complete || query.obstacles.length) continue;
              for (let awayDx = 100; awayDx <= 150; awayDx += 2) {
                const awayX = x + awayDx, awayY = world.heightAt(awayX, z);
                const dryY = world.heightAt(awayX + 3, z);
                if (awayY > 1 && dryY > 0.1 && world.heightAt(awayX + 4.5, z) > 0.1
                  && !shore(awayX + 3, z) && !shore(awayX + 4.5, z)) return { x, y, z, wx, wz, awayX, awayY, dryY,
                  awayGeographic: planetPositionToGeographic(awayX, z, awayY) };
              }
            }
          }
          throw new Error('No dry shore and distant player test site');
        } finally { world.dispose(); }
      }, saved);
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.structures = [];
      saved.buildings = [{ kind: 'storage', x: site.x, y: site.y, z: site.z, rotation: 0,
        contents: { ...emptyStock(), wood: 1 } }];
      if (saved.serviceStation) saved.serviceStation.suppliesWater = 0;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x + 100, z: site.z, hunger: 100, thirst: 100, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x + 105, z: site.z, hunger: 100, thirst: 100, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: site.wx, z: site.wz, hunger: 100, thirst: 10, carrying: 2, order: 'stay' }
        : worker.id === 'kaisa'
          ? { ...worker, x: site.wx + 0.2, z: site.wz, hunger: 100, thirst: 10, order: 'stay' }
          : { ...worker, x: site.x + 110, z: site.z, hunger: 100, thirst: 100, order: 'stay' });
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.wood, { timeout: 15000 }).toBe(0);
      const nearby = await readSave(page);
      expect(nearby.buildings[0].contents?.water).toBe(0);
      expect(nearby.additionalWorkers!.find(worker => worker.id === 'sini')!).toMatchObject({ carrying: 2 });
      expect(nearby.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      expect(nearby.additionalWorkers!.find(worker => worker.id === 'kaisa')!.thirst!).toBeLessThan(11);

      await page.locator('#pauseButton').click();
      const distant = await readSave(page);
      distant.player = { x: site.awayX, y: site.awayY, z: site.z };
      distant.planetPositions!.player = site.awayGeographic;
      distant.buildings[0].contents!.wood = 1;
      distant.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst = 10;
      await writeSave(page, distant);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.wood).toBe(0);
      const consumed = await readSave(page);
      expect(consumed.buildings[0].contents?.water).toBe(0);
      expect(consumed.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      expect(consumed.additionalWorkers!.find(worker => worker.id === 'sini')!.carrying).toBe(2);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).buildings[0].contents?.wood).toBe(0);
      expect((await readSave(page)).additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);

      await page.locator('#pauseButton').click();
      const noWood = await readSave(page);
      noWood.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst = 10;
      await writeSave(page, noWood);
      await page.reload();
      await page.locator('#continueGame').click();
      await page.waitForTimeout(1000);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const stillThirsty = await readSave(page);
      expect(stillThirsty.buildings[0].contents).toMatchObject({ wood: 0, water: 0 });
      expect(stillThirsty.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeLessThan(11);

      stillThirsty.buildings[0] = { ...stillThirsty.buildings[0], x: site.awayX + 3, y: site.dryY,
        contents: { ...emptyStock(), wood: 1 } };
      const dryWorker = stillThirsty.additionalWorkers!.find(worker => worker.id === 'sini')!;
      dryWorker.x = site.awayX + 4.5;
      dryWorker.z = site.z;
      await writeSave(page, stillThirsty);
      await page.reload();
      await page.locator('#continueGame').click();
      await page.waitForTimeout(1000);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const dry = await readSave(page);
      expect(dry.buildings[0].contents).toMatchObject({ wood: 1, water: 0 });
      expect(dry.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeLessThan(11);
    } finally { await context.close(); }
  });

  test(`distant worker drinks finite station supplies and repaired water: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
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
      if (!saved.serviceStation) throw new Error('No station in this world');
      const away = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        try {
          for (let dx = 100; dx <= 160; dx += 2) for (let dz = -30; dz <= 30; dz += 2) {
            const x = data.station.x + dx, z = data.station.z + dz, y = world.heightAt(x, z);
            if (y > 1) {
              const nearX = data.station.x + 6, nearZ = data.station.z;
              const nearY = world.heightAt(nearX, nearZ);
              return { x, y, z, geographic: planetPositionToGeographic(x, z, y),
                storageY: world.heightAt(data.station.x + 35, data.station.z),
                near: { x: nearX, y: nearY, z: nearZ,
                  geographic: planetPositionToGeographic(nearX, nearZ, nearY) } };
            }
          }
          throw new Error('No dry distant player test site');
        } finally { world.dispose(); }
      }, { seed: saved.seed, station: saved.serviceStation });
      saved.player = { x: away.x, y: away.y, z: away.z };
      saved.planetPositions!.player = away.geographic;
      saved.serviceStation = { ...saved.serviceStation, part: 'installed', suppliesWater: 1, water: 1 };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: saved.serviceStation!.x, z: saved.serviceStation!.z + 1,
          thirst: 10, hunger: 100, carrying: 2, order: 'stay', health: 100, grudgeSeconds: 0 }
        : { ...worker, health: 0 });
      saved.autonomousNpc = { ...saved.autonomousNpc!, hunger: 100, thirst: 100, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, hunger: 100, thirst: 100, order: 'stay' };
      saved.buildings = [{ kind: 'storage', x: saved.serviceStation.x + 35, y: away.storageY,
        z: saved.serviceStation.z, rotation: 0, contents: { ...emptyStock(), water: 1 } }];
      saved.wildlife = [];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).serviceStation?.suppliesWater).toBe(0);
      const supplied = await readSave(page);
      expect(supplied.serviceStation!.water).toBe(1);
      expect(supplied.buildings[0].contents?.water).toBe(1);
      expect(supplied.additionalWorkers!.find(worker => worker.id === 'sini')!).toMatchObject({ carrying: 2 });
      expect(supplied.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      await page.locator('#pauseButton').click();
      supplied.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst = 10;
      await writeSave(page, supplied);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).serviceStation?.water).toBe(0);
      const pumped = await readSave(page);
      expect(pumped.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      expect(pumped.buildings[0].contents?.water).toBe(1);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).serviceStation).toMatchObject({ suppliesWater: 0, water: 0 });
      expect((await readSave(page)).additionalWorkers!.find(worker => worker.id === 'sini')!.carrying).toBe(2);

      await page.locator('#pauseButton').click();
      const byStorage = await readSave(page);
      byStorage.serviceStation!.suppliesWater = 1;
      const storageWorker = byStorage.additionalWorkers!.find(worker => worker.id === 'sini')!;
      storageWorker.x = byStorage.buildings[0].x;
      storageWorker.z = byStorage.buildings[0].z + 1;
      storageWorker.thirst = 10;
      await writeSave(page, byStorage);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.water).toBe(0);
      const usedStorage = await readSave(page);
      expect(usedStorage.serviceStation!.suppliesWater).toBe(1);
      expect(usedStorage.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);

      await page.locator('#pauseButton').click();
      const nearby = await readSave(page);
      nearby.player = { x: away.near.x, y: away.near.y, z: away.near.z };
      nearby.planetPositions!.player = away.near.geographic;
      nearby.buildings[0].contents!.water = 1;
      const nearWorker = nearby.additionalWorkers!.find(worker => worker.id === 'sini')!;
      nearWorker.x = nearby.serviceStation!.x;
      nearWorker.z = nearby.serviceStation!.z + 1;
      nearWorker.thirst = 10;
      await writeSave(page, nearby);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await readSave(page)).serviceStation?.suppliesWater).toBe(0);
      const nearResult = await readSave(page);
      expect(nearResult.buildings[0].contents?.water).toBe(1);
      expect(nearResult.additionalWorkers!.find(worker => worker.id === 'sini')!.thirst!).toBeGreaterThan(39);
      expect(nearResult.additionalWorkers!.find(worker => worker.id === 'sini')!.carrying).toBe(2);
      await page.reload();
      await page.locator('#continueGame').click();
      expect((await readSave(page)).serviceStation?.suppliesWater).toBe(0);
      expect((await readSave(page)).buildings[0].contents?.water).toBe(1);
    } finally { await context.close(); }
  });

  test(`worker can leave an overlapping floor and reload outside it: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(90000);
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
        const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(data.seed);
        try {
          world.updateChunks(data.player.x, data.player.z, true);
          for (let dx = -18; dx <= 18; dx += 2) for (let dz = -18; dz <= 18; dz += 2) {
            const x = Math.round((data.player.x + dx) / 2) * 2;
            const z = Math.round((data.player.z + dz) / 2) * 2;
            const y = world.heightAt(x, z), playerY = world.heightAt(x + 25, z);
            if (y <= 1 || playerY <= 1 || Math.hypot(x - data.vehicle.x, z - data.vehicle.z) < 10
              || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 14)) continue;
            if ([0, 1, 2, 3, 4].some(offset => Math.abs(world.heightAt(x + offset, z) - y) > 0.3)) continue;
            const query = world.collisionObstacles({ from: { x, z }, to: { x: x + 5, z }, radius: 0.6, limit: 64 });
            if (!query.complete || query.obstacles.length) continue;
            return { x, z, y, playerY, player: planetPositionToGeographic(x + 25, z, playerY) };
          }
          throw new Error('No safe floor escape fixture site');
        } finally { world.dispose(); }
      }, saved);
      saved.player = { x: site.x + 25, y: site.playerY, z: site.z };
      saved.planetPositions!.player = site.player;
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: site.x + 55, z: site.z + 30, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: site.x + 57, z: site.z + 30, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(worker => worker.id === 'sini'
        ? { ...worker, x: site.x + 0.3, z: site.z, hunger: 100, carrying: 2, activity: 'scouting' }
        : { ...worker, x: site.x + 59, z: site.z + 30, order: 'stay' });
      saved.calendar.minute = 720;
      saved.wildlife = [];
      saved.buildings = [];
      saved.structures = [{ id: 'existing-floor', kind: 'floor', x: site.x, y: site.y,
        z: site.z, level: 0, rotation: 0, open: false }];
      await writeSave(page, saved);
      await page.reload();
      await page.locator('#continueGame').click();
      const sini = async () => (await page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: Person[] };
      }).__newDawnState().population)).find(person => person.id === 'sini');
      await expect.poll(async () => (await sini())?.x ?? -Infinity, { timeout: 15000 }).toBeGreaterThan(site.x + 1.5);
      expect((await sini())?.carrying).toBe(2);
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      expect((await readSave(page)).additionalWorkers?.find(worker => worker.id === 'sini')?.x).toBeGreaterThan(site.x + 1.5);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect.poll(async () => (await sini())?.x ?? -Infinity).toBeGreaterThan(site.x + 1.5);
    } finally { await context.close(); }
  });
}
