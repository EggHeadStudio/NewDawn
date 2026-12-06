import { expect, test } from '@playwright/test';
import { canonicalPositions, loadLivingFixture, saveLivingGame } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('Earth world shares real relief with the Atlas and restores land and high mountains', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('./?earth=1');
  await page.locator('#introductionChoice').selectOption('free');
  await page.locator('#newGame').click();
  await expect.poll(async () => await page.locator('#pauseButton').isVisible() || errors.join('\n'),
    { timeout: 20000 }).toBe(true);
  const measurements = await page.evaluate(async () => {
    const { loadEarthTerrain } = await import('/NewDawn/src/systems/terrain/earth.ts');
    const { geographicToPlanetPosition, movePlanetPosition, PLANET_WIDTH } = await import('/NewDawn/src/planet.ts');
    const { World } = await import('/NewDawn/src/world.ts');
    const earth = await loadEarthTerrain();
    const world = new World(1847, 1, false, false, earth);
    const point = (lat: number, lon: number) => geographicToPlanetPosition(lat, lon);
    const height = (lat: number, lon: number) => { const p = point(lat, lon); return world.heightAt(p.x, p.z); };
    const start = world.spawnPoint()!;
    const wet = Array.from({ length: 36 }, (_, i) => movePlanetPosition(start, i * 10, 120))
      .find(p => world.heightAt(p.x, p.z) < -1.08);
    if (!wet) throw new Error('The Earth starter shore was not reachable');
    const shore = Array.from({ length: 121 }, (_, i) =>
      world.heightAt(start.x + (wet.x - start.x) * i / 120, start.z + (wet.z - start.z) * i / 120));
    const pacific = point(0, -179.999);
    const mountain = point(28, 86.9);
    const samples = {
      land: [[48.85, 2.35], [50.08, -5.55], [20.71, -156.25], [-25, 134], [-89, 0], [65, -44]]
        .map(([lat, lon]) => height(lat, lon)),
      atlantic: height(0, 0), trench: height(11.3, 142.2),
      ridge: height(40, -28) - height(40, -43), andes: height(-32.7, -70),
      seam: world.heightAt(pacific.x + PLANET_WIDTH, pacific.z) - world.heightAt(pacific.x, pacific.z),
      beachWidth: shore.filter(y => y >= -0.08 && y < 0.45).length,
      beachGrade: Math.max(...shore.slice(1).map((y, i) => Math.abs(y - shore[i]))),
      mountain: { ...mountain, y: world.heightAt(mountain.x, mountain.z) },
    };
    world.dispose();
    return samples;
  });
  await info.attach('geographic samples', { body: JSON.stringify(measurements), contentType: 'application/json' });
  expect(measurements.land.every((height: number) => height > 0)).toBe(true);
  expect(measurements.atlantic).toBeLessThan(-4500);
  expect(measurements.trench).toBeLessThan(-6500);
  expect(measurements.ridge).toBeGreaterThan(800);
  expect(measurements.andes).toBeGreaterThan(4500);
  expect(measurements.seam).toBeCloseTo(0, 5);
  expect(measurements.beachWidth).toBeGreaterThan(0);
  expect(measurements.beachWidth).toBeLessThan(35);
  expect(measurements.beachGrade).toBeLessThan(0.35);
  expect(measurements.mountain.y).toBeGreaterThan(6500);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('earth-start.png') });
  await page.locator('#minimap').click();
  await page.locator('#atlasLevel').selectOption('world');
  await page.locator('#atlasHistoricalBorders').check();
  await expect(page.locator('#atlasCanvas')).toHaveAttribute('data-historical', 'ready', { timeout: 15000 });
  await expect(page.locator('#atlasCanvas')).toHaveAttribute('aria-busy', 'false', { timeout: 60000 });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('earth-atlas.png') });
  await page.locator('#closeAtlas').click();

  const save = await saveLivingGame(page);
  expect(save.terrainProfile).toBe('earth-v1');
  expect(save.serviceStation).toBeDefined();
  expect(Math.hypot(save.serviceStation!.x - save.player.x, save.serviceStation!.z - save.player.z)).toBeLessThan(90);
  expect(save.planetPositions?.player.latitude).toBeCloseTo(52.07, 1);
  expect(save.planetPositions?.player.longitude).toBeCloseTo(4.24, 1);
  save.player = measurements.mountain;
  save.calendar = { ...save.calendar, minute: 720 };
  canonicalPositions(save);
  await loadLivingFixture(page, save);
  const grounded = await page.evaluate(() => (window as typeof window & {
    __newDawnState(): { player: { y: number }; grounded: boolean };
  }).__newDawnState());
  expect(grounded.player.y).toBeCloseTo(measurements.mountain.y, 1);
  expect(grounded.grounded).toBe(true);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('earth-himalayas.png') });
});

