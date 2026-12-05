import { captureScreenshots } from './screenshot-policy';
import { expect, test, type Page } from '@playwright/test';
import { movePlanetPosition, planetBearingDegrees, planetDistanceMeters } from '../src/planet';

type State = {
  player: { x: number; y: number; z: number; yaw: number };
  cameraAngle: number;
  grounded: boolean;
  prone: boolean;
  pronePending: boolean;
  proneBlend: number;
  proneSlope: number;
  crawlBlock: string | null;
  health: number;
  stones: number;
  characterVisual: { authored: boolean; animation: string | null; running: boolean };
  enemies: Array<{ kind: string; health: number; x: number; z: number; authoredAnimation: string | null;
    ambush: { phase: string; cover: { x: number; z: number } } | null;
    awareness: { mode: string; target: { x: number; z: number } | null } }>;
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
  calendar: { minute: number; day: number };
  depleted: string[];
  stones: number;
  selectedWeapon: string;
  torch?: { crafted: boolean; equipped: boolean; lit: boolean };
};

async function state(page: Page) {
  return page.evaluate(() => (window as Window & { __newDawnState: () => State }).__newDawnState());
}

async function prepareLevelGround(page: Page, wall: 'sight' | 'corner' | 'cover' | 'prone' | 'crawl' | 'crawl-back' | 'slope' | 'ranged' | 'lit' | 'night' | null = null, nightDay?: number, clearCrawl = false) {
  await page.locator('#pauseButton').click();
  await page.locator('#saveGame').click();
  await expect(page.locator('#toast')).toHaveText('World saved');
  await page.evaluate(async ({ withWall, nightDay, clearCrawl }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const { movePlanetPosition } = await import('/NewDawn/src/planet.ts');
    const { snapPiece } = await import('/NewDawn/src/construction.ts');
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
      if (clearCrawl || withWall === 'crawl' || withWall === 'crawl-back') {
        const bearings = withWall === 'crawl-back' ? [yaw * 180 / Math.PI, yaw * 180 / Math.PI + 180] : [yaw * 180 / Math.PI];
        if (bearings.some(bearing => {
          const end = movePlanetPosition({ x, z }, bearing, 4);
          const collision = world.collisionObstacles({ from: { x, z }, to: end, radius: 0.5, limit: 64 });
          return !collision.complete || collision.obstacles.length > 0
            || [1, 2, 3, 4].some(distance => {
              const point = movePlanetPosition({ x, z }, bearing, distance);
              return Math.abs(world.heightAt(point.x, point.z) - y) > 0.2;
            });
        })) continue;
      }
      if (withWall === 'night' && [-50, -25, 0, 25, 50].some(offset => {
        const point = movePlanetPosition({ x, z }, yaw * 180 / Math.PI + 180 + offset, 16);
        return world.heightAt(point.x, point.z) <= 0.3;
      })) continue;
      if (withWall === 'sight' && [1, 2, 3, 4].some(dz => Math.abs(world.heightAt(x, z + dz) - y) > 0.2)) continue;
      if (withWall === 'cover' && [0, 2, 4, 6].some(dx => [0, 2, 4].some(dz =>
        Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.3))) continue;
      if (withWall === 'cover') {
        const collision = world.collisionObstacles({ from: { x, z }, to: { x: x + 3, z: z - 3 }, radius: 0.6, limit: 64 });
        if (!collision.complete || collision.obstacles.length) continue;
      }
      if (withWall === 'corner' && [1, 2, 3, 4, 5].some(step =>
        Math.abs(world.heightAt(x + step, z + step * 0.8) - y) > 0.3)) continue;
      if (withWall === 'ranged' || withWall === 'lit') {
        const range = withWall === 'lit' ? 20 : 4;
        const end = movePlanetPosition({ x, z }, yaw * 180 / Math.PI, range);
        if (withWall === 'ranged') {
          const collision = world.collisionObstacles({ from: { x, z }, to: end, radius: 0.6, limit: 64 });
          if (!collision.complete || collision.obstacles.length) continue;
        }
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
    const crawlWall = movePlanetPosition(location, yaw * 180 / Math.PI + (withWall === 'crawl-back' ? 180 : 0), 3.5);
    const crawlWallRotation = Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)) ? 1 : 0;
    const crawlWallPosition = snapPiece('wall', crawlWall.x, crawlWall.z, crawlWallRotation);
    record.structures = withWall === 'crawl' || withWall === 'crawl-back'
      ? [{ id: 'crawl-wall', kind: 'wall', ...crawlWallPosition, y: location.y, level: 0,
        rotation: crawlWallRotation, open: false }]
      : withWall === 'sight' || withWall === 'corner' || withWall === 'cover'
      ? [{ id: 'stealth-wall', kind: 'wall', x: location.x, z: location.z + 1, y: location.y, level: 0, rotation: 0, open: false }]
      : withWall === 'prone'
        ? [{ id: 'prone-wall', kind: 'wall', x: location.x - 1, z: location.z - 2, y: location.y, level: 0, rotation: 1, open: false }]
        : [];
    record.stones = 2;
    record.selectedWeapon = 'stones';
    if (withWall === 'lit') record.torch = { crafted: true, equipped: true, lit: true };
    record.calendar.minute = withWall === 'night' ? 1320 : 720;
    if (nightDay !== undefined) record.calendar.day = nightDay;
    record.depleted = world.group.children.filter(object => object.userData.resourceId).map(object => object.userData.resourceId);
    world.dispose();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(record, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, { withWall: wall, nightDay, clearCrawl });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#menu')).toBeHidden();
}

test('a wall hides the player, sound draws investigation and a failed search ends', { tag: ['@combat'] }, async ({ page }) => {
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

test('a lit player beyond 18 metres is pursued when visible', { tag: ['@combat'] }, async ({ page }) => {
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

for (const kind of ['alien', 'raider'] as const) {
  test(`an overlapping ${kind} separates from a stationary player`, { tag: ['@combat'] }, async ({ page }) => {
    await page.goto('./');
    await page.locator('#newGame').click();
    await prepareLevelGround(page, 'ranged');
    const { player } = await state(page);
    await page.evaluate(({ kind, x, z }) => {
      (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
        .__newDawnSpawnEnemy(kind, x, z);
    }, { kind, x: player.x, z: player.z });
    await expect.poll(async () => {
      const current = await state(page);
      const enemy = current.enemies.find(item => item.kind === kind);
      return enemy ? planetDistanceMeters(current.player, enemy) : 0;
    }, { timeout: 15000 }).toBeGreaterThanOrEqual(0.7);
  });
}

test('a nearby ranged enemy can still detect and hit a prone player', { tag: ['@input'] }, async ({ page }) => {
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

test('a small alien can attack and its movement is visible in gameplay', { tag: ['@aliens', '@combat', '@smoke'] }, async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'ranged');
  const { player, health } = await state(page);
  const point = movePlanetPosition(player, player.yaw * 180 / Math.PI, 4);
  const initial = await page.evaluate(({ x, z }) => {
    const game = window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void;
      __newDawnState(): State };
    game.__newDawnSpawnEnemy('alien', x, z);
    return game.__newDawnState().enemies[0];
  }, point);
  await expect.poll(async () => (await state(page)).enemies[0]?.kind).toBe('alien');
  await expect.poll(async () => (await state(page)).enemies[0]?.authoredAnimation, { timeout: 5000 }).toBe('run');
  const angle = (await state(page)).cameraAngle;
  await page.mouse.click(1000, 500);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === document.querySelector('#game'))).toBe(true);
  await page.mouse.move(1180, 500, { steps: 4 });
  await expect.poll(async () => Math.abs((await state(page)).cameraAngle - angle)).toBeGreaterThan(0.3);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('alien-camera.png') });
  await expect.poll(async () => planetDistanceMeters(initial, (await state(page)).enemies[0]), { timeout: 5000 }).toBeGreaterThan(0.5);
  await expect.poll(async () => (await state(page)).health, { timeout: 10000 }).toBeLessThan(health);
  await expect.poll(async () => (await state(page)).enemies[0]?.authoredAnimation).toBe('attack');
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('alien-attack.png') });
});

