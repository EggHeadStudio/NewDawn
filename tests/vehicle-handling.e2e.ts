import { expect, test } from '@playwright/test';
import { weatherForDay } from '../src/calendar';
import { geographicToPlanetPosition, movePlanetPosition } from '../src/planet';
import { World } from '../src/world';
import { loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

type Live = { swimming: boolean; boats: { mode: string | null;
  boats: { speed: number; yaw: number; bank: number; slipYaw: number; capsized?: boolean }[] } };

for (const touch of [false, true]) {
  test(`boat handling: right/left, bank, sideslip, capsize and recovery (${touch ? 'portrait' : 'desktop'})`,
    { tag: ['@input', '@save', '@environment'] }, async ({ browser }, info) => {
      const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
        hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      const live = () => page.evaluate(() => (window as typeof window & { __newDawnState(): Live }).__newDawnState());
      const interact = () => touch ? page.locator('#actionB').tap() : page.keyboard.press('KeyE');
      try {
        const save = await startLivingFixture(page);
        const world = new World(save.seed, 1, false, save.highlandTerrain);
        const water = [[-60, -150], [60, 25], [85, 40]].map(([lat, lon]) => geographicToPlanetPosition(lat, lon))
          .find(point => [-100, 0, 100].every(x => [-100, 0, 100].every(z =>
            world.heightAt(point.x + x, point.z + z) < -1.5)));
        world.dispose();
        expect(water).toBeDefined();
        save.outboardBoats = [{ ...water!, yaw: 0, shore: movePlanetPosition(water!, 180, 10000) }];
        save.boatDeck = { slot: 0, side: 0.25, along: -1.36 };
        save.player = { x: water!.x + 0.25, y: 0.24, z: water!.z - 1.36 };
        delete save.planetPositions;
        const day = Array.from({ length: 60 }, (_, i) => i + 1).find(day => weatherForDay(day, save.seed) === 'Clear')!;
        save.calendar = { day, minute: 660, speed: 0.5 };
        await loadLivingFixture(page, save);
        await expect(page.locator('#actionB span')).toHaveText('Take helm');
        await interact();
        await expect.poll(async () => (await live()).boats.mode).toBe('helm');
        const initial = (await live()).boats.boats[0];
        const cdp = touch ? await context.newCDPSession(page) : undefined;
        const joystick = touch ? (await page.locator('#joystick').boundingBox())! : undefined;
        const pedal = touch ? (await page.locator('#actionA').boundingBox())! : undefined;
        let touching = false;
        const steer = async (direction: number) => {
          if (cdp) {
            const points = [
              { id: 1, x: joystick!.x + joystick!.width / 2 + direction * 40, y: joystick!.y + joystick!.height / 2 },
              { id: 2, x: pedal!.x + pedal!.width / 2, y: pedal!.y + pedal!.height / 2 },
            ];
            await cdp.send('Input.dispatchTouchEvent', { type: touching ? 'touchMove' : 'touchStart', touchPoints: points });
            touching = true;
          } else {
            await page.keyboard.down('KeyW');
            await page.keyboard.up('KeyA');
            await page.keyboard.up('KeyD');
            if (direction) await page.keyboard.down(direction > 0 ? 'KeyD' : 'KeyA');
          }
        };
        await steer(0);
        await expect.poll(async () => (await live()).boats.boats[0].speed, { timeout: 15000 }).toBeGreaterThan(7.5);
        await steer(1);
        await expect.poll(async () => (await live()).boats.boats[0].bank).toBeGreaterThan(0.3);
        const right = (await live()).boats.boats[0];
        expect(Math.atan2(Math.sin(right.yaw - initial.yaw), Math.cos(right.yaw - initial.yaw))).toBeLessThan(-0.2);
        expect(right.slipYaw).toBeGreaterThan(0.15);
        if (captureScreenshots) await page.screenshot({ path: info.outputPath('bank-and-stern-drift.png') });
        await steer(0);
        await expect.poll(async () => Math.abs((await live()).boats.boats[0].bank), { timeout: 10000 }).toBeLessThan(0.04);
        await page.waitForTimeout(1500);
        const beforeLeft = (await live()).boats.boats[0];
        await steer(-1);
        await expect.poll(async () => (await live()).boats.boats[0].bank).toBeLessThan(-0.3);
        const left = (await live()).boats.boats[0];
        expect(Math.atan2(Math.sin(left.yaw - beforeLeft.yaw), Math.cos(left.yaw - beforeLeft.yaw))).toBeGreaterThan(0.2);
        await steer(0);
        await expect.poll(async () => Math.abs((await live()).boats.boats[0].slipYaw), { timeout: 10000 }).toBeLessThan(0.02);
        for (let cycle = 0; cycle < 12 && (await live()).boats.mode === 'helm'; cycle++) {
          await steer(cycle % 2 ? -1 : 1);
          await page.waitForTimeout(800);
        }
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else for (const key of ['KeyW', 'KeyA', 'KeyD']) await page.keyboard.up(key);
        await expect.poll(async () => (await live()).boats.mode).toBeNull();
        expect((await live()).swimming).toBe(true);
        await expect.poll(async () => Math.abs((await live()).boats.boats[0].bank)).toBeGreaterThan(2.8);
        if (captureScreenshots) await page.screenshot({ path: info.outputPath('capsized.png') });
        const capsized = await saveLivingGame(page);
        expect(capsized.outboardBoats![0].capsized).toBe(true);
        expect(capsized.boatDeck).toBeUndefined();
        await page.reload();
        await page.locator('#continueGame').click();
        await expect(page.locator('#actionB span')).toHaveText('Right boat');
        await interact();
        await expect(page.locator('#actionB span')).toHaveText('Climb aboard');
        await interact();
        await expect.poll(async () => (await live()).boats.mode).toBe('deck');
        const recovered = await saveLivingGame(page);
        expect(recovered.outboardBoats![0].capsized).toBeUndefined();
        expect(recovered.boatDeck?.slot).toBe(0);
      } finally { await context.close(); }
    });
}
