import { describe, expect, it, vi } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { isStructuralPiece, pieceCosts, type StructuralPiece } from '../src/construction';
import { createNpcBuilderResources, type NpcBuilderSupply } from '../src/systems/npc/builder-resources';
import { createNpcHomeBuilder, npcBuilderCargo, type NpcHomeBuilderContext, type NpcHomeBuilderDependencies } from '../src/systems/npc/home-builder';
import { npcHomePlan } from '../src/systems/npc/home-plan';
import { findNpcHomeSite, npcHomeSiteProblem } from '../src/systems/npc/home-sites';
import { isNpcHomeBuildState } from '../src/systems/npc/home-state';
import { transferNpcBuilderSupply } from '../src/systems/npc/builder-transfer';
import { followAutonomousNpc, isAutonomousNpc, newAutonomousNpc, recruitAutonomousNpc, type WorkerState } from '../src/systems/npc/workers';

function fixture() {
  const worker = newAutonomousNpc(123, 8, 8);
  worker.y = 3;
  worker.homeBuild = { version: 1, site: { x: 0, y: 3, z: 0 }, stage: 0, workSeconds: 0 };
  const structures: StructuralPiece[] = [];
  const supplies: NpcBuilderSupply[] = [{ id: 'own', owner: 'aino', x: 8, y: 3, z: 8, stock: { wood: 30, stone: 12, glass: 2, saw: 1 } }];
  const world = {
    findNearest: vi.fn(() => undefined),
    resourcePosition: vi.fn(() => new Vector3(8, 3, 8)),
    resourceDistance: vi.fn(() => 0),
    treeHarvestState: vi.fn(() => undefined),
    workTree: vi.fn(() => undefined),
    gatherNearest: vi.fn(() => undefined),
  };
  const deps: NpcHomeBuilderDependencies = {
    structures, workers: () => [worker], heightAt: () => 3, siteClear: () => true,
    resources: createNpcBuilderResources(world, () => supplies),
    placementProblem: () => null, canInteract: () => true, changed: vi.fn(),
  };
  let builder = createNpcHomeBuilder(deps);
  function tick(overrides: Partial<NpcHomeBuilderContext> = {}, dt = 1) {
    const result = builder.update(worker, dt, {
      active: true, danger: false, gameMinutes: 720,
      position: { x: worker.x, y: worker.y ?? 3, z: worker.z }, ...overrides,
    });
    if (result?.destination) {
      // Unit-only movement harness; actual runtime uses the existing collision mover.
      worker.x = result.destination.x;
      worker.y = result.destination.y;
      worker.z = result.destination.z;
    }
    return result;
  }
  function run(ticks = 180) { for (let i = 0; i < ticks; i++) tick(); }
  function reload() { builder = createNpcHomeBuilder(deps); }
  return { worker, structures, supplies, world, deps, tick, run, reload };
}

