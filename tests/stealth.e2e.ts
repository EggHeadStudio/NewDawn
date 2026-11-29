import { expect, test, type Page } from '@playwright/test';
import { movePlanetPosition, planetDistanceMeters } from '../src/planet';

type State = {
  player: { x: number; y: number; z: number; yaw: number };
  cameraAngle: number;
  grounded: boolean;
  prone: boolean;
  pronePending: boolean;
  proneBlend: number;
  proneSlope: number;
  health: number;
  stones: number;
  characterVisual: { authored: boolean; animation: string | null; running: boolean };
  enemies: Array<{ x: number; z: number; awareness: { mode: string; target: { x: number; z: number } | null } }>;
};
type Fixture = {
  seed: number;
  version: number;
  planetPositions?: unknown;
  player: { x: number; y: number; z: number };
  npc: { x: number; z: number };
  vehicle: { x: number; z: number };
  wildlife: unknown[];
  structures: unknown[];
  calendar: { minute: number };
  depleted: string[];
  stones: number;
  selectedWeapon: string;
  torch?: { crafted: boolean; equipped: boolean; lit: boolean };
};

async function state(page: Page) {
  return page.evaluate(() => (window as Window & { __newDawnState: () => State }).__newDawnState());
}

async function prepareLevelGround(page: Page, wall: 'sight' | 'corner' | 'prone' | 'slope' | 'ranged' | 'lit' | null = null) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.evaluate(async withWall => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { movePlanetPosition } = await import('/NewDawn/src/planet.ts');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('new-dawn', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise<Fixture>((resolve, reject) => {
      const request = db.transaction('saves').objectStore('saves').get('primary');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const world = new World(record.seed);
    const yaw = (window as Window & { __newDawnState: () => State }).__newDawnState().player.yaw;
    let location: { x: number; z: number; y: number } | undefined;
    for (let x = -36; x <= 36 && !location; x += 2) for (let z = -36; z <= 36 && !location; z += 2) {
      const y = world.heightAt(x, z);
      if (y < 0.5) continue;
      if (withWall === 'sight' && [1, 2, 3, 4].some(dz => Math.abs(world.heightAt(x, z + dz) - y) > 0.2)) continue;
      if (withWall === 'corner' && [1, 2, 3, 4, 5].some(step =>
        Math.abs(world.heightAt(x + step, z + step * 0.8) - y) > 0.3)) continue;
      if (withWall === 'ranged' || withWall === 'lit') {
        const range = withWall === 'lit' ? 20 : 4;
        const end = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, range);
        const endHeight = world.heightAt(end.x, end.z);
        if (endHeight < 0.5 || Array.from({ length: range - 1 }, (_, index) => {
          const distance = index + 1;
          const point = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, distance);
          const lineHeight = y + 1.2 + (endHeight + 1.45 - y - 1.2) * distance / range;
          return world.heightAt(point.x, point.z) >= lineHeight - 0.2;
        }).some(Boolean)) continue;
      }
      const end = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, 2.1);
      const slope = (world.heightAt(end.x, end.z) - y) / 2.1;
      if (withWall === 'slope' ? Math.abs(slope) < 0.17 || Math.abs(slope) > 0.38 : Math.abs(slope) > 0.04) continue;
      const levels = [0.3, 0.9, 1.5, 2.1].flatMap(distance => {
        const along = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, distance);
        return [-0.3, 0, 0.3].map(side => {
          const point = side === 0 ? along : movePlanetPosition(along, yaw * 180 / Math.PI + (side < 0 ? -90 : 90), Math.abs(side));
          return Math.abs(world.heightAt(point.x, point.z) - y - slope * distance);
        });
      });
      if (Math.max(...levels) < 0.1) location = { x, y, z };
    }
    if (!location) throw new Error('No level prone fixture');
    world.updateChunks(location.x, location.z, true);
    record.version = 11;
    delete record.planetPositions;
    record.player = location;
    record.npc = { x: location.x + 30, z: location.z + 30 };
    record.vehicle = { x: location.x + 35, z: location.z + 35 };
    record.wildlife = [];
    record.structures = withWall === 'sight' || withWall === 'corner'
      ? [{ id: 'stealth-wall', kind: 'wall', x: location.x, z: location.z + 1, y: location.y, level: 0, rotation: 0, open: false }]
      : withWall === 'prone'
        ? [{ id: 'prone-wall', kind: 'wall', x: location.x - 1, z: location.z - 2, y: location.y, level: 0, rotation: 1, open: false }]
        : [];
    record.stones = 2;
    record.selectedWeapon = 'stones';
    if (withWall === 'lit') record.torch = { crafted: true, equipped: true, lit: true };
    record.calendar.minute = 720;
    record.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
    world.dispose();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(record, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, wall);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
}

