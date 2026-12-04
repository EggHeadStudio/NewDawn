import { expect, test, type Page } from '@playwright/test';
import type { StructuralPiece } from '../src/construction';
import type { SaveData } from '../src/save';
import { emptyStock, stockTotal } from '../src/storage';
import { npcHomePlan } from '../src/systems/npc/home-plan';
import { findLivingSite, livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

const layouts = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
];
const worker = (page: Page) => page.evaluate(() => (window as unknown as {
  __newDawnState(): { autonomousNpc: NonNullable<SaveData['autonomousNpc']> };
}).__newDawnState().autonomousNpc);

async function prepare(page: Page, pool = false) {
  const save = await startLivingFixture(page), site = await findLivingSite(page, save);
  const ground = await page.evaluate(async ({ save, site, pool }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(save.seed);
    try {
      world.restore(save.terrain);
      const y = Math.round(world.heightAt(site.x, site.z) * 4) / 4;
      for (let i = 0; i < 4; i++) world.editTerrain(site.x + 4, site.z, 24, 'flatten', y);
      // Controlled freshwater access still uses actual terrain/shore queries.
      if (pool) for (let i = 0; i < 8; i++) world.editTerrain(site.x, site.z + 14, 4, 'flatten', -1);
      world.updateChunks(site.x, site.z, true);
      return { y, terrain: world.snapshot(), depleted: world.group.children.map(o => o.userData.resourceId)
        .filter((id): id is string => typeof id === 'string') };
    } finally { world.dispose(); }
  }, { save, site, pool });
  save.terrain = ground.terrain;
  save.depleted = [...new Set([...(save.depleted ?? []), ...site.depleted, ...ground.depleted])];
  save.npc = { x: site.x + 65, z: site.z + 65 };
  save.npcState = { ...save.npcState, recruited: false, job: 'idle', carrying: null };
  save.vehicle = { x: site.x + 45, z: site.z + 45 };
  if (save.secondSurvivor) Object.assign(save.secondSurvivor, { x: site.x + 70, z: site.z + 70, order: 'stay' });
  save.additionalWorkers?.forEach((w, i) => Object.assign(w, { x: site.x + 80 + i * 3, z: site.z + 80, order: 'stay' }));
  Object.assign(save.autonomousNpc!, { x: site.x, y: ground.y, z: site.z - 5, order: 'follow',
    trust: 100, hunger: 100, thirst: 100, carrying: 0, grudgeSeconds: 0 });
  return { save, site: { x: site.x, y: ground.y, z: site.z } };
}
function mixed(save: SaveData, site: { x: number; y: number; z: number }, ascent: 'stairs' | 'woodLadder') {
  const p = (id: string, kind: StructuralPiece['kind'], x: number, z: number, y = site.y, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id, kind, x: site.x + x, y, z: site.z + z, rotation, level: y === site.y ? 0 : 1, open: false,
      ...(['floor', 'hatch'].includes(kind) ? { owner: 'aino' as const } : {}) });
  const top = site.y + 2.4;
  save.structures = [p('general-base', 'floor', 0, 0), p('general-ascent', ascent, 0, 0),
    p('general-landing', 'floor', 0, 2, top), p('general-left', 'wall', -1, 2, site.y, 1),
    p('general-right', 'wall', 1, 2, site.y, 1), p('general-door', 'door', 0, -3), p('general-frame', 'doorframe', 0, -3),
    ...[-10, -8, -6, -4, -2, 2, 4, 6, 8, 10].map(x => p(`general-wall:${x}`, 'wall', x, -3))];
  if (ascent === 'woodLadder') save.structures.push(p('general-hatch', 'hatch', 0, 0, top),
    p('general-shaft-left', 'wall', -1, 0, site.y, 1), p('general-shaft-right', 'wall', 1, 0, site.y, 1));
  save.player = { x: site.x, y: top + 0.18, z: site.z + 2 };
  return top;
}

