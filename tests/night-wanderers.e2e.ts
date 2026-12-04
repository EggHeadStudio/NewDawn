import { expect, test } from '@playwright/test';
import { emptyStock } from '../src/storage';
import { snapPiece } from '../src/construction';
import { livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import type { WandererKind } from '../src/systems/aliens/wanderers';

for (const kind of ['tall-tusked', 'broad-backed'] as const) {
  test(`passive ${kind} tramples construction and survives Continue`, { tag: ['@aliens', '@wanderers'] }, async ({ browser }, info) => {
    test.setTimeout(120000);
    const touch = kind === 'broad-backed';
    const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    try {
    const save = await startLivingFixture(page);
    save.calendar = { day: 15, minute: 1320, speed: 0.5 };
    const site = await page.evaluate(async ({ save, kind }) => {
      const { World } = await import('/NewDawn/src/world.ts');
      const { createNightWanderers, createWandererFixture } = await import('/NewDawn/src/systems/aliens/wanderers.ts');
      const world = new World(save.seed);
      try {
        for (let x = -700; x <= 700; x += 50) for (let z = -700; z <= 700; z += 50) {
          if (save.serviceStation && Math.hypot(x - save.serviceStation.x, z - save.serviceStation.z) < 200) continue;
          const fixture = createWandererFixture({ seed: save.seed, kind, position: { x, z }, heading: 0, day: 15 });
          const runtime = createNightWanderers({
            seed: save.seed, heightAt: (x, z) => world.heightAt(x, z), player: () => ({ x, z }),
            calendar: () => ({ day: 15, night: true }), presentationReady: () => true,
            spawnClear: () => true, contacts: () => [], canDamage: () => true,
            damageStructure() {}, damageBuilding() {},
          });
          runtime.restore(fixture);
          const pose = runtime.update(0.1)[0];
          if (!pose?.moving) continue;
          const foot = pose.feet.find(foot => foot.planted)!;
          const player = { x: x + 110, y: world.heightAt(x + 110, z + 140), z: z + 140 };
          if (player.y < 1) continue;
          world.updateChunks(player.x, player.z, true);
          const depleted = world.group.children.map(object => object.userData.resourceId).filter((id): id is string => typeof id === 'string');
          return { fixture: JSON.parse(JSON.stringify(fixture)), foot, player, depleted };
        }
        throw new Error('No dry, traversable giant-footprint site');
      } finally { world.dispose(); }
    }, { save, kind });
    save.nightWanderers = site.fixture;
    save.player = site.player;
    save.depleted = site.depleted;
    save.npc = { x: site.player.x + 300, z: site.player.z + 300 };
    save.vehicle = { ...save.vehicle, x: site.player.x + 300, z: site.player.z - 300 };
    [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, index) => {
      if (worker) Object.assign(worker, { x: site.player.x + 300 + index * 3, z: site.player.z + 320, order: 'stay' });
    });
    save.structures = [{ id: 'trampled-wall', kind: 'wall', ...snapPiece('wall', site.foot.x, site.foot.z, 0), y: site.foot.y,
      level: 0, rotation: 0, open: false }];
    save.buildings = [{ id: 'kept-storage', kind: 'storage', x: site.foot.x + 3, y: site.foot.y, z: site.foot.z,
      rotation: 0, charge: 0, contents: { ...emptyStock(), wood: 3 } }];
    await loadLivingFixture(page, save);
    const state = () => page.evaluate(() => (window as Window & { __newDawnState(): {
      health: number; enemies: Array<{ kind: string }>;
      nightWanderers: { visuals: Array<{ kind: WandererKind; authoredModelLoaded: boolean; visible: boolean; moving: boolean }> };
    } }).__newDawnState());
    await expect.poll(async () => (await state()).nightWanderers.visuals.find(entry => entry.kind === kind))
      .toMatchObject({ authoredModelLoaded: true, visible: true, moving: true });
    const health = (await state()).health;
    if (touch) {
      const session = await context.newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 450, id: 1 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 240, id: 1 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(700, 500);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(700, 290, { steps: 12 });
      await page.mouse.up({ button: 'right' });
    }
    await page.waitForTimeout(500);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${kind}-normal-gameplay.png`) });
    const sample = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
      const gaps: number[] = [];
      let start = 0, last = 0;
      function frame(now: number) {
        if (!start) start = last = now;
        else { gaps.push(now - last); last = now; }
        if (gaps.length < 180) requestAnimationFrame(frame);
        else {
          const sorted = [...gaps].sort((a, b) => a - b);
          resolve({ fps: gaps.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
            over50: gaps.filter(gap => gap > 50).length });
        }
      }
      requestAnimationFrame(frame);
    }));
    console.log(`${kind} ${touch ? 'portrait' : 'desktop'}: ${sample.fps.toFixed(1)} FPS, p95 ${sample.p95.toFixed(1)} ms, ${sample.over50} frames >50ms`);
    await expect.poll(async () => (await livingDatabase(page)).structures?.some(piece => piece.id === 'trampled-wall'),
      { timeout: 15000 }).toBe(false);
    await page.evaluate(() => document.exitPointerLock());
    const crushed = await saveLivingGame(page);
    expect(crushed.buildings[0].contents?.wood).toBe(3);
    expect(crushed.buildings[0].damage).toBeUndefined();
    expect(crushed.nightWanderers?.creatures).toHaveLength(1);
    expect((await state()).health).toBe(health);
    await page.reload();
    await page.locator('#continueGame').click();
    await expect.poll(async () => (await state()).nightWanderers.visuals.find(entry => entry.kind === kind))
      .toMatchObject({ authoredModelLoaded: true, visible: true });
    const restored = await saveLivingGame(page);
    expect(restored.structures?.some(piece => piece.id === 'trampled-wall')).toBe(false);
    expect(restored.nightWanderers?.creatures[0].age).toBeGreaterThanOrEqual(crushed.nightWanderers!.creatures[0].age);
    expect(restored.buildings[0].contents?.wood).toBe(3);
    } finally { await context.close(); }
  });
}
