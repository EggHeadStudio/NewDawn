import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { BodyDebugState, BodyState } from '../src/systems/wildlife/bodies';
import type { StructuralPiece } from '../src/construction';
import type { SaveData } from '../src/save';
import { findLivingSite, loadLivingFixture, saveLivingGame, startLivingFixture } from './living-world-fixture';
import { captureScreenshots } from './screenshot-policy';

// Pending serial execution by the parent AFTER source freeze. These are real
// Interact/drop and demolition journeys, not debug mutations of live physics.
type Point = { x: number; y: number; z: number };
type Surface = 'floor' | 'stairs' | 'wall';
type Box = { name: Surface; min: Point; max: Point };
type Debug = {
  bodies: BodyDebugState[];
  player: Point;
  cameraAngle: number;
  removal: { active: boolean; target: string | null };
  autonomousNpc: { authored: boolean } | null;
  characterVisual: { authored: boolean };
};
const state = (page: Page) => page.evaluate(() => (window as unknown as { __newDawnState(): Debug }).__newDawnState());
const body = async (page: Page, id: string) => (await state(page)).bodies.find(b => b.id === id)!;
const worldPoints = (b: BodyState) => Array.from({ length: 16 }, (_, i) => ({
  x: b.x + b.ragdoll!.points[i * 3], y: b.y + b.ragdoll!.points[i * 3 + 1], z: b.z + b.ragdoll!.points[i * 3 + 2],
}));

async function fixture(page: Page, kind: BodyState['kind'], surface: Surface) {
  const save = await startLivingFixture(page);
  // Match findLivingSite's legacy World sampling profile exactly.
  delete save.highlandTerrain;
  const site = await findLivingSite(page, save);
  const x = site.x + 4, z = site.z, floorY = site.heights[1] + 2.4;
  const floors: StructuralPiece[] = [-4, -2, 0, 2, 4].flatMap(dx => [-4, -2, 0, 2, 4].map(dz => ({
    id: `corpse-floor:${dx}:${dz}`, kind: 'floor', x: x + dx, z: z + dz, y: floorY, level: 1,
    rotation: 0, open: false, owner: 'player',
  })));
  const boxes: Box[] = floors.map(p => ({ name: 'floor',
    min: { x: p.x - 0.98, y: p.y, z: p.z - 0.98 }, max: { x: p.x + 0.98, y: p.y + 0.18, z: p.z + 0.98 } }));
  save.structures = floors;
  const player: Point = { x: x + (surface === 'wall' ? -0.45 : 0), y: floorY + 0.18, z };
  save.player = player;
  if (surface === 'stairs') {
    const stairs: StructuralPiece = { id: 'corpse-stairs', kind: 'stairs', x, z: z - 2, y: floorY + 0.18,
      level: 1, rotation: 2, open: false };
    save.structures.push(stairs);
    // The restored actor faces diagonally: its actual shoulder lies to +X.
    // Face the low end toward the release, rather than dropping beside the
    // flight or starting the carried anatomy inside its tall end.
    player.x -= 0.55; player.z -= 0.9;
    for (let i = 0; i < 8; i++) boxes.push({ name: 'stairs',
      min: { x: x - 0.9, y: stairs.y, z: stairs.z + 0.75 - i * 0.25 },
      max: { x: x + 0.9, y: stairs.y + (i + 1) * 0.3, z: stairs.z + 1 - i * 0.25 } });
  }
  if (surface === 'wall') {
    player.x = x + 0.45;
    const wall: StructuralPiece = { id: 'corpse-wall', kind: 'wall', x: x + 1, z, y: floorY + 0.18,
      level: 1, rotation: 1, open: false };
    save.structures.push(wall);
    boxes.push({ name: 'wall', min: { x: wall.x - 0.08, y: wall.y, z: wall.z - 0.98 },
      max: { x: wall.x + 0.08, y: wall.y + 2.3, z: wall.z + 0.98 } });
  }
  save.depleted = site.depleted;
  save.npc = { x: x + 80, z: z + 80 };
  save.vehicle = { ...save.vehicle, x: x + 85, z: z + 85 };
  save.torch = { crafted: false, equipped: false, lit: false };
  [save.autonomousNpc, save.secondSurvivor, ...(save.additionalWorkers ?? [])].forEach((worker, i) => {
    if (worker) Object.assign(worker, { x: x + 90 + i * 3, z: z + 90, order: 'stay' });
  });
  const worker = kind === 'human' ? save.autonomousNpc : undefined;
  if (kind === 'human') expect(worker, 'Fixture requires the real worker identity and loot record').toBeDefined();
  if (worker) Object.assign(worker, { ...player, health: 0, inventory: { food: 1, water: 2 } });
  const id = worker ? `worker:${worker.id}` : 'body:1';
  save.bodies = [{ id, kind, ...(worker ? { workerId: worker.id } : { variant: 'small' as const }),
    ...player, yaw: 0, age: 0, carried: true }];
  await loadLivingFixture(page, save);
  await page.locator('#pauseButton').click();
  await page.locator('#cameraFollow').uncheck();
  await page.locator('#resumeGame').click();
  await expect(page.locator('#actionB span')).toHaveText('Drop body');
  await expect.poll(async () => (await state(page)).characterVisual.authored, { timeout: 12000 }).toBe(true);
  if (worker) await expect.poll(async () => (await state(page)).autonomousNpc?.authored).toBe(true);
  await expect.poll(async () => (await body(page, id))?.authored, { timeout: 12000 }).toBe(true);
  await expect.poll(async () => (await body(page, id)).pose?.pitch ?? 0).toBeGreaterThan(1.6);
  return { save, id, floors, boxes, x, z, floorY, clearance: { x: player.x - 2, z: player.z } };
}

