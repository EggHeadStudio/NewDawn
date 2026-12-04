import { transportBearing, type GeographicPosition } from '../../geography';
import { movePlanetPosition, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { CollisionBody, WildlifeCollision } from '../../wildlife-collision';

export const HORSE_FEED_INTERVAL = 8;
export const HORSE_FEED_TRUST = 0.25;
export const HORSE_OWNER = 'local-player' as const;
export interface HorseTraining {
  horseTrust?: number;
  horseFeedCooldown?: number;
  horseOwner?: typeof HORSE_OWNER;
}
export function validHorseTraining(animal: Record<string, unknown>) {
  const { horseTrust: trust, horseFeedCooldown: cooldown, horseOwner: owner } = animal;
  if (trust === undefined && cooldown === undefined && owner === undefined) return true;
  return animal.species === 'horse' && typeof trust === 'number' && Number.isFinite(trust) && trust >= 0 && trust <= 1
    && (cooldown === undefined || typeof cooldown === 'number' && Number.isFinite(cooldown) && cooldown >= 0 && cooldown <= HORSE_FEED_INTERVAL)
    && (owner === undefined || owner === HORSE_OWNER && trust === 1);
}
type Point = { x: number; z: number; geographic?: GeographicPosition };
interface RidingDependencies {
  animals(): AnimalState[];
  player(): Point & { y: number };
  heightAt(x: number, z: number): number;
  collision: WildlifeCollision;
  ready(animal: AnimalState): boolean;
  canStart(): boolean;
  payFood(): boolean;
  placePlayer(point: Point & { y: number }, heading: number, mounted: boolean): void;
  changed(): void;
  toast(message: string): void;
}

/** One local rider; ownership is saved on the existing stable animal record.
 * Active riding is transient: saves place the player at the last checked exit.
 * No population refill, free food, rigid bodies or unbounded distant updates.
 */
export function createHorseRiding(deps: RidingDependencies) {
  let mounted: AnimalState | undefined;
  let speed = 0, balance = 1, stamina = 1, rideTime = 0, calmTime = 0, rearTime = 0, mounting = 0;
  let mountingOrigin: (Point & { y: number }) | undefined;
  let safeExit: (Point & { y: number }) | undefined;
  function current() {
    if (mounted && !deps.animals().includes(mounted)) reset();
    return mounted;
  }
  function reset() {
    mounted = undefined; safeExit = undefined; mountingOrigin = undefined;
    speed = 0; balance = 1; stamina = 1; rideTime = 0; calmTime = 0; rearTime = 0; mounting = 0;
  }
  function nearest() {
    return deps.animals().filter(animal => animal.species === 'horse' && animal.health > 0 && animal.juvenileAge === undefined
      && planetDistanceMeters(animal, deps.player()) < 4.5
      && Math.abs(deps.heightAt(animal.x, animal.z) - deps.player().y) < 1)
      .sort((a, b) => planetDistanceMeters(a, deps.player()) - planetDistanceMeters(b, deps.player()))[0];
  }
  function reachable(animal: AnimalState, reach: number) {
    return deps.collision.canAttack(deps.collision.playerBody(), deps.collision.animalBody(animal), reach).allowed;
  }
  function exitSite(animal: AnimalState) {
    const ground = deps.heightAt(animal.x, animal.z);
    for (const side of [90, -90, 135, -135]) {
      const point = movePlanetPosition(animal, animal.heading * 180 / Math.PI + side, 2.1, animal.geographic);
      const y = deps.heightAt(point.x, point.z);
      if (!Number.isFinite(y) || y < 0.3 || Math.abs(y - ground) > 0.55) continue;
      const body: CollisionBody = { ...deps.collision.playerBody(), pose: {
        position: { x: animal.x, z: animal.z, geographic: animal.geographic }, bottomY: ground + 0.65,
      } };
      const result = deps.collision.moveBody({ body, to: { position: point, bottomY: y }, dt: 0.4 });
      if (result.status !== 'incomplete' && planetDistanceMeters(result.pose.position, point) < 0.02
        && (result.status === 'clear' || result.status === 'separating' || result.status === 'slid')) return { ...point, y };
    }
    return undefined;
  }
  function dismount(forced = false) {
    const animal = current();
    if (!animal) return false;
    if (!forced && Math.abs(speed) > 0.3) { deps.toast('Stop the horse first'); return true; }
    const exit = exitSite(animal);
    if (!exit) { speed = 0; deps.toast('No clear dismount — move to open ground'); return true; }
    deps.placePlayer(exit, animal.heading, false);
    animal.homeX = animal.x; animal.homeZ = animal.z;
    animal.behavior = 'rest'; animal.decisionTimer = 4;
    reset();
    deps.changed();
    return true;
  }
  function mount(animal = nearest()) {
    if (current()) return dismount();
    if (!deps.canStart() || !animal) return false;
    if (!deps.ready(animal)) { deps.toast('Riding models loading — try again'); return true; }
    if (!(animal.horseTrust! > 0)) { deps.toast('Offer food before approaching — Interact'); return true; }
    if (planetDistanceMeters(animal, deps.player()) > 2.6 || !reachable(animal, 2.6)) {
      deps.toast('Move beside the horse'); return true;
    }
    const exit = exitSite(animal);
    if (!exit) { deps.toast('Horse needs clear ground beside it'); return true; }
    // Reserve the complete mounted height, not only the horse's back.
    const body = deps.collision.animalBody(animal);
    const room = deps.collision.moveBody({ body: { ...body, height: 3.1 }, to: body.pose, dt: 0 });
    if (room.status !== 'clear') { deps.toast('Not enough room to mount'); return true; }
    mounted = animal; safeExit = exit; speed = 0; balance = 1; stamina = 1;
    mountingOrigin = { ...deps.player() };
    mounting = 0.45;
    animal.behavior = 'rest'; delete animal.activity;
    deps.toast(animal.horseOwner ? 'Mounted — movement steers; Interact exits' : 'Wild horse — Space / A calms; steer against its sway');
    return true;
  }
  function interact() {
    if (current()) return dismount();
    if (!deps.canStart()) return false;
    const animal = nearest();
    if (!animal) return false;
    if (animal.horseOwner) return mount(animal);
    return offerFood(animal);
  }
  function offerFood(animal: AnimalState) {
    if (!reachable(animal, 4.5)) { deps.toast('Horse is out of reach or behind cover'); return true; }
    if ((animal.horseFeedCooldown ?? 0) > 0) { deps.toast(`Let horse eat — ${Math.ceil(animal.horseFeedCooldown!)}s`); return true; }
    if (!deps.payFood()) { deps.toast('Offer horse 1 food from your pack'); return true; }
    animal.horseTrust = Math.min(1, (animal.horseTrust ?? 0) + HORSE_FEED_TRUST);
    animal.horseFeedCooldown = HORSE_FEED_INTERVAL;
    animal.hunger = Math.max(0, (animal.hunger ?? 0) - 0.35);
    if (animal.horseTrust === 1) animal.horseOwner = HORSE_OWNER;
    animal.behavior = 'rest'; animal.decisionTimer = HORSE_FEED_INTERVAL; animal.activity = 'feed';
    deps.changed();
    deps.toast(animal.horseOwner ? 'Horse trusts you — Interact to ride' : `Horse trust ${Math.round(animal.horseTrust * 100)}% — Jump / V to try riding`);
    return true;
  }
  function feedOwned() {
    if (current() || !deps.canStart()) return false;
    const animal = nearest();
    return animal?.horseOwner && (animal.hunger ?? 0) >= 0.35 ? offerFood(animal) : false;
  }
  function feedingHint() {
    if (current() || !deps.canStart()) return undefined;
    const animal = nearest();
    return animal?.horseOwner && (animal.hunger ?? 0) >= 0.35 ? 'Feed horse · 1 food' : undefined;
  }
  function calm() {
    if (!current()) return false;
    calmTime = 0.7;
    return true;
  }
  function update(dt: number, inputX: number, inputZ: number) {
    const animal = current();
    if (!animal) return undefined;
    if (![dt, inputX, inputZ].every(Number.isFinite) || dt < 0) return 0;
    dt = Math.min(0.1, dt);
    if (animal.health <= 0) {
      speed = 0;
      dismount(true);
      return 0;
    }
    rideTime += dt; mounting = Math.max(0, mounting - dt);
    calmTime = Math.max(0, calmTime - dt); rearTime = Math.max(0, rearTime - dt);
    const wildness = animal.horseOwner ? 0 : 1 - (animal.horseTrust ?? 0);
    const sway = Math.sin(rideTime * 2.4);
    const calming = calmTime > 0;
    balance = Math.max(0, Math.min(1, balance + dt * (wildness
      ? (calming ? 0.42 : -0.16) - Math.abs(inputX + sway) * wildness * 0.14 : 0.3)));
    if (wildness && Math.floor((rideTime - dt) / 4) !== Math.floor(rideTime / 4) && !calming) rearTime = 1.1;
    if (balance <= 0) {
      speed = 0; rearTime = 0;
      deps.toast('Lost balance — horse refused the rider');
      dismount(true);
      return 0;
    }
    const targetSpeed = mounting > 0 || rearTime > 0 ? 0 : Math.max(0, Math.min(1, -inputZ))
      * (stamina > 0.15 && (animal.hunger ?? 0) < 0.8 ? 5 : 1.5);
    speed += Math.max(-dt * 5, Math.min(dt * 2.5, targetSpeed - speed));
    stamina = Math.max(0, Math.min(1, stamina + dt * (speed > 2 ? -0.045 : 0.12)));
    const old = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
    const steer = Math.max(-1, Math.min(1, inputX)) * (1 - wildness * 0.55) + sway * wildness * (calming ? 0.1 : 0.65);
    const heading = animal.heading + steer * dt * 1.3;
    const next = movePlanetPosition(animal, heading * 180 / Math.PI, speed * dt, old);
    const y = deps.heightAt(next.x, next.z), ground = deps.heightAt(animal.x, animal.z);
    const body = deps.collision.animalBody(animal);
    const result = deps.collision.moveBody({ body: { ...body, height: 3.1 },
      to: { position: next, bottomY: y, bearingDegrees: heading * 180 / Math.PI }, dt,
      canOccupy: point => {
        const height = deps.heightAt(point.x, point.z);
        return Number.isFinite(height) && height > 0.3 && Math.abs(height - ground) <= Math.max(0.08, speed * dt * 0.5);
      } });
    if (Number.isFinite(y) && y > 0.3 && result.status === 'clear') {
      const previous = { x: animal.x, z: animal.z, geographic: animal.geographic, heading: animal.heading };
      animal.x = next.x; animal.z = next.z;
      animal.geographic = { ...next.geographic, altitude: y };
      animal.heading = transportBearing(old, next.geographic, heading * 180 / Math.PI) * Math.PI / 180;
      const exit = exitSite(animal);
      if (exit) safeExit = exit;
      else { Object.assign(animal, previous); speed = 0; }
    } else speed = 0;
    animal.behavior = speed > 0.025 ? 'wander' : 'rest';
    delete animal.activity;
    deps.placePlayer({ ...animal, y: deps.heightAt(animal.x, animal.z) + 0.65 }, animal.heading, true);
    return speed / 5;
  }
  function hint() {
    if (current()) return `Dismount · balance ${Math.round(balance * 100)}% · stamina ${Math.round(stamina * 100)}%`;
    if (!deps.canStart()) return undefined;
    const animal = nearest();
    if (!animal) return undefined;
    return animal.horseOwner ? 'Ride horse' : (animal.horseFeedCooldown ?? 0) > 0
      ? `Horse eating · ${Math.ceil(animal.horseFeedCooldown!)}s` : `Feed horse · 1 food · ${Math.round((animal.horseTrust ?? 0) * 100)}%`;
  }
  return { interact, mount, dismount, calm, update, hint, reset, feedOwned, feedingHint,
    get animal() { return current(); },
    get rear() { return rearTime > 0; },
    get speed() { return speed; },
    get balance() { return balance; },
    get mounting() { return mounting; },
    get mountingOrigin() { return mountingOrigin; },
    savedPlayer: () => current() ? safeExit : undefined,
  };
}
