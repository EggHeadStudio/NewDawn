import { expect, test, type Page } from '@playwright/test';
import type { StructuralPiece, StructureOwner } from '../src/construction';
import { captureScreenshots } from './screenshot-policy';
import { findLivingSite, livingDatabase as database, loadLivingFixture, startLivingFixture } from './living-world-fixture';

async function prepareVillage(page: Page) {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  function house(prefix: string, dx: number, y: number, owner: StructureOwner): StructuralPiece[] {
    const piece = (suffix: string, kind: StructuralPiece['kind'], ox: number, oz: number, rotation: 0 | 1 = 0): StructuralPiece =>
      ({ id: `${prefix}-${suffix}`, kind, x: site.x + dx + ox, z: site.z + oz, y, level: 0, rotation, open: false,
        ...(kind === 'floor' ? { owner } : {}) });
    return [piece('floor', 'floor', 0, 0), piece('roof', 'roof', 0, 0), piece('frame', 'doorframe', 0, 1),
      piece('door', 'door', 0, 1), piece('back', 'wall', 0, -1), piece('left', 'wall', -1, 0, 1), piece('right', 'wall', 1, 0, 1)];
  }
  if (!save.autonomousNpc) throw new Error('Missing seeded survivor');
  save.player = { x: site.x + 4, z: site.z, y: site.heights[1] };
  save.npc = { x: site.x + 45, z: site.z + 45 };
  save.vehicle = { ...save.vehicle, x: site.x + 40, z: site.z + 40 };
  save.autonomousNpc = { ...save.autonomousNpc, x: site.x + 5.2, z: site.z, y: site.heights[1], hunger: 100, thirst: 100,
    health: 100, trust: 70, order: 'stay', activity: 'waiting' };
  if (save.secondSurvivor) save.secondSurvivor = { ...save.secondSurvivor, x: site.x + 55, z: site.z + 55, order: 'stay' };
  save.additionalWorkers = (save.additionalWorkers ?? []).map((worker, i) => ({ ...worker, x: site.x + 65 + i * 3, z: site.z + 65, order: 'stay' }));
  save.pendingAdditionalWorkers = [];
  save.structures = [...house('village-player', 0, site.heights[0], 'player'), ...house('village-aino', 8, site.heights[2], 'aino')];
  if (save.atlas) {
    const center = await page.evaluate(async ({ x, z }) =>
      (await import('/NewDawn/src/planet.ts')).planetPositionToGeographic(x, z), site);
    Object.assign(save.atlas, { centerLatitude: center.latitude, centerLongitude: center.longitude,
      zoom: 12, detailZoom: 262144, level: 'local' });
  }
  save.depleted = [...new Set([...(save.depleted ?? []), ...site.depleted])];
  await loadLivingFixture(page, save);
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`living settlement votes, historical layer and reload: ${layout.name}`, { tag: ['@atlas', '@npc'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: layout, hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    const press = async (selector: string) => layout.touch ? page.locator(selector).tap()
      : selector === '#actionB' ? page.keyboard.press('KeyE') : page.locator(selector).click();
    try {
      await prepareVillage(page);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('controlled-village-gameplay.png') });
      await press('#minimap');
      await page.locator('#atlasCommunities').locator('..').locator('summary').click();
      const village = page.locator('[data-community-id]').first();
      await expect(village).toContainText('Residents 2/12');
      await village.locator('[data-community-rule]').selectOption('followerLimit');
      await village.locator('[data-community-value]').fill('0');
      await village.locator('[data-action="propose"]').click();
      await expect(village).toContainText('yes 1');
      await village.locator('[data-action="vote-yes"]').click();
      await expect(village).toContainText('follower limit 0');
      await expect(village.locator('[data-vote-result]')).toHaveText('Last vote: passed');
      await expect.poll(() => page.locator('#atlasCanvas').evaluate((canvas: HTMLCanvasElement) =>
        Math.abs(canvas.width - canvas.clientWidth) + Math.abs(canvas.height - canvas.clientHeight))).toBeLessThan(2);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('living-village-atlas.png') });
      await page.locator('#atlasLevel').selectOption('world');
      const historical = page.waitForResponse(response => response.url().endsWith('/assets/maps/historical-earth.json'));
      await page.locator('#atlasHistoricalBorders').check();
      expect((await historical).ok()).toBe(true);
      await expect(page.locator('#atlasCanvas')).toHaveAttribute('data-historical', 'ready');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('settlement-historical-atlas.png') });
      await press('#closeAtlas');
      await expect(page.locator('#actionB span')).toHaveText('Aino');
      await press('#actionB');
      await expect(page.locator('#ainoPanel')).toBeVisible();
      await press('[data-aino-order="follow"]');
      await expect(page.locator('#panelNotification')).toContainText('Settlement follower limit reached');
      expect((await database(page)).autonomousNpc?.order).toBe('stay');
      await press('#closeAino');
      await page.reload();
      await press('#continueGame');
      await press('#minimap');
      await expect(page.locator('#atlasCommunities')).toContainText('follower limit 0');
      expect((await database(page)).communities?.policies[0].followerLimit).toBe(0);
    } finally { await context.close(); }
  });
}
