import { expect, test, type Page } from '@playwright/test';
import { buildingCosts } from '../src/gameplay';
import type { SaveData } from '../src/save';
import { emptyStock, STORAGE_CAPACITY } from '../src/storage';
import { STORAGE_LAYOUT } from '../src/systems/storage/layout';
import { selectBuildItem } from './build-menu';
import { findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

type Point = { x: number; z: number };
type StorageState = {
  terrainReady: boolean;
  player: Point & { y: number };
  grounded: boolean;
  cameraAngle: number;
  cameraView: { pitch: number; y: number; distanceToPlayer: number };
  storageVisuals: Array<{ counts: number[] }>;
};

function state(page: Page) {
  return page.evaluate(() => (window as Window & { __newDawnState(): StorageState }).__newDawnState());
}

// Ordinary keyboard/joystick input only. Unlike a pathfinding walk helper, this
// never detours around a failed wall probe or changes actor/collision state.
async function controls(page: Page, touch: boolean) {
  const cdp = touch ? await page.context().newCDPSession(page) : undefined;
  const press = async (selector: string) => touch ? page.locator(selector).tap() : page.locator(selector).click();
  async function pulse(dx: number, dz: number, milliseconds = 100) {
    const advance = async () => {
      await page.waitForTimeout(milliseconds);
      // Keep input held through a rendered frame even on the serial software
      // renderer; a timer alone can start and release between game updates.
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    };
    const { cameraAngle } = await state(page);
    const x = dx * Math.cos(cameraAngle) - dz * Math.sin(cameraAngle);
    const y = dx * Math.sin(cameraAngle) + dz * Math.cos(cameraAngle);
    const length = Math.hypot(x, y);
    expect(length).toBeGreaterThan(0);
    if (cdp) {
      const box = await page.locator('#joystick').boundingBox();
      if (!box) throw new Error('Normal mobile joystick is not visible');
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      try {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
          touchPoints: [{ x: center.x + x / length * 24, y: center.y + y / length * 24, id: 1 }] });
        await advance();
      } finally {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    } else {
      const largest = Math.max(Math.abs(x), Math.abs(y));
      const keys = [
        ...(Math.abs(x) > largest * 0.4 ? [x > 0 ? 'KeyD' : 'KeyA'] : []),
        ...(Math.abs(y) > largest * 0.4 ? [y > 0 ? 'KeyS' : 'KeyW'] : []),
      ];
      try {
        for (const key of keys) await page.keyboard.down(key);
        await advance();
      } finally {
        for (const key of keys) await page.keyboard.up(key);
      }
    }
  }
  async function look(angle: number, pitch = 0.1) {
    const viewport = page.viewportSize()!;
    for (let attempt = 0; attempt < 12; attempt++) {
      const current = await state(page);
      const delta = Math.atan2(Math.sin(angle - current.cameraAngle), Math.cos(angle - current.cameraAngle));
      if (Math.abs(delta) < 0.01 && Math.abs(pitch - current.cameraView.pitch) < 0.01) return;
      const clamp = (n: number, bound: number) => Math.max(-bound, Math.min(bound, n));
      const from = { x: viewport.width * 0.65, y: viewport.height * 0.42 };
      const to = { x: from.x + clamp(-delta / 0.006, Math.min(120, viewport.width * 0.2)),
        y: from.y + clamp((pitch - current.cameraView.pitch) / 0.004, viewport.height * 0.15) };
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...from, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...to, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await page.mouse.up({ button: 'right' });
      }
    }
    throw new Error('Could not orient the normal gameplay camera');
  }
  return {
    press, pulse, look,
    interact: () => touch ? page.locator('#actionB').tap() : page.keyboard.press('KeyE'),
    async configure() {
      await press('#pauseButton');
      await page.locator('#cameraFollow').uncheck();
      await page.locator('#legacyCamera').check();
      await press('#resumeGame');
    },
    async walkAisle(center: Point, targetZ: number) {
      const samples: StorageState['player'][] = [];
      for (let attempt = 0; attempt < 100; attempt++) {
        const current = (await state(page)).player;
        samples.push(current);
        expect(Math.abs(current.x - center.x), 'Entry must stay in the actual doorway/aisle').toBeLessThan(0.22);
        expect(current.z - center.z).toBeGreaterThan(-0.7);
        expect(current.z - center.z).toBeLessThan(2.15);
        const dz = center.z + targetZ - current.z;
        if (Math.abs(dz) < 0.12) return samples;
        await pulse(center.x - current.x, dz, Math.max(35, Math.min(100, Math.abs(dz) * 150)));
      }
      throw new Error('Normal input could not reach the shed aisle');
    },
    dispose: async () => { await cdp?.detach(); },
  };
}

