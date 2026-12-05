/**
 * Optional, independent night megafauna. Canonical planet metres in state;
 * renderer projection is supplied by the owning runtime. No combat/loot hooks.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isGeographicPosition, transportBearing, type GeographicPosition } from '../../geography';
import { movePlanetPosition, planetDistanceMeters, planetPositionToGeographic, PLANET_WIDTH } from '../../planet';
import { CREATURE_LOD, creatureLODGeometries, installCreatureLOD, releaseCreatureLOD, updateCreatureLOD } from '../../creature-lod';

export type WandererKind = 'tall-tusked' | 'broad-backed';
export type WandererPoint = { x: number; z: number };
export const WANDERER_LIMITS = Object.freeze({
  max: 2, nearMeters: 950, visibleMeters: 1500, spawnAttempts: 12,
  contactsPerStep: 32, damageInterval: 2, stepSeconds: 0.1, maxFrameSeconds: 0.5,
});
/** Dimensions, not runtime scaling of a humanoid. GLBs are authored in metres. */
export const WANDERER_SPEC = {
  'tall-tusked': { width: 74, height: 162, length: 174, hip: 56, leg: 29, footX: 18, footZ: 30,
    footRadius: 7, speed: 1.4, bodyBottom: 57, bodyTop: 126, bodyRadius: 38 },
  'broad-backed': { width: 114, height: 98, length: 214, hip: 32, leg: 18, footX: 30, footZ: 42,
    footRadius: 10, speed: 0.9, bodyBottom: 33, bodyTop: 90, bodyRadius: 59 },
} as const;
const kinds: WandererKind[] = ['tall-tusked', 'broad-backed'];
const TAU = Math.PI * 2;
const CYCLE = 24;
const STANCE = 0.78;
const feet = [
  { name: 'FL', side: -1, front: 1, phase: 0 },
  { name: 'RR', side: 1, front: -1, phase: 0.25 },
  { name: 'FR', side: 1, front: 1, phase: 0.5 },
  { name: 'RL', side: -1, front: -1, phase: 0.75 },
] as const;

export interface WandererState extends WandererPoint {
  id: string;
  kind: WandererKind;
  geographic: GeographicPosition;
  /** Radians: zero = north/+local Z. */
  heading: number;
  age: number;
  turnIn: number;
  decisions: number;
  damageIn: number;
}
export interface WandererSnapshot {
  version: 1;
  seed: number;
  attemptedDay: number;
  remainder: number;
  creatures: WandererState[];
}
export interface WandererFoot extends WandererPoint {
  name: typeof feet[number]['name'];
  y: number;
  planted: boolean;
}
export interface WandererPose {
  state: Readonly<WandererState>;
  y: number;
  pitch: number;
  roll: number;
  feet: readonly WandererFoot[];
  moving: boolean;
}
interface WandererContactBounds extends WandererPoint {
  id: string;
  bottom: number;
  top: number;
  /** Conservative horizontal bounding radius in metres. */
  radius: number;
}
export type WandererContact<S, B = S> = WandererContactBounds & (
  { kind: 'structure'; target: S } | { kind: 'building'; target: B }
);
export interface WandererDependencies<S, B = S> {
  seed: number;
  heightAt(x: number, z: number): number | undefined;
  player(): WandererPoint;
  calendar(): { day: number; night: boolean };
  /** Usually kind => view.isLoaded(kind). Pending/failed invisible art must
   * never move or crush structures. Poses still request the local model load. */
  presentationReady(kind: WandererKind): boolean;
  /** Must check NPCs/living bodies, including unloaded spawn reservations.
   * Throw/unavailable => refuse spawn. Radius includes the entire silhouette. */
  spawnClear(point: WandererPoint, radius: number): boolean;
  /** Spatially indexed query, never a whole-world scan. Honour the supplied cap. */
  contacts(point: WandererPoint, radius: number, limit: number): readonly WandererContact<S, B>[];
  /** Existing protection policy (stocked Storage, smelters, batteries, etc). */
  canDamage(contact: WandererContact<S, B>): boolean;
  /** Route through existing construction/building damage + removal/VFX paths. */
  damageStructure(target: S, force: number): void;
  damageBuilding(target: B, force: number): void;
  onTerrainFailure?(id: string, reason: 'spawn' | 'movement'): void;
}

