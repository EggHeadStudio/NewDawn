import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { selectSaw, timberAction, timberState, walkTo } from './timber-helpers';

test('every offered appearance choice visibly changes both body types', { tag: ['@character'] }, async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('./');
  const comparisons = await page.evaluate(async () =>
    (await import('/NewDawn/tests/appearance-renderer.ts')).compareAppearanceChoices());
  const indistinguishable = comparisons.filter(comparison => comparison.changedPixels < 20);
  expect(indistinguishable).toEqual([]);
});

async function savedAppearance(page: Page) {
  return page.evaluate(() => new Promise<unknown>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('saves').objectStore('saves').get('primary');
      get.onsuccess = () => { db.close(); resolve(get.result.appearance); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  }));
}

async function prepareVisualSave(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('saves', 'readwrite');
      const store = transaction.objectStore('saves');
      const get = store.get('primary');
      get.onsuccess = () => {
        const save = get.result;
        save.calendar.minute = 720;
        save.wildlife = [];
        store.put(save, 'primary');
      };
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
  }));
}

for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false, body: 'masculine', clothing: 'jacket' },
  { name: 'desktop feminine', width: 1280, height: 720, touch: false, body: 'feminine', clothing: 'jacket' },
  { name: 'portrait', width: 390, height: 844, touch: true, body: 'feminine', clothing: 'shirt' },
  { name: 'landscape', width: 844, height: 390, touch: true, body: 'masculine', clothing: 'shirt' },
]) {
  test(`${layout.name} modern outfit works in preview, gameplay and after reload`, { tag: ['@character'] }, async ({ browser }, testInfo) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const errors: string[] = [];
    const denimResponses: string[] = [];
    const fabricResponses: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.url().includes('/assets/characters/equipment/denim-') && response.ok()) {
        denimResponses.push(new URL(response.url()).pathname.split('/').pop()!);
      }
      if (response.url().includes('/assets/characters/equipment/field-fabric-') && response.ok()) {
        fabricResponses.push(new URL(response.url()).pathname.split('/').pop()!);
      }
    });
    try {
      await page.goto('./');
      await page.locator('#customizeCharacter').click();
      await expect(page.locator('#appearance-clothing')).toHaveValue('jacket');
      await page.locator('#appearance-body').selectOption(layout.body);
      await page.locator('#appearance-clothing').selectOption(layout.clothing);
      await page.locator('#appearance-face').selectOption('angular');
      await page.locator('#appearance-skin').selectOption('brown');
      await page.locator('#appearance-hair').selectOption('braided');
      await page.locator('#appearance-hairColor').selectOption('red');
      await page.locator('#appearance-facialHair').selectOption('moustache');
      await page.locator('#appearance-hat').selectOption('cap');
      await page.locator('#appearance-outfit').selectOption('azure');
      await page.locator('#appearance-height').selectOption('tall');
      await page.waitForTimeout(2500);
      await expect.poll(() => [...new Set(fabricResponses)].sort()).toEqual(['field-fabric-color.jpg', 'field-fabric-normal.jpg']);
      if (layout.clothing === 'jacket') {
        await expect.poll(() => [...new Set(denimResponses)].sort()).toEqual(['denim-color.jpg', 'denim-normal.jpg']);
      }
      if (captureScreenshots) await page.locator('#characterPreview').screenshot({ path: testInfo.outputPath('preview.png') });
      await page.locator('#finishCharacter').click();
      await page.locator('#newGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      await prepareVisualSave(page);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      await expect.poll(async () => page.evaluate(() =>
        (window as Window & { __newDawnState(): { characterVisual: { backpackBone: string | null } } })
          .__newDawnState().characterVisual.backpackBone), { timeout: 30000 }).toBe('spine_02');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('standing.png') });
      const measurement = await page.evaluate(async () => {
        const timestamps: number[] = [];
        await new Promise<void>(resolve => {
          const sample = (time: number) => {
            timestamps.push(time);
            if (timestamps.length === 90) resolve();
            else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        const rendering = (window as Window & { __newDawnState(): { rendering: unknown } }).__newDawnState().rendering;
        return { fps: 1000 * (timestamps.length - 1) / (timestamps[timestamps.length - 1] - timestamps[0]), rendering };
      });
      await writeFile(testInfo.outputPath('performance.json'), JSON.stringify(measurement));
      await page.locator('#pauseButton').click();
      await page.locator('#cameraDistance').fill('5');
      await page.locator('#resumeGame').click();
      await page.waitForTimeout(1000);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('close.png') });
      await selectSaw(page, layout.touch);
      const current = await timberState(page);
      const target = await page.evaluate(player => {
        const trees = (window as Window & { __newDawnState(): { trees: Array<{ x: number; z: number;
          falling: boolean; harvest: { phase: string } | null }> } }).__newDawnState().trees;
        const tree = trees.filter(item => !item.falling && item.harvest?.phase !== 'logs')
          .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
        if (!tree) throw new Error('No standing tree found');
        return { x: tree.x, z: tree.z };
      }, current.player);
      await walkTo(page, target, layout.touch);
      if (layout.touch) {
        const cdp = await context.newCDPSession(page);
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y - 36 }] });
        await page.waitForTimeout(500);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('walking.png') });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
      } else {
        await page.keyboard.down('w');
        await page.waitForTimeout(500);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('walking.png') });
        await page.keyboard.up('w');
      }
      await walkTo(page, target, layout.touch);
      await timberAction(page, layout.touch);
      await expect.poll(async () => (await timberState(page)).animationAction).toBe('saw');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('working.png') });
      await page.locator('#pauseButton').click();
      await page.locator('#saveGame').click();
      await expect(page.locator('#panelNotification')).toHaveText('World saved');
      const expected = { body: layout.body, clothing: layout.clothing, face: 'angular', skin: 'brown',
        hair: 'braided', hairColor: 'red', facialHair: 'moustache', hat: 'cap', outfit: 'azure', height: 'tall' };
      expect(await savedAppearance(page)).toMatchObject(expected);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      await expect.poll(async () => page.evaluate(() =>
        (window as Window & { __newDawnState(): { characterVisual: { backpackBone: string | null; heldTools: string[] } } })
          .__newDawnState().characterVisual), { timeout: 30000 })
        .toMatchObject({ backpackBone: 'spine_02', heldTools: ['saw'] });
      expect(await savedAppearance(page)).toMatchObject(expected);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('reloaded.png') });
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
