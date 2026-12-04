import { describe, expect, it } from 'vitest';
import { createWildlife, isWildlifeState, updateWildlife, type AnimalState } from './wildlife';
import { biomeAt, safeSpawn } from './world';
import { geographicDistanceMeters } from './geography';
import { geographicToPlanetPosition, movePlanetPosition, planetPositionToGeographic } from './planet';
import { createWildlifeCollision, type CollisionBody, type CollisionObstacle } from './wildlife-collision';

function animal(species: AnimalState['species'], x: number, z: number): AnimalState {
  return { id: `${species}-0`, species, x, z, homeX: x, homeZ: z, heading: 0, health: species === 'rabbit' ? 1 : 3, behavior: 'wander', decisionTimer: 1, attackTimer: 0, decisions: 0 };
}

describe('wildlife', () => {
  it.each(['wolf', 'fox', 'bear'] as const)('retains natural %s danger, living-target priority and the existing sensing limits while clearing feeding poses', species => {
    function encounter(playerZ: number, workerX: number, preyZ: number, workerAlive = true, carcassZ = 0.5) {
      const predator: AnimalState = { ...animal(species, 0, 0), health: 1, behavior: 'rest',
        activity: 'feed', decisionTimer: 10 };
      const carcass = { ...animal('sheep', 0, carcassZ), health: 0, carcassAge: 20 };
      const prey = animal('deer', 0, preyZ);
      let workerDamage = 0, playerDamage = 0;
      const worker: CollisionBody = { id: 'worker:test', radius: 0.35, height: 1.8,
        pose: { position: { x: workerX, z: 0 }, bottomY: 1 } };
      updateWildlife([predator, carcass, prey], 0.1, 1847, { x: 0, z: playerZ }, () => 1,
        damage => { playerDamage += damage; }, movePlanetPosition, undefined, undefined, 720, undefined,
        [{ body: worker, alive: () => workerAlive, hit: damage => { workerDamage += damage; } }],
        { temperatureC: 22, windMps: 1, weather: 'Clear', season: 'Spring' });
      return { predator, carcass, workerDamage, playerDamage };
    }
    const player = encounter(6, 1.8, 3);
    expect(player.predator.behavior).toBe('chase');
    expect(player.predator.z).toBeGreaterThan(0);
    expect(player.predator.x).toBeCloseTo(0);
    expect(player.predator.activity).toBeUndefined();
    expect(player.predator.health).toBe(1);
    expect(player.carcass.carcassAge).toBeCloseTo(20.1);
    const worker = encounter(30, 1.8, 3);
    expect(worker.predator.x).toBeGreaterThan(0);
    expect(worker.predator.z).toBeCloseTo(0);
    const prey = encounter(30, 1.8, 3, false);
    expect(prey.predator.z).toBeGreaterThan(0);
    expect(prey.predator.x).toBeCloseTo(0);
    const contact = encounter(0.5, 1.8, 3);
    expect(contact.playerDamage).toBe(8);
    expect(contact.workerDamage).toBe(0);
    // Player/worker: 7 m; living prey and carcass: 9 m. Nothing here
    // silently widens those ranges or disables a genuine nearby attack.
    const outside = encounter(7.5, 7.5, 9.5, true, 9.5);
    expect(outside.predator).toMatchObject({ x: 0, z: 0, behavior: 'rest', health: 1 });
    expect(outside.playerDamage + outside.workerDamage).toBe(0);
  });

  it('hunts living people without attacking through walls or targeting dead people', () => {
    const wolf = animal('wolf', 0, 0);
    const animals = [wolf];
    const person: CollisionBody = { id: 'worker:aino', pose: { position: { x: 0, z: 1.2 }, bottomY: 1 }, radius: 0.35, height: 1.8 };
    const player: CollisionBody = { id: 'player', pose: { position: { x: 20, z: 20 }, bottomY: 1 }, radius: 0.35, height: 1.8 };
    let wall = true, health = 100;
    const collision = createWildlifeCollision({
      animals: () => animals, actors: () => health > 0 ? [person] : [],
      player: () => ({ body: player, driving: false }), rover: () => null, groundY: () => 1,
      obstacles: () => ({ complete: true, obstacles: wall
        ? [{ type: 'segment', id: 'wall', a: { x: -2, z: 0.6 }, b: { x: 2, z: 0.6 }, radius: 0.1, bottomY: 1, topY: 3 }]
        : [] }),
    });
    const people = [{ body: person, alive: () => health > 0, hit: (damage: number) => { health -= damage; } }];
    const step = () => updateWildlife(animals, 0, 1847, player.pose.position, () => 1, () => {},
      movePlanetPosition, collision, undefined, undefined, undefined, people);
    step();
    expect(wolf.behavior).toBe('chase');
    expect(health).toBe(100);
    wall = false;
    step();
    expect(health).toBe(92);
    expect(wolf.attackTimer).toBe(2);
    step();
    expect(health).toBe(92);
    health = 0;
    wolf.attackTimer = 0;
    wolf.behavior = 'rest';
    step();
    expect(wolf.behavior).toBe('rest');
  });

  it('prioritizes live prey and a nearby player over scavenging', () => {
    const wolf = animal('wolf', 0, 0);
    wolf.health = 1;
    const carcass = { ...animal('sheep', 0, 0.7), health: 0, carcassAge: 100 };
    const prey = animal('deer', 0, 2);
    const animals = [wolf, carcass, prey];
    updateWildlife(animals, 0.1, 1847, { x: 30, z: 30 }, () => 1, () => {});
    expect(wolf.behavior).toBe('chase');
    expect(wolf.health).toBe(1);
    expect(carcass.carcassAge).toBeCloseTo(100.1);
    prey.x = 30;
    prey.z = 30;
    updateWildlife(animals, 0.1, 1847, { x: 0, z: 2 }, () => 1, () => {});
    expect(wolf.behavior).toBe('chase');
    expect(wolf.health).toBe(1);
    expect(carcass.carcassAge).toBeCloseTo(100.2);
  });

  it('heals an injured predator from a nearby carcass only with clear physical access and preserves the result', () => {
    const wolf = animal('wolf', 0, 0);
    wolf.health = 1;
    const deer = animal('deer', 0, 1.3);
    deer.health = 0;
    deer.carcassAge = 100;
    const animals = [wolf, deer];
    let wall = true;
    const player: CollisionBody = { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    const collision = createWildlifeCollision({
      animals: () => animals, player: () => ({ body: player, driving: false }), rover: () => null, groundY: () => 1,
      obstacles: () => ({ complete: true, obstacles: wall
        ? [{ type: 'segment', id: 'wall', a: { x: -2, z: 0.65 }, b: { x: 2, z: 0.65 }, radius: 0.1, bottomY: 1, topY: 3 }]
        : [] }),
    });
    updateWildlife(animals, 0.5, 1847, player.pose.position, () => 1, () => {}, undefined, collision);
    expect(wolf.health).toBe(1);
    expect(deer.carcassAge).toBeCloseTo(100.5);
    wall = false;
    for (let i = 0; i < 15; i++) {
      updateWildlife(animals, 0.1, 1847, player.pose.position, () => 1, () => {}, undefined, collision);
    }
    expect(wolf.health).toBeGreaterThan(1);
    expect(deer.carcassAge).toBeGreaterThan(101);
    expect(isWildlifeState(animals)).toBe(true);
    const saved = JSON.parse(JSON.stringify(animals)) as AnimalState[];
    expect(isWildlifeState(saved)).toBe(true);
    expect(saved[0].health).toBe(wolf.health);
    expect(saved[1].carcassAge).toBe(deer.carcassAge);
  });

  it('spawns deterministically in suitable habitats away from the player', () => {
    const spawn = safeSpawn(1847)!;
    const animals = createWildlife(1847, spawn);
    expect(animals).toEqual(createWildlife(1847, spawn));
    expect(new Set(animals.map(item => item.species))).toEqual(new Set([
      'deer', 'rabbit', 'wolf', 'bird', 'bear', 'snake', 'squirrel',
      'reindeer', 'moose', 'cow', 'sheep', 'fox', 'horse',
    ]));
    expect(isWildlifeState(animals)).toBe(true);
    for (const item of animals) {
      expect(biomeAt(item.x, item.z, 1847)).not.toBe('ocean');
      expect(Math.hypot(item.x - spawn.x, item.z - spawn.z)).toBeGreaterThanOrEqual(item.species === 'wolf' ? 14 : 6);
    }
  });

  it('starts grazing species in small separated groups while retaining deterministic save records', () => {
    const animals = createWildlife(1847, safeSpawn(1847)!);
    for (const species of ['cow', 'sheep', 'deer', 'reindeer'] as const) {
      const group = animals.filter(item => item.species === species);
      expect(group.length).toBeGreaterThanOrEqual(2);
      const first = group[0].geographic!;
      for (const member of group.slice(1)) {
        const distance = geographicDistanceMeters(first, member.geographic!);
        expect(distance).toBeGreaterThanOrEqual(1.5);
        expect(distance).toBeLessThan(12);
      }
    }
    expect(isWildlifeState(animals)).toBe(true);
  });

  it('draws separated grazers toward a living herd leader and gives danger priority', () => {
    const leader = { ...animal('sheep', 0, 0), behavior: 'rest' as const };
    const follower = { ...animal('sheep', 0, 8), id: 'sheep-1', behavior: 'rest' as const };
    const animals: AnimalState[] = [follower, leader];
    updateWildlife(animals, 1, 1847, { x: 100, z: 100 }, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720);
    expect(follower.behavior).toBe('wander');
    expect(follower.z).toBeLessThan(8);
    const wolf = animal('wolf', 0, follower.z - 2);
    animals.push(wolf);
    const before = follower.z;
    updateWildlife(animals, 0.1, 1847, { x: 100, z: 100 }, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720);
    expect(follower.behavior).toBe('flee');
    expect(follower.z).toBeGreaterThan(before);
  });

  it('flees threats and lets predators attack prey and the player', () => {
    const deer = animal('deer', 0, 0);
    const wolf = animal('wolf', 0, 0.6);
    const animals = [deer, wolf];
    updateWildlife(animals, 0.1, 1847, { x: 30, z: 30 }, () => 1, () => { throw new Error('unexpected player damage'); });
    expect(deer.behavior).toBe('flee');
    expect(deer.health).toBe(2);
    let damage = 0;
    wolf.attackTimer = 0;
    updateWildlife(animals, 0.1, 1847, { x: wolf.x, z: wolf.z }, () => 1, value => { damage += value; });
    expect(damage).toBe(8);
  });

  it('startles prey from farther away when the player runs, but not when still or walking', () => {
    for (const motion of [
      { movement: 0, running: true },
      { movement: 1, running: false },
      { movement: 1, running: true },
    ]) {
      const deer = animal('deer', 0, 0);
      deer.behavior = 'rest';
      updateWildlife([deer], 0.1, 1847, { x: 0, z: 6 }, () => 1, () => {},
        movePlanetPosition, undefined, motion);
      expect(deer.behavior).toBe(motion.running && motion.movement > 0 ? 'flee' : 'rest');
      if (motion.running && motion.movement > 0) expect(deer.z).toBeLessThan(0);
    }
    const distant = animal('deer', 0, 0);
    distant.behavior = 'rest';
    updateWildlife([distant], 0.1, 1847, { x: 0, z: 9 }, () => 1, () => {},
      movePlanetPosition, undefined, { movement: 1, running: true });
    expect(distant.behavior).toBe('rest');
    const bird = animal('bird', 0, 0);
    bird.behavior = 'rest';
    updateWildlife([bird], 0.1, 1847, { x: 0, z: 6 }, () => 1, () => {},
      movePlanetPosition, undefined, { movement: 1, running: true });
    expect(bird.behavior).toBe('fly');
  });

  it('lets diurnal prey rest at night and nocturnal foxes rest at midday, but wakes them for threats', () => {
    const sheep = animal('sheep', 0, 0);
    const fox = animal('fox', 30, 0);
    fox.health = 2;
    const farPlayer = { x: 100, z: 100 };
    const update = (subject: AnimalState, minute: number, player = farPlayer, running = false) =>
      updateWildlife([subject], 0.1, 1847, player, () => 1, () => {}, movePlanetPosition, undefined,
        { movement: running ? 1 : 0, running }, minute);
    update(sheep, 0);
    update(fox, 720);
    expect(sheep.behavior).toBe('rest');
    expect(fox.behavior).toBe('rest');
    const before = sheep.z;
    update(sheep, 0, { x: 0, z: 6 }, true);
    expect(sheep.behavior).toBe('flee');
    expect(sheep.z).toBeLessThan(before);
    sheep.behavior = 'rest';
    sheep.decisionTimer = 0;
    update(sheep, 720);
    expect(sheep.decisions).toBe(1);
    fox.attackTimer = 0;
    update(fox, 720, { x: 30, z: 1 });
    expect(fox.behavior).toBe('chase');
    expect(isWildlifeState([sheep, fox])).toBe(true);
  });

  it.each(['fox', 'bear'] as const)('makes prey flee a nearby %s without player involvement', species => {
    const deer = animal('deer', 0, 0);
    const predator = animal(species, 0, -3);
    deer.behavior = 'rest';
    predator.behavior = 'rest';
    updateWildlife([deer, predator], 0.1, 1847, { x: 30, z: 30 }, () => 1,
      () => { throw new Error('unexpected player damage'); });
    expect(deer.behavior).toBe('flee');
    expect(deer.z).toBeGreaterThan(0);
    expect(predator.behavior).toBe('chase');
  });

  it('does not react to dead or distant predators', () => {
    const deer = animal('deer', 0, 0);
    const bear = animal('bear', 0, -2);
    const fox = animal('fox', 0, -6);
    deer.behavior = 'rest';
    bear.health = 0;
    updateWildlife([deer, bear, fox], 0.1, 1847, { x: 30, z: 30 }, () => 1,
      () => { throw new Error('unexpected player damage'); });
    expect(deer.behavior).toBe('rest');
  });

  it.each(['wolf', 'fox', 'bear'] as const)('identifies a %s when it attacks the player', species => {
    const predator = animal(species, 0, 0);
    const attacks: Array<{ damage: number; species: string }> = [];
    updateWildlife([predator], 0.1, 1847, { x: 0, z: 0.5 }, () => 1,
      (damage, attacker) => { attacks.push({ damage, species: attacker }); });
    updateWildlife([predator], 0.1, 1847, { x: 0, z: 0.5 }, () => 1,
      (damage, attacker) => { attacks.push({ damage, species: attacker }); });
    expect(attacks).toEqual([{ damage: 8, species }]);
  });

  it.each([
    { species: 'wolf', separation: 0.9 },
    { species: 'fox', separation: 0.9 },
    { species: 'bear', separation: 1.3 },
  ] as const)('keeps a pursuing $species at attack distance without crossing the player', ({ species, separation }) => {
    const predator = animal(species, 0, 0);
    const player = { x: 0, z: 2 };
    const attacks: number[] = [];
    updateWildlife([predator], 1, 1847, player, () => 1, damage => { attacks.push(damage); });
    expect(geographicDistanceMeters(planetPositionToGeographic(predator.x, predator.z),
      planetPositionToGeographic(player.x, player.z))).toBeGreaterThanOrEqual(separation - 0.001);
    expect(predator.z).toBeLessThan(player.z);
    expect(attacks).toEqual([]);
    updateWildlife([predator], 0.1, 1847, player, () => 1, damage => { attacks.push(damage); });
    expect(attacks).toEqual([8]);
    expect(predator.z).toBeLessThanOrEqual(player.z - separation + 0.001);
    const stoppedAt = predator.z;
    player.z += 2;
    updateWildlife([predator], 0.1, 1847, player, () => 1, () => {});
    expect(predator.z).toBeGreaterThan(stoppedAt);
  });

  it.each(['player', 'prey'] as const)('keeps a wolf facing a stationary $0 at body contact', target => {
    const wolf = animal('wolf', 0, 0);
    const deer = animal('deer', 0, 1.33);
    const animals = target === 'prey' ? [wolf, deer] : [wolf];
    const player: CollisionBody = { id: 'player',
      pose: { position: target === 'player' ? { x: 0, z: 1.08 } : { x: 30, z: 30 }, bottomY: 1 },
      radius: 0.35, height: 1.75 };
    const collision = createWildlifeCollision({
      animals: () => animals, player: () => ({ body: player, driving: false }),
      rover: () => null, groundY: () => 1, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    const move: typeof movePlanetPosition = (position, bearing, distance, geographic) =>
      movePlanetPosition(position, bearing, position === deer ? 0 : distance, geographic);
    let maximumDrift = 0;
    let damage = 0;
    for (let i = 0; i < 45; i++) {
      updateWildlife(animals, 1 / 30, 1847, player.pose.position, () => 1, value => { damage += value; }, move, collision);
      maximumDrift = Math.max(maximumDrift, Math.hypot(wolf.x, wolf.z));
    }
    expect(wolf.behavior).toBe('chase');
    expect(maximumDrift).toBeLessThan(0.02);
    expect(Math.abs(Math.atan2(Math.sin(wolf.heading), Math.cos(wolf.heading)))).toBeLessThan(0.05);
    expect(target === 'prey' ? deer.health : damage).toBe(target === 'prey' ? 2 : 8);
  });

  it('lets a bear reach and damage stationary prey without moving through it', () => {
    const bear = animal('bear', 0, 0);
    const deer = animal('deer', 0, 2);
    const move: typeof movePlanetPosition = (position, bearing, distance, geographic) =>
      movePlanetPosition(position, bearing, position === deer ? 0 : distance, geographic);
    updateWildlife([bear, deer], 1, 1847, { x: 30, z: 30 }, () => 1, () => {}, move);
    updateWildlife([bear, deer], 0.1, 1847, { x: 30, z: 30 }, () => 1, () => {}, move);
    expect(deer.health).toBe(2);
    expect(deer.z - bear.z).toBeGreaterThanOrEqual(1.299);
  });

  it('retains predator kills as bounded carcasses and rejects malformed save state', () => {
    const wolf = animal('wolf', 0, 0);
    const rabbit = animal('rabbit', 0, 0.1);
    const animals = [wolf, rabbit];
    const hits: AnimalState[] = [];
    updateWildlife(animals, 0.1, 1847, { x: 30, z: 30 }, () => 1, () => {},
      undefined, undefined, undefined, undefined, prey => hits.push(prey));
    expect(animals.map(item => item.species)).toEqual(['wolf', 'rabbit']);
    expect(hits).toEqual([rabbit]);
    expect(rabbit).toMatchObject({ health: 0, carcassAge: 0.1, behavior: 'rest' });
    expect(isWildlifeState(animals)).toBe(true);
    expect(isWildlifeState([{ ...rabbit, carcassAge: undefined }])).toBe(false);
    expect(isWildlifeState([{ ...rabbit, carcassAge: -1 }])).toBe(false);
    expect(isWildlifeState([{ ...rabbit, carcassAge: 48 * 3600 }])).toBe(false);
    expect(isWildlifeState([{ ...wolf, carcassAge: 1 }])).toBe(false);
    expect(isWildlifeState([{ ...wolf, health: -1 }])).toBe(false);
    expect(isWildlifeState([wolf, wolf])).toBe(false);
    const saved = JSON.parse(JSON.stringify(animals)) as AnimalState[];
    expect(isWildlifeState(saved)).toBe(true);
    updateWildlife(saved, 48 * 3600 - 0.1, 1847, { x: 30, z: 30 }, () => 1, () => {});
    expect(saved.map(item => item.species)).toEqual(['wolf']);
  });

  it('moves wildlife by real meters at high latitudes and preserves canonical positions', () => {
    const projected = geographicToPlanetPosition(60, 10);
    const deer = animal('deer', projected.x, projected.z);
    const origin = planetPositionToGeographic(projected.x, projected.z);
    deer.geographic = origin;
    deer.heading = Math.PI / 2;
    deer.decisionTimer = 1;
    updateWildlife([deer], 1, 1847, { x: 0, z: 0 }, () => 1, () => {});

    expect(deer.geographic?.latitude).toBeCloseTo(60, 5);
    expect(geographicDistanceMeters(origin, deer.geographic!)).toBeCloseTo(0.84, 5);
    expect(isWildlifeState([deer])).toBe(true);
    expect(isWildlifeState([{ ...deer, geographic: { ...deer.geographic!, longitude: 180 } }])).toBe(false);
  });

  it('keeps behavior and saved identity while an animal moves around a tree', () => {
    const deer = animal('deer', 0, 0);
    deer.heading = Math.PI / 2;
    deer.decisionTimer = 10;
    const animals = [deer];
    let player: CollisionBody = { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    const rover: CollisionBody = { id: 'rover', pose: { position: { x: 40, z: 40 }, bottomY: 1 }, radius: 2.1, height: 1.9 };
    const tree: CollisionObstacle = { type: 'circle', id: 'tree', position: { x: 1.5, z: 0 },
      radius: 0.3, bottomY: 1, topY: 5 };
    const collision = createWildlifeCollision({ animals: () => animals, player: () => ({ body: player, driving: false }),
      rover: () => rover, groundY: () => 1, obstacles: () => ({ complete: true, obstacles: [tree] }) });
    for (let frame = 0; frame < 90; frame++) {
      updateWildlife(animals, 1 / 30, 1847, player.pose.position, () => 1, () => {}, movePlanetPosition, collision);
      expect(geographicDistanceMeters(deer.geographic!, planetPositionToGeographic(1.5, 0))).toBeGreaterThanOrEqual(0.899);
    }
    expect(deer.behavior).toBe('wander');
    expect(Math.abs(deer.z)).toBeGreaterThan(0.2);
    expect(isWildlifeState(animals)).toBe(true);
    expect(animals[0].id).toBe('deer-0');
    expect(animals[0].health).toBe(3);
  });

  it('lets a resting animal gently escape an overlap without changing its behavior or identity', () => {
    const deer = animal('deer', 0, 0);
    deer.behavior = 'rest';
    deer.decisionTimer = 10;
    const animals = [deer];
    const player: CollisionBody = { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    const rover: CollisionBody = { id: 'rover', pose: { position: { x: 40, z: 40 }, bottomY: 1 }, radius: 1, height: 1.9 };
    const tree: CollisionObstacle = { type: 'circle', id: 'tree', position: { x: 0.5, z: 0 },
      radius: 0.3, bottomY: 1, topY: 5 };
    const collision = createWildlifeCollision({ animals: () => animals, player: () => ({ body: player, driving: false }),
      rover: () => rover, groundY: () => 1, obstacles: () => ({ complete: true, obstacles: [tree] }) });
    for (let frame = 0; frame < 5; frame++) {
      updateWildlife(animals, 0.1, 1847, player.pose.position, () => 1, () => {}, movePlanetPosition, collision);
    }
    expect(deer.x).toBeLessThan(-0.15);
    expect(deer.behavior).toBe('rest');
    expect(deer.id).toBe('deer-0');
    expect(isWildlifeState(animals)).toBe(true);
  });

  it('permits a saved animal already in wet ground and outside its home radius to move toward safety', () => {
    const deer = animal('deer', 50, 0);
    deer.homeX = 0;
    deer.heading = -Math.PI / 2;
    deer.decisionTimer = 10;
    const animals = [deer];
    const player: CollisionBody = { id: 'player', pose: { position: { x: 150, z: 150 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    const rover: CollisionBody = { id: 'rover', pose: { position: { x: 140, z: 140 }, bottomY: 1 }, radius: 1, height: 1.9 };
    const ground = (x: number) => 0.05 + (50 - x) * 0.01;
    const collision = createWildlifeCollision({ animals: () => animals, player: () => ({ body: player, driving: false }),
      rover: () => rover, groundY: (_animal, point) => ground(point.x),
      obstacles: () => ({ complete: true, obstacles: [] }) });
    updateWildlife(animals, 1, 1847, player.pose.position, ground, () => {}, movePlanetPosition, collision);
    expect(deer.x).toBeLessThan(49.2);
    expect(ground(deer.x)).toBeGreaterThan(0.05);
    expect(isWildlifeState(animals)).toBe(true);
  });

  it('does not spend predator cooldown or deal damage through a wall or an unavailable query', () => {
    const wolf = animal('wolf', 0, 0);
    const animals = [wolf];
    const player: CollisionBody = { id: 'player', pose: { position: { x: 1, z: 0 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    const rover: CollisionBody = { id: 'rover', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 2.1, height: 1.9 };
    const wall: CollisionObstacle = { type: 'segment', id: 'wall', a: { x: 0.5, z: -1 }, b: { x: 0.5, z: 1 },
      radius: 0.1, bottomY: 1, topY: 3.4 };
    let mode: 'wall' | 'unavailable' | 'clear' = 'wall';
    const collision = createWildlifeCollision({ animals: () => animals, player: () => ({ body: player, driving: false }),
      rover: () => rover, groundY: () => 1, obstacles: () => mode === 'unavailable'
        ? { complete: false, reason: 'unavailable' }
        : { complete: true, obstacles: mode === 'wall' ? [wall] : [] } });
    const damage: number[] = [];
    const step = () => updateWildlife(animals, 0, 1847, player.pose.position, () => 1,
      value => damage.push(value), movePlanetPosition, collision);
    step();
    expect(wolf.behavior).toBe('chase');
    expect(wolf.attackTimer).toBe(0);
    expect(damage).toEqual([]);
    mode = 'unavailable';
    step();
    expect(wolf.attackTimer).toBe(0);
    expect(damage).toEqual([]);
    mode = 'clear';
    step();
    expect(damage).toEqual([8]);
    expect(wolf.attackTimer).toBe(2);
  });

  it('retains predator-prey attacks at body contact and shields a seated driver with the rover', () => {
    const bear = animal('bear', 0, 0);
    const deer = animal('deer', 1.55, 0);
    const animals = [bear, deer];
    let player: CollisionBody = { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.35, height: 1.75 };
    let rover: CollisionBody = { id: 'rover', pose: { position: { x: 40, z: 40 }, bottomY: 1 }, radius: 2.1, height: 1.9 };
    let driving = false;
    const collision = createWildlifeCollision({ animals: () => animals, player: () => ({ body: player, driving }),
      rover: () => rover, groundY: () => 1, obstacles: () => ({ complete: true, obstacles: [] }) });
    updateWildlife(animals, 0, 1847, player.pose.position, () => 1, () => {}, movePlanetPosition, collision);
    expect(deer.health).toBe(2);
    expect(bear.attackTimer).toBe(2);
    bear.attackTimer = 0;
    driving = true;
    player = { ...player, pose: { ...player.pose, position: { x: 1, z: 0 } } };
    rover = { ...rover, pose: { position: { x: 1, z: 0 }, bottomY: 1 } };
    let damage = 0;
    updateWildlife(animals, 0, 1847, player.pose.position, () => 1, amount => { damage += amount; },
      movePlanetPosition, collision);
    expect(damage).toBe(0);
    expect(bear.attackTimer).toBe(0);
  });
});