describe('NPC builder finite construction', () => {
  it('does not reserve a job without building supplies or a usable finite wood/tool source', () => {
    const f = fixture();
    delete f.worker.homeBuild;
    f.supplies.length = 0;
    const find = vi.spyOn(f.deps.resources, 'find');
    for (let i = 0; i < 20; i++) expect(f.tick()).toBeNull();
    expect(f.worker.homeBuild).toBeUndefined();
    expect(f.worker.inventory).toBeUndefined();
    expect(f.deps.changed).not.toHaveBeenCalled();
    expect(find.mock.calls.length).toBeLessThanOrEqual(8); // Throttle queries, not ordinary work.
  });

  it('keeps an unfunded saved reservation without diverting loose stone into building inventory', () => {
    const f = fixture();
    const saved = structuredClone(f.worker.homeBuild);
    const collect = vi.spyOn(f.deps.resources, 'collect');
    const find = vi.fn<NpcHomeBuilderDependencies['resources']['find']>((_worker, material) => material === 'stone'
      ? { id: 'loose-stone', position: { x: 8, y: 3, z: 8 }, material: 'stone' as const, amount: 2 } : null);
    f.deps.resources.find = find;
    for (let i = 0; i < 20; i++) expect(f.tick()).toBeNull();
    expect(f.worker.homeBuild).toEqual(saved);
    expect(f.worker.inventory).toBeUndefined();
    expect(collect).not.toHaveBeenCalled();
    expect(find.mock.calls.every(([, material]) => material !== 'stone')).toBe(true);
  });

  it('yields a blocked partial project and every retry without losing paid pieces or carried supplies', () => {
    const f = fixture();
    f.structures.push(npcHomePlan(f.worker.id, f.worker.homeBuild!.site)[0]);
    f.worker.homeBuild!.stage = 1;
    f.worker.inventory = { food: 1, water: 1, glass: 1 };
    f.supplies.length = 0;
    const before = structuredClone({ home: f.worker.homeBuild, pieces: f.structures, inventory: f.worker.inventory });
    for (let i = 0; i < 20; i++) expect(f.tick()).toBeNull();
    expect({ home: f.worker.homeBuild, pieces: f.structures, inventory: f.worker.inventory }).toEqual(before);
  });

  it('yields when no safe building site exists rather than replacing ordinary scouting with waiting', () => {
    const f = fixture();
    delete f.worker.homeBuild;
    f.deps.siteClear = () => false;
    for (let i = 0; i < 20; i++) expect(f.tick()).toBeNull();
    expect(f.worker.homeBuild).toBeUndefined();
    expect(f.worker.inventory).toBeUndefined();
    expect(f.supplies[0].stock).toEqual({ wood: 30, stone: 12, glass: 2, saw: 1 });
  });

  it('still starts and completes an autonomous project with authorized finite wood and stone', () => {
    const f = fixture();
    delete f.worker.homeBuild;
    f.run();
    expect(f.worker.homeBuild?.version).toBe(2);
    expect(f.worker.homeBuild?.stage).toBe(15);
    expect(f.structures).toHaveLength(15);
    for (const material of ['wood', 'stone'] as const) {
      const paid = f.structures.reduce((sum, piece) => sum + (pieceCosts[piece.kind][material] ?? 0), 0);
      expect((material === 'wood' ? 30 : 12) - f.supplies[0].stock[material]!)
        .toBe(paid + (f.worker.inventory?.[material] ?? 0));
    }
    expect(f.supplies[0].stock.glass).toBe(1);
    for (let i = 0; i < 10; i++) expect(f.tick()).toBeNull(); // Completed-project retries must also yield.
  });

  it('resumes a paused paid project after a real supply handover while conserving ordinary stone cargo', () => {
    const f = fixture();
    f.supplies[0].stock.glass = 0;
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(7);
    f.worker.carrying = 2;
    const player = { resources: { wood: 0, stone: 0, food: 0, water: 0 }, ingots: { iron: 0, glass: 1 } };
    expect(transferNpcBuilderSupply(player, f.worker, 'glass').ok).toBe(true);
    expect(player.ingots.glass).toBe(0);
    f.run(30);
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(f.worker.carrying).toBe(2);
    expect(f.worker.inventory?.glass).toBe(0);
    expect(f.structures).toHaveLength(8);
  });

  it('builds a paid supported room with actual door, glass window and roof', () => {
    const f = fixture();
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(f.structures.map(piece => piece.kind)).toEqual([
      'stoneFloor', 'wall', 'wall', 'windowframe', 'doorframe', 'door', 'roof', 'window',
    ]);
    expect(f.structures.every(isStructuralPiece)).toBe(true);
    expect(f.structures.filter(piece => piece.owner !== undefined)).toEqual([expect.objectContaining({ kind: 'stoneFloor', owner: 'aino' })]);
    expect(f.structures.find(piece => piece.kind === 'door')?.open).toBe(true);
    for (const material of ['wood', 'stone'] as const) {
      const paid = f.structures.reduce((sum, piece) => sum + (pieceCosts[piece.kind][material] ?? 0), 0);
      const initial = material === 'wood' ? 30 : 12;
      expect(initial - f.supplies[0].stock[material]!).toBe(paid + (f.worker.inventory?.[material] ?? 0));
    }
    expect(2 - f.supplies[0].stock.glass!).toBe(1);
    expect(npcBuilderCargo(f.worker)).toBeLessThanOrEqual(6);
  });

  it('cannot manufacture materials when no finite source exists', () => {
    const f = fixture();
    f.supplies.length = 0;
    f.run();
    expect(f.structures).toHaveLength(0);
    expect(f.worker.inventory).toBeUndefined();
    expect(f.worker.homeBuild?.stage).toBe(0);
  });

  it('uses a roofed room but waits for real glass before completing a window', () => {
    const f = fixture();
    f.supplies[0].stock.glass = 0;
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(7);
    expect(f.structures.some(piece => piece.kind === 'roof')).toBe(true);
    expect(f.structures.some(piece => piece.kind === 'window')).toBe(false);
    f.supplies[0].stock.glass = 1;
    f.run(30);
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(f.supplies[0].stock.glass).toBe(0);
  });

  it('physically carries materials and does not construct from a remote resource source', () => {
    const f = fixture();
    const result = f.tick();
    expect(npcBuilderCargo(f.worker)).toBeGreaterThan(0);
    expect(f.structures).toHaveLength(0);
    expect(result?.activity).toBe('gathering');
    const stock = f.supplies[0].stock.stone;
    f.worker.x = 30;
    f.worker.z = 30;
    f.tick();
    expect(f.supplies[0].stock.stone).toBe(stock);
    expect(f.structures).toHaveLength(0);
  });

  it.each(['danger', 'hunger', 'thirst', 'follow', 'stay', 'dead', 'inactive'] as const)('pauses for %s and resumes without losing cargo', reason => {
    const f = fixture();
    f.tick();
    const cargo = JSON.stringify(f.worker.inventory);
    if (reason === 'hunger') f.worker.hunger = 20;
    if (reason === 'thirst') f.worker.thirst = 20;
    if (reason === 'follow' || reason === 'stay') f.worker.order = reason;
    if (reason === 'dead') f.worker.health = 0;
    for (let i = 0; i < 10; i++) {
      expect(f.tick({ danger: reason === 'danger', active: reason !== 'inactive' })).toBeNull();
    }
    expect(JSON.stringify(f.worker.inventory)).toBe(cargo);
    expect(f.structures).toHaveLength(0);
    f.worker.hunger = 100;
    f.worker.thirst = 100;
    f.worker.health = 100;
    delete f.worker.order;
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(8);
  });

  it('resumes saved partial work and inventory without double charging', () => {
    const f = fixture();
    for (let i = 0; i < 40 && f.structures.length < 2; i++) f.tick();
    const stock = { ...f.supplies[0].stock };
    const saved = JSON.parse(JSON.stringify(f.worker)) as WorkerState;
    expect(isAutonomousNpc(saved)).toBe(true);
    Object.assign(f.worker, saved);
    f.reload();
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(f.structures).toHaveLength(8);
    expect(f.supplies[0].stock.wood).toBeLessThanOrEqual(stock.wood!);
    expect(30 - f.supplies[0].stock.wood!).toBe(13 + (f.worker.inventory?.wood ?? 0));
  });

  it('does not trust a saved completed stage or reuse demolished material for free', () => {
    const f = fixture();
    f.run();
    f.structures.splice(1, 1);
    f.worker.inventory = { food: 0 };
    const wood = f.supplies[0].stock.wood!;
    f.reload();
    f.run();
    expect(f.structures).toHaveLength(8);
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(wood - f.supplies[0].stock.wood!).toBe(2 + (f.worker.inventory.wood ?? 0));
  });

  it('protects another owner, even when the former builder has the exact floor ID', () => {
    const f = fixture();
    f.run(20);
    expect(f.structures[0]?.kind).toBe('stoneFloor');
    f.structures[0].owner = 'player';
    const before = JSON.stringify([f.structures, f.supplies, f.worker.inventory]);
    f.run();
    expect(JSON.stringify([f.structures, f.supplies, f.worker.inventory])).toBe(before);
  });

  it('fails closed on unavailable environment, interaction, support or occupied placement', () => {
    for (const failure of ['site', 'interaction', 'support', 'placement']) {
      const f = fixture();
      f.worker.inventory = { food: 0, stone: 4 };
      f.worker.x = 0; f.worker.z = 2.2;
      if (failure === 'site') f.deps.siteClear = () => false;
      if (failure === 'interaction') f.deps.canInteract = () => false;
      if (failure === 'support') f.deps.heightAt = () => NaN;
      if (failure === 'placement') f.deps.placementProblem = () => 'Living body intersects';
      f.run(20);
      expect(f.structures).toHaveLength(0);
      expect(f.worker.inventory.stone).toBe(4);
    }
  });

  it('does not build in huge inactive/catch-up ticks and caps active work to one second', () => {
    const f = fixture();
    f.worker.inventory = { food: 0, stone: 4 };
    f.worker.x = 0; f.worker.z = 2.2;
    expect(f.tick({ active: false }, 100000)).toBeNull();
    f.tick({}, 100000);
    expect(f.worker.homeBuild?.workSeconds).toBe(1);
    expect(f.structures).toHaveLength(0);
    expect(() => f.tick({}, NaN)).toThrow(RangeError);
  });
});

