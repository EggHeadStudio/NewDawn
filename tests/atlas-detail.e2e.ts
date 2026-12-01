import { captureScreenshots } from './screenshot-policy';
import { expect, test } from '@playwright/test';

test('local Atlas resolves distinct real terrain inside one old coarse map cell', { tag: ['@atlas', '@smoke'] }, async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  await page.locator('#worldSeed').fill('1847');
  await page.locator('#newGame').click();
  await page.locator('#minimap').click();
  for (let step = 0; step < 18; step++) await page.locator('#atlasZoomIn').click();
  await expect(page.locator('#atlasZoom')).toHaveText('262144×');
  const samples = await page.evaluate(async () => {
    const { World, biomeAt } = await import('/NewDawn/src/world.ts');
    const { atlasBiomeColors } = await import('/NewDawn/src/atlas.ts');
    const { planetPositionToGeographic } = await import('/NewDawn/src/planet.ts');
    const canvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
    const state = (window as unknown as {
      __newDawnState(): { player: { x: number; z: number } };
    }).__newDawnState();
    const world = new World(1847);
    const found: Partial<Record<'grass' | 'forest', { x: number; y: number; rgb: number[] }>> = {};
    for (let x = 5; x <= 65 && (!found.grass || !found.forest); x++) {
      for (let z = 5; z <= 34 && (!found.grass || !found.forest); z++) {
        if (Math.hypot(x - state.player.x, z - state.player.z) < 6) continue;
        const offsets = [-0.8, 0, 0.8];
        const heights = offsets.flatMap(dx => offsets.map(dz => world.heightAt(x + dx, z + dz)));
        const biomes = offsets.flatMap(dx => offsets.map(dz => biomeAt(x + dx, z + dz, 1847)));
        const biome = biomes[0];
        if ((biome !== 'grass' && biome !== 'forest') || biomes.some(value => value !== biome)
          || heights.some(value => value <= 0.8) || Math.max(...heights) - Math.min(...heights) > 0.4) continue;
        const point = planetPositionToGeographic(x, z);
        const pixelX = Math.floor((point.longitude / (360 / 262144) + 0.5) * canvas.width);
        const pixelY = Math.floor((0.5 - point.latitude / (180 / 262144)) * canvas.height);
        const rgb = atlasBiomeColors[biome].match(/[0-9a-f]{2}/gi)!.map(value => Number.parseInt(value, 16));
        if (pixelX > 20 && pixelX < canvas.width - 20 && pixelY > 20 && pixelY < canvas.height - 50) {
          found[biome] = { x: pixelX, y: pixelY, rgb };
        }
      }
    }
    world.dispose();
    if (!found.grass || !found.forest) throw new Error('No stable contrasting local terrain samples');
    return [found.grass, found.forest];
  });
  for (const sample of samples) {
    await expect.poll(async () => page.locator('#atlasCanvas').evaluate((element, point) => {
      const pixels = (element as HTMLCanvasElement).getContext('2d')!.getImageData(point.x, point.y, 1, 1).data;
      return Math.max(...point.rgb.map((channel, index) => Math.abs(channel - pixels[index])));
    }, sample), { timeout: 30000 }).toBeLessThan(16);
  }
  await expect(page.locator('#atlasCanvas')).toHaveAttribute('aria-busy', 'false', { timeout: 90000 });
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('local-terrain-atlas.png') });
});
