import { expect, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { planetPositionToGeographic } from '../src/planet';

export function canonicalPositions(save: SaveData) {
  save.planetPositions = {
    player: planetPositionToGeographic(save.player.x, save.player.z, save.player.y ?? 0),
    vehicle: planetPositionToGeographic(save.vehicle.x, save.vehicle.z),
    npc: planetPositionToGeographic(save.npc.x, save.npc.z),
  };
}

export async function livingDatabase(page: Page, save?: SaveData): Promise<SaveData> {
  return page.evaluate(data => new Promise<SaveData>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('saves', data ? 'readwrite' : 'readonly');
      const store = tx.objectStore('saves');
      const operation = data ? store.put(data, 'primary') : store.get('primary');
      tx.oncomplete = () => { const result = data ?? operation.result; db.close(); resolve(result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Save fixture aborted')); };
    };
  }), save);
}

export async function saveLivingGame(page: Page) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#panelNotification')).toHaveText('World saved');
  return livingDatabase(page);
}

export async function startLivingFixture(page: Page) {
  await page.goto('./');
  await page.locator('#introductionChoice').selectOption('free');
  await page.locator('#newGame').click();
  const save = await saveLivingGame(page);
  save.version = 11;
  delete save.planetPositions;
  save.buildings = [];
  save.structures = [];
  save.wildlife = [];
  save.autoRoof = false;
  save.pendingRoofs = [];
  save.communities = { policies: [] };
  save.calendar = { day: 15, minute: 720, speed: 0.5 };
  save.pendingAdditionalWorkers = [];
  return save;
}

export async function findLivingSite(page: Page, save: SaveData) {
  return page.evaluate(async data => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    try {
      for (let x = -50; x <= 50; x += 2) for (let z = -50; z <= 50; z += 2) {
        const heights = [0, 4, 8].map(dx => world.heightAt(x + dx, z));
        if (heights.some(y => y < 1) || [0, 4, 8].some((dx, i) =>
          [-1, 0, 1].some(ox => [-1, 0, 1].some(oz => Math.abs(world.heightAt(x + dx + ox, z + oz) - heights[i]) > 0.2)))
          || (data.serviceStation && Math.hypot(x - data.serviceStation.x, z - data.serviceStation.z) < 30)) continue;
        world.updateChunks(x, z, true);
        const depleted = world.group.children.map(object => object.userData.resourceId).filter((id): id is string => typeof id === 'string');
        return { x, z, heights, depleted };
      }
      throw new Error('No safe controlled living-world site');
    } finally { world.dispose(); }
  }, save);
}

export async function loadLivingFixture(page: Page, save: SaveData) {
  expect(await page.evaluate(async data => (await import('/NewDawn/src/save.ts')).isSaveData(data), save),
    'Living-world fixture must preserve the save contract').toBe(true);
  await livingDatabase(page, save);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
}