test('a small alien begins its attack animation before dealing damage', { tag: ['@aliens', '@combat'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'ranged');
  const { player } = await state(page);
  const point = movePlanetPosition(player, player.yaw * 180 / Math.PI, 4);
  const timing = await page.evaluate(({ x, z }) => new Promise<{ attackBeforeDamage: boolean; delay: number }>((resolve, reject) => {
    const game = window as Window & {
      __newDawnState: () => State;
      __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void;
    };
    const initialHealth = game.__newDawnState().health;
    let attackStarted = 0;
    const timeout = setTimeout(() => reject(new Error('Alien did not attack')), 10000);
    game.__newDawnSpawnEnemy('alien', x, z);
    const observe = (now: number) => {
      const current = game.__newDawnState();
      if (!attackStarted && current.enemies[0]?.authoredAnimation === 'attack') attackStarted = now;
      if (current.health < initialHealth) {
        clearTimeout(timeout);
        resolve({ attackBeforeDamage: attackStarted > 0, delay: now - attackStarted });
      } else requestAnimationFrame(observe);
    };
    requestAnimationFrame(observe);
  }), point);
  expect(timing.attackBeforeDamage).toBe(true);
  expect(timing.delay).toBeGreaterThan(30);
});

test('a small alien appears through normal night spawning in an older save', { tag: ['@aliens', '@combat'] }, async ({ page }, testInfo) => {
  test.setTimeout(80000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'night');
  await expect.poll(async () => (await state(page)).enemies.some(enemy => enemy.kind === 'alien'), { timeout: 50000 }).toBe(true);
  await expect.poll(async () => (await state(page)).enemies.find(enemy => enemy.kind === 'alien')?.authoredAnimation).toMatch(/idle|run|attack/);
  const { player, enemies, health } = await state(page);
  const alien = enemies.find(enemy => enemy.kind === 'alien')!;
  expect(planetDistanceMeters(player, alien)).toBeGreaterThan(10);
  const bearing = planetBearingDegrees(player, alien);
  const behind = player.yaw * 180 / Math.PI + 180;
  expect(Math.abs(((bearing - behind + 540) % 360) - 180)).toBeLessThan(60);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('normal-night-spawn.png') });
  await page.keyboard.down('Shift');
  await page.keyboard.down('s');
  await page.waitForTimeout(1200);
  await page.keyboard.up('s');
  await page.keyboard.up('Shift');
  await page.keyboard.press('c');
  await expect.poll(async () => (await state(page)).health, { timeout: 20000 }).toBeLessThan(health);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('normal-night-encounter.png') });
});