describe('NPC builder safe site selection and admission', () => {
  it('reserves only flat, dry unoccupied sites using a bounded search', () => {
    const f = fixture();
    delete f.worker.homeBuild;
    const probe = vi.fn(() => true);
    f.deps.siteClear = probe;
    const site = findNpcHomeSite(f.worker, f.deps);
    expect(site).not.toBeNull();
    expect(site!.x % 2).toBe(0);
    expect(site!.z % 2).toBe(0);
    expect(probe.mock.calls.length).toBeLessThanOrEqual(24);
    f.deps.siteClear = () => false; // Roads/station/body query is required and fail-closed.
    expect(findNpcHomeSite(f.worker, f.deps)).toBeNull();
    f.deps.heightAt = () => NaN;
    expect(findNpcHomeSite(f.worker, f.deps)).toBeNull();
    f.deps.heightAt = () => 0;
    expect(findNpcHomeSite(f.worker, f.deps)).toBeNull();
  });

  it('excludes existing player/unowned structures and other NPC reservations', () => {
    const f = fixture();
    const site = f.worker.homeBuild!.site;
    f.structures.push({ ...npcHomePlan('leena', site)[0], owner: 'player' });
    expect(npcHomeSiteProblem(site, f.worker, f.deps)).toMatch(/property/);
    f.structures.length = 0;
    const other = { ...f.worker, id: 'leena', name: 'Leena' } as WorkerState;
    f.deps.workers = () => [f.worker, other];
    expect(npcHomeSiteProblem(site, f.worker, f.deps)).toBe('Site reserved');
  });

  it('never starts a second home if a floor is already owned', () => {
    const f = fixture();
    f.structures.push(npcHomePlan(f.worker.id, f.worker.homeBuild!.site)[0]);
    delete f.worker.homeBuild;
    f.run(20);
    expect(f.worker.homeBuild).toBeUndefined();
    expect(f.structures).toHaveLength(1);
  });

  it('gates only new settlement ownership; changed policy preserves an existing home', () => {
    const f = fixture();
    f.deps.canSettle = () => false;
    f.run(20);
    expect(f.structures).toHaveLength(0);
    f.deps.canSettle = () => true;
    for (let i = 0; i < 30 && f.structures.length === 0; i++) f.tick();
    expect(f.structures[0]?.owner).toBe('aino');
    f.deps.canSettle = () => false;
    f.run();
    expect(f.worker.homeBuild?.stage).toBe(8);
    expect(f.structures[0].owner).toBe('aino');
  });

  it('gates recruitment/follow admissions without cancelling existing orders', () => {
    const worker = newAutonomousNpc(1, 0, 0);
    const admission = { canFollow: () => false };
    expect(recruitAutonomousNpc(worker, admission)).toBe(false);
    expect(followAutonomousNpc(worker, admission)).toBe(false);
    expect(recruitAutonomousNpc(worker)).toBe(true);
    expect(recruitAutonomousNpc(worker, admission)).toBe(true);
    expect(followAutonomousNpc(worker, admission)).toBe(false);
    expect(followAutonomousNpc(worker)).toBe(true);
    expect(followAutonomousNpc(worker, admission)).toBe(true);
    expect(worker.order).toBe('follow');
  });
});