test('a wall hides the player, sound draws investigation and a failed search ends', async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'sight');
  const player = (await state(page)).player;
  await page.evaluate(({ x, z }) => {
    (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
      .__newDawnSpawnEnemy('undead', x, z + 4);
  }, player);
  await page.waitForTimeout(1000);
  expect((await state(page)).enemies[0].awareness.mode).toBe('calm');
  const health = (await state(page)).health;
  expect((await state(page)).stones).toBe(2);
  await page.keyboard.press('c');
  await expect.poll(async () => (await state(page)).stones).toBe(1);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode).toMatch(/suspicious|investigating/);
  const remembered = (await state(page)).enemies[0].awareness.target;
  expect(remembered && planetDistanceMeters(remembered, player)).toBeLessThan(0.1);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode, { timeout: 20000 }).toBe('searching');
  const searching = await state(page);
  expect(searching.health).toBe(health);
  expect(searching.enemies[0].awareness.target).toEqual(remembered);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode, { timeout: 15000 }).toBe('calm');
});

test('a lit player beyond 18 metres is pursued when visible', async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'lit');
  const { player } = await state(page);
  const position = movePlanetPosition(player, player.yaw * 180 / Math.PI, 20);
  await page.evaluate(({ x, z }) => {
    (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
      .__newDawnSpawnEnemy('undead', x, z);
  }, position);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode).toBe('chasing');
  const distance = planetDistanceMeters(player, (await state(page)).enemies[0]);
  expect(distance).toBeGreaterThan(18);
  await expect.poll(async () => planetDistanceMeters(player, (await state(page)).enemies[0]), { timeout: 5000 })
    .toBeLessThan(distance - 0.5);
});

test('a nearby ranged enemy can still detect and hit a prone player', async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'ranged');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect.poll(async () => (await state(page)).prone, { timeout: 5000 }).toBe(true);
  const { player, health } = await state(page);
  const position = movePlanetPosition(player, player.yaw * 180 / Math.PI, 4);
  await page.evaluate(({ x, z }) => {
    (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
      .__newDawnSpawnEnemy('necromancer', x, z);
  }, position);
  await expect.poll(async () => (await state(page)).health, { timeout: 10000 }).toBeLessThan(health);
});

test('samples gameplay frame timing with two active enemies', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page);
  const { player } = await state(page);
  const positions = [movePlanetPosition(player, 0, 10), movePlanetPosition(player, 90, 12)];
  await page.evaluate(points => {
    const spawn = (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void }).__newDawnSpawnEnemy;
    spawn('undead', points[0].x, points[0].z);
    spawn('necromancer', points[1].x, points[1].z);
  }, positions);
  await expect.poll(async () => (await state(page)).enemies.length).toBe(2);
  await page.waitForTimeout(2000);
  const timings = await page.evaluate(() => new Promise<{ fps: number; p95: number; over50: number }>(resolve => {
    const frames: number[] = [];
    let start = 0, previous = 0;
    const sample = (now: number) => {
      if (!start) start = previous = now;
      else { frames.push(now - previous); previous = now; }
      if (now - start < 5000) requestAnimationFrame(sample);
      else {
        const sorted = [...frames].sort((a, b) => a - b);
        resolve({ fps: frames.length * 1000 / (now - start), p95: sorted[Math.floor(sorted.length * 0.95)],
          over50: frames.filter(frame => frame > 50).length });
      }
    };
    requestAnimationFrame(sample);
  }));
  console.log('Two-enemy frame sample:', JSON.stringify(timings));
  await page.screenshot({ path: testInfo.outputPath('two-enemies.png') });
});

test('losing sight behind a corner retains the last sighting instead of tracking the hidden player', async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'corner');
  const initial = await state(page);
  await page.evaluate(({ x, z }) => {
    (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
      .__newDawnSpawnEnemy('undead', x + 5, z + 4);
  }, initial.player);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode).toBe('chasing');
  const direction = Math.cos(initial.cameraAngle) >= 0 ? 'a' : 'd';
  await page.keyboard.down(direction);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode, { timeout: 5000 }).toBe('investigating');
  await page.keyboard.up(direction);
  const remembered = (await state(page)).enemies[0].awareness.target;
  expect(remembered).not.toBeNull();
  await page.keyboard.down(direction);
  await page.waitForTimeout(500);
  await page.keyboard.up(direction);
  const hidden = await state(page);
  expect(hidden.enemies[0].awareness.target).toEqual(remembered);
  expect(planetDistanceMeters(hidden.player, remembered!)).toBeGreaterThan(0.5);
});