test('a busier seeded night stays capped at one alien and spawns no legacy enemies', { tag: ['@aliens', '@combat'] }, async ({ page }) => {
  test.setTimeout(100000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'night', 2);
  await expect.poll(async () => (await state(page)).enemies.some(enemy => enemy.kind === 'alien'), { timeout: 50000 }).toBe(true);
  const observed = await page.evaluate(() => new Promise<{ max: number; kinds: string[] }>(resolve => {
    const kinds = new Set<string>();
    let max = 0;
    const timer = setInterval(() => {
      const { enemies } = (window as Window & { __newDawnState(): { enemies: Array<{ kind: string }> } }).__newDawnState();
      max = Math.max(max, enemies.length);
      for (const enemy of enemies) kinds.add(enemy.kind);
    }, 250);
    setTimeout(() => { clearInterval(timer); resolve({ max, kinds: [...kinds] }); }, 33000);
  }));
  expect(observed).toEqual({ max: 1, kinds: ['alien'] });
});

test('a quieter seeded night remains bounded to one ambient threat', { tag: ['@combat'] }, async ({ page }) => {
  test.setTimeout(80000);
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'night', 1);
  await expect.poll(async () => (await state(page)).enemies.some(enemy => enemy.kind === 'alien'), { timeout: 30000 }).toBe(true);
  await page.waitForTimeout(33000);
  const enemies = (await state(page)).enemies;
  expect(enemies).toHaveLength(1);
  expect(enemies[0].kind).toBe('alien');
});

test('a small alien waits in cover and investigates sound without attacking through a wall', { tag: ['@aliens', '@combat'] }, async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'sight');
  const { player, health, cameraAngle } = await state(page);
  await page.evaluate(({ x, z }) => {
    (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
      .__newDawnSpawnEnemy('alien', x, z + 4);
  }, player);
  await expect.poll(async () => (await state(page)).enemies[0]?.ambush?.phase).toBe('waiting');
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('alien-cover.png') });
  await page.waitForTimeout(1000);
  expect((await state(page)).health).toBe(health);
  await page.keyboard.press('c');
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode).toMatch(/suspicious|investigating/);
  const heard = await state(page);
  expect(heard.enemies[0].ambush).toBeNull();
  expect(heard.enemies[0].awareness.target).not.toBeNull();
  await page.waitForTimeout(3000);
  expect((await state(page)).health).toBe(health);
  expect((await state(page)).enemies[0].z).toBeGreaterThan(player.z + 1);
  const direction = Math.cos(cameraAngle) >= 0 ? 'd' : 'a';
  await page.keyboard.down(direction);
  await expect.poll(async () => Math.abs((await state(page)).player.x - player.x), { timeout: 5000 }).toBeGreaterThan(2);
  await page.keyboard.up(direction);
  await expect.poll(async () => (await state(page)).enemies[0].awareness.mode, { timeout: 8000 }).toBe('chasing');
  await expect.poll(async () => (await state(page)).health, { timeout: 10000 }).toBeLessThan(health);
});

