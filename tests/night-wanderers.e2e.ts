import { expect, test } from '@playwright/test';
import { emptyStock } from '../src/storage';
import { snapPiece } from '../src/construction';
import { livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import { WANDERER_SPEC, type WandererKind } from '../src/systems/aliens/wanderers';

const candidates = {
  'tall-tusked': process.env.NEWDAWN_WANDERER_TALL_REVIEW,
  'broad-backed': process.env.NEWDAWN_WANDERER_BROAD_REVIEW,
};

for (const { kind, touch, suffix } of [
  { kind: 'tall-tusked', touch: false, suffix: '' },
  { kind: 'broad-backed', touch: true, suffix: '' },
  { kind: 'tall-tusked', touch: true, suffix: ' on portrait' },
] as const) {
  test(`passive ${kind} tramples construction and survives Continue${suffix}`, { tag: ['@aliens', '@wanderers'] }, async ({ browser }, info) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    const renderingErrors: string[] = [];
    page.on('pageerror', error => renderingErrors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && message.text().includes('Shader Error')) renderingErrors.push(message.text());
    });
    try {
    const candidate = candidates[kind];
    if (candidate) {
      await page.route(`**/assets/aliens/wanderer-${kind}-lod.glb`, route =>
        route.fulfill({ path: candidate, contentType: 'model/gltf-binary' }));
    }
    const save = await startLivingFixture(page);
    save.calendar = { day: 15, minute: 1320, speed: 0.5 };
    const site = await page.evaluate(async ({ save, kind, touch }) => {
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
          const px = x + (touch ? 270 : 150), pz = z + (touch ? 435 : 242);
          const player = { x: px, y: world.heightAt(px, pz), z: pz };
          if (player.y < 1) continue;
          world.updateChunks(player.x, player.z, true);
          const depleted = world.group.children.map(object => object.userData.resourceId).filter((id): id is string => typeof id === 'string');
          return { fixture: JSON.parse(JSON.stringify(fixture)), foot, player, depleted };
        }
        throw new Error('No dry, traversable giant-footprint site');
      } finally { world.dispose(); }
    }, { save, kind, touch });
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
      health: number; player: { x: number; y: number; z: number };
      cameraAngle: number; cameraView: { pitch: number; y: number };
      nightWanderers: { visuals: Array<{ kind: WandererKind; authoredModelLoaded: boolean; visible: boolean; moving: boolean;
        projectedPosition?: { x: number; y: number; z: number } }> };
    } }).__newDawnState());
    await expect.poll(async () => (await state()).nightWanderers.visuals.find(entry => entry.kind === kind))
      .toMatchObject({ authoredModelLoaded: true, visible: true, moving: true });
    const health = (await state()).health;
    if (captureScreenshots) {
      await page.locator('#pauseButton').click();
      await page.locator('#legacyCamera').check();
      await page.locator('#cameraFollow').uncheck();
      const rotationSpeed = Number(await page.locator('#cameraSpeed').inputValue());
      await page.locator('#resumeGame').click();
      const viewport = page.viewportSize()!;
      const session = touch ? await context.newCDPSession(page) : undefined;
      try {
        for (let attempt = 0; attempt < 8; attempt++) {
          const view = await state();
          const giant = view.nightWanderers.visuals.find(entry => entry.kind === kind)?.projectedPosition;
          if (!giant) throw new Error('Wanderer is unavailable for the gameplay capture');
          const dx = view.player.x - giant.x, dz = view.player.z - giant.z;
          const heading = Math.atan2(dx, dz);
          const yaw = Math.atan2(Math.sin(heading - view.cameraAngle), Math.cos(heading - view.cameraAngle));
          const pitch = -Math.atan2(giant.y + WANDERER_SPEC[kind].height * 0.53 - view.cameraView.y, Math.hypot(dx, dz))
            - view.cameraView.pitch;
          if (Math.abs(yaw) < 0.033 && Math.abs(pitch) < 0.028) break;
          const x = Math.round(viewport.width * 0.72), y = Math.round(viewport.height * 0.51);
          const endX = x - Math.round(Math.max(-90, Math.min(90, yaw / (0.006 * rotationSpeed))));
          const endY = y + Math.round(Math.max(-95, Math.min(95, pitch / (0.004 * rotationSpeed))));
          if (session) {
            await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
            await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: endX, y: endY, id: 1 }] });
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          } else {
            await page.mouse.move(x, y);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(endX, endY, { steps: 6 });
            await page.mouse.up({ button: 'right' });
          }
        }
        await page.waitForTimeout(600);
        await page.screenshot({ path: info.outputPath(`${kind}-normal-gameplay.png`) });
      } finally { await session?.detach(); }
    }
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
    expect(renderingErrors).toEqual([]);
    } finally { await context.close(); }
  });
}