/** Observe actual frames during release, using independent rendered box bounds
 * rather than asking bodyWorldContact to validate its own collision results. */
async function dropAndObserve(page: Page, id: string, boxes: Box[], info: TestInfo,
  clearance: { x: number; z: number }) {
  const observation = page.evaluate(async ({ id, boxes }) => {
    const debug = window as unknown as { __newDawnState(): Debug };
    let first: BodyDebugState | undefined, settled: BodyDebugState | undefined, releasedAt = 0;
    let maxPenetration = 0, samples = 0, invalidPose: string | undefined;
    const touched = { floor: false, stairs: false, wall: false };
    const earlyTouched = { floor: false, stairs: false, wall: false };
    const nearestSeparation = { floor: 999, stairs: 999, wall: 999 };
    let settledSupport: { floor: boolean; stairs: boolean } | undefined;
    const frames: Array<{ at: number; player: Point; sleeping: boolean; nearest: typeof nearestSeparation }> = [];
    let releasePlayer: Point | undefined;
    let peakPenetration: { at: number; joint: number; box: Box; point: Point; separation: number } | undefined;
    const started = performance.now();
    while (performance.now() - started < 12000) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const current = debug.__newDawnState(), b = current.bodies.find(b => b.id === id);
      if (!b || b.carried || !b.ragdoll) continue;
      if (!first) { first = b; releasedAt = performance.now(); releasePlayer = current.player; }
      if (b.ragdoll.points.length !== 48 || !b.ragdoll.points.every(Number.isFinite)) {
        invalidPose = 'Invalid live articulated pose'; break;
      }
      const local = b.ragdoll.points;
      const scale = Math.max(0.35, Math.min(3, Math.hypot(local[0] - local[6], local[1] - local[7], local[2] - local[8]) / 0.65));
      const radii = [0.17, 0.2, 0.09, 0.16, 0.1, 0.075, 0.09, 0.1, 0.075, 0.09, 0.12, 0.1, 0.13, 0.12, 0.1, 0.13];
      // The carried pose can initially overlap the wall/player. Inspect resolved
      // physics frames, not that inherited kinematic pose.
      const at = performance.now() - releasedAt, resolved = at >= 250;
      const nearest = { floor: 999, stairs: 999, wall: 999 };
      const supporting = { floor: false, stairs: false };
      if (resolved) samples++;
      for (let i = 0; i < 16; i++) {
        const p = { x: b.x + local[i * 3], y: b.y + local[i * 3 + 1], z: b.z + local[i * 3 + 2] };
        for (const box of boxes) {
          const separation = Math.hypot(
            Math.max(box.min.x - p.x, 0, p.x - box.max.x),
            Math.max(box.min.y - p.y, 0, p.y - box.max.y),
            Math.max(box.min.z - p.z, 0, p.z - box.max.z)) - radii[i] * scale;
          nearest[box.name] = Math.min(nearest[box.name], Math.abs(separation));
          if (resolved) {
            nearestSeparation[box.name] = Math.min(nearestSeparation[box.name], Math.abs(separation));
            if (-separation > maxPenetration) {
              maxPenetration = -separation;
              peakPenetration = { at, joint: i, box, point: p, separation };
            }
            if (Math.abs(separation) < 0.07) touched[box.name] = true;
            if (box.name !== 'wall') {
              const dy = p.y - box.max.y, radius = radii[i] * scale;
              const topSeparation = Math.hypot(
                Math.max(box.min.x - p.x, 0, p.x - box.max.x), dy,
                Math.max(box.min.z - p.z, 0, p.z - box.max.z)) - radius;
              if (dy > radius * 0.5 && Math.abs(topSeparation) < 0.07) supporting[box.name] = true;
            }
          } else if (Math.abs(separation) < 0.07) earlyTouched[box.name] = true;
        }
      }
      if (frames.length < 121 && (!frames.length || at - frames[frames.length - 1].at >= 100)) {
        frames.push({ at, player: current.player, sleeping: b.ragdoll.sleeping, nearest });
      }
      if (b.ragdoll.sleeping && samples > 0) { settled = b; settledSupport = supporting; break; }
    }
    return { first, settled, touched, earlyTouched, maxPenetration, peakPenetration, samples,
      invalidPose, releasePlayer, finalPlayer: debug.__newDawnState().player, nearestSeparation, settledSupport, frames };
  }, { id, boxes });
  // Observe and drive input concurrently; no injected live-world mutation.
  let inputError: string | undefined;
  const [evidence] = await Promise.all([observation, (async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('e');
    await expect(page.locator('#toast')).toHaveText('Body dropped');
    // Leave the actual shoulder release site. A stationary living capsule can
    // legitimately support a corpse, especially in the narrow wall gap.
    await walkTo(page, clearance);
  })().catch(error => { inputError = String(error); })]);
  // Preserve evidence even when settling, input, or subsequent contact checks fail.
  await info.attach('joint-contact-evidence', {
    body: JSON.stringify({ ...evidence, boxes, clearance, inputError }), contentType: 'application/json',
  });
  expect(inputError).toBeUndefined();
  expect(evidence.invalidPose).toBeUndefined();
  expect(evidence.first, 'A real articulated shoulder release must be observed').toBeDefined();
  expect(evidence.settled, 'Dropped articulated body must settle within 12 seconds').toBeDefined();
  return { ...evidence, first: evidence.first!, settled: evidence.settled! };
}