test('an Earth world continues without the network from the production shell', async ({ browser }) => {
  test.setTimeout(90000);
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview',
    '--host', '127.0.0.1', '--port', '4193', '--strictPort'], { stdio: 'ignore' });
  const site = 'http://127.0.0.1:4193/NewDawn/';
  const context = await browser.newContext();
  try {
    await expect.poll(async () => {
      if (server.exitCode !== null) throw new Error(`Production preview exited: ${server.exitCode}`);
      try { return (await fetch(site)).ok; } catch { return false; }
    }, { timeout: 10000 }).toBe(true);
    const page = await context.newPage();
    await page.goto(site);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (navigator.serviceWorker.controller) return;
      await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    });
    await page.locator('#introductionChoice').selectOption('free');
    await expect(page.locator('#newGame')).toHaveText('NEW EARTH WORLD');
    await expect(page.getByRole('button', { name: /classic world/i })).toHaveCount(0);
    await page.locator('#newGame').click();
    await expect(page.locator('#pauseButton')).toBeVisible({ timeout: 20000 });
    const save = await saveLivingGame(page);
    expect(save.terrainProfile).toBe('earth-v1');
    await context.setOffline(true);
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#pauseButton')).toBeVisible({ timeout: 20000 });
    await page.locator('#minimap').click();
    await expect(page.locator('#atlasCoordinates')).toContainText('52.07');
  } finally {
    await context.close();
    if (server.exitCode === null && server.signalCode === null) {
      const closed = once(server, 'close');
      server.kill();
      await closed;
    }
  }
});

test('Earth Atlas hamlets become staffed homes with regional wildlife on approach', async ({ page }, info) => {
  await page.goto('./?earth=1');
  await page.locator('#introductionChoice').selectOption('free');
  await page.locator('#newGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible({ timeout: 20_000 });
  let save = await saveLivingGame(page);
  const destinations = await page.evaluate(async seed => {
    const { loadEarthTerrain } = await import('/NewDawn/src/systems/terrain/earth.ts');
    const { atlasSettlementSites } = await import('/NewDawn/src/systems/settlements/world-sites.ts');
    const { movePlanetPosition, geographicToPlanetPosition, planetDistanceMeters } = await import('/NewDawn/src/planet.ts');
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(seed, 1, false, false, await loadEarthTerrain());
    const height = (x: number, z: number) => world.heightAt(x, z);
    const space = (site: { x: number; z: number }) => {
      const collision = world.collisionObstacles({ from: site, to: site, radius: 3, limit: 64 });
      return collision.complete && collision.obstacles.length === 0;
    };
    try {
      const sites = atlasSettlementSites(seed, height, (x, z) => world.biomeAt(x, z), space);
      const targets = [[40, -100], [-25, 135]].map(([lat, lon]) => {
        const target = geographicToPlanetPosition(lat, lon);
        const site = sites.toSorted((a, b) => planetDistanceMeters(a, target) - planetDistanceMeters(b, target))[0];
        if (!site || planetDistanceMeters(site, target) > 3_500_000) throw new Error(`No Earth hamlet near ${lat}, ${lon}`);
        const approach = Array.from({ length: 16 }, (_, i) => movePlanetPosition(site, i * 22.5, 12))
          .find(point => height(point.x, point.z) > 0.6 && space(point));
        if (!approach) throw new Error(`No dry arrival near Earth hamlet ${site.id}`);
        return { site, point: { ...approach, y: height(approach.x, approach.z) } };
      });
      return targets;
    } finally { world.dispose(); }
  }, save.seed);
  await page.locator('#resumeGame').click();
  await page.locator('#minimap').click();
  for (const { site } of destinations) {
    await expect(page.locator('#atlasMarkerList')).toContainText(`Hamlet ${site.index}`);
    expect(save.additionalWorkers?.some(worker => worker.id === `settler-${site.index}`)).toBe(false);
  }
  await page.locator('#closeAtlas').click();
  for (const { site, point } of destinations) {
    const id = `settler-${site.index}`;
    save.player = point;
    save.calendar = { ...save.calendar, minute: 720 };
    canonicalPositions(save);
    await loadLivingFixture(page, save);
    await expect.poll(() => page.evaluate(workerId => {
      const state = (window as typeof window & {
        __newDawnState(): { population: { id: string; visible: boolean }[]; wildlife: { id: string; health: number }[] };
      }).__newDawnState();
      return state.population.some(worker => worker.id === workerId && worker.visible)
        && state.wildlife.some(animal => animal.id.includes('-site-') && animal.health > 0);
    }, id), { timeout: 15_000 }).toBe(true);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath(`earth-hamlet-${site.index}.png`) });
    save = await saveLivingGame(page);
    expect(save.worldLife?.settlements.some(found => found.id === site.id)).toBe(true);
    expect(save.structures?.some(piece => piece.owner === id)).toBe(true);
    expect(save.additionalWorkers?.filter(worker => worker.id === id)).toHaveLength(1);
    expect(save.worldLife?.encounters.some(encounter => encounter.animals.some(animal =>
      Math.abs(animal.homeZ - site.z) < 400 && Math.abs(animal.homeX - site.x) < 500))).toBe(true);
  }
  await loadLivingFixture(page, save);
  const continued = await saveLivingGame(page);
  for (const { site } of destinations) {
    expect(continued.additionalWorkers?.filter(worker => worker.id === `settler-${site.index}`)).toHaveLength(1);
  }
});
