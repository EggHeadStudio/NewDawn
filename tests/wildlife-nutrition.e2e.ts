import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import type { AnimalCorpsePhysics } from '../src/systems/wildlife/animal-corpse-state';
import { nearbyLifeRegions } from '../src/systems/settlements/world-sites';
import { canonicalPositions, livingDatabase as primary, loadLivingFixture, saveLivingGame as save } from './living-world-fixture';

const HORSE_ID = 'horse-9001', WOLF_ID = 'wolf-9001', CARCASS_ID = 'deer-9001';
type State = { terrainReady: boolean; player: { x: number; z: number };
  wildlife: Array<{ id: string; x: number; z: number; animation: string; activity: string; authored: boolean;
    corpseStatus: string | null; corpsePhysics: AnimalCorpsePhysics | null }> };
const state = (page: Page) => page.evaluate(() => (window as Window & { __newDawnState(): State }).__newDawnState());
function controlLocalEncounters(data: SaveData) {
  const ids = nearbyLifeRegions(data.player, 192).map(region => `wildlife:${region.key}`);
  const life = data.worldLife ?? { encounters: [], settlements: [] };
  // Legitimate local extinction isolates feeding from regional prey arrivals;
  // unrelated encounters and birthSerials remain intact across Continue.
  data.worldLife = { ...life, encounters: [
    ...life.encounters.filter(encounter => !ids.includes(encounter.id)),
    ...ids.map(id => ({ id, animals: [] })),
  ] };
}
async function resumeSave(page: Page, data: SaveData) {
  expect(data.version).toBe(13);
  await loadLivingFixture(page, data);
  await expect.poll(async () => (await state(page)).terrainReady).toBe(true);
}
for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`hungry grazing and scavenger-paid carcass food survive Continue: ${layout.name}`,
    { tag: ['@wildlife', '@ecology', '@save'] }, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
        hasTouch: layout.touch, isMobile: layout.touch });
      const page = await context.newPage();
      try {
        await page.goto('./');
        await page.locator('#introductionChoice').selectOption('free');
        await page.locator('#newGame').click();
        await expect(page.locator('#pauseButton')).toBeVisible();
        await expect.poll(async () => (await state(page)).terrainReady).toBe(true);
        const base = await save(page);
        const pasture = await page.evaluate(async data => {
          const { World } = await import('/NewDawn/src/world.ts');
          const world = new World(data.seed, 1, false, data.highlandTerrain);
          const horse = data.wildlife!.find(animal => animal.species === 'horse')!;
          if (!horse) throw new Error('Fixture requires the naturally generated grass-habitat horse');
          const { x, z } = horse, y = world.heightAt(x, z);
          world.restore(data.terrain);
          world.editTerrain(x, z, 18, 'flatten', y);
          data.terrain = world.snapshot(); world.updateChunks(x, z, true);
          data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children.filter(object => object.userData.resourceId)
            .map(object => String(object.userData.resourceId))])];
          data.player = { x: x + 7.5, y, z };
          data.npc = { x: x + 120, z: z + 120 }; data.vehicle = { x: x + 125, z: z + 120 };
          delete data.autonomousNpc; delete data.secondSurvivor;
          data.additionalWorkers = []; data.pendingAdditionalWorkers = []; data.buildings = []; data.structures = [];
          if (data.worldLife) data.worldLife.settlements = [];
          data.roads = []; data.bodies = []; data.resources.food = 0;
          data.calendar = { minute: 720, day: 1, speed: 0.5 };
          data.onboarding = { mode: 'free', gathered: false, openedPack: false };
          data.wildlife = [{ ...horse, id: 'horse-9001', geographic: undefined, hunger: 0.7, behavior: 'rest', decisionTimer: 60 }];
          world.dispose(); return data;
        }, base);
        canonicalPositions(pasture);
        controlLocalEncounters(pasture);
        await resumeSave(page, pasture);
        await expect.poll(async () => (await state(page)).wildlife.find(animal => animal.id === HORSE_ID)?.animation).toBe('graze');
        await page.waitForTimeout(1500);
        const grazed = await save(page);
        expect(grazed.wildlife!.find(animal => animal.id === HORSE_ID)!.hunger!).toBeLessThan(0.7);
        expect(grazed.resources.food).toBe(0); // wild grass is never Pack food
        await resumeSave(page, grazed);
        await expect.poll(async () => (await state(page)).wildlife.find(animal => animal.id === HORSE_ID)?.animation).toBe('graze');
        const horse = grazed.wildlife!.find(animal => animal.id === HORSE_ID)!, x = horse.x, z = horse.z;
        const meal: SaveData = structuredClone(grazed);
        // Fresh species-specific records: do not inherit horse training/growth
        // or its geographic anchor when placing the corpse a metre away.
        const animal = { x, z, homeX: x, homeZ: z, heading: 0, behavior: 'rest' as const,
          decisionTimer: 60, attackTimer: 0, decisions: 0 };
        meal.wildlife = [
          { ...animal, id: WOLF_ID, species: 'wolf', health: 3, hunger: 0.8 },
          { ...animal, id: CARCASS_ID, species: 'deer', z: z + 1, health: 0, carcassAge: 0, carcassFood: 3 },
        ];
        await resumeSave(page, meal);
        await expect.poll(async () => (await state(page)).wildlife.find(animal => animal.id === WOLF_ID)?.activity).toBe('feed');
        await page.waitForTimeout(1200);
        const eaten = await save(page), carcass = eaten.wildlife!.find(animal => animal.id === CARCASS_ID)!;
        expect(carcass.carcassFood!).toBeLessThan(3);
        expect(carcass.carcassFood!).toBeGreaterThan(2);
        expect(eaten.wildlife!.find(animal => animal.id === WOLF_ID)!.hunger!).toBeLessThan(0.8);
        // Remove the controlled predator only to isolate the actual player
        // harvest transaction. The already-consumed corpse state is unchanged.
        eaten.wildlife = [carcass];
        eaten.player.x = carcass.x + 1.8; eaten.player.z = carcass.z;
        canonicalPositions(eaten);
        controlLocalEncounters(eaten);
        await resumeSave(page, eaten);
        // Continue wakes a saved articulated corpse to revalidate its support.
        // Terrain readiness alone does not mean the real harvest target exists.
        await expect.poll(async () => {
          const current = await state(page), target = current.wildlife.find(animal => animal.id === CARCASS_ID);
          return { authored: target?.authored, status: target?.corpseStatus, sleeping: target?.corpsePhysics?.pose.sleeping,
            inReach: !!target && Math.hypot(current.player.x - target.x, current.player.z - target.z) < 2.5 };
        }, { timeout: 12000 }).toEqual({ authored: true, status: 'articulated', sleeping: true, inReach: true });
        await expect(page.locator('#actionB span')).toHaveText('Harvest carcass');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        if (layout.touch) await page.locator('#actionB').tap();
        else await page.keyboard.press('KeyE');
        await expect(page.locator('#toast')).toHaveText('Harvested 2 food');
        await expect.poll(async () => (await primary(page)).resources.food).toBe(2);
        const harvested = await primary(page);
        expect(harvested.wildlife!.some(animal => animal.id === CARCASS_ID)).toBe(false);
        await resumeSave(page, harvested);
        expect((await primary(page)).resources.food).toBe(2);
        expect((await state(page)).wildlife.some(animal => animal.id === CARCASS_ID)).toBe(false);
      } finally { await context.close(); }
    });
}
