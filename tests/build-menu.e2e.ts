import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';

for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`${layout.name}: construction categories, back, roads and removal`, { tag: ['@construction', '@ui', '@smoke'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap() : page.locator(selector).click();
    try {
      await page.goto('./');
      await page.locator('#menu [data-language]').selectOption('fi');
      await press('#newGame');
      if (layout.touch) await press('[data-tool="build"]');
      else await page.keyboard.press('b');
      await expect(page.locator('[data-build-category="fences"]')).toHaveText('Aidat ja muurit');
      await expect(page.locator('[data-building="woodFenceLow"]')).toBeHidden();
      await expect(page.locator('[data-build-category="furniture"]')).toHaveText('Kalusteet');
      await press('[data-build-category="furniture"]');
      await expect(page.locator('[data-building="woodTable"] strong')).toHaveText('Puupöytä');
      await expect(page.locator('[data-building="woodBench"] strong')).toHaveText('Puupenkki');
      await press('#buildBack');
      await press('[data-build-category="doors"]');
      await expect(page.locator('[data-building="metalDoor"] strong')).toHaveText('Metalliovi');
      await press('#buildBack');
      await press('[data-build-category="windows"]');
      await expect(page.locator('[data-building="reinforcedWindow"] strong')).toHaveText('Vahvistettu ikkuna');
      await press('#buildBack');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('build-categories.png') });
      if (layout.touch) await press('[data-build-category="fences"]');
      else {
        await page.locator('[data-build-category="fences"]').focus();
        await page.keyboard.press('Enter');
      }
      await expect(page.locator('[data-build-category="fences/wood"]')).toHaveText('Puu');
      if (layout.touch) await press('[data-build-category="fences/wood"]');
      else await page.keyboard.press('Enter');
      await expect(page.locator('[data-building="woodFenceLow"]')).toBeVisible();
      await expect(page.locator('[data-building="woodFence"]')).toBeVisible();
      await expect(page.locator('[data-building="metalFence"]')).toBeHidden();
      await press('#buildBack');
      await expect(page.locator('[data-build-category="fences/metal"]')).toBeVisible();
      await press('#buildBack');
      await press('[data-build-category="roads"]');
      await press('[data-build-road]');
      await expect(page.locator('#roadToolbar')).toBeVisible();
      await expect(page.locator('[data-road="paving"]')).toBeVisible();
      await press('#roadExit');
      await press('#toolHubButton');
      await expect(page.locator('#toolHubRemove')).toBeVisible();
      await expect(page.locator('[data-hub="road"]')).toHaveCount(0);
      await press('#toolHubRemove');
      await expect(page.locator('#removeToolbar')).toBeVisible();
      await press('#removeExit');
    } finally { await context.close(); }
  });
}
