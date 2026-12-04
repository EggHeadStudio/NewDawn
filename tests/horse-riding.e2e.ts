import { expect, test, type Page } from '@playwright/test';
import type { SaveData } from '../src/save';
import { nearbyLifeRegions } from '../src/systems/settlements/world-sites';
import { canonicalPositions, livingDatabase as primary, loadLivingFixture, saveLivingGame as save } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

const HORSE_ID = 'horse-9000';
type State = { terrainReady: boolean; cameraAngle: number; player: { x: number; y: number; z: number };
  characterVisual: { authored: boolean; animation: string };
  wildlife: Array<{ id: string; x: number; z: number; heading: number; authored: boolean; animation: string }> };
const state = (page: Page) => page.evaluate(() => (window as Window & { __newDawnState(): State }).__newDawnState());
const savedHorse = (data: SaveData) => data.wildlife!.find(animal => animal.id === HORSE_ID)!;
const liveHorse = async (page: Page) => (await state(page)).wildlife.find(animal => animal.id === HORSE_ID);
async function approachHorse(page: Page, touch: boolean) {
  const cdp = touch ? await page.context().newCDPSession(page) : undefined;
  const releasedFrames = () => page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  let pressed: string[] = [];
  let touching = false;
  try {
    for (let attempt = 0; attempt < 80; attempt++) {
      const current = await state(page), horse = current.wildlife.find(animal => animal.id === HORSE_ID);
      if (!horse) throw new Error('Controlled horse disappeared during approach');
      const lateralX = Math.cos(horse.heading), lateralZ = -Math.sin(horse.heading);
      const side = (current.player.x - horse.x) * lateralX + (current.player.z - horse.z) * lateralZ < 0 ? -1 : 1;
      const dx = horse.x + side * 2.15 * lateralX - current.player.x;
      const dz = horse.z + side * 2.15 * lateralZ - current.player.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.3 && Math.hypot(current.player.x - horse.x, current.player.z - horse.z) < 2.55) return;
      const x = dx * Math.cos(current.cameraAngle) - dz * Math.sin(current.cameraAngle);
      const y = dx * Math.sin(current.cameraAngle) + dz * Math.cos(current.cameraAngle);
      const duration = Math.max(25, Math.min(100, distance / (touch ? 1.9 : 4) * 700));
      if (cdp) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }, length = Math.hypot(x, y);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
        touching = true;
        // 18/38 stays below sprint; small feedback pulses can enter the mount
        // envelope without the timber helper's full-sprint 20cm overshoot.
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
          { x: center.x + x / length * 18, y: center.y + y / length * 18, id: 1 },
        ] });
        await page.waitForTimeout(duration);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        touching = false;
      } else {
        const largest = Math.max(Math.abs(x), Math.abs(y));
        pressed = [...(Math.abs(x) > largest * 0.4 ? [x > 0 ? 'KeyD' : 'KeyA'] : []),
          ...(Math.abs(y) > largest * 0.4 ? [y > 0 ? 'KeyS' : 'KeyW'] : [])];
        for (const key of pressed) await page.keyboard.down(key);
        await page.waitForTimeout(duration);
        for (const key of pressed) await page.keyboard.up(key);
        pressed = [];
      }
      // Let the real controller observe neutral input and reset its movement
      // basis before reading the updated camera and live horse position.
      await releasedFrames();
    }
    throw new Error(`Could not approach live horse: ${JSON.stringify(await state(page))}`);
  } finally {
    for (const key of pressed) await page.keyboard.up(key);
    if (cdp) {
      try { if (touching) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
      finally { await cdp.detach(); }
    }
  }
}
async function reload(page: Page, data?: SaveData) {
  const saved = data ?? await primary(page);
  expect(saved.version).toBe(13);
  await loadLivingFixture(page, saved);
  await expect.poll(async () => (await state(page)).terrainReady).toBe(true);
  await expect.poll(async () => {
    const current = await state(page);
    return current.characterVisual.authored && current.wildlife.find(animal => animal.id === HORSE_ID)?.authored;
  }).toBe(true);
}

