import { expect, test } from '@playwright/test';
import { findLivingSite, livingDatabase, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';
import type { BodyDebugState } from '../src/systems/wildlife/bodies';

const stalkerCandidate = process.env.NEWDAWN_STALKER_REVIEW;
if (stalkerCandidate) test.beforeEach(async ({ page }) => {
  await page.route('**/assets/aliens/reclaimed-stalker-lod.glb', route =>
    route.fulfill({ path: stalkerCandidate, contentType: 'model/gltf-binary' }));
});

for (const variant of ['stalker', 'giant'] as const) test(`a defeated ${variant} collapses before leaving the scene`, { tag: '@aliens' }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
  save.player = { x, y, z };
  save.depleted = depleted;
  save.tools = [...new Set([...save.tools, 'axe' as const])];
  save.selectedWeapon = 'axe';
  save.npc = { x: x + 80, z: z + 80 };
  save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
  [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
    if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
  });
  await loadLivingFixture(page, save);
  const state = () => page.evaluate(() => (window as Window & { __newDawnState(): {
    health: number; attackCooldown: number; bodies: BodyDebugState[];
    enemies: Array<{ variant: string; health: number; authoredAnimation: string }>;
  } }).__newDawnState());
  const enemy = async () => (await state()).enemies.find(entry => entry.variant === variant);
  await page.evaluate(({ x, z, variant }) => {
    const game = window as Window & {
      __newDawnSpawnEnemy(kind: string, x: number, z: number, variant: string): void;
      __newDawnState(): { player: { yaw: number } };
    };
    const yaw = game.__newDawnState().player.yaw + (variant === 'giant' ? -Math.PI / 5 : Math.PI / 5);
    game.__newDawnSpawnEnemy('alien', x + Math.sin(yaw) * 1.5, z + Math.cos(yaw) * 1.5, variant);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x, z, variant });
  await expect.poll(async () => (await enemy())?.authoredAnimation).toMatch(/idle|attack|run/);
  const initialHealth = variant === 'giant' ? 18 : 7;
  for (let health = initialHealth - 2; health > 0; health -= 2) {
    await expect.poll(async () => (await state()).attackCooldown).toBe(0);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await enemy())?.health).toBe(health);
  }
  await expect.poll(async () => (await state()).attackCooldown).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(enemy).toMatchObject({ health: initialHealth % 2 ? -1 : 0, authoredAnimation: 'death' });
  const healthOnDefeat = (await state()).health;
  if (captureScreenshots) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath(`${variant}-collapse.png`) });
  }
  await expect.poll(enemy).toBeUndefined();
  await expect.poll(async () => (await livingDatabase(page)).bodies?.some(body => body.kind === 'alien' && body.variant === variant))
    .toBe(true);
  expect((await state()).health).toBe(healthOnDefeat);
  const remains = (await livingDatabase(page)).bodies!.find(body => body.kind === 'alien' && body.variant === variant)!;
  const settled = async () => (await state()).bodies.find(body => body.id === remains.id);
  await expect.poll(settled, { timeout: 12000 }).toMatchObject({
    authored: true, articulated: true, visible: true, falling: false, ragdoll: { sleeping: true },
  });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${variant}-settled.png`) });
  expect((await saveLivingGame(page)).bodies?.find(body => body.id === remains.id)?.ragdoll?.sleeping).toBe(true);
  await page.reload();
  await page.locator('#continueGame').click();
  await expect.poll(settled, { timeout: 12000 }).toMatchObject({
    authored: true, articulated: true, visible: true, falling: false, ragdoll: { sleeping: true },
  });
});

for (const variant of ['stalker', 'giant'] as const) test(`a ${variant} hunts resting wildlife and leaves a persisted carcass`, { tag: ['@aliens'] }, async ({ page }, info) => {
  const save = await startLivingFixture(page);
  const { x, z, heights, depleted } = await findLivingSite(page, save);
  save.player = { x: x + 11, y: heights[2], z };
  save.structures = [{ id: 'screen', kind: 'wall', x: x + 7, z, y: heights[2], level: 0, rotation: 1, open: false }];
  save.wildlife = [{ id: 'rabbit-99', species: 'rabbit', x: x + 5.2, z, homeX: x + 5.2, homeZ: z,
    heading: 0, health: 1, behavior: 'rest', decisionTimer: 10, attackTimer: 0, decisions: 0 }];
  const preyId = variant === 'giant' ? 'cow-99' : 'rabbit-99';
  if (variant === 'giant') save.wildlife.push({ id: preyId, species: 'cow', x: x + 6, z, homeX: x + 6, homeZ: z,
    heading: 0, health: 4, behavior: 'rest', decisionTimer: 10, attackTimer: 0, decisions: 0 });
  save.depleted = depleted;
  save.npc = { x: x + 80, z: z + 80 };
  save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
  [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
    if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
  });
  await loadLivingFixture(page, save);
  await page.evaluate(({ x, z, variant }) => {
    (window as Window & { __newDawnSpawnEnemy(kind: string, x: number, z: number, variant: string): void })
      .__newDawnSpawnEnemy('alien', x, z, variant);
  }, { x, z, variant });
  const enemy = () => page.evaluate(variant => (window as Window & { __newDawnState(): {
    enemies: Array<{ variant: string; authoredAnimation: string; target: string }>;
  } }).__newDawnState().enemies.find(entry => entry.variant === variant), variant);
  await expect.poll(enemy).toMatchObject({ authoredAnimation: variant === 'stalker' ? 'stalk' : 'run', target: `animal:${preyId}` });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${variant}-approach.png`) });
  const prey = async () => (await livingDatabase(page)).wildlife?.find(animal => animal.id === preyId);
  await expect.poll(prey, { timeout: 10000 }).toMatchObject({ health: 0, carcassAge: expect.any(Number) });
  if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${variant}-prey.png`) });
  await page.reload();
  await page.locator('#continueGame').click();
  await expect(page.locator('#pauseButton')).toBeVisible();
  expect(await prey()).toMatchObject({ health: 0, carcassAge: expect.any(Number) });
  if (variant === 'giant') expect((await livingDatabase(page)).wildlife?.find(animal => animal.id === 'rabbit-99')?.health).toBe(1);
});

for (const cover of ['stalker', 'giant', 'undead', 'giant-shelter'] as const) {
  const standalone = cover === 'giant-shelter';
  const variant = standalone ? 'giant' : cover;
  test(standalone ? 'a combat giant cannot breach a stone-cost standalone shelter'
    : `a ${variant} breaches cover after a visible windup`, { tag: ['@aliens', '@construction'] }, async ({ page }, info) => {
    const save = await startLivingFixture(page);
    const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
    save.player = { x, y, z };
    if (standalone) save.buildings = [{ id: 'target-shelter', kind: 'shelter', x: x + 2.8, z, y, rotation: 0, damage: 56 }];
    else save.structures = [{ id: 'target', kind: 'wall', x: x + 1, z, y, level: 0, rotation: 1, open: false }];
    const savedCover = async () => {
      const current = await livingDatabase(page);
      return standalone ? current.buildings : current.structures;
    };
    save.depleted = depleted;
    save.npc = { x: x + 80, z: z + 80 };
    save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
    [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
      if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
    });
    await loadLivingFixture(page, save);
    const state = () => page.evaluate(() => (window as Window & { __newDawnState(): {
      health: number; player: { yaw: number };
      enemies: Array<{ x: number; kind: string; variant: string; authoredAnimation: string; awareness: { mode: string } }>;
    } }).__newDawnState());
    const { health, player } = await state();
    await page.evaluate(({ x, z, variant, standalone }) => {
      (window as Window & { __newDawnSpawnEnemy(kind: string, x: number, z: number, variant?: string): void })
        .__newDawnSpawnEnemy(variant === 'undead' ? 'undead' : 'alien', x + (standalone ? 6.1 : 2.43), z, variant === 'undead' ? undefined : variant);
    }, { x, z, variant, standalone });
    const enemy = async () => (await state()).enemies.find(entry => variant === 'undead' ? entry.kind === 'undead' : entry.variant === variant);
    if (variant !== 'undead') await expect.poll(async () => (await enemy())?.authoredAnimation).toBe('idle');
    const move = Math.abs(Math.sin(player.yaw)) > Math.abs(Math.cos(player.yaw))
      ? Math.sin(player.yaw) > 0 ? 'w' : 's'
      : Math.cos(player.yaw) > 0 ? 'd' : 'a';
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    if (variant !== 'undead') await page.evaluate(variant => {
      type Enemy = { variant: string; authoredAnimation: string; breachWindup: { damage: number | null } | null };
      const debug = window as Window & { __newDawnState(): { enemies: Enemy[] }; breachSample?: Enemy };
      const deadline = performance.now() + 8000;
      function sample() {
        const enemy = debug.__newDawnState().enemies.find(entry => entry.variant === variant);
        if (enemy?.authoredAnimation === 'attack' && enemy.breachWindup) debug.breachSample = enemy;
        else if (performance.now() < deadline) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }, variant);
    await page.keyboard.down('Shift');
    await page.keyboard.down(move);
    try {
      await expect.poll(async () => (await enemy())?.awareness.mode).not.toBe('calm');
    } finally {
      await page.keyboard.up(move);
      await page.keyboard.up('Shift');
    }

    if (standalone) {
      await page.waitForTimeout(3600);
      expect(await savedCover()).toMatchObject([{ id: 'target-shelter', damage: 56 }]);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('durable-shelter.png') });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      expect(await savedCover()).toMatchObject([{ id: 'target-shelter', damage: 56 }]);
      return;
    }

    if (variant === 'undead') {
      await expect.poll(async () => (await livingDatabase(page)).structures?.[0]?.damage).toBe(18);
      expect((await state()).health).toBe(health);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath('humanoid-wall-damage.png') });
      await page.reload();
      await page.locator('#continueGame').click();
      await expect(page.locator('#pauseButton')).toBeVisible();
      expect((await livingDatabase(page)).structures?.[0]?.damage).toBe(18);
      return;
    }

    await expect.poll(() => page.evaluate(() => (window as Window & { breachSample?: {
      authoredAnimation: string; breachWindup: { damage: number | null };
    } }).breachSample)).toMatchObject({ authoredAnimation: 'attack', breachWindup: { damage: standalone ? 56 : null } });
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('breach-windup.png') });
    await expect.poll(async () => (await savedCover())?.[0]?.damage).toBe(standalone ? 78 : variant === 'giant' ? 66 : 34);
    expect((await state()).health).toBe(health);
    await expect.poll(savedCover, { timeout: 10000 }).toEqual([]);
    await expect.poll(async () => (await enemy())?.x, { timeout: 8000 }).toBeLessThan(x + 2.15);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('breach-open.png') });
    await page.reload();
    await page.locator('#continueGame').click();
    await expect(page.locator('#pauseButton')).toBeVisible();
    expect(await savedCover()).toEqual([]);
  });
}

test('a stalker sees a still player through glazing without attacking through it', { tag: ['@aliens', '@construction'] },
  async ({ page }, info) => {
    const save = await startLivingFixture(page);
    const { x, z, heights: [y], depleted } = await findLivingSite(page, save);
    save.player = { x: x + 0.2, y, z };
    save.depleted = depleted;
    save.npc = { x: x + 80, z: z + 80 };
    save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
    [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
      if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
    });
    save.structures = (['windowframe', 'window'] as const).map((kind, i) => ({
      id: `glazing-${i}`, kind, x, y, z: z - 1, rotation: 0, level: 0, open: false,
    }));
    await loadLivingFixture(page, save);
    const state = () => page.evaluate(() => (window as Window & { __newDawnState(): {
      health: number; enemies: Array<{ variant: string; awareness: { mode: string } }>;
    } }).__newDawnState());
    const health = (await state()).health;
    await page.evaluate(({ x, z }) => (window as Window & {
      __newDawnSpawnEnemy(kind: string, x: number, z: number, variant: string): void;
    }).__newDawnSpawnEnemy('alien', x + 0.2, z - 1.8, 'stalker'), { x, z });
    await expect.poll(async () => (await state()).enemies.find(enemy => enemy.variant === 'stalker')?.awareness.mode)
      .toBe('chasing');
    await page.waitForTimeout(1200);
    expect((await state()).health).toBe(health);
    expect((await livingDatabase(page)).structures).toEqual(save.structures);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath('glazing-detection.png') });
  });