describe('NPC builder state validation and real shelter use', () => {
  it('keeps old saves valid and rejects malformed/oversized new state', () => {
    const f = fixture();
    const worker = newAutonomousNpc(1, 0, 0);
    expect(isAutonomousNpc(worker)).toBe(true);
    expect(isAutonomousNpc(f.worker)).toBe(true);
    for (const inventory of [{ food: 0, wood: -1 }, { food: 0, stone: 7 }, { food: 0, wood: 4, glass: 3 }, { food: 0, glass: NaN }]) {
      expect(isAutonomousNpc({ ...worker, inventory })).toBe(false);
    }
    expect(isAutonomousNpc({ ...worker, equipment: { saw: 'free' } })).toBe(false);
    expect(isNpcHomeBuildState({ ...f.worker.homeBuild, version: 2, stage: 15 })).toBe(true);
    for (const patch of [{ version: 3 }, { stage: 9 }, { workSeconds: Infinity }, { site: { x: 1, y: 3, z: 0 } }]) {
      expect(isNpcHomeBuildState({ ...f.worker.homeBuild, ...patch })).toBe(false);
    }
  });

  it('walks through the existing entrance toward a roofed home and respects a closed door', () => {
    const f = fixture();
    f.run();
    f.worker.x = 8; f.worker.z = 8;
    expect(f.tick({ gameMinutes: 30 })?.destination).toEqual({ x: 0, y: 3, z: 2.2 });
    expect(f.tick({ gameMinutes: 30 })?.destination).toEqual({ x: 0, y: 3, z: 0 });
    f.structures.find(piece => piece.kind === 'door')!.open = false;
    expect(f.tick({ gameMinutes: 30 })?.issue).toBe('Entrance is closed');
  });

  it('does not call an absent/demolished roof shelter or award trust while walking', () => {
    const f = fixture();
    const stay = vi.fn();
    f.deps.shelterStay = stay;
    expect(f.tick({ gameMinutes: 30 })).toBeNull();
    const target = { x: 20, y: 3, z: 20 };
    f.deps.invitationTarget = id => id === 'aino' ? target : null;
    expect(f.tick({ gameMinutes: 30 })?.destination).toEqual(target);
    expect(stay).not.toHaveBeenCalled();
    f.tick({ gameMinutes: 30 });
    expect(stay).toHaveBeenCalledWith(f.worker, target, 1);
    f.worker.y = 8;
    f.tick({ gameMinutes: 30 });
    expect(stay).toHaveBeenCalledTimes(1);
  });
});