async function prepare(page: Page) {
  const save = await startLivingFixture(page);
  const site = await findLivingSite(page, save);
  // An unowned legacy shed with real existing stock, not an already-owned new
  // construction. The outside/inside screenshots use its normal ground pose.
  save.buildings = [{ kind: 'storage', x: site.x, z: site.z, y: site.heights[0],
    rotation: 0, contents: { ...emptyStock(), wood: 1000 } }];
  save.player = { x: site.x, z: site.z + 1.9, y: site.heights[0] };
  save.npc = { x: site.x + 60, z: site.z + 60 };
  save.npcState = { recruited: false, job: 'idle', carrying: null };
  save.vehicle = { ...save.vehicle, x: site.x + 65, z: site.z + 65 };
  for (const [i, worker] of [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].entries()) {
    if (worker) Object.assign(worker, { x: site.x + 80 + i * 3, z: site.z + 80,
      order: 'stay', carrying: 0, hunger: 100, thirst: 100, health: 100 });
  }
  save.resources = { wood: 120, stone: 0, food: 0, water: 0 };
  save.depleted = [...new Set([...(save.depleted ?? []), ...site.depleted])];
  await loadLivingFixture(page, save);
  await expect.poll(async () => (await state(page)).terrainReady).toBe(true);
  return { save, site };
}

async function expectPosition(page: Page, point: NonNullable<SaveData['player']>) {
  if (point.y === undefined) throw new Error('Expected an explicitly saved player elevation');
  await expect.poll(async () => {
    const player = (await state(page)).player;
    return Math.max(Math.abs(player.x - point.x), Math.abs(player.z - point.z), Math.abs(player.y - point.y!));
  }).toBeLessThan(0.02);
}

