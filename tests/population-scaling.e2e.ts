import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { emptyStock } from '../src/storage';

const ids = ['aino', 'leena', 'sini', 'kaisa', 'elias', 'maija', 'onni', 'helmi', 'ville', 'aava'];
type Person = { id: string; x: number; z: number; visible: boolean; health?: number; carrying: number };
const people = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { population: Person[] };
}).__newDawnState().population);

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

async function saveWorld(page: Page) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  return readSave(page);
}

async function continueWorld(page: Page) {
  await page.reload();
  await page.locator('#continueGame').click();
}

const layouts = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
];

for (const layout of layouts) {
  test(`personal water transfer, distant drinking and recovery: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      const fixture = await saveWorld(page);
      fixture.resources.water = 3;
      fixture.buildings = [];
      fixture.wildlife = [];
      fixture.autonomousNpc = { ...fixture.autonomousNpc!, x: fixture.player.x + 100, order: 'stay' };
      fixture.secondSurvivor = { ...fixture.secondSurvivor!, x: fixture.player.x + 105, order: 'stay' };
      fixture.additionalWorkers = fixture.additionalWorkers!.map(person => person.id === 'elias'
        ? { ...person, x: fixture.player.x + 1.5, z: fixture.player.z, hunger: 100, thirst: 100,
          carrying: 2, inventory: { food: 1 }, order: 'stay' }
        : { ...person, x: fixture.player.x + 110, z: fixture.player.z, hunger: 100, thirst: 100, order: 'stay' });
      const name = fixture.additionalWorkers.find(person => person.id === 'elias')!.generatedIdentity!.displayName;
      await writeSave(page, fixture);
      await continueWorld(page);
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoGiveWater')).toBeInViewport({ ratio: 1 });
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('give-water.png') });
      await page.locator('#ainoGiveWater').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water).toBe(1);
      await page.locator('#ainoGiveWater').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water).toBe(2);
      await expect(page.locator('#ainoGiveWater')).toBeDisabled();
      const gifted = await readSave(page);
      expect(gifted.resources.water).toBe(1);
      expect(gifted.additionalWorkers!.find(p => p.id === 'elias')).toMatchObject({
        carrying: 2, inventory: { food: 1, water: 2 },
      });

      await page.locator('#closeAino').click();
      const distant = await saveWorld(page);
      const worker = distant.additionalWorkers!.find(p => p.id === 'elias')!;
      worker.x = distant.player.x + 100;
      worker.z = distant.player.z;
      worker.thirst = 10;
      await writeSave(page, distant);
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).find(p => p.id === 'elias')?.visible).toBe(false);
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water,
        { timeout: 15000 }).toBe(0);
      const drunk = await readSave(page);
      expect(drunk.resources.water).toBe(1);
      expect(drunk.additionalWorkers!.find(p => p.id === 'elias')).toMatchObject({
        carrying: 2, inventory: { food: 1, water: 0 },
      });
      expect(drunk.additionalWorkers!.find(p => p.id === 'elias')!.thirst!).toBeGreaterThan(69);
      await continueWorld(page);
      expect((await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water).toBe(0);

      const corpse = await saveWorld(page);
      const deceased = corpse.additionalWorkers!.find(p => p.id === 'elias')!;
      deceased.x = corpse.player.x + 1.5;
      deceased.z = corpse.player.z;
      deceased.health = 0;
      deceased.inventory = { food: 1, water: 2 };
      corpse.resources.wood = 120;
      await writeSave(page, corpse);
      await continueWorld(page);
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await page.locator('#ainoLootWater').click();
      await expect(page.locator('#panelNotification')).toContainText('Pack full');
      await page.locator('#closeAino').click();
      const full = await saveWorld(page);
      expect(full.resources.water).toBe(1);
      expect(full.additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water).toBe(2);
      full.resources.wood = 0;
      await writeSave(page, full);
      await continueWorld(page);
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await page.locator('#ainoLootWater').click();
      await expect.poll(async () => (await readSave(page)).resources.water).toBe(3);
      const recovered = await readSave(page);
      expect(recovered.additionalWorkers!.find(p => p.id === 'elias')).toMatchObject({
        health: 0, carrying: 2, inventory: { food: 1, water: 0 },
      });
      await continueWorld(page);
      expect((await readSave(page)).resources.water).toBe(3);
      expect((await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.inventory?.water).toBe(0);
    } finally { await context.close(); }
  });

  test(`scaled natural people, interaction, conservation and reload: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await expect.poll(async () => (await people(page)).map(person => person.id)).toEqual(ids);
      const start = await people(page);
      expect(start.filter(person => person.visible)).toHaveLength(10);
      expect(new Set(start.map(person => person.id)).size).toBe(10);
      const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number;
        livingVisible: number; wildlife: number; calls: number; triangles: number }>(resolve => {
        const get = (window as unknown as { __newDawnState(): {
          population: Array<{ visible: boolean; health?: number }>; wildlife: unknown[];
          rendering: { calls: number; triangles: number };
        } }).__newDawnState;
        const frames: number[] = [];
        let start = 0, previous = 0;
        function tick(now: number) {
          if (!start) start = now;
          if (previous) frames.push(now - previous);
          previous = now;
          if (now - start < 5000) { requestAnimationFrame(tick); return; }
          const sorted = [...frames].sort((a, b) => a - b);
          const state = get();
          resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
            over50: frames.filter(time => time > 50).length,
            livingVisible: state.population.filter(p => p.visible && (p.health ?? 100) > 0).length,
            wildlife: state.wildlife.length, ...state.rendering });
        }
        requestAnimationFrame(tick);
      }));
      console.log(`${layout.name} ten-person natural sample: ${JSON.stringify(sample)}`);
      expect(sample.livingVisible).toBe(10);
      await testInfo.attach('performance', { body: JSON.stringify(sample), contentType: 'application/json' });
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('ordinary-distance.png') });
      const moved = await people(page);
      expect(Math.max(...moved.map((p, i) => Math.hypot(p.x - start[i].x, p.z - start[i].z)))).toBeGreaterThan(0.3);
      const saved = await saveWorld(page);
      expect(saved.expandedPopulation).toBe(true);
      expect(saved.additionalWorkers!.map(person => person.id)).toEqual(ids.slice(2));
      expect(saved.pendingAdditionalWorkers).toEqual([]);
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).map(person => person.id)).toEqual(ids);
      const loadedPeople = await people(page);
      for (const person of saved.additionalWorkers!) {
        const loaded = loadedPeople.find(p => p.id === person.id)!;
        expect(Math.hypot(loaded.x - person.x, loaded.z - person.z)).toBeLessThan(0.5);
        expect(loaded.carrying).toBe(person.carrying);
      }

      // Isolate a new founder at interaction range; other identities remain saved, not deleted.
      const interaction = await saveWorld(page);
      interaction.autonomousNpc = { ...interaction.autonomousNpc!, x: interaction.player.x + 100, order: 'stay' };
      interaction.secondSurvivor = { ...interaction.secondSurvivor!, x: interaction.player.x + 105, order: 'stay' };
      interaction.additionalWorkers = interaction.additionalWorkers!.map(person => person.id === 'elias'
        ? { ...person, x: interaction.player.x + 1.5, z: interaction.player.z, hunger: 100, thirst: 100, order: undefined }
        : { ...person, x: interaction.player.x + 110, z: interaction.player.z, order: 'stay' });
      const name = interaction.additionalWorkers.find(person => person.id === 'elias')!.generatedIdentity!.displayName;
      await writeSave(page, interaction);
      await continueWorld(page);
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SURVIVOR`);
      await page.locator('#ainoRecruit').click();
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.order).toBe('stay');
      await continueWorld(page);
      expect((await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.order).toBe('stay');

      // All eight additional people compete for one real distant unit of water.
      const stock = await saveWorld(page);
      const site = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed);
        try {
          for (let dx = 100; dx <= 160; dx += 2) for (let dz = -30; dz <= 30; dz += 2) {
            const x = Math.round((data.player.x + dx) / 2) * 2;
            const z = Math.round((data.player.z + dz - 1) / 2) * 2 + 1;
            const y = world.heightAt(x, z);
            if (y > 1 && [-1, 1].every(offset => Math.abs(world.heightAt(x, z + offset) - y) <= 0.2)) return { x, y, z };
          }
          throw new Error('No dry distant storage test site');
        } finally { world.dispose(); }
      }, stock);
      stock.wildlife = [];
      stock.structures = [];
      stock.buildings = [{ kind: 'storage', x: site.x, y: site.y, z: site.z - 1, rotation: 0,
        contents: { ...emptyStock(), water: 1 } }];
      stock.additionalWorkers = stock.additionalWorkers!.map(person => ({ ...person, x: site.x, z: site.z + 1,
        hunger: 100, thirst: 10, carrying: 0, order: 'stay' }));
      await writeSave(page, stock);
      await continueWorld(page);
      await expect.poll(async () => (await readSave(page)).buildings[0].contents?.water).toBe(0);
      const consumed = await readSave(page);
      expect(consumed.additionalWorkers!.filter(p => p.thirst! > 39)).toHaveLength(1);
      expect(consumed.additionalWorkers!.filter(p => p.thirst! < 11)).toHaveLength(7);
      expect((await people(page)).filter(p => ids.slice(2).includes(p.id)).every(p => !p.visible)).toBe(true);
      await continueWorld(page);
      expect((await readSave(page)).buildings[0].contents?.water).toBe(0);
      expect((await readSave(page)).additionalWorkers!.filter(p => p.thirst! > 39)).toHaveLength(1);
    } finally { await context.close(); }
  });

  test(`legacy migration waits for safe sites and preserves a replacement: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      const original = await saveWorld(page);
      const legacy = structuredClone(original);
      delete legacy.expandedPopulation;
      delete legacy.seededFounders;
      legacy.additionalWorkers = legacy.additionalWorkers!.filter(p => p.id === 'sini');
      for (const worker of legacy.additionalWorkers) delete worker.generatedIdentity;
      legacy.pendingAdditionalWorkers = ['kaisa'];
      legacy.autonomousNpc = { ...legacy.autonomousNpc!, health: 0, carrying: 2, replacement: { remaining: 0 } };
      const sea = await page.evaluate(async seed => {
        const { World } = await import('/NewDawn/src/world.ts');
        const { movePlanetPosition, planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
        const world = new World(seed);
        try {
          for (let x = -19000000; x <= 19000000; x += 1000000) for (let z = -9000000; z <= 9000000; z += 1000000) {
            if (world.heightAt(x, z) > -1) continue;
            const geographic = planetPositionToGeographic(x, z), center = { x, z };
            let water = true;
            for (let radius = 4; radius <= 30 && water; radius += 2) for (let angle = 0; angle < 360; angle += 30) {
              const point = movePlanetPosition(center, angle, radius, geographic);
              if (world.heightAt(point.x, point.z) > 0.6) { water = false; break; }
            }
            if (water) {
              const y = world.heightAt(x, z);
              return { x, z, y, geographic: planetPositionToGeographic(x, z, y) };
            }
          }
          throw new Error('No blocked sea site');
        } finally { world.dispose(); }
      }, legacy.seed);
      legacy.player = { x: sea.x, z: sea.z, y: sea.y };
      legacy.planetPositions!.player = sea.geographic;
      await writeSave(page, legacy);
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).map(p => p.id)).toEqual(['aino', 'leena', 'sini']);
      await page.waitForTimeout(16000);
      expect((await people(page)).map(p => p.id)).toEqual(['aino', 'leena', 'sini']);
      const blocked = await saveWorld(page);
      expect(blocked.expandedPopulation).toBe(true);
      expect(blocked.pendingAdditionalWorkers).toEqual(ids.slice(3));
      expect(blocked.autonomousNpc).toMatchObject({ health: 0, carrying: 2, replacement: { remaining: 0 } });
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).map(p => p.id)).toEqual(['aino', 'leena', 'sini']);
      await page.locator('#pauseButton').click();
      blocked.player = original.player;
      blocked.planetPositions!.player = original.planetPositions!.player;
      await writeSave(page, blocked);
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).map(p => p.id)).toEqual([...ids, 'wanderer-1']);
      const arrived = await saveWorld(page);
      expect(arrived.pendingAdditionalWorkers).toEqual([]);
      expect(arrived.autonomousNpc).toMatchObject({ health: 0, carrying: 2, replacement: { successor: 'wanderer-1' } });
      expect(arrived.additionalWorkers!.find(p => p.id === 'wanderer-1')?.replacementOf).toBe('aino');
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).map(p => p.id)).toEqual([...ids, 'wanderer-1']);
      const reloaded = await people(page);
      expect(reloaded.map(p => p.id)).toEqual([...ids, 'wanderer-1']);
      expect(new Set(reloaded.map(p => p.id)).size).toBe(11);
    } finally { await context.close(); }
  });

  test(`another natural seed and Finnish founder interaction: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }) => {
    const seed = layout.name === 'desktop' ? '42' : layout.name === 'portrait' ? '2718' : '321';
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#worldSeed').fill(seed);
      await page.locator('#newGame').click();
      await expect.poll(async () => (await people(page)).length).toBeGreaterThanOrEqual(8);
      const natural = await people(page);
      expect(new Set(natural.map(p => p.id)).size).toBe(natural.length);
      expect(natural.every(p => ids.includes(p.id))).toBe(true);
      const saved = await saveWorld(page);
      const recorded = saved.additionalWorkers!.map(person => person.id);
      expect([...recorded, ...saved.pendingAdditionalWorkers!].sort()).toEqual(ids.slice(2).sort());
      expect(recorded).toContain('elias');
      console.log(`${layout.name} seed ${seed}: ${natural.length} placed, ${saved.pendingAdditionalWorkers!.length} pending`);
      saved.autonomousNpc = { ...saved.autonomousNpc!, x: saved.player.x + 100, order: 'stay' };
      saved.secondSurvivor = { ...saved.secondSurvivor!, x: saved.player.x + 105, order: 'stay' };
      saved.additionalWorkers = saved.additionalWorkers!.map(person => person.id === 'elias'
        ? { ...person, x: saved.player.x + 1.5, z: saved.player.z, hunger: 100, thirst: 100, order: undefined }
        : { ...person, x: saved.player.x + 110, z: saved.player.z, order: 'stay' });
      const name = saved.additionalWorkers.find(person => person.id === 'elias')!.generatedIdentity!.displayName;
      await writeSave(page, saved);
      await page.evaluate(() => localStorage.setItem('new-dawn-language', 'fi'));
      await continueWorld(page);
      await expect(page.locator('#actionB span')).toHaveText(name);
      if (layout.touch) await page.locator('#actionB').tap(); else await page.keyboard.press('e');
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SELVIYTYJÄ`);
      await expect(page.locator('#closeAino')).toHaveAttribute('aria-label', `Sulje valikko (${name})`);
      await expect(page.locator('#ainoRecruit')).toHaveText(`REKRYTOI ${name.toUpperCase()}`);
      await page.locator('#ainoRecruit').click();
      await page.locator('[data-aino-order="stay"]').click();
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.order).toBe('stay');
      await continueWorld(page);
      await expect.poll(async () => (await people(page)).filter(p => p.id === 'elias').length).toBe(1);
      expect((await readSave(page)).additionalWorkers!.find(p => p.id === 'elias')?.order).toBe('stay');
    } finally { await context.close(); }
  });
}
