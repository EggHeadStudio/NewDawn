import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';

type State = {
  player: { x: number; z: number };
  characterVisual: { authored: boolean; animation: string | null; hat: string; heldTools: string[] };
};
const state = (page: Page) => page.evaluate(() =>
  (window as Window & { __newDawnState: () => State }).__newDawnState());

for (const body of ['masculine', 'feminine']) for (const hat of ['cap', 'beanie', 'hood', 'helmet']) {
  test(`${body} ${hat} follows the animated character and survives reload`, { tag: ['@character'] }, async ({ page }, testInfo) => {
    test.setTimeout(90000);
    await page.goto('./');
    await page.locator('#customizeCharacter').click();
    await page.locator('#appearance-body').selectOption(body);
    await page.locator('#appearance-hat').selectOption(hat);
    await page.waitForTimeout(500);
    if (captureScreenshots) await page.locator('#characterPreview').screenshot({ path: testInfo.outputPath('preview.png') });
    const originalHair = await page.locator('#appearance-hair').inputValue();
    for (const hair of ['curly', 'long']) {
      await page.locator('#appearance-hair').selectOption(hair);
      await page.waitForTimeout(500);
      if (captureScreenshots) await page.locator('#characterPreview').screenshot({ path: testInfo.outputPath(`${hair}-preview.png`) });
    }
    await page.locator('#appearance-hair').selectOption(originalHair);
    await page.locator('#appearance-clothing').selectOption('fur');
    await page.waitForTimeout(500);
    if (captureScreenshots) await page.locator('#characterPreview').screenshot({ path: testInfo.outputPath('legacy-preview.png') });
    await page.locator('#appearance-clothing').selectOption('jacket');
    await page.locator('#finishCharacter').click();
    await page.locator('#newGame').click();
    await expect.poll(async () => (await state(page)).characterVisual.hat).toBe(hat);
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#toast')).toHaveText('World saved');
    await page.evaluate(async () => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('new-dawn', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const save = await new Promise<SaveData>((resolve, reject) => {
        const request = db.transaction('saves').objectStore('saves').get('primary');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      save.calendar.minute = 720;
      save.wildlife = [];
      const world = new World(save.seed);
      world.updateChunks(save.player.x, save.player.z, true);
      const tree = world.group.children.find(object => {
        if (object.userData.resource !== 'wood') return false;
        const point = world.resourceLocation(object);
        return world.heightAt(point.x + 1.2, point.z) > 0.3
          && !world.findNearestDeposit(point.x + 1.2, point.z, 3.2);
      });
      if (!tree) throw new Error('No safe tree for headwear work fixture');
      const treePosition = world.resourceLocation(tree);
      save.player = { x: treePosition.x + 1.2, z: treePosition.z,
        y: world.heightAt(treePosition.x + 1.2, treePosition.z) };
      if (!save.planetPositions) throw new Error('Current save has no planetary positions');
      save.planetPositions.player = planetPositionToGeographic(save.player.x, save.player.z, save.player.y);
      save.depleted = world.group.children.filter(object => object.userData.resourceId && object !== tree)
        .map(object => object.userData.resourceId);
      world.dispose();
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('saves', 'readwrite');
        transaction.objectStore('saves').put(save, 'primary');
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
    });
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#menu')).toBeHidden();
    await expect.poll(async () => (await state(page)).characterVisual.hat).toBe(hat);
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, -400);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('standing.png') });
    await page.locator('#toolHubButton').click();
    await page.locator('[data-hub="saw"]').click();
    await expect(page.locator('#actionA')).toHaveAttribute('aria-label', 'Saw tree');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Fixing_Kneeling');
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('sawing.png') });
    await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Idle_Loop');
    await page.keyboard.down('w');
    await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Walk_Loop');
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('walking.png') });
    await page.keyboard.up('w');
    await page.locator('#toolHubButton').click();
    await page.locator('[data-hub="stick"]').click();
    const player = (await state(page)).player;
    await page.evaluate(({ x, z }) => {
      (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
        .__newDawnSpawnEnemy('undead', x, z + 2);
    }, player);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Sword_Attack');
    expect((await state(page)).characterVisual.heldTools).toContain('stick');
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('working.png') });
    await page.locator('#pauseButton').click();
    await page.locator('#saveGame').click();
    await expect(page.locator('#toast')).toHaveText('World saved');
    const saved = await page.evaluate(() => new Promise<{ body: string; hat: string }>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('saves').objectStore('saves').get('primary');
        get.onsuccess = () => { resolve(get.result.appearance); db.close(); };
        get.onerror = () => reject(get.error);
      };
    }));
    expect(saved).toMatchObject({ body, hat });
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#menu')).toBeHidden();
    await expect.poll(async () => (await state(page)).characterVisual.hat).toBe(hat);
  });
}