async function walkTo(page: Page, target: { x: number; z: number }) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let attempt = 0; attempt < 60; attempt++) {
    const current = await state(page);
    const dx = target.x - current.player.x, dz = target.z - current.player.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.25) return;
    const x = dx * Math.cos(current.cameraAngle) - dz * Math.sin(current.cameraAngle);
    const z = dx * Math.sin(current.cameraAngle) + dz * Math.cos(current.cameraAngle);
    const largest = Math.max(Math.abs(x), Math.abs(z));
    const keys = [...(Math.abs(x) > largest * 0.4 ? [x > 0 ? 'd' : 'a'] : []),
      ...(Math.abs(z) > largest * 0.4 ? [z > 0 ? 's' : 'w'] : [])];
    try {
      for (const key of keys) await page.keyboard.down(key);
      await page.waitForTimeout(Math.min(180, Math.max(40, distance * 100)));
    } finally { for (const key of keys) await page.keyboard.up(key); }
  }
  throw new Error('Could not walk clear of the corpse support before demolition');
}

async function removeFloor(page: Page, floor: StructuralPiece) {
  await page.locator('#toolHubButton').click();
  await page.locator('#toolHubRemove').click();
  await expect(page.locator('#removeToolbar')).toBeVisible();
  let point: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    point = await page.evaluate(floor => {
      const debug = window as unknown as { __newDawnState(): Debug; __newDawnProject(p: Point): { x: number; y: number } };
      const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
      const center = debug.__newDawnProject({ x: floor.x, y: floor.y + 0.18, z: floor.z });
      for (let radius = 0; radius <= 120; radius += 8) for (let dy = -radius; dy <= radius; dy += 8) for (let dx = -radius; dx <= radius; dx += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = center.x + dx, y = center.y + dy;
        if (x < 2 || y < 2 || x >= innerWidth - 2 || y >= innerHeight - 2 || document.elementFromPoint(x, y) !== canvas) continue;
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        if (debug.__newDawnState().removal.target === `piece:${floor.id}`) return { x, y };
      }
      return null;
    }, floor);
    return point !== null;
  }, { message: 'Aim at the exact supporting floor through the normal removal picker' }).toBe(true);
  await page.mouse.click(point!.x, point!.y);
}