for (const layout of [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test.describe(`enterable Storage ${layout.name}`, () => {
    test.use({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
    test('walks through the doorway, respects solids, transfers real stock and reloads inside', { tag: ['@storage', '@input'] },
      async ({ page }, testInfo) => {
        test.setTimeout(180000);
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        const { save, site } = await prepare(page);
        const input = await controls(page, layout.touch);
        const counts = async () => (await state(page)).storageVisuals[0]?.counts;
        try {
          await input.configure();
          await input.look(0);
          if (layout.touch) for (const id of ['joystick', 'actionA', 'actionB', 'jumpButton', 'weaponButton']) {
            await expect(page.locator(`#${id}`)).toBeVisible();
          }
          await expect.poll(counts).toEqual([8, 0, 0]);
          await expect(page.locator('#pausePanel')).toBeHidden();
          await expect(page.locator('#storagePanel')).toBeHidden();
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-outside-gameplay.png') });

          const entry = await input.walkAisle(site, 0.1);
          expect(entry[0].z - site.z).toBeGreaterThan(STORAGE_LAYOUT.halfDepth + 0.35);
          expect(entry.at(-1)!.z - site.z).toBeLessThan(0.23);
          // A real attempted exit through the solid rear wall, not just a
          // collision helper query. Every input sample must remain inside.
          const wall: number[] = [];
          for (let attempt = 0; attempt < 24; attempt++) {
            await input.pulse(0, -1);
            const player = (await state(page)).player;
            expect(Math.abs(player.x - site.x)).toBeLessThan(0.22);
            expect(player.z - site.z).toBeGreaterThan(-0.67);
            wall.push(player.z);
          }
          expect(wall.at(-1)! - site.z).toBeLessThan(-0.35);
          expect(Math.max(...wall.slice(-5)) - Math.min(...wall.slice(-5))).toBeLessThan(0.025);
          await input.walkAisle(site, 0);

          await input.interact();
          await expect(page.locator('#storagePanel')).toBeVisible();
          await expect(page.locator('#storageOwner')).toHaveText('Owner: Unclaimed');
          await expect(page.locator('#storagePanel')).toContainText('Shared supplies');
          await expect(page.locator('#storageCapacity')).toHaveText(`Storage 1000/${STORAGE_CAPACITY} units`);
          await input.press('#depositAll');
          await expect(page.locator('#storageCapacity')).toHaveText(`Storage 1120/${STORAGE_CAPACITY} units`);
          await expect(page.locator('#storagePackCapacity')).toHaveText('Pack 0/120 units');
          await expect.poll(counts).toEqual([9, 0, 0]);
          await input.press('#takeAll');
          await expect(page.locator('#storageCapacity')).toHaveText(`Storage 1000/${STORAGE_CAPACITY} units`);
          await expect(page.locator('#storagePackCapacity')).toHaveText('Pack 120/120 units');
          await expect.poll(counts).toEqual([8, 0, 0]);
          await input.press('#depositAll');
          await expect(page.locator('#storageCapacity')).toHaveText(`Storage 1120/${STORAGE_CAPACITY} units`);
          await input.press('#closeStorage');
          await expect.poll(counts).toEqual([9, 0, 0]);

          await input.look(Math.PI);
          // Facing the back wall pulls the existing collision-aware camera
          // inside: capture the real aisle/shelves, not a model preview or menu.
          await expect.poll(async () => (await state(page)).cameraView.distanceToPlayer).toBeLessThan(2.5);
          expect((await state(page)).cameraView.y).toBeLessThan(save.buildings[0].y + STORAGE_LAYOUT.wallHeight);
          await expect(page.locator('#storagePanel')).toBeHidden();
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('storage-inside-stocked-gameplay.png') });
          const inside = (await state(page)).player;
          const saved = await saveLivingGame(page);
          expect(saved.buildings).toHaveLength(1);
          expect(saved.buildings[0]).toMatchObject({ ...save.buildings[0],
            contents: { ...emptyStock(), wood: 1120 } });
          expect(saved.buildings[0].owner).toBeUndefined();
          expect(saved.resources).toEqual({ wood: 0, stone: 0, food: 0, water: 0 });
          expect(saved.resources.wood + saved.buildings[0].contents!.wood).toBe(1120);
          expect(saved.player.x).toBeCloseTo(inside.x, 3);
          expect(saved.player.z).toBeCloseTo(inside.z, 3);
          expect(saved.player.y).toBeCloseTo(inside.y, 3);
          await page.reload();
          await input.press('#continueGame');
          await expectPosition(page, saved.player);
          await expect.poll(counts).toEqual([9, 0, 0]);
          const reloaded = await saveLivingGame(page);
          expect(reloaded.buildings).toEqual(saved.buildings);
          expect(reloaded.resources).toEqual(saved.resources);
          expect(reloaded.buildings[0].owner).toBeUndefined();
          expect(errors).toEqual([]);
        } finally { await input.dispose(); }
      });
  });
}

test('paid new Storage retains its player owner and elevated rooftop reload support', { tag: ['@storage', '@construction'] },
  async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { save, site } = await prepare(page);
    const input = await controls(page, false);
    try {
      await input.configure();
      await input.look(0, 0.48);
      await page.locator('[data-tool="build"]').click();
      await selectBuildItem(page, '[data-building="storage"]');
      // Resource clearing comes from the common fixture; never erase a mineral
      // deposit to force construction. Choose a genuinely clear nearby site.
      const target = await page.evaluate(async ({ seed, terrain, site }) => {
        const { World } = await import('/NewDawn/src/world.ts');
        const world = new World(seed);
        try {
          world.restore(terrain);
          world.updateChunks(site.x, site.z, true);
          for (const dx of [8, 4, -4, -8]) {
            const x = site.x + dx, z = site.z, y = world.heightAt(x, z);
            const heights = [[1.225, 0], [-1.225, 0], [0, 1.225], [0, -1.225]]
              .map(([ox, oz]) => world.heightAt(x + ox, z + oz));
            if (y > 1 && Math.max(y, ...heights) - Math.min(y, ...heights) <= 1.5
              && !world.findNearestDeposit(x, z, 2.2)) return { x, z, y };
          }
          throw new Error('No naturally clear nearby Storage construction site');
        } finally { world.dispose(); }
      }, { seed: save.seed, terrain: save.terrain, site });
      const aim = await page.evaluate(target => {
        const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
        for (let y = 110; y < innerHeight - 100; y += 6) for (let x = 10; x < innerWidth - 10; x += 6) {
          if (document.elementFromPoint(x, y) !== canvas) continue;
          canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
          const match = /Grid (-?\d+), (-?\d+)/.exec(document.querySelector('#placementCoordinates')?.textContent ?? '');
          if (match && +match[1] === target.x && +match[2] === target.z
            && document.querySelector('#placementStatus')?.textContent === 'Ready to place') return { x, y };
        }
        throw new Error('No visible valid target at the controlled second Storage site');
      }, target);
      await page.mouse.move(aim.x, aim.y);
      await expect(page.locator('#placementStatus')).toHaveText('Ready to place');
      await page.locator('#confirmBuild').click();
      await expect(page.locator('#toast')).toHaveText('Storage constructed');
      await page.locator('#cancelBuild').click();
      const built = await saveLivingGame(page);
      expect(built.resources.wood).toBe(120 - buildingCosts.storage.wood!);
      expect(built.buildings).toHaveLength(2);
      expect(built.buildings[0].owner).toBeUndefined();
      expect(built.buildings[1]).toMatchObject({ kind: 'storage', ...target, owner: 'player' });
      await page.reload();
      await page.locator('#continueGame').click();
      const persisted = await saveLivingGame(page);
      expect(persisted.buildings).toEqual(built.buildings);

      // Separate saved-elevation fixture; this does not claim that normal
      // gameplay walked/climbed onto a roof. Stock/ownership come from above.
      const roof = persisted.buildings[1];
      roof.y += 0.625;
      const roofY = roof.y + STORAGE_LAYOUT.wallHeight + STORAGE_LAYOUT.roofThickness;
      persisted.player = { x: roof.x, z: roof.z, y: roofY };
      persisted.planetPositions!.player = await page.evaluate(async player =>
        (await import('/NewDawn/src/planet.ts')).planetPositionToGeographic(player.x, player.z, player.y), persisted.player);
      await loadLivingFixture(page, persisted);
      await expectPosition(page, persisted.player);
      await expect.poll(async () => (await state(page)).grounded).toBe(true);
      const elevated = await saveLivingGame(page);
      expect(elevated.buildings).toEqual(persisted.buildings);
      expect(elevated.player.y).toBeCloseTo(roofY, 3);
      await page.reload();
      await page.locator('#continueGame').click();
      await expectPosition(page, elevated.player);
    } finally { await input.dispose(); }
  });
