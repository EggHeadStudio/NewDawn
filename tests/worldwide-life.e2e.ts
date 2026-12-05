import { expect, test } from '@playwright/test';
import { World } from '../src/world';
import { geographicToPlanetPosition, movePlanetPosition, PLANET_WIDTH, planetDistanceMeters, planetPositionToGeographic } from '../src/planet';
import { atlasSettlementSites } from '../src/systems/settlements/world-sites';
import { npcHomeSiteProblem } from '../src/systems/npc/home-sites';
import { abstractSettlement, regionalWildlife } from '../src/systems/settlements/world-life';
import { lifeRegion } from '../src/systems/settlements/world-sites';
import type { SaveData } from '../src/save';
import { canonicalPositions, livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

// Parent runs this file serially, only after all specialists have frozen source.
test.describe('worldwide life acceptance', () => {
  test.describe.configure({ mode: 'serial' });
  test('shows seeded remote hamlets before approach, then real owned homes/residents without duplicates on Continue',
    { tag: ['@atlas', '@npc', '@save'] }, async ({ page }, info) => {
      let save = await startLivingFixture(page);
      save.worldLife = { encounters: [], settlements: [] };
      save.additionalWorkers = (save.additionalWorkers ?? []).filter(w => !w.id.startsWith('settler-'));
      const world = new World(save.seed, 1, false, save.highlandTerrain);
      const captureApproach = (site: { x: number; y: number; z: number }) =>
        [30, 330, 15, 345, ...Array.from({ length: 24 }, (_, i) => i * 15)].map(bearing => ({
          point: movePlanetPosition(site, bearing, 4.5),
          behindCamera: movePlanetPosition(site, bearing, 12),
        })).find(({ point, behindCamera }) => {
          const corridor = world.collisionObstacles({ from: site, to: behindCamera, radius: 0.4, limit: 64 });
          return world.heightAt(point.x, point.z) > 0.6 && corridor.complete && corridor.obstacles.length === 0;
        })?.point;
      try {
        const sites = atlasSettlementSites(save.seed, (x, z) => world.heightAt(x, z)).filter(site => {
          const worker = abstractSettlement(save.seed, site, 1).worker;
          return planetDistanceMeters(site, save.player) > 1_000_000 && captureApproach(site) && !npcHomeSiteProblem(site, worker, {
            structures: [], workers: () => [], heightAt: (x, z) => world.heightAt(x, z),
            siteClear(point) {
              const collision = world.collisionObstacles({ from: point, to: point, radius: 3, limit: 64 });
              return collision.complete && collision.obstacles.length === 0;
            },
          });
        });
        expect(sites.length).toBeGreaterThanOrEqual(2);
        const selected = [sites[0], sites.find(s => planetDistanceMeters(s, sites[0]) > 2_000_000)!];
        expect(selected[1]).toBeDefined();
        await loadLivingFixture(page, save);
        await page.locator('#minimap').click();
        await expect(page.locator('#atlasMarkerList')).toContainText(`Hamlet ${selected[0].index}`);
        const before = await livingDatabase(page);
        expect(before.additionalWorkers?.some(w => w.id === `settler-${selected[0].index}`)).toBe(false);
        await page.locator('#closeAtlas').click();
        for (const site of selected) {
          const approach = captureApproach(site)!;
          save.player = { ...approach, y: world.heightAt(approach.x, approach.z) };
          save.calendar = { minute: 720, day: 1, speed: 0.5 };
          canonicalPositions(save);
          await loadLivingFixture(page, save);
          await expect.poll(async () => {
            const current = await page.evaluate(() => (window as typeof window & {
              __newDawnState(): { population: { id: string }[] };
            }).__newDawnState());
            return current.population.some(w => w.id === `settler-${site.index}`);
          }, { timeout: 20_000 }).toBe(true);
          await expect.poll(() => page.evaluate(() => (window as typeof window & {
            __newDawnState(): { wildlife: { id: string }[] };
          }).__newDawnState().wildlife.some(a => a.id.includes('-site-'))), { timeout: 15_000 }).toBe(true);
          // Use only normal settings and right-drag input. No camera/world injection.
          await page.locator('#pauseButton').click();
          await page.locator('#legacyCamera').check();
          await page.locator('#cameraFollow').uncheck();
          await page.locator('#cameraDistance').focus();
          await page.keyboard.press('Home');
          await page.keyboard.press('ArrowRight'); // ordinary range input: six-metre follow camera
          const rotationSpeed = Number(await page.locator('#cameraSpeed').inputValue());
          await page.locator('#resumeGame').click();
          const viewport = page.viewportSize()!;
          for (let attempt = 0; attempt < 8; attempt++) {
            const view = await page.evaluate(() => (window as typeof window & {
              __newDawnState(): { player: { x: number; z: number }; cameraAngle: number; cameraView: { pitch: number } };
            }).__newDawnState());
            const target = Math.atan2(view.player.x - site.x, view.player.z - site.z);
            const delta = Math.atan2(Math.sin(target - view.cameraAngle), Math.cos(target - view.cameraAngle));
            const pitchDelta = 0.22 - view.cameraView.pitch;
            if (Math.abs(delta) < 0.025 && Math.abs(pitchDelta) < 0.025) break;
            const x = viewport.width * 0.55, y = viewport.height * 0.45;
            await page.mouse.move(x, y);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(x - Math.max(-180, Math.min(180, delta / (0.006 * rotationSpeed))),
              y + Math.max(-100, Math.min(100, pitchDelta / (0.004 * rotationSpeed))), { steps: 8 });
            await page.mouse.up({ button: 'right' });
          }
          const subjectsInView = () => page.evaluate(({ site, id }) => {
            const hooks = window as typeof window & {
              __newDawnState(): { population: { id: string; x: number; y?: number; z: number; visible: boolean }[] };
              __newDawnProject(point: { x: number; y: number; z: number }): { x: number; y: number; depth: number };
            };
            const resident = hooks.__newDawnState().population.find(worker => worker.id === id);
            if (!resident?.visible || resident.y === undefined) return false;
            return [{ x: site.x, y: site.y + 1, z: site.z },
              { x: resident.x, y: resident.y + 0.9, z: resident.z }].every(point => {
              const screen = hooks.__newDawnProject(point);
              return screen.depth > -1 && screen.depth < 1 && screen.x > 40 && screen.x < innerWidth - 40
                && screen.y > 60 && screen.y < innerHeight - 100;
            });
          }, { site, id: `settler-${site.index}` });
          await expect.poll(subjectsInView, { timeout: 10_000 }).toBe(true);
          if (site === selected[0]) {
            const sample = await page.evaluate(async () => {
              const modulePath = '/NewDawn/src/planet.ts';
              const { planetDistanceMeters } = await import(modulePath) as {
                planetDistanceMeters(a: { x: number; z: number }, b: { x: number; z: number }): number;
              };
              type State = {
                player: { x: number; z: number };
                population: { visible: boolean }[];
                wildlife: { x: number; z: number; health: number }[];
                rendering: { calls: number; triangles: number; geometries: number; textures: number };
              };
              const read = () => (window as typeof window & { __newDawnState(): State }).__newDawnState();
              const start = read();
              const intervals: number[] = [];
              let previous = 0, frames = 0;
              await new Promise<void>(resolve => {
                const frame = (timestamp: number) => {
                  if (frames >= 120) intervals.push(timestamp - previous);
                  previous = timestamp;
                  frames++;
                  if (intervals.length === 180) resolve();
                  else requestAnimationFrame(frame);
                };
                requestAnimationFrame(frame);
              });
              const end = read(), sorted = [...intervals].sort((a, b) => a - b);
              return {
                evidence: 'Browser rAF interval sample, not GPU timing or physical-phone performance',
                warmupFrames: 120, measuredIntervals: intervals.length,
                fps: 1000 / (intervals.reduce((sum, ms) => sum + ms, 0) / intervals.length),
                p50ms: sorted[Math.ceil(sorted.length * 0.5) - 1],
                p95ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
                spikesOver50ms: intervals.filter(ms => ms > 50).length,
                maximumMs: sorted.at(-1), rendererStart: start.rendering, rendererEnd: end.rendering,
                loadedNpcs: end.population.length, visibleNpcs: end.population.filter(npc => npc.visible).length,
                loadedWildlife: end.wildlife.length,
                nearbyLivingWildlife80m: end.wildlife.filter(a => a.health > 0 && planetDistanceMeters(a, end.player) < 80).length,
                nearbyLivingWildlife300m: end.wildlife.filter(a => a.health > 0 && planetDistanceMeters(a, end.player) < 300).length,
                player: end.player, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
                userAgent: navigator.userAgent,
              };
            });
            expect(sample.measuredIntervals).toBe(180);
            expect(sample.rendererEnd.calls).toBeGreaterThan(0);
            expect(sample.nearbyLivingWildlife80m).toBeGreaterThan(0);
            console.log('WORLDWIDE_LIFE_FRAME_SAMPLE', JSON.stringify(sample));
            await info.attach('worldwide-life-frame-sample', { body: JSON.stringify(sample, null, 2), contentType: 'application/json' });
          }
          await expect.poll(subjectsInView, { timeout: 10_000 }).toBe(true);
          if (captureScreenshots) await page.screenshot({ path: info.outputPath(`hamlet-${site.index}-gameplay.png`) });
          save = await saveLivingGame(page);
          expect(save.worldLife!.settlements.some(s => s.id === site.id)).toBe(true);
          expect(save.additionalWorkers!.filter(w => w.id === `settler-${site.index}`)).toHaveLength(1);
          expect(save.structures!.some(p => p.owner === `settler-${site.index}`)).toBe(true);
          expect(save.wildlife!.length).toBeLessThanOrEqual(40);
        }
        const identities = save.additionalWorkers!.map(w => w.id);
        const homes = save.structures!.filter(p => p.owner?.startsWith('settler-')).map(p => p.id);
        await page.reload();
        await page.locator('#continueGame').click();
        const resumed = await saveLivingGame(page);
        expect(resumed.additionalWorkers!.map(w => w.id)).toEqual(identities);
        expect(resumed.structures!.filter(p => p.owner?.startsWith('settler-')).map(p => p.id)).toEqual(homes);
        expect(new Set(resumed.wildlife!.map(a => a.id)).size).toBe(resumed.wildlife!.length);
        // Revisit using an equivalent longitude projection without reallocating the source.
        const first = selected[0], point = movePlanetPosition(first, 180, 20);
        resumed.player = { x: point.x + PLANET_WIDTH, z: point.z, y: world.heightAt(point.x, point.z) };
        canonicalPositions(resumed);
        await loadLivingFixture(page, resumed);
        await page.waitForTimeout(10_000); // Discovery cadence must run through every queued local cell.
        const revisited = await saveLivingGame(page);
        expect(revisited.additionalWorkers!.filter(w => w.id === `settler-${first.index}`)).toHaveLength(1);
        expect(revisited.worldLife!.settlements.filter(s => s.id === first.id)).toHaveLength(1);
        expect(revisited.structures!.filter(p => p.owner === `settler-${first.index}`).map(p => p.id))
          .toEqual(homes.filter(id => id.includes(`settler-${first.index}:`)));
        expect(planetPositionToGeographic(first.x, first.z).planetId).toBe('new-dawn-earth');
      } finally { world.dispose(); }
    });
  test('streams valid remote fauna at equator/high latitudes and fails closed at both polar collision caps',
    { tag: ['@save'] }, async ({ page }) => {
      test.setTimeout(240_000);
      let save = await startLivingFixture(page);
      save.worldLife = { encounters: [], settlements: [] };
      save.additionalWorkers = (save.additionalWorkers ?? []).filter(w => !w.id.startsWith('settler-'));
      const world = new World(save.seed, 1, false, save.highlandTerrain);
      try {
        for (const latitude of [0, 60, -60, 85, -85]) {
          let approach: { x: number; z: number } | undefined;
          let expectedSource = '';
          for (const longitude of [179.99999, -180, -120, -60, 0, 60, 120]) {
            const region = lifeRegion(geographicToPlanetPosition(latitude, longitude), 192);
            const animals = regionalWildlife(save.seed, region, (x, z) => world.heightAt(x, z), animal => {
              const collision = world.collisionObstacles({ from: animal, to: animal, radius: 1, limit: 64 });
              return collision.complete && collision.obstacles.length === 0;
            });
            const animal = animals.find(a => {
              const collision = world.collisionObstacles({ from: a, to: a, radius: 1, limit: 64 });
              return collision.complete && collision.obstacles.length === 0;
            });
            if (animal) {
              approach = Array.from({ length: 8 }, (_, i) => movePlanetPosition(animal, i * 45, 12)).find(point => {
                const collision = world.collisionObstacles({ from: point, to: point, radius: 0.4, limit: 64 });
                return world.heightAt(point.x, point.z) > 0.6 && collision.complete && collision.obstacles.length === 0;
              });
              if (approach) { expectedSource = `-site-${region.key}:`; break; }
            }
          }
          expect(approach, `verified fauna approach at ${latitude}`).toBeDefined();
          save.player = { ...approach!, y: world.heightAt(approach!.x, approach!.z) };
          canonicalPositions(save);
          await loadLivingFixture(page, save);
          await expect.poll(() => page.evaluate(source => (window as unknown as Window & {
            __newDawnState(): { wildlife: { id: string }[] };
          }).__newDawnState().wildlife.some(a => a.id.includes(source)), expectedSource), { timeout: 15_000 }).toBe(true);
          save = await saveLivingGame(page);
          const localCohort = save.wildlife!.filter(a => a.id.includes(expectedSource));
          expect(localCohort.some(a => a.health > 0 && planetDistanceMeters(a, save.player) < 300)).toBe(true);
          expect(localCohort.every(a => Math.abs(planetPositionToGeographic(a.x, a.z).latitude - latitude) < 0.01)).toBe(true);
          expect(save.wildlife!.length).toBeLessThanOrEqual(40);
          expect(new Set(save.wildlife!.map(a => a.id)).size).toBe(save.wildlife!.length);
        }
        for (const latitude of [90, -90]) {
          const point = geographicToPlanetPosition(latitude, 179.9999);
          save.player = { ...point, y: Math.max(0, world.heightAt(point.x, point.z)) };
          canonicalPositions(save);
          await loadLivingFixture(page, save);
          await page.waitForTimeout(10_000);
          save = await saveLivingGame(page);
          expect(save.wildlife!.length).toBeLessThanOrEqual(40);
          expect(new Set(save.wildlife!.map(a => a.id)).size).toBe(save.wildlife!.length);
        }
      } finally { world.dispose(); }
    });
});
