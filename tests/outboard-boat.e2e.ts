import { expect, test, type Page } from '@playwright/test';
import { weatherForDay } from '../src/calendar';
import { planetDistanceMeters } from '../src/planet';
import { hullPoint, type BoatRecord } from '../src/systems/vehicle/boat-motion';
import { World } from '../src/world';
import { cameraRelativeMovement } from '../src/camera';
import { loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

type LiveBoat = BoatRecord & { y: number; speed: number; pitch: number; roll: number };
type Live = { player: { x: number; y: number; z: number }; cameraAngle: number; swimming: boolean; terrainReady: boolean;
  boats: { mode: string | null; boats: LiveBoat[] } };
const live = (page: Page) => page.evaluate(() => (window as typeof window & { __newDawnState(): Live }).__newDawnState());
const mode = async (page: Page) => (await live(page)).boats.mode;
const dayWith = (seed: number, weather: 'Clear' | 'Storm') =>
  Array.from({ length: 60 }, (_, day) => day + 1).find(day => weatherForDay(day, seed) === weather)!;

for (const touch of [false, true]) {
  test(`outboard: swim, climb, drive, release and Continue aboard (${touch ? 'portrait touch' : 'desktop'})`,
    { tag: ['@environment', '@input', '@save'] }, async ({ browser }, info) => {
      const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
        hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('console', message => { if (message.type() === 'error' && /shader/i.test(message.text())) errors.push(message.text()); });
      page.on('pageerror', error => errors.push(error.message));
      const interact = () => touch ? page.locator('#actionB').tap() : page.keyboard.press('KeyE');
      try {
        const save = await startLivingFixture(page);
        const offshore = save.outboardBoats![1];
        expect(offshore).toBeDefined();
        expect(planetDistanceMeters(offshore, offshore.shore)).toBeGreaterThan(20);
        const world = new World(save.seed);
        const entry = [-1.6, 1.6].map(side => hullPoint(offshore, offshore.yaw, side, -0.5))
          .find(point => world.heightAt(point.x, point.z) < -1.4);
        world.dispose();
        expect(entry).toBeDefined();
        save.player = { ...entry!, y: -0.26 };
        save.calendar = { day: dayWith(save.seed, touch ? 'Storm' : 'Clear'), minute: 660, speed: 0.5 };
        await loadLivingFixture(page, save);
        await expect.poll(async () => (await live(page)).swimming).toBe(true);
        await expect(page.locator('#actionB span')).toHaveText('Climb aboard');
        const before = (await live(page)).boats.boats.find(boat => planetDistanceMeters(boat, offshore) < 6)!;
        await expect.poll(async () => planetDistanceMeters(before, (await live(page)).boats.boats.find(boat =>
          planetDistanceMeters(boat, offshore) < 6)!), { timeout: 9500 }).toBeGreaterThan(0.24);
        const drifting = (await live(page)).boats.boats.find(boat => planetDistanceMeters(boat, offshore) < 6)!;
        expect(planetDistanceMeters(drifting, drifting.shore)).toBeLessThan(planetDistanceMeters(before, before.shore));

        await interact();
        await expect.poll(() => mode(page), { intervals: [40] }).toBe('boarding');
        if (captureScreenshots) await page.screenshot({ path: info.outputPath('climbing-in.png') });
        await expect.poll(() => mode(page)).toBe('deck');
        expect((await live(page)).swimming).toBe(false);
        await interact();
        await expect.poll(() => mode(page)).toBe('helm');
        const departure = (await live(page)).boats.boats.find(boat => planetDistanceMeters(boat, offshore) < 6)!;
        const motion = await page.evaluate(async reference => {
          const heights: number[] = [], rider: number[] = [], angles: number[] = [];
          const end = performance.now() + 3800;
          while (performance.now() < end) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            const state = (window as typeof window & { __newDawnState(): Live }).__newDawnState();
            const boat = state.boats.boats.find(({ x, z }) => Math.hypot(reference.x - x, reference.z - z) < 5)!;
            heights.push(boat.y); rider.push(state.player.y); angles.push(boat.pitch);
          }
          const span = (values: number[]) => Math.max(...values) - Math.min(...values);
          return { heave: span(heights), rider: span(rider), pitch: span(angles) };
        }, departure);
        console.log(`${touch ? 'Storm' : 'Clear'} measured hull motion`, motion);
        if (touch) {
          expect(motion.heave).toBeGreaterThan(0.24);
          expect(motion.rider).toBeGreaterThan(0.22);
          expect(motion.pitch).toBeGreaterThan(0.055);
        } else expect(motion.heave).toBeLessThan(0.10);
        const cdp = touch ? await context.newCDPSession(page) : undefined;
        if (cdp) {
          const box = (await page.locator('#joystick').boundingBox())!;
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x + box.width / 2 + 11, y: box.y + box.height / 2 + 39 }] });
        } else {
          await page.keyboard.down('KeyS');
          await page.keyboard.down('KeyD');
        }

        await expect.poll(async () => (await live(page)).boats.boats.some(boat => boat.speed < -0.8
          && planetDistanceMeters(departure, boat) > 1.1
          && Math.atan2(Math.sin(boat.yaw - departure.yaw), Math.cos(boat.yaw - departure.yaw)) > 0.08)).toBe(true);
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else { await page.keyboard.up('KeyD'); await page.keyboard.up('KeyS'); }
        if (captureScreenshots) await page.screenshot({ path: info.outputPath('under-power.png') });
        await interact();
        await expect.poll(() => mode(page)).toBe('deck');
        await expect(page.locator('#jumpButton span')).toHaveText('Jump overboard');
        const saved = await saveLivingGame(page);
        expect(saved.boatDeck?.slot).toBe(1);
        expect(saved.outboardBoats).toHaveLength(save.outboardBoats!.length);
        await page.reload();
        await page.locator('#continueGame').click();
        await expect.poll(() => mode(page)).toBe('deck');
        const restored = (await live(page)).boats.boats.find(boat => planetDistanceMeters(saved.outboardBoats![1], boat) < 1)!;
        expect(restored).toBeDefined();
        expect((await live(page)).swimming).toBe(false);
        if (touch) await page.locator('#jumpButton').tap();
        else await page.keyboard.press('KeyV');
        await expect.poll(() => mode(page)).toBeNull();
        await expect.poll(async () => (await live(page)).swimming).toBe(true);
        expect(errors).toEqual([]);
      } finally { await context.close(); }
    });
}