for (const variant of ['small', 'stalker'] as const) {
  test(`a ${variant} alien moves into concealment before waiting`, { tag: ['@aliens', '@combat'] }, async ({ page }, testInfo) => {
    await page.goto('./');
    await page.locator('#newGame').click();
    await prepareLevelGround(page, 'cover');
    const { player, health } = await state(page);
    await page.evaluate(({ x, z, variant }) => {
      (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number, variant: string) => void })
        .__newDawnSpawnEnemy('alien', x + 5, z + 4, variant);
    }, { ...player, variant });
    const initial = (await state(page)).enemies[0];
    expect(initial.ambush?.phase).toBe('seeking');
    if (variant === 'stalker') {
      await expect.poll(async () => (await state(page)).enemies[0]?.authoredAnimation).toBe('stalk');
    }
    await expect.poll(async () => (await state(page)).enemies[0]?.ambush?.phase, { timeout: 8000 }).toBe('waiting');
    if (variant === 'stalker') {
      await expect.poll(async () => (await state(page)).enemies[0]?.authoredAnimation).toBe('concealed');
      expect((await state(page)).health).toBe(health);
    }
    const hidden = (await state(page)).enemies[0];
    expect(planetDistanceMeters(initial, hidden)).toBeGreaterThan(0.5);
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('alien-seek-cover.png') });
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`touch combat with a small alien at ${viewport.width}x${viewport.height}`, { tag: ['@aliens', '@combat', '@smoke'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').tap();
      await prepareLevelGround(page, 'ranged');
      const { player } = await state(page);
      const point = movePlanetPosition(player, player.yaw * 180 / Math.PI, 4);
      await page.evaluate(({ x, z }) => {
        (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number) => void })
          .__newDawnSpawnEnemy('alien', x, z);
      }, point);
      await expect.poll(async () => (await state(page)).enemies[0]?.authoredAnimation).toMatch(/idle|run|attack/);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('alien-touch.png') });
      await page.locator('#weaponButton').tap();
      await expect.poll(async () => (await state(page)).stones).toBe(1);
      await expect.poll(async () => (await state(page)).enemies[0]?.health, { timeout: 5000 }).toBeLessThan(3);
    } finally { await context.close(); }
  });
}

for (const larger of [false, true]) test.describe(larger ? 'touch-emulated landscape' : 'desktop alien timing', () => {
  if (larger) test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test(`samples gameplay frame timing with ${larger ? 'stalker and giant' : 'two small aliens'}`, { tag: ['@aliens', '@combat'] }, async ({ page }, testInfo) => {
    await page.goto('./');
    await page.locator('#newGame').click();
    await prepareLevelGround(page, 'ranged');
    const { player } = await state(page);
    const positions = [movePlanetPosition(player, 0, 10), movePlanetPosition(player, 90, 12)];
    await page.evaluate(({ points, larger }) => {
      const spawn = (window as Window & { __newDawnSpawnEnemy: (kind: string, x: number, z: number, variant?: string) => void }).__newDawnSpawnEnemy;
      points.forEach((point, index) => spawn('alien', point.x, point.z, larger ? index === 0 ? 'stalker' : 'giant' : undefined));
    }, { points: positions, larger });
    await expect.poll(async () => (await state(page)).enemies.filter(enemy => enemy.authoredAnimation !== null).length).toBe(2);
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
    console.log(larger ? 'Larger-alien touch-emulated frame sample:' : 'Two-alien frame sample:', JSON.stringify(timings));
    if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('two-aliens.png') });
  });
});

test('samples gameplay frame timing with two active enemies', { tag: ['@combat'] }, async ({ page }, testInfo) => {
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
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('two-enemies.png') });
});