test('refuses to lie through a wall and remains able to jump', async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'prone');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(page.locator('#toast')).toHaveText('Not enough level space to lie down', { timeout: 5000 });
  expect((await state(page)).prone).toBe(false);
  await page.keyboard.press('v');
  await expect.poll(async () => (await state(page)).grounded).toBe(false);
});

test('lies on a moderate slope and reloads safely', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'slope');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect.poll(async () => (await state(page)).prone, { timeout: 5000 }).toBe(true);
  expect(Math.abs((await state(page)).proneSlope)).toBeGreaterThan(0.15);
  await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
  await page.screenshot({ path: testInfo.outputPath('slope-prone.png') });
  await page.locator('#legacyCamera').evaluate((element: HTMLInputElement) => {
    element.checked = true;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const cameraAngle = (await state(page)).cameraAngle;
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -400);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(840, 290, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => Math.abs((await state(page)).cameraAngle - cameraAngle)).toBeGreaterThan(0.5);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: testInfo.outputPath('slope-prone-side.png') });
  for (const selector of ['[data-hub="terrain"]', '[data-hub="road"]', '[data-hub="paint"]', '#toolHubRemove']) {
    await page.locator('#toolHubButton').click();
    await page.locator(selector).click();
    await expect(page.locator('#toast')).toHaveText('Stand up first');
  }
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).prone).toBe(false);
  expect((await state(page)).grounded).toBe(true);
});

for (const layout of [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
]) {
  test(`${layout.name}: jump, prone and stand`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await expect.poll(async () => (await state(page)).characterVisual.authored).toBe(true);
      await prepareLevelGround(page);
      await expect.poll(async () => (await state(page)).characterVisual.authored).toBe(true);
      await expect.poll(async () => (await state(page)).grounded).toBe(true);
      const jump = async () => layout.touch ? page.locator('#jumpButton').tap() : page.keyboard.press('v');
      await jump();
      await expect.poll(async () => (await state(page)).grounded).toBe(false);
      await jump();
      await expect.poll(async () => (await state(page)).pronePending).toBe(true);
      await expect.poll(async () => (await state(page)).prone, { timeout: 5000 }).toBe(true);
      await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
      await page.screenshot({ path: testInfo.outputPath('prone-gameplay.png') });
      await jump();
      await expect.poll(async () => (await state(page)).proneBlend).toBeLessThan(0.05);
      expect((await state(page)).grounded).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('standing-gameplay.png') });
    } finally {
      await context.close();
    }
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`${viewport.width}x${viewport.height}: joystick walks, sprints and stops`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await expect.poll(async () => (await state(page)).characterVisual.authored).toBe(true);
      const rect = (await page.locator('#joystick').boundingBox())!;
      const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const touch = await context.newCDPSession(page);
      const point = (y: number) => ({ id: 21, x: center.x, y: center.y + y });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(-20)] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Walk_Loop');
      const jumpBox = (await page.locator('#jumpButton').boundingBox())!;
      const jump = { id: 22, x: jumpBox.x + jumpBox.width / 2, y: jumpBox.y + jumpBox.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(-20), jump] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [jump] });
      await expect.poll(async () => (await state(page)).grounded).toBe(false);
      const moving = (await state(page)).player;
      await page.waitForTimeout(500);
      expect(planetDistanceMeters(moving, (await state(page)).player)).toBeGreaterThan(0.2);
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Walk_Loop');
      const walkStart = (await state(page)).player;
      await page.waitForTimeout(500);
      const walkEnd = (await state(page)).player;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(-38)] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Sprint_Loop');
      const runStart = (await state(page)).player;
      await page.waitForTimeout(500);
      const runEnd = (await state(page)).player;
      expect(planetDistanceMeters(runStart, runEnd)).toBeGreaterThan(planetDistanceMeters(walkStart, walkEnd) * 1.4);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(-20)] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Walk_Loop');
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Idle_Loop');
      const stopped = (await state(page)).player;
      await page.waitForTimeout(300);
      expect(planetDistanceMeters(stopped, (await state(page)).player)).toBeLessThan(0.1);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(-20)] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Walk_Loop');
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [point(-20)] });
      await expect.poll(async () => (await state(page)).characterVisual.animation).toBe('Idle_Loop');
      const released = (await state(page)).player;
      await page.waitForTimeout(300);
      expect(planetDistanceMeters(released, (await state(page)).player)).toBeLessThan(0.1);
      await touch.detach();
    } finally {
      await context.close();
    }
  });
}