test('a naturally docked boat permits a shore jump and stepping back off the deck', { tag: ['@environment', '@input'] },
  async ({ page }, info) => {
    const save = await startLivingFixture(page);
    const boat = save.outboardBoats![0];
    expect(boat).toBeDefined();
    const world = new World(save.seed);
    save.player = { ...boat.shore, y: world.heightAt(boat.shore.x, boat.shore.z) };
    world.dispose();
    expect(save.player.y).toBeGreaterThan(-0.08);
    save.calendar = { day: dayWith(save.seed, 'Clear'), minute: 660, speed: 0.5 };
    await loadLivingFixture(page, save);
    await expect(page.locator('#jumpButton span')).toHaveText('Jump aboard');
    expect((await live(page)).swimming).toBe(false);
    await page.keyboard.press('KeyV');
    await expect.poll(() => mode(page)).toBe('deck');
    const state = await live(page);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('ashore-deck.png') });
    const outward = { x: save.player.x - boat.x, z: save.player.z - boat.z };
    const key = ([['KeyW', 0, -1], ['KeyS', 0, 1], ['KeyA', -1, 0], ['KeyD', 1, 0]] as const)
      .map(([key, x, z]) => {
        const direction = cameraRelativeMovement(x, z, state.cameraAngle);
        return { key, dot: direction.x * outward.x + direction.y * outward.z };
      }).sort((a, b) => b.dot - a.dot)[0].key;
    await page.keyboard.down(key);
    await expect.poll(() => mode(page)).toBeNull();
    await page.keyboard.up(key);
    expect((await saveLivingGame(page)).boatDeck).toBeUndefined();
  });
