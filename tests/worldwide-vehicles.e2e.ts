import { expect, test } from '@playwright/test';
import { geographicToPlanetPosition, planetDistanceMeters } from '../src/planet';
import { World } from '../src/world';
import { findParkedRovers } from '../src/systems/vehicle/fleet';
import { findRegionalBoats, hullPoint, type BoatRecord } from '../src/systems/vehicle/boat-motion';
import { vehicleRegion } from '../src/systems/vehicle/discovery';
import { ROVER_PROFILES, roverVariantAt, type RoverVariant } from '../src/systems/vehicle/rover-variants';
import { canonicalPositions, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

test('discovers remote land and ocean vehicles and preserves their source identities on Continue', { tag: ['@input', '@save'] },
  async ({ page }, info) => {
    let save = await startLivingFixture(page);
    const world = new World(save.seed, 1, false, save.highlandTerrain);
    let land: ReturnType<typeof findParkedRovers>[number] | undefined;
    let variant: RoverVariant = 'rover';
    let ocean: BoatRecord | undefined;
    try {
      for (const latitude of [-60, 0, 60]) for (const longitude of [-150, -90, -30, 30, 90, 150]) {
        const region = vehicleRegion(geographicToPlanetPosition(latitude, longitude));
        if (!land) {
          const sites = findParkedRovers(save.seed ^ region.seed, region.anchor, world).slice(0, 4);
          const slot = sites.findIndex((site, i) => vehicleRegion(site).key === region.key && roverVariantAt(region.seed + i) !== 'rover');
          if (slot !== -1) { land = sites[slot]; variant = roverVariantAt(region.seed + slot); }
        }
        if (!ocean) ocean = findRegionalBoats(save.seed ^ region.seed, region.anchor,
          (x, z) => world.heightAt(x, z)).find(boat => vehicleRegion(boat).key === region.key);
      }
      expect(land).toBeDefined();
      expect(ocean).toBeDefined();
      expect(planetDistanceMeters(land!, save.player)).toBeGreaterThan(1_000_000);
      const originalRover = save.vehicle;
      save.player = { x: land!.x - 2, y: land!.y, z: land!.z };
      canonicalPositions(save);
      await loadLivingFixture(page, save);
      await expect(page.locator('#actionB span')).toHaveText(`Drive ${ROVER_PROFILES[variant].name}`, { timeout: 15000 });
      if (captureScreenshots) await page.screenshot({ path: info.outputPath(`remote-${variant}.png`) });
      await page.keyboard.press('KeyE');
      await expect.poll(() => page.evaluate(() => (window as typeof window & {
        __newDawnState(): { vehicle: { driving: boolean } };
      }).__newDawnState().vehicle.driving)).toBe(true);
      await page.keyboard.press('KeyE');
      save = await saveLivingGame(page);
      expect(save.parkedRovers!.some(rover => rover.site && planetDistanceMeters(rover, originalRover) < 0.1)).toBe(true);
      expect(planetDistanceMeters(save.vehicle, land!)).toBeLessThan(0.1);
      expect(save.vehicle.variant).toBe(variant);

      const entry = hullPoint(ocean!, ocean!.yaw, -1.6, -0.5);
      save.player = { ...entry, y: -0.26 };
      canonicalPositions(save);
      await loadLivingFixture(page, save);
      await expect(page.locator('#actionB span')).toHaveText('Climb aboard', { timeout: 15000 });
      await page.keyboard.press('KeyE');
      await expect(page.locator('#actionB span')).toHaveText('Take helm');
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('remote-boat.png') });
      save = await saveLivingGame(page);
      const occupied = save.outboardBoats![save.boatDeck!.slot];
      expect(occupied.site).toMatch(/^\d+:\d+:\d+$/);
      expect(planetDistanceMeters(occupied, ocean!)).toBeLessThan(10);
      const identities = save.outboardBoats!.flatMap(boat => boat.site ? [boat.site] : []);
      expect(new Set(identities).size).toBe(identities.length);
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#actionB span')).toHaveText('Take helm');
      const resumed = await saveLivingGame(page);
      expect(resumed.vehicle.variant).toBe(variant);
      expect(resumed.outboardBoats!.filter(boat => boat.site === occupied.site)).toHaveLength(1);
      expect(resumed.outboardBoats![resumed.boatDeck!.slot].site).toBe(occupied.site);
      expect(resumed.parkedRovers!.some(rover => rover.site && planetDistanceMeters(rover, originalRover) < 0.1)).toBe(true);
    } finally { world.dispose(); }
  });
