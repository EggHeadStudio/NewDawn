import { expect, test, type Page } from '@playwright/test';
import type { StructuralPiece } from '../src/construction';
import type { SaveData } from '../src/save';
import { captureScreenshots } from './screenshot-policy';
import {
  findLivingSite, livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture,
} from './living-world-fixture';

type Layout = { name: string; width: number; height: number; touch: boolean };
type LiveState = {
  terrainReady: boolean;
  player: { x: number; y: number; z: number };
  autonomousNpc: NonNullable<SaveData['autonomousNpc']> & { visible: boolean };
  shelterGuests: Array<{ floorId: string; shelteredSeconds: number }>;
  lighting: { day: number; minute: number };
};
const layouts: Layout[] = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'portrait', width: 390, height: 844, touch: true },
  { name: 'landscape', width: 844, height: 390, touch: true },
];
const kinds: StructuralPiece['kind'][] = [
  'stoneFloor', 'wall', 'wall', 'windowframe', 'doorframe', 'door', 'roof', 'window',
];

const live = (page: Page): Promise<LiveState> => page.evaluate(() =>
  (window as unknown as { __newDawnState(): LiveState }).__newDawnState());
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
async function press(page: Page, layout: Layout, selector: string) {
  const control = page.locator(selector);
  await control.scrollIntoViewIfNeeded();
  if (layout.touch) await control.tap(); else await control.click();
}
async function ready(page: Page) {
  await expect.poll(async () => (await live(page)).terrainReady, { timeout: 45_000 }).toBe(true);
}
async function openWorker(page: Page, layout: Layout) {
  await expect.poll(async () => {
    const state = await live(page);
    return distance(state.player, state.autonomousNpc);
  }, { timeout: 15_000 }).toBeLessThan(3);
  // Desktop action B is intentionally hidden. Doors have priority within 2.5m,
  // so this fixture keeps the player outside that door-interaction radius.
  await expect(page.locator('#actionB span')).toHaveText('Aino');
  if (layout.touch) await page.locator('#actionB').tap();
  else await page.keyboard.press('KeyE');
  await expect(page.locator('#ainoPanel')).toBeVisible();
  await expect(page.locator('#ainoTitle')).toContainText('AINO');
}
async function residence(page: Page, layout: Layout) {
  await press(page, layout, '#toolHubButton');
  await press(page, layout, '#residenceButton');
  await expect(page.locator('#residencePanel')).toBeVisible();
}

/**
 * Geometry-only fixture setup, not an NPC runtime invocation. Refine the shared
 * living site to cover the builder's actual 3m reservation, entry/work points,
 * and a separate closed observation home used by the overnight test.
 */
