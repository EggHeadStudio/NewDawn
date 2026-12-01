import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { planetPositionToGeographic } from '../src/planet';
import type { SaveData } from '../src/save';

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

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`seeded identities, real priorities and old-save names persist: ${layout.name}`, { tag: ['@npc'] }, async ({ browser }, testInfo) => {
    test.setTimeout(150000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
    const interact = async () => layout.touch ? press('#actionB') : page.keyboard.press('e');
    const pauseAndSave = async () => {
      await press('#pauseButton');
      await press('#saveGame');
      const language = await page.locator('#pausePanel [data-language]').inputValue();
      await expect(page.locator('#panelNotification')).toHaveText(language === 'fi' ? 'Maailma tallennettu' : 'World saved');
      return readSave(page);
    };
    try {
      await page.goto('./');
      await press('#newGame');
      await expect.poll(() => page.evaluate(() => (window as unknown as {
        __newDawnState(): { population: unknown[] };
      }).__newDawnState().population.length)).toBe(10);
      await page.waitForTimeout(3000);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('natural-people.png') });
      const save = await pauseAndSave();
      expect(save.seededFounders).toBe(true);
      const workers = save.additionalWorkers!;
      const identities = workers.map(worker => worker.generatedIdentity!);
      expect(identities).toHaveLength(8);
      expect(new Set(identities.map(identity => identity.displayName)).size).toBe(8);
      expect(new Set(identities.map(identity => identity.appearance.body))).toEqual(new Set(['masculine', 'feminine']));
      expect(new Set(identities.map(identity => identity.personality))).toEqual(new Set(['prepared', 'patient']));
      expect(workers.every(worker => worker.name !== worker.generatedIdentity!.displayName)).toBe(true);
      const prepared = workers.find(worker => worker.generatedIdentity!.personality === 'prepared')!;
      const patient = workers.find(worker => worker.generatedIdentity!.personality === 'patient')!;
      const name = prepared.generatedIdentity!.displayName;
      save.buildings = [];
      save.structures = [];
      save.wildlife = [];
      save.npc = { x: save.player.x + 100, z: save.player.z + 100 };
      save.planetPositions!.npc = planetPositionToGeographic(save.npc.x, save.npc.z);
      save.vehicle = { ...save.vehicle, x: save.player.x + 110, z: save.player.z + 110 };
      save.planetPositions!.vehicle = planetPositionToGeographic(save.vehicle.x, save.vehicle.z);
      save.autonomousNpc = { ...save.autonomousNpc!, x: save.player.x + 120, z: save.player.z + 120, order: 'stay' };
      save.secondSurvivor = { ...save.secondSurvivor!, x: save.player.x + 125, z: save.player.z + 125, order: 'stay' };
      save.additionalWorkers = workers.map(worker => worker.id === prepared.id || worker.id === patient.id
        ? { ...worker, x: save.player.x + (worker.id === prepared.id ? 1.5 : 8), z: save.player.z,
          hunger: 55, thirst: 100, inventory: { food: 1 }, order: 'stay' }
        : { ...worker, x: save.player.x + 130, z: save.player.z + 130, order: 'stay' });
      await writeSave(page, save);
      await page.reload();
      await press('#continueGame');
      await expect.poll(async () => (await readSave(page)).additionalWorkers!.find(worker => worker.id === prepared.id)
        ?.inventory?.food, { timeout: 15000 }).toBe(0);
      const consumed = await readSave(page);
      expect(consumed.additionalWorkers!.find(worker => worker.id === patient.id)!.inventory!.food).toBe(1);
      expect(consumed.additionalWorkers!.map(worker => worker.generatedIdentity)).toEqual(identities);
      await expect(page.locator('#actionB span')).toHaveText(name);
      await interact();
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SURVIVOR`);
      await expect(page.locator('#workerPersonality')).toHaveText('Prepared: normally seeks food and water below 60');
      await page.locator('#workerPersonality').scrollIntoViewIfNeeded();
      await expect(page.locator('#workerPersonality')).toBeVisible();
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('generated-person.png') });
      await press('#closeAino');
      await press('#pauseButton');
      await page.locator('#pausePanel [data-language]').selectOption('fi');
      await press('#resumeGame');
      await interact();
      await expect(page.locator('#ainoTitle')).toHaveText(`${name.toUpperCase()} · SELVIYTYJÄ`);
      await expect(page.locator('#workerPersonality')).toContainText('Ennakoiva');
      await press('#closeAino');

      const legacy = await pauseAndSave();
      delete legacy.seededFounders;
      for (const worker of legacy.additionalWorkers!) delete worker.generatedIdentity;
      const legacyName = legacy.additionalWorkers!.find(worker => worker.id === prepared.id)!.name;
      await writeSave(page, legacy);
      await page.reload();
      await press('#continueGame');
      await expect(page.locator('#actionB span')).toHaveText(legacyName);
      await interact();
      await expect(page.locator('#ainoTitle')).toHaveText(`${legacyName.toUpperCase()} · SELVIYTYJÄ`);
      await expect(page.locator('#workerPersonality')).toBeHidden();
      await press('#closeAino');
      const reloaded = await pauseAndSave();
      expect(reloaded.additionalWorkers!.find(worker => worker.id === prepared.id)!.name).toBe(legacyName);
      expect(reloaded.additionalWorkers!.every(worker => worker.generatedIdentity === undefined)).toBe(true);
    } finally { await context.close(); }
  });
}