function finite(n: unknown): n is number { return typeof n === 'number' && Number.isFinite(n); }
function record(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function point(v: unknown): v is WandererPoint & Record<string, unknown> {
  return record(v) && finite(v.x) && finite(v.z) && Math.abs(v.x) <= PLANET_WIDTH * 2 && Math.abs(v.z) <= PLANET_WIDTH * 2;
}
function random(seed: number, salt: number) {
  let x = (seed | 0) ^ Math.imul(salt + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}
function wrap(v: number) { return ((v % TAU) + TAU) % TAU; }
function offset(p: WandererPoint, heading: number, x: number, z: number) {
  return movePlanetPosition(p, (heading + Math.atan2(x, z)) * 180 / Math.PI, Math.hypot(x, z));
}
function copyState(s: WandererState): WandererState { return { ...s, geographic: { ...s.geographic } }; }
function frozenState(s: WandererState) {
  return Object.freeze({ ...s, geographic: Object.freeze({ ...s.geographic }) });
}
export type ReadonlyWandererSnapshot = Readonly<Omit<WandererSnapshot, 'creatures'>> & {
  readonly creatures: readonly ReturnType<typeof frozenState>[];
};
function freezeSnapshot(s: WandererSnapshot): ReadonlyWandererSnapshot {
  return Object.freeze({ ...s, creatures: Object.freeze(s.creatures.map(frozenState)) });
}

/** Missing optional data is accepted by restore(), not by this strict validator. */
export function isWandererSnapshot(value: unknown): value is WandererSnapshot {
  if (!record(value) || value.version !== 1 || !Number.isSafeInteger(value.seed)
    || !finite(value.attemptedDay) || !Number.isSafeInteger(value.attemptedDay) || value.attemptedDay < -1
    || !finite(value.remainder) || value.remainder < 0 || value.remainder >= 0.1
    || !Array.isArray(value.creatures) || value.creatures.length > 2) return false;
  const seen = new Set<string>();
  return value.creatures.every(s => {
    if (!point(s) || !record(s) || !kinds.includes(s.kind as WandererKind)
      || s.id !== `night-wanderer-${s.kind}` || seen.has(s.id as string)
      || !isGeographicPosition(s.geographic) || planetDistanceMeters(s, {
        x: s.geographic.longitude / 360 * PLANET_WIDTH, z: s.geographic.latitude / 360 * PLANET_WIDTH,
      }) > 0.05
      || !finite(s.heading) || s.heading < 0 || s.heading >= TAU
      || !finite(s.age) || s.age < 0 || s.age > 1e9
      || !finite(s.turnIn) || s.turnIn < 0 || s.turnIn > 90
      || !finite(s.damageIn) || s.damageIn < 0 || s.damageIn > WANDERER_LIMITS.damageInterval
      || !finite(s.decisions) || !Number.isSafeInteger(s.decisions) || s.decisions < 0 || s.decisions > 1e9) return false;
    seen.add(s.id as string);
    return true;
  });
}

/** Deterministic gait: three/four feet support the mass, no diagonal running gait. */
export function wandererFootCycle(age: number, phase: number, speed: number) {
  const t = ((age / CYCLE + phase) % 1 + 1) % 1;
  const stride = speed * CYCLE * STANCE;
  if (t < STANCE) return { forward: stride * (0.5 - t / STANCE), lift: 0, planted: true };
  const swing = (t - STANCE) / (1 - STANCE);
  const smooth = swing * swing * (3 - 2 * swing);
  return { forward: stride * (smooth - 0.5), lift: Math.sin(swing * Math.PI) * 5, planted: false };
}

/** Narrow fixture hook, not a mutable live-debug API. Parent restores this
 * checked optional subsystem state, then uses ordinary update + damage paths. */
export function createWandererFixture(input: {
  seed: number; kind: WandererKind; position: WandererPoint; heading: number;
  day?: number; age?: number;
}): ReadonlyWandererSnapshot {
  const { seed, kind, position, heading } = input;
  if (!point(position) || !kinds.includes(kind) || !finite(heading)) throw new TypeError('Invalid wanderer fixture');
  const snapshot: WandererSnapshot = {
    version: 1, seed, attemptedDay: input.day ?? 0, remainder: 0,
    creatures: [{ id: `night-wanderer-${kind}`, kind, x: position.x, z: position.z,
      geographic: planetPositionToGeographic(position.x, position.z), heading: wrap(heading),
      age: input.age ?? 0, turnIn: 60, decisions: 0, damageIn: 0 }],
  };
  if (!isWandererSnapshot(snapshot)) throw new TypeError('Invalid wanderer fixture state');
  return freezeSnapshot(snapshot);
}

export function createNightWanderers<S, B = S>(deps: WandererDependencies<S, B>) {
  if (!Number.isSafeInteger(deps.seed)) throw new TypeError('Wanderer seed must be a safe integer');
  let state: WandererSnapshot;
  let poses: WandererPose[] = [];
  const lastGrounded = new Map<string, WandererPose>();
  const terrainFailed = new Set<string>();
  function reset() {
    state = { version: 1, seed: deps.seed, attemptedDay: -1, remainder: 0, creatures: [] };
    poses = [];
    lastGrounded.clear();
    terrainFailed.clear();
  }
  reset();
  function height(p: WandererPoint) {
    try {
      const y = deps.heightAt(p.x, p.z);
      return finite(y) && y >= 0.6 && y < 9000 ? y : undefined;
    } catch { return undefined; }
  }
  function terrain(s: WandererState): Omit<WandererPose, 'moving'> | undefined {
    const spec = WANDERER_SPEC[s.kind];
    const center = height(s);
    if (center === undefined) return;
    const samples = feet.map(f => {
      const gait = wandererFootCycle(s.age, f.phase, spec.speed);
      const p = offset(s, s.heading, f.side * spec.footX, f.front * spec.footZ + gait.forward);
      const y = height(p);
      // Check pad corners too: do not bridge a narrow cliff on a single sample.
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) =>
        height(offset(p, s.heading, x * spec.footRadius, z * spec.footRadius)));
      if (y === undefined || corners.some(h => h === undefined || Math.abs(h - y) > 5)) return;
      return { x: p.x, z: p.z, name: f.name, y: y + gait.lift, ground: y, planted: gait.planted };
    });
    if (samples.some(f => !f)) return;
    const valid = samples as (WandererFoot & { ground: number })[];
    const grounds = valid.map(f => f.ground);
    if (Math.max(...grounds, center) - Math.min(...grounds, center) > 12) return;
    const average = grounds.reduce((sum, h) => sum + h, 0) / 4;
    const front = (grounds[0] + grounds[2]) / 2, rear = (grounds[1] + grounds[3]) / 2;
    const left = (grounds[0] + grounds[3]) / 2, right = (grounds[1] + grounds[2]) / 2;
    const pitch = -Math.atan2(front - rear, 2 * spec.footZ);
    const roll = Math.atan2(right - left, 2 * spec.footX);
    // Load-bearing suspension: modest crouch before overextending a leg. Reject
    // unbridgeable ground instead of stretching skin or floating a planted pad.
    const tilt = new THREE.Euler(pitch, 0, roll, 'YXZ');
    let bodyY: number | undefined;
    for (let drop = 0; drop <= 6; drop += 0.5) {
      const y = average - drop;
      const reachable = feet.every((f, index) => {
        const gait = wandererFootCycle(s.age, f.phase, spec.speed);
        const hip = new THREE.Vector3(f.side * spec.footX, spec.hip, f.front * spec.footZ).applyEuler(tilt);
        const target = new THREE.Vector3(f.side * spec.footX, valid[index].y - y, f.front * spec.footZ + gait.forward);
        return hip.distanceTo(target) <= spec.leg * 2 - 1;
      });
      if (reachable) { bodyY = y; break; }
    }
    if (bodyY === undefined) return;
    return { state: copyState(s), y: bodyY, pitch, roll, feet: valid };
  }
  function spawn(day: number, player: WandererPoint) {
    if (state.attemptedDay === day) return;
    state.attemptedDay = day; // One bounded attempt per calendar night, even in old worlds.
    for (const [index, kind] of kinds.entries()) {
      if (state.creatures.some(s => s.kind === kind)) continue;
      let failedTerrain = false;
      for (let attempt = 0; attempt < WANDERER_LIMITS.spawnAttempts; attempt++) {
        const salt = day * 71 + index * 1901 + attempt * 7;
        const angle = random(deps.seed, salt) * TAU;
        const p = movePlanetPosition(player, angle * 180 / Math.PI, 440 + random(deps.seed, salt + 1) * 240);
        const s: WandererState = { id: `night-wanderer-${kind}`, kind, x: p.x, z: p.z,
          geographic: planetPositionToGeographic(p.x, p.z), heading: wrap(angle + Math.PI / 2),
          age: 0, turnIn: 40, decisions: 0, damageIn: 2 };
        const spec = WANDERER_SPEC[kind];
        const radius = Math.hypot(spec.width, spec.length) / 2;
        if (state.creatures.some(other => planetDistanceMeters(other, s) < radius
          + Math.hypot(WANDERER_SPEC[other.kind].width, WANDERER_SPEC[other.kind].length) / 2 + 30)) continue;
        const spawnPose = terrain(s);
        if (!spawnPose) { failedTerrain = true; continue; }
        try { if (!deps.spawnClear(s, radius + 15)) continue; } catch { continue; }
        s.geographic.altitude = spawnPose.y;
        state.creatures.push(s);
        break;
      }
      if (failedTerrain && !state.creatures.some(s => s.kind === kind)) deps.onTerrainFailure?.(`night-wanderer-${kind}`, 'spawn');
    }
  }
  function damage(pose: WandererPose) {
    const s = pose.state, spec = WANDERER_SPEC[s.kind];
    const candidates = deps.contacts(s, Math.hypot(spec.width, spec.length) / 2 + 20, WANDERER_LIMITS.contactsPerStep);
    const seen = new Set<string>();
    for (const c of candidates.slice(0, WANDERER_LIMITS.contactsPerStep)) {
      if (!point(c) || !finite(c.bottom) || !finite(c.top) || c.bottom > c.top || !finite(c.radius)
        || c.radius < 0 || c.radius > 200 || typeof c.id !== 'string' || seen.has(c.id)) continue;
      seen.add(c.id);
      const footHit = pose.feet.some(f => f.planted && c.top >= f.y && c.bottom <= f.y + 8
        && planetDistanceMeters(f, c) <= spec.footRadius + c.radius);
      const bodyHit = c.top >= pose.y + spec.bodyBottom && c.bottom <= pose.y + spec.bodyTop
        && planetDistanceMeters(s, c) < spec.bodyRadius + c.radius;
      if ((!footHit && !bodyHit) || !deps.canDamage(c)) continue;
      if (c.kind === 'structure') deps.damageStructure(c.target, footHit ? 120 : 70);
      else if (c.kind === 'building') deps.damageBuilding(c.target, footHit ? 120 : 70);
    }
  }
  function step(player: WandererPoint) {
    poses = [];
    for (const s of state.creatures) {
      const distance = planetDistanceMeters(s, player);
      if (distance > WANDERER_LIMITS.nearMeters) {
        const pose = lastGrounded.get(s.id);
        if (pose && distance <= WANDERER_LIMITS.visibleMeters) poses.push({ ...pose, moving: false });
        continue; // No distant movement, damage, ageing or catch-up.
      }
      const before = terrain(s);
      if (!before) {
        if (!terrainFailed.has(s.id)) { terrainFailed.add(s.id); deps.onTerrainFailure?.(s.id, 'movement'); }
        lastGrounded.delete(s.id);
        continue; // Missing streamed terrain is not a licence to float or crush.
      }
      terrainFailed.delete(s.id);
      let ready = false;
      try { ready = deps.presentationReady(s.kind) === true; } catch { /* Fail closed. */ }
      if (!ready) {
        const waiting = { ...before, moving: false };
        lastGrounded.set(s.id, waiting);
        poses.push(waiting);
        continue;
      }
      const next = copyState(s);
      next.age += 0.1;
      next.turnIn = Math.max(0, next.turnIn - 0.1);
      if (next.turnIn === 0) {
        next.decisions++;
        next.turnIn = 35 + random(deps.seed, next.decisions + 400) * 40;
      }
      if (next.decisions > 0) next.heading = wrap(next.heading
        + (random(deps.seed, next.decisions * 13 + kinds.indexOf(s.kind) * 901) - 0.5) * 0.008 * 0.1);
      const p = movePlanetPosition(s, next.heading * 180 / Math.PI, WANDERER_SPEC[s.kind].speed * 0.1);
      next.x = p.x; next.z = p.z;
      next.heading = wrap(transportBearing(s.geographic, p.geographic, next.heading * 180 / Math.PI) * Math.PI / 180);
      next.geographic = planetPositionToGeographic(p.x, p.z);
      const pose = terrain(next);
      if (!pose || state.creatures.some(other => other !== s && planetDistanceMeters(other, next)
        < Math.hypot(WANDERER_SPEC[s.kind].width, WANDERER_SPEC[s.kind].length) / 2
          + Math.hypot(WANDERER_SPEC[other.kind].width, WANDERER_SPEC[other.kind].length) / 2 + 20)) {
        s.heading = wrap(s.heading + 0.002); // Slow local turn, never toward a target.
        const stationary = { ...before, state: copyState(s), moving: false };
        lastGrounded.set(s.id, stationary);
        poses.push(stationary);
        continue;
      }
      next.damageIn = Math.max(0, next.damageIn - 0.1);
      next.geographic.altitude = pose.y;
      Object.assign(s, next);
      const current = { ...pose, state: copyState(s), moving: true };
      lastGrounded.set(s.id, current);
      poses.push(current);
      if (s.damageIn <= 1e-8) {
        s.damageIn = WANDERER_LIMITS.damageInterval; // Claim before callbacks/re-entrancy.
        damage(current);
      }
    }
  }
  return {
    reset,
    /** Atomic reject on corrupt/mismatched data; undefined resets optional legacy field safely. */
    restore(value: unknown): boolean {
      if (value === undefined) { reset(); return true; }
      if (!isWandererSnapshot(value) || value.seed !== deps.seed) return false;
      state = { ...value, creatures: value.creatures.map(copyState) };
      poses = [];
      lastGrounded.clear();
      terrainFailed.clear();
      return true;
    },
    snapshot(): ReadonlyWandererSnapshot { return freezeSnapshot(state); },
    debug() {
      return Object.freeze({ snapshot: freezeSnapshot(state), poses: Object.freeze(poses.map(p => Object.freeze({
        ...p, state: frozenState(p.state), feet: Object.freeze(p.feet.map(f => Object.freeze({ ...f }))),
      }))) });
    },
    /** Return detached poses for scene rendering; update(0) is side-effect-free. */
    update(dt: number): readonly WandererPose[] {
      if (!finite(dt) || dt <= 0) return poses;
      const clock = deps.calendar(), player = deps.player();
      if (!point(player) || !Number.isSafeInteger(clock.day) || clock.day < 0 || typeof clock.night !== 'boolean') return poses = [];
      if (!clock.night) { state.remainder = 0; return poses = []; }
      state.remainder += Math.min(dt, WANDERER_LIMITS.maxFrameSeconds);
      if (state.remainder + 1e-9 < 0.1) return poses;
      spawn(clock.day, player);
      while (state.remainder + 1e-9 >= 0.1) {
        state.remainder = Math.max(0, state.remainder - 0.1);
        step(player);
      }
      if (state.remainder < 1e-9) state.remainder = 0;
      return poses;
    },
  };
}