async function prepare(page: Page) {
  const save = await startLivingFixture(page);
  const first = await findLivingSite(page, save);
  const site = await page.evaluate(async ({ data, firstSite }) => {
    const { World } = await import('/NewDawn/src/world.ts');
    const world = new World(data.seed);
    try {
      world.restore(data.terrain);
      const { x, z } = firstSite;
      const y = Math.round(world.heightAt(x, z) * 4) / 4;
      for (let i = 0; i < 4; i++) world.editTerrain(x + 4, z, 24, 'flatten', y);
      const observerY = world.heightAt(x + 8, z);
      const offsets = [-2.25, -1.25, 0, 1.25, 2.25];
      if (y <= 1 || observerY <= 1
        || offsets.some(dx => offsets.some(dz => Math.abs(world.heightAt(x + dx, z + dz) - y) > 0.18))
        || [3.2, 4.8].some(dz => Math.abs(world.heightAt(x, z + dz) - y) > 0.18)
        || [-1, 0, 1].some(dx => [-1, 0, 1].some(dz =>
          Math.abs(world.heightAt(x + 8 + dx, z + dz) - observerY) > 0.18))) {
        throw new Error('Controlled terrain edits did not produce supported work and observation sites');
      }
      world.updateChunks(x, z, true);
      const depleted = world.group.children.map(object => object.userData.resourceId)
        .filter((id): id is string => typeof id === 'string');
      const deposits = world.group.children.map(object => object.userData.depositId)
        .filter((id): id is string => typeof id === 'string');
      return { x, y, z, observerY, depleted, deposits, terrain: world.snapshot() };
    } finally { world.dispose(); }
  }, { data: save, firstSite: first });
  if (!save.autonomousNpc) throw new Error('Missing seeded Aino');
  save.terrain = site.terrain;
  save.player = { x: site.x, y: site.y, z: site.z + 4.8 };
  save.npc = { x: site.x + 45, z: site.z + 45 };
  save.npcState = { ...save.npcState, recruited: false, job: 'idle', carrying: null };
  save.vehicle = { ...save.vehicle, x: site.x + 40, z: site.z + 40 };
  save.autonomousNpc = {
    ...save.autonomousNpc, x: site.x, y: site.y, z: site.z + 3.2,
    health: 100, hunger: 100, thirst: 100, carrying: 0, activity: 'resting', order: 'stay',
    grudgeSeconds: 0, trust: 30, inventory: { food: 0, water: 0 }, equipment: {},
  };
  delete save.autonomousNpc.homeBuild;
  if (save.secondSurvivor) save.secondSurvivor = {
    ...save.secondSurvivor, x: site.x + 60, z: site.z + 60, order: 'stay',
  };
  save.additionalWorkers = (save.additionalWorkers ?? []).map((worker, i) => ({
    ...worker, x: site.x + 75 + i * 3, z: site.z + 75, order: 'stay',
  }));
  save.expandedPopulation = true;
  save.pendingAdditionalWorkers = [];
  save.roads = [];
  save.depleted = [...new Set([...(save.depleted ?? []), ...first.depleted, ...site.depleted])];
  save.mining = { ...save.mining, ...Object.fromEntries(site.deposits.map(id => [id, 3])) };
  // Counted starting stock: exactly one saw fabrication + a full 13 wood /
  // 4 stone / 1 glass home. These are fixture supplies, not NPC-generated grants.
  save.resources = { wood: 15, stone: 4, food: 1, water: 1 };
  save.ingots = { ...save.ingots, copper: save.ingots?.copper ?? 0, iron: 2, glass: 1 };
  save.backpackEquipped = true;
  return { save, site };
}

async function give(page: Page, layout: Layout, material: 'wood' | 'stone' | 'glass' | 'saw', amount = 1) {
  for (let i = 0; i < amount; i++) {
    const before = await livingDatabase(page);
    await press(page, layout, `[data-worker-supply="${material}"]`);
    await expect.poll(async () => {
      const after = await livingDatabase(page);
      return {
        wood: after.resources.wood, stone: after.resources.stone,
        glass: after.ingots?.glass, iron: after.ingots?.iron,
        carried: material === 'saw' ? after.autonomousNpc?.equipment?.saw : after.autonomousNpc?.inventory?.[material],
      };
    }).toEqual({
      wood: before.resources.wood - (material === 'wood' ? 1 : material === 'saw' ? 2 : 0),
      stone: before.resources.stone - (material === 'stone' ? 1 : 0),
      glass: (before.ingots?.glass ?? 0) - (material === 'glass' ? 1 : 0),
      iron: (before.ingots?.iron ?? 0) - (material === 'saw' ? 2 : 0),
      carried: material === 'saw' ? true : (before.autonomousNpc?.inventory?.[material] ?? 0) + 1,
    });
  }
}

async function paidStage(page: Page, stage: number) {
  await expect.poll(async () => (await live(page)).autonomousNpc.homeBuild?.stage, { timeout: 75_000 }).toBe(stage);
  await expect.poll(async () => (await livingDatabase(page)).autonomousNpc?.homeBuild?.stage).toBe(stage);
  const saved = await livingDatabase(page);
  const pieces = saved.structures!.filter(piece => piece.id.startsWith('npc-home:aino:'));
  expect(pieces.map(piece => piece.kind)).toEqual(kinds.slice(0, stage));
  expect(pieces.filter(piece => piece.owner !== undefined)).toEqual([
    expect.objectContaining({ kind: 'stoneFloor', owner: 'aino' }),
  ]);
  expect(saved.autonomousNpc?.inventory).toMatchObject({ wood: 0, stone: 0 });
  return saved;
}