for (const layout of layouts) {
  for (const ascent of ['stairs', 'woodLadder'] as const) {
    test(`general NPC mixed closed door + ${ascent}, safe Continue and reclosure: ${layout.name}`,
      { tag: ['@npc', '@save', '@construction'] }, async ({ browser }) => {
        test.setTimeout(150_000);
        const context = await browser.newContext({ viewport: layout, hasTouch: layout.touch, isMobile: layout.touch });
        const page = await context.newPage();
        const samples: unknown[] = [];
        let fixture: unknown;
        let sampled = 0;
        try {
          const { save, site } = await prepare(page), top = mixed(save, site, ascent);
          fixture = { site, top, structures: save.structures };
          await loadLivingFixture(page, save);
          await expect.poll(async () => {
            const w = await worker(page);
            if (Date.now() - sampled > 2000) { samples.push(w); sampled = Date.now(); }
            return !!w.navigationAnchor && (w.y ?? 0) > site.y + 0.6 && (w.y ?? 0) < top - 0.4;
          }, { timeout: 60_000, intervals: [80] }).toBe(true);
          const interrupted = await saveLivingGame(page);
          if (captureScreenshots) await page.screenshot({ path: test.info().outputPath('mixed-route-mid-climb.png') });
          expect(interrupted.autonomousNpc?.navigationAnchor).toBeDefined();
          expect(interrupted.structures?.find(p => p.id === 'general-door')?.open).toBe(false);
          if (ascent === 'woodLadder') expect(interrupted.autonomousNpc?.navigationPassage?.id).toBe('general-hatch');
          await loadLivingFixture(page, interrupted);
          let previous = await worker(page), maxStep = 0;
          await expect.poll(async () => {
            const w = await worker(page);
            maxStep = Math.max(maxStep, Math.hypot(w.x - previous.x, (w.y ?? 0) - (previous.y ?? 0), w.z - previous.z));
            previous = w;
            return (w.y ?? 0) > top + 0.12 && !w.navigationAnchor;
          }, { timeout: 60_000, intervals: [80] }).toBe(true);
          expect(maxStep, 'no instant floor-to-floor movement').toBeLessThan(0.85);
          const arrived = await saveLivingGame(page);
          expect(arrived.autonomousNpc?.order).toBe('follow');
          expect(arrived.autonomousNpc?.navigationPassage).toBeUndefined();
          expect(arrived.structures?.filter(p => p.kind === 'door' || p.kind === 'hatch').every(p => !p.open)).toBe(true);
          if (captureScreenshots) await page.screenshot({ path: test.info().outputPath('mixed-route-after-continue.png') });
          await test.info().attach('mixed-route-samples', { body: JSON.stringify({ fixture, samples,
            arrived: { worker: arrived.autonomousNpc, structures: arrived.structures } }, null, 2), contentType: 'application/json' });
        } catch (error) {
          const current = await worker(page), persisted = await livingDatabase(page);
          await test.info().attach('mixed-route-failure-state', { body: JSON.stringify({ fixture, samples, current,
            persisted: { worker: persisted.autonomousNpc, player: persisted.player, structures: persisted.structures } }, null, 2), contentType: 'application/json' });
          await page.screenshot({ path: test.info().outputPath('mixed-route-failure.png') });
          console.log('Mixed route failure:', JSON.stringify({ fixture, current, passage: persisted.structures?.filter(p => p.kind === 'door' || p.kind === 'hatch') }));
          throw error;
        } finally { await context.close(); }
      });
  }

  test(`general NPC private passage and occupied swing remain closed: ${layout.name}`,
    { tag: ['@npc', '@construction'] }, async ({ browser }) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({ viewport: layout, hasTouch: layout.touch, isMobile: layout.touch });
      const page = await context.newPage();
      try {
        const { save, site } = await prepare(page);
        mixed(save, site, 'woodLadder');
        const door = save.structures!.find(p => p.id === 'general-door')!;
        const approach: StructuralPiece = { id: 'general-private-floor', kind: 'floor', x: site.x, y: site.y,
          z: site.z - 4, rotation: 0, level: 0, open: false, owner: 'leena' };
        save.structures!.push(approach);
        await loadLivingFixture(page, save);
        await page.waitForTimeout(6000);
        let held = await saveLivingGame(page);
        expect(held.structures!.find(p => p.id === door.id)!.open).toBe(false);
        expect((await worker(page)).y).toBeLessThan(site.y + 0.4);
        approach.owner = 'aino';
        Object.assign(save.secondSurvivor!, { x: site.x - 0.65, y: site.y, z: site.z - 4, order: 'stay',
          health: 100, hunger: 100, thirst: 100 });
        await loadLivingFixture(page, save);
        await page.waitForTimeout(6000);
        held = await saveLivingGame(page);
        expect(held.structures!.find(p => p.id === door.id)!.open).toBe(false);
        expect(held.autonomousNpc?.carrying).toBe(0);
      } finally { await context.close(); }
    });

  if (layout.name === 'desktop') test('home-bound counted job cargo survives private/occupied passage and destination revocation across Continue',
    { tag: ['@npc', '@storage', '@save'] }, async ({ page }) => {
      test.setTimeout(150_000);
      const { save, site } = await prepare(page);
      const p = (id: string, kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 1): StructuralPiece =>
        ({ id, kind, x: site.x + x, y: site.y, z: site.z + z, rotation, level: 0, open: false });
      save.structures = [...npcHomePlan('aino', { ...site, x: site.x + 8 }),
        p('home-supply-door', 'door', 5, 0), p('home-supply-frame', 'doorframe', 5, 0),
        { ...p('home-supply-before', 'floor', 4, 0, 0), owner: 'aino' },
        { ...p('home-supply-after', 'floor', 6, 0, 0), owner: 'leena' },
        ...Array.from({ length: 21 }, (_, i) => i * 2 - 20).filter(z => z !== 0)
          .map(z => p(`home-supply-wall:${z}`, 'wall', 5, z))];
      save.structures.find(p => p.kind === 'door')!.open = false;
      save.buildings = [{ kind: 'storage', ...site, x: site.x + 12, rotation: 0, owner: 'aino', contents: emptyStock() }];
      save.player = { x: site.x - 12, y: site.y, z: site.z };
      save.calendar = { ...save.calendar!, minute: 30 };
      Object.assign(save.autonomousNpc!, { x: site.x + 4, y: site.y + 0.18, z: site.z, order: 'work',
        production: { role: 'water-carrier', cargo: { ...emptyStock(), wood: 2, water: 1 }, workSeconds: 0 } });
      const total = (data: SaveData) => stockTotal(data.buildings[0].contents!) + stockTotal(data.autonomousNpc!.production!.cargo);
      await loadLivingFixture(page, save);
      await page.waitForTimeout(6000);
      let held = await saveLivingGame(page);
      expect(held.structures!.find(p => p.id === 'home-supply-door')!.open).toBe(false);
      expect(held.autonomousNpc!.x).toBeLessThan(site.x + 5);
      expect(stockTotal(held.buildings[0].contents!)).toBe(0);
      expect(total(held)).toBe(3);
      held.structures!.find(p => p.id === 'home-supply-after')!.owner = 'aino';
      Object.assign(held.secondSurvivor!, { x: site.x + 4.2, y: site.y + 0.18, z: site.z + 0.65,
        order: 'stay', health: 100, hunger: 100, thirst: 100 });
      await loadLivingFixture(page, held);
      await page.waitForTimeout(6000);
      held = await saveLivingGame(page);
      expect(held.structures!.find(p => p.id === 'home-supply-door')!.open).toBe(false);
      expect(stockTotal(held.buildings[0].contents!)).toBe(0);
      expect(total(held)).toBe(3);
      Object.assign(held.secondSurvivor!, { x: site.x + 70, z: site.z + 70 });
      held.buildings[0].owner = 'player';
      await loadLivingFixture(page, held);
      await page.waitForTimeout(3000);
      held = await saveLivingGame(page);
      expect(stockTotal(held.buildings[0].contents!)).toBe(0);
      expect(total(held)).toBe(3);
      held.buildings[0].owner = 'aino';
      await loadLivingFixture(page, held);
      await expect.poll(async () => stockTotal((await livingDatabase(page)).buildings[0].contents!),
        { timeout: 60_000, intervals: [100] }).toBe(3);
      const delivered = await saveLivingGame(page);
      expect(delivered.buildings[0].contents).toMatchObject({ wood: 2, water: 1 });
      expect(stockTotal(delivered.autonomousNpc!.production!.cargo)).toBe(0);
      expect(total(delivered)).toBe(3);
    });

  test(`water profession supplies home Storage, returns materials and drinks home stock after Continue: ${layout.name}`,
    { tag: ['@npc', '@storage', '@save'] }, async ({ browser }) => {
      test.setTimeout(180_000);
      const context = await browser.newContext({ viewport: layout, hasTouch: layout.touch, isMobile: layout.touch });
      const page = await context.newPage();
      const workSamples: unknown[] = [];
      let workSampled = 0;
      const press = async (selector: string) => {
        await page.locator(selector).scrollIntoViewIfNeeded();
        if (layout.touch) await page.locator(selector).tap(); else await page.locator(selector).click();
      };
      try {
        const { save, site } = await prepare(page, true);
        save.structures = npcHomePlan('aino', { ...site, x: site.x + 12 });
        save.structures.find(p => p.kind === 'door')!.open = false;
        save.buildings = [
          { kind: 'storage', ...site, rotation: 0, owner: 'aino', contents: { ...emptyStock(), wood: 3 } },
          { kind: 'storage', ...site, x: site.x + 16, rotation: 0, owner: 'aino', contents: emptyStock() },
        ];
        const total = (data: SaveData) => data.buildings.reduce((n, store) => n + stockTotal(store.contents!), 0)
          + stockTotal(data.autonomousNpc!.production!.cargo);
        Object.assign(save.autonomousNpc!, { x: site.x, y: site.y, z: site.z + 5, order: 'stay' });
        save.player = { x: site.x + 2, y: site.y, z: site.z + 5 };
        await loadLivingFixture(page, save);
        if (layout.touch) await press('#actionB'); else await page.keyboard.press('KeyE');
        await expect(page.locator('#ainoPanel')).toBeVisible();
        await press('[data-worker-job="water"]');
        await expect(page.locator('[data-worker-job="water"]')).toHaveAttribute('aria-pressed', 'true');
        await press('[data-aino-order="work"]');
        await press('#closeAino');
        await expect.poll(async () => (await worker(page)).production?.cargo.wood, { timeout: 45_000 }).toBe(3);
        const paid = await saveLivingGame(page);
        expect(paid.buildings[0].contents?.wood).toBe(0);
        expect(stockTotal(paid.autonomousNpc!.production!.cargo)).toBe(3);
        await loadLivingFixture(page, paid);
        await expect.poll(async () => {
          if (Date.now() - workSampled > 2000) { workSamples.push(await worker(page)); workSampled = Date.now(); }
          return (await livingDatabase(page)).buildings[1].contents?.water;
        }, { timeout: 75_000, intervals: [200] }).toBeGreaterThan(0);
        const produced = await saveLivingGame(page);
        expect(produced.buildings[0].contents?.water).toBe(0);
        expect(produced.buildings[1].contents).toMatchObject({ water: 1, wood: 0 });
        expect(produced.autonomousNpc!.production!.cargo).toMatchObject({ wood: 2, water: 0 });
        expect(total(produced)).toBe(3);
        produced.calendar = { ...produced.calendar!, minute: 30 };
        await loadLivingFixture(page, produced);
        await expect.poll(async () => {
          const data = await livingDatabase(page);
          return data.buildings[1].contents?.wood === 2 && stockTotal(data.autonomousNpc!.production!.cargo) === 0;
        }, { timeout: 45_000, intervals: [100] }).toBe(true);
        await expect.poll(async () => {
          const w = await worker(page);
          const persisted = await livingDatabase(page);
          return w.activity === 'sheltering' && Math.hypot(w.x - site.x - 12, w.z - site.z) < 0.8
            && persisted.structures!.find(p => p.kind === 'door')!.open === false;
        }, { timeout: 60_000, intervals: [100] }).toBe(true);
        const home = await saveLivingGame(page);
        expect(home.structures!.find(p => p.kind === 'door')!.open).toBe(false);
        expect(home.buildings[1].contents).toMatchObject({ water: 1, wood: 2 });
        expect(total(home)).toBe(3);
        if (captureScreenshots) await page.screenshot({ path: test.info().outputPath('stocked-home-before-consumption.png') });
        home.autonomousNpc!.thirst = 55;
        await loadLivingFixture(page, home);
        await expect.poll(async () => {
          const data = await livingDatabase(page);
          return data.buildings[1].contents?.water === 0 && (data.autonomousNpc?.thirst ?? 0) > 80;
        }, { timeout: 60_000, intervals: [100] }).toBe(true);
        const consumed = await saveLivingGame(page);
        expect(total(consumed)).toBe(2); // One real home-stock water consumed.
        expect(consumed.buildings[1].contents?.wood).toBe(2);
        await test.info().attach('home-supply-samples', { body: JSON.stringify({ workSamples, consumed: {
          worker: consumed.autonomousNpc, buildings: consumed.buildings } }, null, 2), contentType: 'application/json' });
      } catch (error) {
        const current = await worker(page), persisted = await livingDatabase(page);
        const ground = await page.evaluate(async ({ current, persisted }) => {
          const { World } = await import('/NewDawn/src/world.ts');
          const world = new World(persisted.seed);
          try {
            world.restore(persisted.terrain);
            return [-3, 0, 3].flatMap(dx => [-3, 0, 3].map(dz => ({ dx, dz, y: world.heightAt(current.x + dx, current.z + dz) })));
          } finally { world.dispose(); }
        }, { current, persisted });
        const evidence = { current, ground, workSamples, buildings: persisted.buildings, structures: persisted.structures };
        console.log('Home supply failure:', JSON.stringify({ current, ground, buildings: persisted.buildings }));
        await test.info().attach('home-supply-failure-state', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' });
        await page.screenshot({ path: test.info().outputPath('home-supply-failure.png') });
        throw error;
      } finally { await context.close(); }
    });
}
