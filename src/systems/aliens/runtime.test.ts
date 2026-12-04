import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { newEnemyAwareness } from '../../enemy-awareness';
import { enemyProfiles } from '../../enemies';
import { movePlanetPosition, planetBearingDegrees, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { createStructureCollisionQuery, createWildlifeCollision, type CollisionMoveRequest, type CollisionMoveResult } from '../../wildlife-collision';
import { newWorkerRuntime } from '../npc/runtime';
import { newAutonomousNpc } from '../npc/workers';
import { createEnemyRuntime, type EnemyRuntimeDependencies } from './runtime';
import type { AnimalState } from '../../wildlife';
import * as authoredAlien from '../../authored-alien';
import { ALIEN_DEATH_TIME, defeatEnemy, registerEnemyCorpseHandler } from './defeat';
import { strikeStructure } from '../construction/damage';

function fixture() {
  const player = new THREE.Group();
  player.position.set(20, 2, 20);
  const workers: ReturnType<EnemyRuntimeDependencies['workerEntries']> = [];
  const animals: AnimalState[] = [];
  const live = {
    scene: new THREE.Scene(),
    world: { heightAt: (_x: number, _z: number) => 2 },
    player,
    playerGeographic: planetPositionToGeographic(player.position.x, player.position.z, player.position.y),
    structures: [] as StructuralPiece[],
    buildingRecords: [] as EnemyRuntimeDependencies['buildingRecords'][number][],
    serviceStation: null as ServiceStation | null,
    enemies: [] as THREE.Group[],
    torch: { equipped: false, lit: false },
    day: 1,
    gameMinutes: 720,
    seed: 1847,
    prone: false,
    animationAction: 'gather' as const,
    animationActionTime: 0,
    runtimeFrame: new PlanetaryRuntimeFrame(player.position),
    wildlifeCollision: {
      moveBody: vi.fn((query: CollisionMoveRequest): CollisionMoveResult => ({
        pose: query.to, travelledM: 0, status: 'clear' as const,
      })),
    },
    spawnCooldown: 0,
    alienNaturalSiteClear: vi.fn(() => true),
    spawnEnemy: vi.fn(),
    playerDetectionPoint: () => ({ x: player.position.x, y: player.position.y + 1.2, z: player.position.z }),
    workerEntries: () => workers,
    animals: () => animals,
    hurtAnimal: vi.fn(),
    worldDistance: (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b),
    hurtWorkerByAlien: vi.fn(),
    damageStructure: vi.fn(),
    damageBuilding: vi.fn(),
    damagePlayer: vi.fn(),
    spawnEnemyProjectile: vi.fn(),
    reportCollisionUnavailable: vi.fn(),
    animateCharacter: vi.fn(),
  } satisfies EnemyRuntimeDependencies;
  return { live, workers, animals, ...createEnemyRuntime(live) };
}

function alienAt(x: number, z: number, attackTarget = 'player') {
  const alien = new THREE.Group();
  alien.position.set(x, 2, z);
  Object.assign(alien.userData, {
    enemyKind: 'alien', attackTimer: 1, attackAnimation: 0.6, hurtAnimation: 0,
    awareness: newEnemyAwareness(), senseTimer: 5, ambush: null, targetKind: attackTarget, attackTarget,
  });
  return alien;
}

describe('enemy update runtime', () => {
  it('detects a player through glazing without dealing melee damage through it', () => {
    const f = fixture();
    f.live.player.position.set(20.2, 2, 20);
    const enemy = alienAt(20.2, 18.5);
    Object.assign(enemy.userData, { alienVariant: 'stalker', senseTimer: 0, attackTimer: 0, attackAnimation: 0 });
    f.live.enemies.push(enemy);
    f.live.structures.push({ id: 'pane', kind: 'window', x: 20, y: 2, z: 19.3,
      rotation: 0, level: 0, open: false });
    f.updateEnemies(.01, 0, { daylight: 1 }, 0, false);
    expect(enemy.userData.awareness.mode).toBe('chasing');
    expect(enemy.userData.awareness.target).toMatchObject({ x: 20.2, z: 20 });
    // Even an attack already in flight must recheck physical cover at impact.
    enemy.userData.attackAnimation = .85;
    enemy.userData.attackTarget = 'player';
    f.updateEnemies(.45, 0, { daylight: 1 }, 0, false);
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
    expect(f.live.damageStructure).not.toHaveBeenCalled();
  });

  it('rushes and breaches a full-strength wood door, then pursues around an L-shaped two-room interior', () => {
    const f = fixture();
    f.live.player.position.set(0, 2, 2);
    const enemy = alienAt(0, -4);
    Object.assign(enemy.userData, { alienVariant: 'stalker', senseTimer: 0, attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 0, z: 2 }, remaining: 10 } });
    f.live.enemies.push(enemy);
    let serial = 0;
    const edge = (kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 0, open = false) => {
      const piece: StructuralPiece = { id: `edge-${serial++}`, kind, x, y: 2, z, rotation, level: 0, open };
      f.live.structures.push(piece);
      return piece;
    };
    // Room A: [-1,3] x [0,8]; room B: [3,9] x [4,8].
    // Their internal doorway at (3,7) requires travelling away from the prey
    // before turning twice. All walls and the entry door have full durability.
    const frame = edge('doorframe', 0, 0);
    const entry = edge('door', 0, 0);
    edge('wall', 2, 0);
    for (const z of [1, 3, 5, 7]) edge('wall', -1, z, 1);
    for (const z of [1, 3, 5]) edge('wall', 3, z, 1);
    edge('doorframe', 3, 7, 1);
    edge('door', 3, 7, 1, true);
    for (const x of [0, 2, 4, 6, 8]) edge('wall', x, 8);
    for (const x of [4, 6, 8]) edge('wall', x, 4);
    for (const z of [5, 7]) edge('wall', 9, z, 1);
    const collision = createWildlifeCollision({
      animals: () => [], actors: () => [],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: 2 },
        radius: .35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2,
      obstacles: query => createStructureCollisionQuery(f.live.structures, f.live.buildingRecords)(query),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    f.live.damageStructure.mockImplementation((piece, force) => {
      strikeStructure(f.live.structures, piece, force, () => 2);
    });
    const step = () => f.updateEnemies(.1, 0, { daylight: 1 }, 1, true);
    for (let i = 0; i < 10; i++) step();
    expect(enemy.position.z).toBeGreaterThan(-2); // Full-speed approach after a known sound cue.
    let entryTicks = 10;
    while (f.live.structures.includes(entry) && entryTicks++ < 100) step();
    expect(f.live.structures).not.toContain(entry);
    expect(entryTicks).toBeLessThan(80);
    expect(f.live.structures).toContain(frame);
    f.live.player.position.set(7, 2, 6);
    // Isolate the pre-existing local perpendicular detour: it stalls at this
    // concave corner instead of finding the offset internal doorway.
    let localOnly = { x: enemy.position.x, z: enemy.position.z };
    for (let i = 0; i < 160; i++) {
      const to = movePlanetPosition(localOnly, planetBearingDegrees(localOnly, f.live.player.position), .215);
      const result = collision.moveBody({
        body: { id: `enemy:${enemy.id}`, pose: { position: localOnly, bottomY: 2 }, radius: .48, height: 1.65 },
        to: { position: to, bottomY: 2 }, dt: .1, detour: true,
      });
      localOnly = { ...result.pose.position };
    }
    expect(planetDistanceMeters(localOnly, f.live.player.position)).toBeGreaterThan(2);
    let passedDoor = false;
    for (let i = 0; i < 240 && !f.live.damagePlayer.mock.calls.length; i++) {
      step();
      if (enemy.position.x > 3 && enemy.position.z > 6) passedDoor = true;
    }
    expect(passedDoor, `stalled at ${enemy.position.x},${enemy.position.z}`).toBe(true);
    expect(planetDistanceMeters(enemy.position, f.live.player.position)).toBeLessThan(1.7);
    expect(f.live.damagePlayer).toHaveBeenCalled();
    // The local route uses the internal opening, not demolition shortcuts.
    expect(f.live.structures.filter(piece => piece.kind === 'wall')).toHaveLength(18);
    expect(f.live.reportCollisionUnavailable).not.toHaveBeenCalled();
  });

  it('fails closed and retries bounded pursuit probes when collision data is unavailable', () => {
    const f = fixture();
    const enemy = alienAt(20, 17);
    Object.assign(enemy.userData, { alienVariant: 'stalker', senseTimer: 5, attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 } });
    f.live.enemies.push(enemy);
    f.live.structures.push({ id: 'durable', kind: 'stoneWall', x: 20, y: 2, z: 19,
      rotation: 0, level: 0, open: false });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => ({
      status: 'incomplete', reason: 'unavailable', pose: request.body.pose, travelledM: 0,
    }));
    for (let i = 0; i < 50; i++) {
      const count = f.live.wildlifeCollision.moveBody.mock.calls.length;
      f.updateEnemies(.1, 0, { daylight: 1 }, 0, false);
      // At most 12 eight-neighbour expansions plus physical movement/recheck.
      expect(f.live.wildlifeCollision.moveBody.mock.calls.length - count).toBeLessThanOrEqual(100);
    }
    expect(enemy.position.toArray()).toEqual([20, 2, 17]);
    expect(f.live.reportCollisionUnavailable).toHaveBeenCalledWith('unavailable');
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it.each(['stalker', 'giant'] as const)('finishes an in-reach %s wood breach instead of replacing it with a detour', variant => {
    const f = fixture();
    const enemy = alienAt(20, 17.57);
    Object.assign(enemy.userData, { alienVariant: variant, attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 } });
    const wall: StructuralPiece = { id: 'target', kind: 'wall', x: 20, y: 2, z: 19, rotation: 0, level: 0, open: false };
    f.live.enemies.push(enemy);
    f.live.structures.push(wall);
    const collision = createWildlifeCollision({
      animals: () => [], actors: () => [],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: 2 },
        radius: .35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2,
      obstacles: query => createStructureCollisionQuery(f.live.structures, f.live.buildingRecords)(query),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    f.live.damageStructure.mockImplementation((piece, force) => {
      strikeStructure(f.live.structures, piece, force, () => 2);
    });
    for (let i = 0; i < 80 && f.live.structures.includes(wall); i++) f.updateEnemies(.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.damageStructure.mock.calls.length).toBeGreaterThan(1);
    expect(f.live.structures).not.toContain(wall);
  });

  it.each(['stalker', 'giant'] as const)('restricts %s breaches to wood, not worn stone/metal/glass', variant => {
    for (const kind of ['wall', 'door', 'woodGate', 'stoneWall', 'stoneBarrier', 'metalDoor', 'metalGate', 'metalFence', 'reinforcedWindow', 'window'] as const) {
      const f = fixture();
      const enemy = alienAt(20, 18.5);
      Object.assign(enemy.userData, {
        alienVariant: variant, attackTimer: 0, attackAnimation: 0,
        awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 },
      });
      const piece: StructuralPiece = { id: kind, kind, x: 20, y: 2, z: 19.65,
        level: 0, rotation: 0, open: false, damage: 90 };
      f.live.enemies.push(enemy);
      f.live.structures.push(piece);
      f.live.damageStructure.mockImplementation((target, force) => {
        strikeStructure(f.live.structures, target, force, () => 2);
      });
      f.updateEnemies(0.01, 0, { daylight: 1 }, 0, false);
      f.updateEnemies(0.81, 0, { daylight: 1 }, 0, false);
      const wood = kind === 'wall' || kind === 'door' || kind === 'woodGate';
      expect(f.live.damageStructure.mock.calls.length, `${variant}/${kind}`).toBe(wood ? 1 : 0);
      expect(f.live.structures.includes(piece), `${variant}/${kind}`).toBe(!wood);
      expect(piece.damage).toBe(90);
      expect(f.live.damagePlayer).not.toHaveBeenCalled();
    }
  });

  it.each(['stalker', 'giant'] as const)('does not let %s select wood behind durable cover or hit a reinforced windup target', variant => {
    const f = fixture();
    const enemy = alienAt(20, 18.5);
    Object.assign(enemy.userData, {
      alienVariant: variant, attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 },
    });
    const front: StructuralPiece = { id: 'front', kind: 'stoneWall', x: 20, y: 2, z: 19.3,
      level: 0, rotation: 0, open: false };
    const back: StructuralPiece = { ...front, id: 'back', kind: 'door', z: 19.8 };
    f.live.enemies.push(enemy);
    f.live.structures.push(back, front);
    f.updateEnemies(0.01, 0, { daylight: 1 }, 0, false);
    expect(enemy.userData.breach).toBeUndefined();
    front.kind = 'door';
    f.updateEnemies(0.01, 0, { daylight: 1 }, 0, false);
    expect(enemy.userData.breach?.blocker).toBe(front);
    front.kind = 'metalDoor';
    f.updateEnemies(0.81, 0, { daylight: 1 }, 0, false);
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it.each(['stalker', 'giant'] as const)('allows %s standalone wood but denies masonry and unknown material', variant => {
    for (const kind of ['torchpost', 'shelter', 'generator', 'unknown-solid']) {
      const f = fixture();
      const enemy = alienAt(20, 17.6);
      Object.assign(enemy.userData, {
        alienVariant: variant, attackTimer: 0, attackAnimation: 0,
        awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 },
      });
      f.live.enemies.push(enemy);
      const building = { kind, x: 20, y: 2, z: kind === 'torchpost' ? 18.9 : 20 };
      f.live.buildingRecords.push(building);
      f.updateEnemies(0.01, 0, { daylight: 1 }, 0, false);
      f.updateEnemies(0.81, 0, { daylight: 1 }, 0, false);
      expect(f.live.damageBuilding.mock.calls.length, `${variant}/${kind}`).toBe(kind === 'torchpost' ? 1 : 0);
      expect(f.live.damagePlayer).not.toHaveBeenCalled();
    }
  });

  it.each(['stalker', 'giant'] as const)('finishes the grounded %s death clip before transferring persistent ownership', variant => {
    const f = fixture();
    const actor = alienAt(20, 19);
    Object.assign(actor.userData, { health: 0, alienVariant: variant });
    f.live.scene.add(actor);
    f.live.enemies.push(actor);
    const handler = vi.fn(() => true);
    registerEnemyCorpseHandler(f.live.scene, handler);
    const animate = vi.spyOn(authoredAlien, 'updateAuthoredAlien').mockReturnValue(true);
    defeatEnemy(f.live.scene, f.live.enemies, actor);
    expect(handler).toHaveBeenCalledExactlyOnceWith(actor, 'pending');
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.enemies).toContain(actor);
    expect(animate).toHaveBeenLastCalledWith(actor, 0.1, false, false,
      expect.objectContaining({ deathProgress: expect.closeTo(0.1 / ALIEN_DEATH_TIME) }));
    expect(actor.rotation.z).toBe(0);
    defeatEnemy(f.live.scene, f.live.enemies, actor);
    expect(handler).toHaveBeenCalledTimes(1);
    f.updateEnemies(ALIEN_DEATH_TIME, 0, { daylight: 1 }, 0, false);
    expect(animate).toHaveBeenLastCalledWith(actor, ALIEN_DEATH_TIME, false, false,
      expect.objectContaining({ deathProgress: 1 }));
    expect(actor.userData.carcassGroundedPose).toBe(true);
    expect(handler).toHaveBeenLastCalledWith(actor, 'complete');
    expect(handler).toHaveBeenCalledTimes(2);
    expect(f.live.enemies).toEqual([]);
    expect(f.live.scene.children).toContain(actor);
    animate.mockRestore();
  });
  it('never fills an occupied night roster with legacy humanoids', () => {
    const f = fixture();
    f.live.gameMinutes = 1320;
    f.live.day = 20;
    f.live.enemies.push(alienAt(30, 20));
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).not.toHaveBeenCalled();
    f.live.enemies.length = 0;
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();
    expect(f.live.spawnEnemy.mock.calls[0][0]).toBe('alien');
  });
  it('lets a stalker hunt a nearby animal but rechecks cover at the attack impact', () => {
    const f = fixture();
    const prey: AnimalState = { id: 'hare', species: 'rabbit', x: 0, z: 1.1, homeX: 0, homeZ: 1.1,
      heading: 0, health: 1, behavior: 'rest', decisionTimer: 4, attackTimer: 0, decisions: 0 };
    f.animals.push(prey);
    const enemy = alienAt(0, 0);
    Object.assign(enemy.userData, { alienVariant: 'stalker', senseTimer: 0, attackTimer: 0, attackAnimation: 0 });
    f.live.enemies.push(enemy);
    f.updateEnemies(0.01, 0, { daylight: 1 }, 0, false);
    expect(enemy.userData.targetKind).toBe('animal:hare');
    expect(enemy.userData.attackAnimation).toBeGreaterThan(0);
    f.live.structures.push({ id: 'obstruction', kind: 'wall', x: 0, y: 2, z: 0.6, level: 0, rotation: 0, open: false });
    f.updateEnemies(0.45, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtAnimal).not.toHaveBeenCalled();
    f.live.structures.length = 0;
    enemy.userData.attackAnimation = 0.85;
    f.updateEnemies(0.45, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtAnimal).toHaveBeenCalledExactlyOnceWith(prey, expect.any(Number), enemy);
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it('uses the live world for safe night spawning and observes the spawn cooldown', () => {
    const f = fixture();
    f.live.gameMinutes = 1320;
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();
    expect(f.live.spawnEnemy).toHaveBeenCalledWith('alien', expect.any(Number), expect.any(Number));
    expect(f.live.spawnCooldown).toBeGreaterThan(0);
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();

    f.live.spawnCooldown = 0;
    f.live.world = { heightAt: () => 0 };
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();
  });

  it('applies an alien impact once and only with a clear path to its worker target', () => {
    const f = fixture();
    const worker = { actor: new THREE.Group(), state: newAutonomousNpc(1847, 0, 0), runtime: newWorkerRuntime() };
    worker.actor.position.set(0, 2, 0);
    f.workers.push(worker);
    const alien = alienAt(0, 1, worker.state.id);
    f.live.enemies.push(alien);
    f.live.structures.push({ id: 'wall', kind: 'wall', x: 0, y: 2, z: 0.5, level: 0, rotation: 0, open: false });
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).not.toHaveBeenCalled();

    f.live.structures.length = 0;
    alien.userData.attackAnimation = 0.6;
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).toHaveBeenCalledWith(worker, enemyProfiles.alien.damage, alien);
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).toHaveBeenCalledOnce();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it.each([
    ['stalker', 'alien', 0.44, 34], ['giant', 'alien', 0.8, 66], ['small', 'undead', 0.3, 18],
  ] as const)('winds up a %s %s breach and hits only its original blocker', (variant, kind, impact, force) => {
    const f = fixture();
    const alien = alienAt(20, 18.5);
    Object.assign(alien.userData, {
      alienVariant: variant, enemyKind: kind, attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 },
    });
    const door: StructuralPiece = { id: 'door', kind: 'door', x: 20, y: 2, z: 19.65, level: 0, rotation: 0, open: false };
    const unrelated = { ...door, id: 'side', x: 22 };
    f.live.enemies.push(alien);
    f.live.structures.push(unrelated, door);
    const step = (dt: number) => f.updateEnemies(dt, 0, { daylight: 1 }, 0, false);
    step(0.01);
    step(impact - 0.05);
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    door.open = true;
    step(0.06);
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();

    door.open = false;
    alien.userData.attackTimer = 0;
    step(0.01);
    step(impact + 0.01);
    step(0.1);
    expect(f.live.damageStructure).toHaveBeenCalledExactlyOnceWith(door, force);
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it('breaches the nearest standalone blocker without redirecting a spent windup to its replacement', () => {
    const f = fixture();
    const alien = alienAt(20, 17.6);
    Object.assign(alien.userData, {
      alienVariant: 'giant', attackTimer: 0, attackAnimation: 0,
      awareness: { mode: 'investigating', target: { x: 20, z: 20 }, remaining: 10 },
    });
    const post = { kind: 'torchpost', x: 20, y: 2, z: 18.9 };
    const door: StructuralPiece = { id: 'door', kind: 'door', x: 20, y: 2, z: 19.65, level: 0, rotation: 0, open: false };
    f.live.enemies.push(alien);
    f.live.buildingRecords.push(post);
    f.live.structures.push(door);
    const step = (dt: number) => f.updateEnemies(dt, 0, { daylight: 1 }, 0, false);
    step(0.01);
    expect(alien.userData.attackAnimation).toBe(1.35);
    step(0.7);
    expect(f.live.damageBuilding).not.toHaveBeenCalled();
    f.live.buildingRecords[0] = { ...post };
    step(0.11);
    expect(f.live.damageBuilding).not.toHaveBeenCalled();
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    alien.userData.attackTimer = 0;
    step(0.01);
    step(0.81);
    expect(f.live.damageBuilding).toHaveBeenCalledExactlyOnceWith(f.live.buildingRecords[0], 66);
    expect(f.live.damageStructure).not.toHaveBeenCalled();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it('uses dynamic body collision for non-alien enemies before applying their movement', () => {
    const f = fixture();
    const raider = alienAt(15, 20);
    raider.userData.enemyKind = 'raider';
    raider.userData.awareness = { mode: 'chasing', target: { x: 20, z: 20 }, remaining: 10 };
    f.live.enemies.push(raider);
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.wildlifeCollision.moveBody).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ id: `enemy:${raider.id}`, height: 1.8 }), includeStatic: false,
    }));
    expect(raider.position.x).toBe(15);
  });

  it.each(['alien', 'raider'] as const)('separates an idle overlapping %s from the player', kind => {
    const f = fixture();
    const enemy = alienAt(20, 20);
    enemy.userData.enemyKind = kind;
    enemy.userData.attackAnimation = 0;
    f.live.enemies.push(enemy);
    const collision = createWildlifeCollision({
      animals: () => [],
      actors: () => [{ id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y },
        radius: 0.35, height: kind === 'alien' ? 1 : 1.8 }],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: f.live.player.position.y },
        radius: 0.35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    for (let i = 0; i < 30; i++) f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(f.live.player.position)).toBeGreaterThanOrEqual(0.7);
    const position = enemy.position.clone();
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(position)).toBeLessThan(0.00001);
  });

  it('refuses idle recovery onto unavailable terrain', () => {
    const f = fixture();
    const enemy = alienAt(20, 20);
    enemy.userData.attackAnimation = 0;
    f.live.enemies.push(enemy);
    f.live.world.heightAt = (x, z) => x === 20 && z === 20 ? 2 : NaN;
    const collision = createWildlifeCollision({
      animals: () => [], actors: () => [],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: f.live.player.position.y },
        radius: 0.35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    f.updateEnemies(0.5, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(f.live.player.position)).toBe(0);
  });

  it('removes a distant alien from both the scene and the enemy collection', () => {
    const f = fixture();
    const alien = alienAt(150, 0);
    f.live.enemies.push(alien);
    f.live.scene.add(alien);
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.enemies).not.toContain(alien);
    expect(f.live.scene.children).not.toContain(alien);
  });
});