describe('NPC builder actual finite-source adapter', () => {
  it('never debits another worker stock and rechecks authorization at transfer time', () => {
    const f = fixture();
    f.supplies[0].owner = 'leena';
    const resources = createNpcBuilderResources(f.world, () => f.supplies);
    expect(resources.find(f.worker, 'wood')).toBeNull();
    f.supplies[0].owner = 'public';
    const target = resources.find(f.worker, 'wood')!;
    f.supplies[0].owner = 'leena';
    expect(resources.collect(f.worker, target)).toEqual({ amount: 0, changed: false });
    expect(f.supplies[0].stock.wood).toBe(30);
  });

  it('removes real stone nodes and never calls direct wood gathering to bypass sawing', () => {
    const f = fixture();
    const tree = new Object3D();
    const workTree = vi.fn().mockReturnValueOnce({ kind: 'felling' }).mockReturnValueOnce({ kind: 'collected', amount: 3 });
    const gatherNearest = vi.fn().mockReturnValueOnce({ resource: 'stone' }).mockReturnValueOnce(undefined);
    const world = { ...f.world, findNearest: vi.fn(() => tree), workTree, gatherNearest };
    const resources = createNpcBuilderResources(world);
    expect(resources.find(f.worker, 'wood')).toBeNull(); // No free saw.
    f.worker.equipment = { saw: true };
    const target = resources.find(f.worker, 'wood')!;
    expect(resources.collect(f.worker, target)).toEqual({ amount: 0, changed: true });
    expect(resources.collect(f.worker, target)).toEqual({ amount: 3, changed: true });
    expect(workTree).toHaveBeenCalledWith(tree, true, f.worker);
    const stone = resources.find(f.worker, 'stone')!;
    expect(resources.collect(f.worker, stone)).toEqual({ amount: 2, changed: true });
    expect(resources.collect(f.worker, stone)).toEqual({ amount: 0, changed: false });
    expect(gatherNearest.mock.calls.every(call => call[3] === 'stone')).toBe(true);
  });

  it('takes a finite saw before it can work standing wood', () => {
    const f = fixture();
    f.supplies[0].stock.wood = 0;
    f.worker.inventory = { food: 0, stone: 4 };
    f.run(20);
    expect(f.worker.equipment?.saw).toBe(true);
    expect(f.supplies[0].stock.saw).toBe(0);
    expect(f.worker.inventory.wood ?? 0).toBe(0);
    expect(f.worker.homeBuild?.stage).toBe(1);
  });
});