function controlledHouse(prefix: string, x: number, y: number, z: number): StructuralPiece[] {
  const p = (id: string, kind: StructuralPiece['kind'], dx: number, dz: number, rotation: 0 | 1 = 0): StructuralPiece => ({
    id: `${prefix}-${id}`, kind, x: x + dx, y, z: z + dz, rotation, level: 0, open: false,
    ...(kind === 'floor' ? { owner: 'player' as const } : {}),
  });
  return [p('floor', 'floor', 0, 0), p('roof', 'roof', 0, 0), p('back', 'wall', 0, -1),
    p('left', 'wall', -1, 0, 1), p('right', 'wall', 1, 0, 1), p('frame', 'doorframe', 0, 1), p('door', 'door', 0, 1)];
}

test('an invited NPC crosses a closed interior door and uses it again to leave after Continue', { tag: ['@npc', '@save'] }, async ({ page }, info) => {
  test.setTimeout(150_000);
  const { save, site } = await prepare(page);
  const outer = controlledHouse('entry', site.x, site.y, site.z).filter(piece => piece.id !== 'entry-back');
  const inner = controlledHouse('guest', site.x, site.y, site.z - 2);
  const invitation = inner.find(piece => piece.id === 'guest-floor')!;
  invitation.shelterGuest = { workerId: 'aino', shelteredSeconds: 0 };
  save.structures = [...outer, ...inner, ...controlledHouse('observer', site.x + 8, site.observerY, site.z)];
  save.player = { x: site.x + 8, y: site.observerY + 0.18, z: site.z };
  save.calendar.minute = 270;
  delete save.autonomousNpc!.order;
  await loadLivingFixture(page, save);
  await ready(page);
  const doors = ['entry-door', 'guest-door'];
  const seen = new Set<string>();
  const closed = async () => {
    const data = await livingDatabase(page);
    for (const piece of data.structures ?? []) if (piece.open && doors.includes(piece.id)) seen.add(piece.id);
    return doors.every(id => data.structures?.find(piece => piece.id === id)?.open === false);
  };
  await expect.poll(async () => await closed() && distance((await live(page)).autonomousNpc, invitation) < 0.5,
    { timeout: 55_000, intervals: [120] }).toBe(true);
  expect([...seen].sort()).toEqual(doors);
  if (captureScreenshots) await page.screenshot({ path: info.outputPath('guest-second-room.png') });

  const dawn = await saveLivingGame(page);
  dawn.calendar.minute = 500;
  seen.clear();
  await loadLivingFixture(page, dawn);
  await ready(page);
  await expect.poll(async () => await closed() && (await live(page)).autonomousNpc.z > site.z + 2.4,
    { timeout: 55_000, intervals: [120] }).toBe(true);
  expect([...seen].sort()).toEqual(doors);
});