for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`paid horse taming, riding and safe Continue: ${layout.name}`, { tag: ['@wildlife', '@save', '@riding'] }, async ({ browser }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#introductionChoice').selectOption('free');
      await page.locator('#newGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      await expect.poll(async () => (await state(page)).terrainReady).toBe(true);
      const initial = await save(page);
      // Controlled clear encounter, not evidence of a naturally discovered horse
      // or final environmental art. All subsequent costs/controls are real.
      const fixture = await page.evaluate(async data => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(data.seed, 1, undefined, data.highlandTerrain);
        const x = data.player.x, z = data.player.z, y = world.heightAt(x, z);
        world.restore(data.terrain);
        world.editTerrain(x, z, 25, 'flatten', y);
        data.terrain = world.snapshot();
        world.updateChunks(x, z, true);
        data.depleted = [...new Set([...(data.depleted ?? []), ...world.group.children.filter(object => object.userData.resourceId)
          .map(object => String(object.userData.resourceId))])];
        data.wildlife = [{ id: 'horse-9000', species: 'horse', x: x - 4.2, z, homeX: x - 4.2, homeZ: z,
          heading: 0, health: 5, behavior: 'rest', decisionTimer: 60, decisions: 0, attackTimer: 0 }];
        data.player.y = y;
        data.npc = { x: x + 120, z: z + 120 };
        data.vehicle = { x: x + 125, z: z + 120 };
        delete data.autonomousNpc; delete data.secondSurvivor;
        data.additionalWorkers = []; data.pendingAdditionalWorkers = [];
        if (data.worldLife) data.worldLife.settlements = [];
        data.buildings = []; data.structures = []; data.roads = []; data.bodies = [];
        data.resources.food = 4;
        data.calendar = { minute: 720, day: 1, speed: 0.5 };
        data.onboarding = { mode: 'free', gathered: false, openedPack: false };
        data.selectedWeapon = 'fists';
        world.dispose();
        return data;
      }, initial);
      canonicalPositions(fixture);
      // Empty nearby encounters are saved extinction, not a production spawn
      // bypass. Preserve unrelated regions and breeding identity high-water marks.
      const localIds = nearbyLifeRegions(fixture.player, 192).map(region => `wildlife:${region.key}`);
      const life = fixture.worldLife ?? { encounters: [], settlements: [] };
      fixture.worldLife = { ...life, encounters: [
        ...life.encounters.filter(encounter => !localIds.includes(encounter.id)),
        ...localIds.map(id => ({ id, animals: [] })),
      ] };
      await reload(page, fixture);
      await expect.poll(async () => (await liveHorse(page))?.authored).toBe(true);
      const interact = () => layout.touch ? page.locator('#actionB').tap() : page.keyboard.press('KeyE');
      await interact();
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', /Horse eating/);
      await interact(); // cooldown must not debit a second food
      await expect.poll(async () => (await primary(page)).resources.food).toBe(3);
      await expect.poll(async () => (await liveHorse(page))?.animation).toBe('graze');
      await expect.poll(async () => savedHorse(await primary(page)).horseTrust).toBe(0.25);
      await approachHorse(page, layout.touch);
      if (layout.touch) await page.locator('#jumpButton').tap();
      else await page.keyboard.press('KeyV');
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', /Dismount/);
      // Repeated calming spans the first buck window without inventing tame
      // trust or consuming additional food. Buck/fall/blocked exits have
      // deterministic shared-collision unit coverage as well.
      for (let calm = 0; calm < 22; calm++) {
        if (layout.touch) await page.locator('#actionA').tap();
        else await page.keyboard.press('Space');
        await page.waitForTimeout(250);
      }
      expect((await liveHorse(page))!.animation).not.toBe('rear');
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('calmed-partial-horse.png') });
      await interact();
      await expect(page.locator('#actionB')).not.toHaveAttribute('aria-label', /Dismount/);
      const stillPartial = await primary(page);
      expect(stillPartial.resources.food).toBe(3);
      expect(savedHorse(stillPartial).horseTrust).toBe(0.25);
      expect(savedHorse(stillPartial).horseOwner).toBeUndefined();
      for (let payment = 2; payment <= 4; payment++) {
        // The previous Feed label can survive until the next render. Match
        // its exact trust, then wait for the paid save before another input.
        await expect(page.locator('#actionB')).toHaveAttribute('aria-label',
          `Feed horse · 1 food · ${(payment - 1) * 25}%`, { timeout: 15000 });
        await interact();
        await expect.poll(async () => {
          const current = await primary(page), horse = savedHorse(current);
          return { food: current.resources.food, trust: horse.horseTrust, owner: horse.horseOwner,
            eating: (horse.horseFeedCooldown ?? 0) > 0 };
        }).toEqual({ food: 4 - payment, trust: payment * 0.25,
          owner: payment === 4 ? 'local-player' : undefined, eating: true });
      }
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', 'Ride horse');
      await expect.poll(async () => savedHorse(await primary(page)).horseOwner).toBe('local-player');
      const paid = await primary(page);
      expect(paid.resources.food).toBe(0);
      expect(savedHorse(paid)).toMatchObject({ horseOwner: 'local-player', horseTrust: 1 });
      await approachHorse(page, layout.touch);
      await interact();
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', /Dismount/);
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('A_TPose');
      await page.locator('#toolHubButton').click();
      await expect(page.locator('#toolHub')).toHaveClass(/hidden/);
      await page.keyboard.press('KeyB');
      await expect(page.locator('#buildPanel')).toHaveClass(/hidden/);
      const start = (await liveHorse(page))!;
      if (layout.touch) {
        const cdp = await context.newCDPSession(page);
        try {
          const box = (await page.locator('#joystick').boundingBox())!;
          const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x, y: center.y - 37, id: 1 }] });
          await page.waitForTimeout(3000);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        await page.keyboard.down('KeyW'); await page.waitForTimeout(3000); await page.keyboard.up('KeyW');
      }
      await expect.poll(async () => {
        const horse = (await liveHorse(page))!;
        return Math.hypot(horse.x - start.x, horse.z - start.z);
      }).toBeGreaterThan(3);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('paid-horse-riding.png') });
      await page.waitForTimeout(1200); // brake to a safe exit speed
      const mountedSave = await save(page);
      expect(savedHorse(mountedSave)).toMatchObject({ id: HORSE_ID, horseOwner: 'local-player' });
      expect(Math.hypot(mountedSave.player.x - savedHorse(mountedSave).x,
        mountedSave.player.z - savedHorse(mountedSave).z)).toBeCloseTo(2.1, 1);
      await reload(page);
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', 'Ride horse');
      expect((await primary(page)).resources.food).toBe(0);
      await interact();
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', /Dismount/);
      await page.waitForTimeout(600);
      await interact();
      await expect(page.locator('#actionB')).toHaveAttribute('aria-label', 'Ride horse');
      // These captures use the normal gameplay camera, not a physical device.
    } finally { await context.close(); }
  });
}