test('samples crawl frame timing near the two survivors', { tag: ['@input'] }, async ({ page }) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, null, undefined, true);
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
  const before = await state(page);
  const relative = before.player.yaw - before.cameraAngle;
  const input = { x: Math.sin(relative), y: Math.cos(relative) };
  const key = Math.abs(input.x) > Math.abs(input.y) ? input.x > 0 ? 'd' : 'a' : input.y > 0 ? 's' : 'w';
  await page.keyboard.down(key);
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
  await page.keyboard.up(key);
  const after = await state(page);
  expect(planetDistanceMeters(before.player, after.player)).toBeGreaterThan(0.8);
  console.log('Crawl frame sample:', JSON.stringify(timings));
});

test('losing sight behind a corner retains the last sighting instead of tracking the hidden player', { tag: ['@combat'] }, async ({ page }) => {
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

test('refuses to lie through a wall and remains able to jump', { tag: ['@input'] }, async ({ page }) => {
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

test('lies on a moderate slope and reloads safely', { tag: ['@input'] }, async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#newGame').click();
  await prepareLevelGround(page, 'slope');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect.poll(async () => (await state(page)).prone, { timeout: 5000 }).toBe(true);
  expect(Math.abs((await state(page)).proneSlope)).toBeGreaterThan(0.15);
  await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('slope-prone.png') });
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
  if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('slope-prone-side.png') });
  for (const selector of ['[data-hub="terrain"]', '[data-hub="paint"]', '#toolHubRemove']) {
    await page.locator('#toolHubButton').click();
    await page.locator(selector).click();
    await expect(page.locator('#toast')).toHaveText('Stand up first');
  }
  await page.locator('[data-tool="build"]').click();
  await expect(page.locator('#toast')).toHaveText('Stand up first');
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
  test(`${layout.name}: jump, prone and stand`, { tag: ['@input'] }, async ({ browser }, testInfo) => {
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
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('prone-gameplay.png') });
      await jump();
      await expect.poll(async () => (await state(page)).proneBlend).toBeLessThan(0.05);
      expect((await state(page)).grounded).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('standing-gameplay.png') });
    } finally {
      await context.close();
    }
  });

  test(`${layout.name}: grounded double press lies down and crawls`, { tag: ['@input'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await prepareLevelGround(page, null, undefined, true);
      await expect.poll(async () => (await state(page)).grounded).toBe(true);
      const initialY = (await state(page)).player.y;
      const jump = async () => layout.touch ? page.locator('#jumpButton').tap() : page.keyboard.press('v');
      await jump();
      expect((await state(page)).grounded).toBe(true);
      await jump();
      await expect.poll(async () => (await state(page)).prone).toBe(true);
      const lying = await state(page);
      expect(lying.grounded).toBe(true);
      expect(Math.abs(lying.player.y - initialY)).toBeLessThan(0.05);
      expect(lying.pronePending).toBe(false);
      await page.waitForTimeout(300);
      expect((await state(page)).grounded).toBe(true);
      await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
      const before = await state(page);
      const relative = before.player.yaw - before.cameraAngle;
      const input = { x: Math.sin(relative), y: Math.cos(relative) };
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: center.x + input.x * 37, y: center.y + input.y * 37, id: 1 }] });
          await page.waitForTimeout(300);
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('crawl-moving-a.png') });
          await page.waitForTimeout(400);
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('crawl-moving.png') });
          await page.waitForTimeout(700);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        const key = Math.abs(input.x) > Math.abs(input.y) ? input.x > 0 ? 'd' : 'a' : input.y > 0 ? 's' : 'w';
        await page.keyboard.down(key);
        await page.waitForTimeout(300);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('crawl-moving-a.png') });
        await page.waitForTimeout(400);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('crawl-moving.png') });
        await page.waitForTimeout(700);
        await page.keyboard.up(key);
      }
      const after = await state(page);
      const travelled = Math.hypot(after.player.x - before.player.x, after.player.z - before.player.z);
      expect(travelled, `crawl blocker: ${after.crawlBlock}`).toBeGreaterThan(0.3);
      expect(travelled).toBeLessThan(2);
      expect(after.prone).toBe(true);
      if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('crawl.png') });
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: center.x - input.x * 37, y: center.y - input.y * 37, id: 1 }] });
          await page.waitForTimeout(2500);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        const key = Math.abs(input.x) > Math.abs(input.y) ? input.x > 0 ? 'a' : 'd' : input.y > 0 ? 'w' : 's';
        await page.keyboard.down(key);
        await page.waitForTimeout(2500);
        await page.keyboard.up(key);
      }
      const reversed = await state(page);
      const back = (reversed.player.x - after.player.x) * (after.player.x - before.player.x)
        + (reversed.player.z - after.player.z) * (after.player.z - before.player.z);
      expect(back, `crawl reverse blocker: ${reversed.crawlBlock}`).toBeLessThan(-0.15);
      expect(reversed.prone).toBe(true);
      await jump();
      await expect.poll(async () => (await state(page)).prone).toBe(false);
      await jump();
      await expect.poll(async () => (await state(page)).grounded).toBe(false);
    } finally {
      await context.close();
    }
  });

  test(`${layout.name}: crawling stops at a wall`, { tag: ['@input'] }, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await prepareLevelGround(page, 'crawl');
      const jump = async () => layout.touch ? page.locator('#jumpButton').tap() : page.keyboard.press('v');
      await jump();
      await jump();
      await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
      const before = await state(page);
      const relative = before.player.yaw - before.cameraAngle;
      const input = { x: Math.sin(relative), y: Math.cos(relative) };
      let blocked: State;
      let after: State;
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: center.x + input.x * 37, y: center.y + input.y * 37, id: 1 }] });
          await page.waitForTimeout(4500);
          blocked = await state(page);
          await page.waitForTimeout(1500);
          after = await state(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        const key = Math.abs(input.x) > Math.abs(input.y) ? input.x > 0 ? 'd' : 'a' : input.y > 0 ? 's' : 'w';
        await page.keyboard.down(key);
        await page.waitForTimeout(4500);
        blocked = await state(page);
        await page.waitForTimeout(1500);
        after = await state(page);
        await page.keyboard.up(key);
      }
      const travelled = Math.hypot(after.player.x - before.player.x, after.player.z - before.player.z);
      expect(travelled).toBeGreaterThan(0.3);
      expect(travelled).toBeLessThan(1.7);
      expect(planetDistanceMeters(blocked.player, after.player)).toBeLessThan(0.05);
      expect(after.crawlBlock).toBeTruthy();
      expect(after.prone).toBe(true);
    } finally { await context.close(); }
  });

  test(`${layout.name}: backward crawling stops at a wall`, { tag: ['@input'] }, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height },
      hasTouch: layout.touch, isMobile: layout.touch });
    const page = await context.newPage();
    try {
      await page.goto('./');
      await page.locator('#newGame').click();
      await prepareLevelGround(page, 'crawl-back');
      const jump = async () => layout.touch ? page.locator('#jumpButton').tap() : page.keyboard.press('v');
      await jump();
      await jump();
      await expect.poll(async () => (await state(page)).proneBlend).toBeGreaterThan(0.95);
      const before = await state(page);
      const relative = before.player.yaw - before.cameraAngle;
      const input = { x: -Math.sin(relative), y: -Math.cos(relative) };
      let blocked: State;
      let after: State;
      if (layout.touch) {
        const box = await page.locator('#joystick').boundingBox();
        if (!box) throw new Error('Joystick is not visible');
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...center, id: 1 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: center.x + input.x * 37, y: center.y + input.y * 37, id: 1 }] });
          await page.waitForTimeout(1000);
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backward-crawl-a.png') });
          await page.waitForTimeout(400);
          if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backward-crawl-b.png') });
          await page.waitForTimeout(3600);
          blocked = await state(page);
          await page.waitForTimeout(1500);
          after = await state(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await cdp.detach(); }
      } else {
        const key = Math.abs(input.x) > Math.abs(input.y) ? input.x > 0 ? 'd' : 'a' : input.y > 0 ? 's' : 'w';
        await page.keyboard.down(key);
        await page.waitForTimeout(1000);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backward-crawl-a.png') });
        await page.waitForTimeout(400);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('backward-crawl-b.png') });
        await page.waitForTimeout(3600);
        blocked = await state(page);
        await page.waitForTimeout(1500);
        after = await state(page);
        await page.keyboard.up(key);
      }
      const travelled = planetDistanceMeters(before.player, after.player);
      expect(travelled).toBeGreaterThan(0.3);
      expect(travelled).toBeLessThan(3.7);
      expect(planetDistanceMeters(blocked.player, after.player)).toBeLessThan(0.05);
      expect(after.crawlBlock).toBeTruthy();
      expect(after.prone).toBe(true);
    } finally { await context.close(); }
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`${viewport.width}x${viewport.height}: joystick walks, sprints and stops`, { tag: ['@input', '@smoke'] }, async ({ browser }) => {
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