export interface WandererProjection {
  /** Canonical point AND altitude -> parent-local coordinates. If parent is the
   * runtime's translated world group, do NOT subtract renderOrigin again.
   * Call view.update every render tick, including after relocation. */
  project(point: WandererPoint, altitude: number): THREE.Vector3;
  /** Convert canonical north heading to scene yaw (not raw planet X/Z). */
  yaw(point: WandererPoint, heading: number): number;
}

/** Owns at most two models. Local URLs only; explicit invisible fallback on load
 * failure (no substitute primitive presented as final art). retry() is explicit. */
export function createWandererView(parent: THREE.Object3D, projection: WandererProjection,
  options: { baseUrl?: string; onLoadError?: (kind: WandererKind, error: unknown) => void;
    artView?: (pose: WandererPose) => { distance: number; quality: 'low' | 'medium' | 'high' } } = {}) {
  const root = new THREE.Group();
  root.name = 'night-mountain-wanderers';
  parent.add(root);
  const entries = new Map<WandererKind, { visual: THREE.Group; mixer: THREE.AnimationMixer;
    padBind: Map<string, THREE.Quaternion> }>();
  const pending = new Set<WandererKind>();
  const failed = new Set<WandererKind>();
  const resources = new Set<GLTF>();
  let disposed = false;
  let latest: readonly WandererPose[] = [];
  function disposeAsset(gltf: GLTF) {
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), skeletons = new Set<THREE.Skeleton>();
    const textures = new Set<THREE.Texture>();
    creatureLODGeometries(gltf.scene).forEach(g => geometries.add(g));
    releaseCreatureLOD(gltf.scene);
    gltf.scene.traverse(o => {
      if (o instanceof THREE.Mesh) { geometries.add(o.geometry); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m)); }
      if (o instanceof THREE.SkinnedMesh) skeletons.add(o.skeleton);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
    geometries.forEach(g => g.dispose()); textures.forEach(t => t.dispose()); skeletons.forEach(s => s.dispose());
  }
  async function load(kind: WandererKind) {
    if (disposed || pending.has(kind) || entries.has(kind) || failed.has(kind)) return;
    pending.add(kind);
    let asset: GLTF | undefined;
    try {
      asset = await new GLTFLoader().loadAsync(`${options.baseUrl ?? import.meta.env.BASE_URL}assets/aliens/wanderer-${kind}-lod.glb`);
      if (disposed) { disposeAsset(asset); return; }
      const clip = asset.animations.find(c => c.name === 'wander');
      if (!clip || feet.some(f => !asset!.scene.getObjectByName(`upper_${f.name}`) || !asset!.scene.getObjectByName(`lower_${f.name}`)
        || !asset!.scene.getObjectByName(`pad_${f.name}`))) throw new Error('Invalid wanderer rig/clip');
      // No prototype clones needed: one asset of each kind, independently owned.
      const visual = asset.scene;
      installCreatureLOD(visual, CREATURE_LOD[kind]);
      visual.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false;
        const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
        for (const material of materials) {
          material.onBeforeCompile = shader => {
            // The upper silhouette extends beyond ground fog; the soles
            // still merge into it where the terrain is too far to render.
            shader.vertexShader = 'varying float dawnWandererHeight;\n' + shader.vertexShader.replace(
              '#include <project_vertex>', '#include <project_vertex>\ndawnWandererHeight = transformed.y;');
            shader.fragmentShader = 'varying float dawnWandererHeight;\n' + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>',
              `#if defined( USE_FOG ) && !defined( FOG_EXP2 )
                float heightHaze = mix( 1.0, 0.055, smoothstep( 2.0, 22.0, dawnWandererHeight ) );
                float depth = vFogDepth * ( fogNear <= 2.01 && fogFar <= 28.01 ? 1.0 : heightHaze );
                gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, depth ) );
              #else
                #include <fog_fragment>
              #endif`);
          };
          material.customProgramCacheKey = () => 'night-wanderer-fog-v3';
        }
      });
      visual.visible = false;
      root.add(visual);
      const mixer = new THREE.AnimationMixer(visual);
      mixer.clipAction(clip).play();
      visual.updateWorldMatrix(true, true);
      const rootInverse = root.getWorldQuaternion(new THREE.Quaternion()).invert();
      const padBind = new Map(feet.map(f => [f.name, visual.getObjectByName(`pad_${f.name}`)!.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInverse)]));
      entries.set(kind, { visual, mixer, padBind });
      resources.add(asset);
    } catch (error) {
      if (asset) disposeAsset(asset);
      if (!disposed) { failed.add(kind); options.onLoadError?.(kind, error); }
    } finally { pending.delete(kind); }
  }
  // Two-bone IK in world space, then convert rotations through actual rig parents.
  function aim(bone: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3) {
    const start = bone.getWorldPosition(new THREE.Vector3());
    const direction = end.getWorldPosition(new THREE.Vector3()).sub(start).normalize();
    const desired = target.clone().sub(start).normalize();
    const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromUnitVectors(direction, desired));
    const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parentQ.multiply(world));
    bone.updateWorldMatrix(false, true);
  }
  function render() {
    entries.forEach(e => { e.visual.visible = false; });
    for (const pose of latest.slice(0, 2)) {
      const kind = pose.state.kind;
      void load(kind);
      const entry = entries.get(kind);
      if (!entry) continue;
      const { visual, mixer } = entry;
      visual.visible = true;
      visual.position.copy(projection.project(pose.state, pose.y));
      visual.rotation.set(pose.pitch, projection.yaw(pose.state, pose.state.heading), pose.roll, 'YXZ');
      const artView = options.artView?.(pose);
      if (artView) updateCreatureLOD(visual, artView.distance, artView.quality);
      // Absolute phase prevents catch-up and keeps simulation/contact gait identical.
      mixer.setTime(pose.state.age % CYCLE);
      visual.updateWorldMatrix(true, true);
      for (const f of pose.feet) {
        const upper = visual.getObjectByName(`upper_${f.name}`)!;
        const lower = visual.getObjectByName(`lower_${f.name}`)!;
        const pad = visual.getObjectByName(`pad_${f.name}`)!;
        const hip = upper.getWorldPosition(new THREE.Vector3());
        const target = root.localToWorld(projection.project(f, f.y));
        const l1 = upper.getWorldPosition(new THREE.Vector3()).distanceTo(lower.getWorldPosition(new THREE.Vector3()));
        const l2 = lower.getWorldPosition(new THREE.Vector3()).distanceTo(pad.getWorldPosition(new THREE.Vector3()));
        const direction = target.clone().sub(hip);
        const d = THREE.MathUtils.clamp(direction.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
        direction.normalize();
        const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
        const bend = new THREE.Vector3(0, 0, 1).applyQuaternion(visual.quaternion);
        bend.addScaledVector(direction, -bend.dot(direction)).normalize();
        const knee = hip.clone().addScaledVector(direction, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
        aim(upper, lower, knee);
        aim(lower, pad, target);
        // Pads stay approximately horizontal instead of following knee rotation.
        const flat = root.getWorldQuaternion(new THREE.Quaternion())
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), projection.yaw(pose.state, pose.state.heading)))
          .multiply(entry.padBind.get(f.name)!);
        pad.quaternion.copy(pad.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(flat));
        pad.updateWorldMatrix(false, true);
      }
    }
  }
  return {
    root,
    isLoaded(kind: WandererKind) { return !disposed && entries.has(kind); },
    update(poses: readonly WandererPose[]) { if (!disposed) { latest = poses; render(); } },
    debug() {
      return Object.freeze(kinds.map(kind => {
        const entry = entries.get(kind), pose = latest.find(p => p.state.kind === kind);
        const world = entry?.visual.getWorldPosition(new THREE.Vector3());
        return Object.freeze({
          kind, authoredModelLoaded: !!entry, loading: pending.has(kind), failed: failed.has(kind),
          asset: `assets/aliens/wanderer-${kind}-lod.glb`, visible: entry?.visual.visible ?? false,
          lod: entry?.visual.userData.creatureLOD ?? 0,
          state: pose ? frozenState(pose.state) : undefined, moving: pose?.moving ?? false,
          heading: pose?.state.heading,
          worldPosition: world ? Object.freeze({ x: world.x, y: world.y, z: world.z }) : undefined,
          projectedPosition: entry ? Object.freeze({ x: entry.visual.position.x, y: entry.visual.position.y, z: entry.visual.position.z }) : undefined,
        });
      }));
    },
    retry() { if (!disposed) { failed.clear(); render(); } },
    dispose() {
      if (disposed) return;
      disposed = true;
      entries.forEach(e => { e.mixer.stopAllAction(); e.mixer.uncacheRoot(e.visual); });
      resources.forEach(disposeAsset);
      resources.clear(); entries.clear(); root.removeFromParent(); root.clear(); latest = [];
    },
  };
}