test.use({ viewport: { width: 1280, height: 720 } });
for (const kind of ['human', 'alien'] as const) {
  for (const surface of ['floor', 'stairs', 'wall'] as const) {
    test(`dropped ${kind} has articulated ${surface} contacts`, { tag: ['@bodies', '@ragdoll-contacts'] }, async ({ page }, info) => {
      test.setTimeout(90000);
      const f = await fixture(page, kind, surface);
      const evidence = await dropAndObserve(page, f.id, f.boxes, info, f.clearance);
      expect(evidence.samples).toBeGreaterThan(0);
      expect(evidence.settled.ragdoll!.sleeping).toBe(true);
      // Stairs can support the entire corpse above the platform. Verify actual
      // upward support at rest, rather than incorrectly requiring it to fall off.
      expect(evidence.settledSupport?.[surface === 'stairs' ? 'stairs' : 'floor'],
        'The sleeping corpse must have an independently observed upward support').toBe(true);
      expect(evidence.touched[surface], `The ${surface} must actually participate in contact`).toBe(true);
      expect(evidence.maxPenetration, 'No resolved joint sphere may tunnel into the rendered contact boxes').toBeLessThan(0.08);
      const initial = worldPoints(evidence.first), final = worldPoints(evidence.settled);
      const distance = (points: Point[], a: number, b: number) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y, points[a].z - points[b].z);
      expect(Math.max(...[[6, 12], [9, 15], [3, 12]].map(([a, b]) =>
        Math.abs(distance(initial, a, b) - distance(final, a, b)))), 'Limb articulation must change, not only the root transform').toBeGreaterThan(0.035);
      if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${kind}-${surface}-contacts.png`) });
      const saved = await saveLivingGame(page);
      expect(saved.bodies).toHaveLength(1);
      expect(saved.bodies![0]).toMatchObject({ id: f.id, kind, ragdoll: { sleeping: true } });
      expect(saved.resources).toEqual(f.save.resources);
      expect(saved.structures).toEqual(f.save.structures);
      if (kind === 'human') expect(saved.autonomousNpc?.inventory).toEqual(f.save.autonomousNpc?.inventory);
      await page.reload(); await page.locator('#continueGame').click();
      await expect.poll(async () => {
        const b = await body(page, f.id);
        return !!b?.authored && b.articulated && b.visible && b.ragdoll?.sleeping;
      }, { timeout: 12000 }).toBe(true);
      const continued = await saveLivingGame(page);
      expect(continued.bodies).toHaveLength(1);
      expect(continued.bodies![0].id).toBe(f.id);
      expect(continued.bodies![0].ragdoll!.points).toHaveLength(48);
      if (kind === 'human') expect(continued.autonomousNpc?.inventory).toEqual(f.save.autonomousNpc?.inventory);
    });
  }

  test(`sleeping dropped ${kind} wakes when its real supporting floor is demolished`, { tag: ['@bodies', '@ragdoll-contacts'] }, async ({ page }, info) => {
    test.setTimeout(90000);
    const f = await fixture(page, kind, 'floor');
    await dropAndObserve(page, f.id, f.boxes, info, f.clearance);
    await walkTo(page, { x: f.x - 2, z: f.z - 2 });
    await expect.poll(async () => (await body(page, f.id))?.ragdoll?.sleeping, { timeout: 12000 }).toBe(true);
    const resting = await body(page, f.id), points = worldPoints(resting);
    const contacts = (floor: StructuralPiece) => points.filter(p => Math.abs(p.x - floor.x) < 0.98
      && Math.abs(p.z - floor.z) < 0.98 && p.y < floor.y + 0.45).length;
    const support = [...f.floors].sort((a, b) => contacts(b) - contacts(a))[0];
    expect(contacts(support), 'Select an observed physical support, not an arbitrary floor').toBeGreaterThan(1);
    await removeFloor(page, support);
    await expect.poll(async () => (await body(page, f.id))?.ragdoll?.sleeping, { timeout: 3000, intervals: [20, 40, 80] }).toBe(false);
    await expect.poll(async () => {
      const now = worldPoints(await body(page, f.id));
      return Math.max(...now.map((p, i) => points[i].y - p.y));
    }, { timeout: 12000 }).toBeGreaterThan(0.25);
    await expect.poll(async () => (await body(page, f.id))?.ragdoll?.sleeping, { timeout: 12000 }).toBe(true);
    if (captureScreenshots) await page.screenshot({ path: info.outputPath(`${kind}-removed-support.png`) });
    await page.evaluate(async () => { if (document.pointerLockElement) document.exitPointerLock(); });
    await page.locator('#removeExit').click();
    const saved = await saveLivingGame(page);
    expect(saved.structures!.some(p => p.id === support.id)).toBe(false);
    expect(saved.structures).toEqual(f.save.structures!.filter(p => p.id !== support.id));
    expect(saved.bodies).toHaveLength(1);
    expect(saved.bodies![0]).toMatchObject({ id: f.id, kind, ragdoll: { sleeping: true } });
    if (kind === 'human') expect(saved.autonomousNpc?.inventory).toEqual(f.save.autonomousNpc?.inventory);
    await page.reload(); await page.locator('#continueGame').click();
    await expect.poll(async () => {
      const b = await body(page, f.id);
      return !!b?.authored && b.articulated && b.visible && b.ragdoll?.sleeping;
    }, { timeout: 12000 }).toBe(true);
    const continued = await saveLivingGame(page);
    expect(continued.structures!.some(p => p.id === support.id)).toBe(false);
    expect(continued.structures).toEqual(saved.structures);
    expect(continued.bodies).toHaveLength(1);
    expect(continued.bodies![0].id).toBe(f.id);
    if (kind === 'human') expect(continued.autonomousNpc?.inventory).toEqual(f.save.autonomousNpc?.inventory);
  });
}
