import type { Locator, Page } from '@playwright/test';

export async function revealBuildItem(page: Page, selector: string, touch = false): Promise<Locator> {
  const item = page.locator(selector);
  const path = await item.getAttribute('data-menu-path');
  if (!path) throw new Error(`Build item has no menu path: ${selector}`);
  const parts = path.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const category = page.locator(`[data-build-category="${parts.slice(0, i).join('/')}"]`);
    if (touch) await category.tap();
    else await category.click();
  }
  return item;
}

export async function selectBuildItem(page: Page, selector: string, touch = false) {
  const item = await revealBuildItem(page, selector, touch);
  if (touch) await item.tap();
  else await item.click();
}

export async function openRoadTool(page: Page, touch = false) {
  const hub = page.locator('#toolHub');
  if (await hub.isVisible()) {
    if (touch) await page.locator('#closeToolHub').tap();
    else await page.locator('#closeToolHub').click();
  }
  if (touch) await page.locator('[data-tool="build"]').tap();
  else await page.locator('[data-tool="build"]').click();
  await selectBuildItem(page, '[data-build-road]', touch);
}
