import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`controls guide ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('opens before play and from pause, and follows the selected language', { tag: ['@ui', '@input'] }, async ({ page }, testInfo) => {
      await page.goto('./');
      await page.locator('#menu [data-language]').selectOption('fi');
      await page.locator('#menuControls').click();
      const guide = page.locator('#controlsGuide');
      await expect(guide).toBeVisible();
      await expect(guide.locator('h2')).toHaveText('OHJAUSOPAS');
      await expect(guide).toContainText('30 aktiivista sekuntia');
      await expect(guide).toContainText('Vapauta kursori oikealla painikkeella');
      await expect(guide).toContainText('Janoiset selviytyjät voivat juoda varastosta');
      await expect(guide).toContainText('Nälkäiset selviytyjät voivat kerätä ja syödä');
      await expect(guide).toContainText('Anna repustasi vettä');
      await expect(guide).toContainText('Rannalla he voivat tislata vettä varaston puulla');
      await expect(guide).toContainText('Suljetut ovet estävät kulun');
      await expect(guide).toContainText('2400 resurssiyksikköä');
      await expect(guide).toContainText('Työkalut → Koti');
      const card = guide.locator('.controls-guide-card');
      const dimensions = await card.evaluate(element => ({
        scroll: element.scrollHeight, client: element.clientHeight,
        rect: element.getBoundingClientRect().toJSON(),
      }));
      expect(dimensions.rect.x).toBeGreaterThanOrEqual(0);
      expect(dimensions.rect.right).toBeLessThanOrEqual(layout.width);
      expect(dimensions.rect.bottom).toBeLessThanOrEqual(layout.height);
      expect(dimensions.scroll).toBeGreaterThanOrEqual(dimensions.client);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('guide.png') });
      await page.locator('#closeControls').click();
      await expect(guide).toBeHidden();
      await page.locator('#newGame').click();
      await page.locator('#pauseButton').click();
      await page.locator('#pauseControls').click();
      await expect(guide).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(guide).toBeHidden();
      await expect(page.locator('#pausePanel')).toBeVisible();
      await page.locator('#pausePanel [data-language]').selectOption('en');
      await page.locator('#pauseControls').click();
      await expect(guide.locator('h2')).toHaveText('CONTROLS GUIDE');
      await expect(guide).toContainText('30 active seconds');
      await expect(guide).toContainText('Right-click to show the cursor');
      await expect(guide).toContainText('Thirsty survivors can drink water from Storage');
      await expect(guide).toContainText('Hungry survivors can gather and eat nearby berry bushes');
      await expect(guide).toContainText('Give water from your Pack');
      await expect(guide).toContainText('At the shore they can distil water using Storage wood');
      await expect(guide).toContainText('Closed doors block them');
      await expect(guide).toContainText('2400 resource units');
      await expect(guide).toContainText('Tools → Home');
    });
  });
}
