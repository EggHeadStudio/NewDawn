import { expect, test, type Page } from '@playwright/test';

type State = {
  selectedWeapon: string;
  stones: number;
  characterVisual: { heldTools: string[] };
};
type EquipmentSave = { version: number; selectedWeapon: string; stones: number; tools: string[] };

async function state(page: Page) {
  return page.evaluate(() => (window as Window & { __newDawnState(): State }).__newDawnState());
}

async function readSave(page: Page) {
  return page.evaluate(() => new Promise<EquipmentSave>((resolve, reject) => {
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

for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`Tool Hub extraction: ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });

    test('keeps selection, failed equip, labels and save/reload', { tag: ['@character', '@input'] }, async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const activate = async (selector: string) => {
        const button = page.locator(selector);
        await button.scrollIntoViewIfNeeded();
        if (layout.touch) await button.tap(); else await button.click();
      };

      await page.goto('./');
      await activate('#newGame');
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Open tools, fists selected');
      if (layout.touch) {
        for (const selector of ['#joystick', '#jumpButton', '#actionA', '#actionB', '#weaponButton']) {
          await expect(page.locator(selector)).toBeVisible();
        }
        await activate('#toolHubButton');
        await activate('[data-hub="saw"]');
      } else {
        await page.keyboard.press('2');
      }
      await expect.poll(async () => (await state(page)).selectedWeapon).toBe('saw');
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Open tools, saw selected');
      await expect(page.locator('#weaponButton')).toHaveAttribute('aria-label', 'Attack with saw; use primary action to saw');
      await expect.poll(async () => (await state(page)).characterVisual.heldTools).toContain('saw');
      expect(await page.locator('#weaponIcon').innerHTML()).toBe(await page.locator('#toolHubIcon').innerHTML());

      await activate('#toolHubButton');
      const axe = page.locator('[data-hub="axe"]');
      await expect(axe).toHaveClass(/needs-crafting/);
      await expect(axe).toHaveAttribute('aria-label', 'Axe, craft in Pack first');
      await activate('[data-hub="axe"]');
      await expect(page.locator('#panelNotification')).toHaveText('Craft an axe in Pack first');
      await expect(page.locator('#toolHub')).toBeVisible();
      await expect(axe).toHaveAttribute('aria-pressed', 'false');
      expect((await state(page)).selectedWeapon).toBe('saw');

      await activate('[data-hub="stones"]');
      await expect(page.locator('#toolHub')).toBeHidden();
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#weaponButton')).toHaveAttribute('aria-label', 'Throw stone, 0 remaining');
      await expect(page.locator('#weaponAmmo')).toHaveText('0');
      await expect(page.locator('#stoneHubCount')).toHaveText('Stones 0');

      if (layout.touch) {
        await activate('#toolHubButton');
        await activate('[data-hub="saw"]');
      } else {
        await page.keyboard.press('2');
      }
      await expect.poll(async () => (await state(page)).selectedWeapon).toBe('saw');
      await activate('#pauseButton');
      await activate('#saveGame');
      await expect(page.locator('#toast')).toHaveText('World saved');
      expect(await readSave(page)).toMatchObject({ version: 13, selectedWeapon: 'saw', stones: 0, tools: [] });
      await page.reload();
      await activate('#continueGame');
      await expect(page.locator('#toolHubButton')).toHaveAttribute('aria-label', 'Open tools, saw selected');
      await expect(page.locator('#weaponButton')).toHaveAttribute('aria-label', 'Attack with saw; use primary action to saw');
      await expect.poll(async () => (await state(page)).characterVisual.heldTools).toContain('saw');
      await activate('#toolHubButton');
      await expect(page.locator('[data-hub="saw"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-hub="axe"]')).toHaveClass(/needs-crafting/);
      expect(errors).toEqual([]);
    });
  });
}