for (const layout of layouts) {
  test(`NPC paid home construction, real supply debit and reload: ${layout.name}`,
    { tag: ['@npc', '@construction', '@save'] }, async ({ browser }, testInfo) => {
      test.setTimeout(360_000);
      const context = await browser.newContext({
        viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch,
      });
      const page = await context.newPage();
      try {
        const { save, site } = await prepare(page);
        // An empty approved reservation only. Every structural piece must be
        // created by the actual game builder after paid UI supply transfers.
        save.autonomousNpc!.homeBuild = {
          version: 1, site: { x: site.x, y: site.y, z: site.z }, stage: 0, workSeconds: 0,
        };
        await loadLivingFixture(page, save);
        await ready(page);
        expect((await livingDatabase(page)).structures).toEqual([]);
        await openWorker(page, layout);
        await expect(page.locator('#workerSupplies')).toBeVisible();
        await give(page, layout, 'saw');
        await expect(page.locator('[data-worker-supply="saw"]')).toBeDisabled();
        await give(page, layout, 'stone', 4);
        await give(page, layout, 'wood', 2);
        expect((await livingDatabase(page)).autonomousNpc!.inventory).toMatchObject({ stone: 4, wood: 2 });
        await press(page, layout, '[data-aino-order="work"]');
        await press(page, layout, '#closeAino');
        await paidStage(page, 2);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('paid-floor-and-first-wall.png') });

        await openWorker(page, layout);
        await press(page, layout, '[data-aino-order="stay"]');
        await give(page, layout, 'wood', 6);
        await press(page, layout, '[data-aino-order="work"]');
        await press(page, layout, '#closeAino');
        await paidStage(page, 5);
        const partial = await saveLivingGame(page); // A real partial-progress save, not edited progress.
        expect(partial.autonomousNpc?.homeBuild?.stage).toBe(5);
        await loadLivingFixture(page, partial);
        await ready(page);
        await openWorker(page, layout);
        await press(page, layout, '[data-aino-order="stay"]');
        await give(page, layout, 'wood', 5);
        await give(page, layout, 'glass');
        await press(page, layout, '[data-aino-order="work"]');
        await press(page, layout, '#closeAino');
        const complete = await paidStage(page, 8);
        expect(complete.resources).toMatchObject({ wood: 0, stone: 0 });
        expect(complete.ingots).toMatchObject({ iron: 0, glass: 0 });
        expect(complete.autonomousNpc?.equipment?.saw).toBe(true);
        expect(complete.autonomousNpc?.inventory?.glass).toBe(0);
        expect(complete.structures).toHaveLength(8);
        expect(complete.depleted).toEqual(save.depleted);
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('paid-complete-owned-home.png') });

        const built = await saveLivingGame(page);
        // Change only the controlled calendar boundary. The built pieces,
        // ownership, spent stocks and actual worker position are not fabricated.
        built.calendar = { ...built.calendar, minute: 270, speed: 0.5 };
        await loadLivingFixture(page, built);
        await ready(page);
        await expect.poll(async () => {
          const current = await livingDatabase(page);
          const worker = (await live(page)).autonomousNpc;
          return current.structures?.find(piece => piece.kind === 'door')?.open === false
            && distance(worker, site) < 0.8;
        }, { timeout: 75_000, intervals: [200] }).toBe(true);
        const saved = await saveLivingGame(page);
        expect(saved.structures?.find(piece => piece.kind === 'door')?.open).toBe(false);
        expect(saved.structures?.find(piece => piece.kind === 'stoneFloor')?.owner).toBe('aino');
        expect(saved.autonomousNpc?.activity).toBe('sheltering');
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('builder-safe-inside-owned-home.png') });
        await loadLivingFixture(page, saved);
        await ready(page);
        const reloaded = await saveLivingGame(page);
        expect(reloaded.structures).toEqual(saved.structures);
        expect(reloaded.autonomousNpc?.homeBuild).toEqual(saved.autonomousNpc?.homeBuild);
        expect(reloaded.autonomousNpc?.equipment).toEqual(saved.autonomousNpc?.equipment);
        expect(reloaded.resources).toMatchObject({ wood: 0, stone: 0 });
        expect(reloaded.ingots).toMatchObject({ iron: 0, glass: 0 });
      } finally { await context.close(); }
    });

  test(`NPC non-follower Residence invitation, safe door entry and overnight trust: ${layout.name}`,
    { tag: ['@npc', '@ownership', '@save'] }, async ({ browser }, testInfo) => {
      test.setTimeout(420_000);
      const context = await browser.newContext({
        viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch,
      });
      const page = await context.newPage();
      try {
        const { save, site } = await prepare(page);
        save.calendar = { day: 15, minute: 270, speed: 0.5 };
        save.player = { x: site.x, y: site.y + 0.18, z: site.z };
        delete save.autonomousNpc!.order;
        save.autonomousNpc!.z = site.z + 4;
        save.structures = [
          ...controlledHouse('guest', site.x, site.y, site.z),
          ...controlledHouse('observer', site.x + 8, site.observerY, site.z),
        ];
        await loadLivingFixture(page, save);
        await ready(page);
        await residence(page, layout);
        await expect(page.locator('#residenceStatus')).toHaveText('Owner: Survivor');
        await expect(page.locator('#residenceSecurity')).toHaveText('Shell: Closed');
        await press(page, layout, '#residenceGuests [data-guest="aino"]');
        await expect(page.locator('#residenceGuestStatus')).toContainText('Aino');
        await expect.poll(async () => (await livingDatabase(page)).structures?.find(piece => piece.id === 'guest-floor')
          ?.shelterGuest?.workerId).toBe('aino');
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('real-residence-invitation.png') });
        await press(page, layout, '#closeResidence');

        // Relocate only the observing player at this controlled fixture boundary,
        // leaving the actual guest outside and the real invitation untouched.
        // A separate closed home avoids occupying the guest's arrival/swing space.
        const invited = await saveLivingGame(page);
        expect(invited.structures?.find(piece => piece.id === 'guest-door')?.open).toBe(false);
        expect(invited.autonomousNpc!.z).toBeGreaterThan(site.z + 2.5);
        invited.version = 11;
        delete invited.planetPositions;
        invited.player = { x: site.x + 8, y: site.observerY + 0.18, z: site.z };
        await loadLivingFixture(page, invited);
        await ready(page);
        let sawOpen = false;
        const samples: Array<{ x: number; z: number }> = [];
        await expect.poll(async () => {
          const saved = await livingDatabase(page);
          const actor = (await live(page)).autonomousNpc;
          const door = saved.structures?.find(piece => piece.id === 'guest-door');
          sawOpen ||= door?.open === true;
          samples.push({ x: actor.x, z: actor.z });
          return JSON.stringify({ arrived: sawOpen && door?.open === false && distance(actor, site) < 0.8,
            sawOpen, actor, site: { x: site.x, y: site.y, z: site.z }, door,
            guest: (await live(page)).shelterGuests });
        }, { timeout: 75_000, intervals: [100, 200, 300] }).toMatch(/^\{"arrived":true,/);
        expect(sawOpen, 'An actual saved open-door transition must precede safe arrival').toBe(true);
        expect(samples.some(point => Math.abs(point.x - site.x) < 0.25
          && Math.abs(point.z - (site.z + 1)) < 0.35), 'Guest must cross the actual doorway, not a side wall').toBe(true);
        expect(samples.every(point => point.x > site.x - 0.7 && point.x < site.x + 0.7)).toBe(true);

        // No fake timer/frame acceleration: first earn the full 120 active
        // sheltered seconds. Calendar speed is raised through UI only afterwards.
        await expect.poll(async () => (await live(page)).shelterGuests.find(guest => guest.floorId === 'guest-floor')
          ?.shelteredSeconds, { timeout: 240_000, intervals: [1000] }).toBe(120);
        const sheltered = await saveLivingGame(page);
        expect(sheltered.structures?.find(piece => piece.id === 'guest-door')?.open).toBe(false);
        expect(sheltered.autonomousNpc?.order).toBeUndefined();
        expect(sheltered.autonomousNpc?.trust).toBe(30);
        expect(sheltered.structures?.find(piece => piece.id === 'guest-floor')?.shelterGuest?.welcomed).toBeUndefined();
        await page.locator('#gameSpeed').fill('8');
        await press(page, layout, '#resumeGame');
        await expect.poll(async () => (await livingDatabase(page)).structures?.find(piece => piece.id === 'guest-floor')
          ?.shelterGuest?.welcomed, { timeout: 45_000, intervals: [500] }).toBe(true);
        await expect.poll(async () => {
          const current = await live(page);
          const saved = await livingDatabase(page);
          return distance(current.autonomousNpc, site) > 2.5
            && saved.structures?.find(piece => piece.id === 'guest-door')?.open === false;
        }, { timeout: 30_000 }).toBe(true);
        const welcomed = await saveLivingGame(page);
        expect(welcomed.autonomousNpc?.trust).toBe(70);
        expect(welcomed.autonomousNpc?.order).toBeUndefined();
        expect(welcomed.structures?.find(piece => piece.id === 'guest-floor')?.owner).toBe('player');
        expect(welcomed.structures?.find(piece => piece.id === 'guest-door')?.open).toBe(false);
        expect(welcomed.structures?.map(piece => ({ id: piece.id, kind: piece.kind })))
          .toEqual(save.structures.map(piece => ({ id: piece.id, kind: piece.kind })));
        if (captureScreenshots) await page.screenshot({ path: testInfo.outputPath('overnight-trust-earned-at-dawn.png') });
        await loadLivingFixture(page, welcomed);
        await ready(page);
        const reloaded = await saveLivingGame(page);
        expect(reloaded.autonomousNpc?.trust).toBe(70);
        expect(reloaded.autonomousNpc?.order).toBeUndefined();
        expect(reloaded.structures?.find(piece => piece.id === 'guest-floor')?.shelterGuest)
          .toEqual(welcomed.structures?.find(piece => piece.id === 'guest-floor')?.shelterGuest);
      } finally { await context.close(); }
    });
}
