import { Group, Vector3 } from 'three';
import { planetPositionToGeographic } from '../../planet';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import type { AnimalState } from '../../wildlife';
import { supportsQuadrupedCorpse } from './animal-corpse-state';
import { createRagdoll, isConfiguredRagdollSave, type BodyContact, type Ragdoll } from './body-ragdoll';
import { createCorpseBudget, type CorpseBudget } from './corpse-budget';
import { bindQuadrupedCorpseRig, type QuadrupedCorpseRig } from './quadruped-corpse-rig';
import { setAnimalCorpseReady } from './corpse-readiness';

type Entry = { animal: AnimalState; rig: QuadrupedCorpseRig; physics: Ragdoll; model: Group; check: number; contacts?: number[];
  dirty: boolean; matrix?: number[]; stage?: unknown };
export function createAnimalCorpseRuntime(deps: {
  contacts(origin: Vector3): BodyContact;
  budget?: CorpseBudget;
}) {
  const entries = new Map<string, Entry>(), owner = Symbol('animal remains');
  const budget = deps.budget ?? createCorpseBudget();
  const key = (id: string) => `animal:${id}`;
  function prepare(animals: readonly AnimalState[], focus: GeographicPosition) {
    for (const animal of animals) if (animal.health <= 0) {
      const entry = entries.get(animal.id);
      setAnimalCorpseReady(animal, !supportsQuadrupedCorpse(animal.species)
        || !!entry && entry.physics.sleeping && !!entry.matrix && !entry.dirty);
    }
    budget.submit(owner, animals.filter(a => a.health <= 0 && a.carcassAge !== undefined).map(a => ({
      key: key(a.id), distance: geographicDistanceMeters(a.geographic ?? planetPositionToGeographic(a.x, a.z), focus),
      awake: supportsQuadrupedCorpse(a.species) && !(entries.get(a.id)?.physics.sleeping ?? a.corpsePhysics?.pose.sleeping ?? false),
    })));
    if (!deps.budget) budget.beginStep();
  }
  function remove(id: string) {
    const entry = entries.get(id);
    if (entry) { setAnimalCorpseReady(entry.animal, false); entry.rig.restore(); }
    entries.delete(id);
  }
  function update(animal: AnimalState, model: Group, dt: number) {
    if (!supportsQuadrupedCorpse(animal.species)) { model.userData.corpsePhysics = 'unsupported-topology'; return false; }
    let entry = entries.get(animal.id);
    if (!entry) {
      // The GLB may arrive AFTER several placeholder frames. The placeholder
      // must never replace a saved elevated physical anchor with terrain y.
      if (animal.corpsePhysics) model.position.set(animal.x, animal.corpsePhysics.y, animal.z);
      const rig = bindQuadrupedCorpseRig(model);
      if (!rig) { model.userData.corpsePhysics = 'awaiting-authored-quadruped'; return false; }
      const spec = rig.specification(), saved = animal.corpsePhysics;
      const compatible = saved?.rig === rig.signature && isConfiguredRagdollSave(saved.pose, spec.count, spec.links.length);
      const physics = createRagdoll(rig.sample(), compatible ? saved!.pose : undefined, spec);
      if (compatible) physics.wake(); // Revalidate sleeping support in the loaded world.
      entry = { animal, rig, physics, model, check: 0, dirty: true }; entries.set(animal.id, entry);
      animal.corpsePhysics = { version: 1, y: model.position.y, rig: rig.signature, pose: physics.snapshot() };
    }
    const origin = model.position, { physics } = entry;
    // x/z are authoritative geographic ownership, including seam reprojection.
    origin.set(animal.x, animal.corpsePhysics!.y, animal.z);
    entry.check -= Math.max(0, dt);
    let changed = false;
    if (budget.active(key(animal.id)) || physics.sleeping && entry.check <= 0 && budget.check(key(animal.id))) {
      const contact = deps.contacts(origin);
      const signature = () => {
        const probe = new Vector3();
        return physics.points.flatMap((point, i) => {
          probe.copy(point); probe.y -= 0.04; contact(point, probe, physics.radii[i]);
          return probe.sub(point).toArray();
        });
      };
      if (physics.sleeping) {
        const current = signature();
        if (entry.contacts?.some((n, i) => Math.abs(n - current[i]) > 0.015)) physics.wake();
        entry.contacts = current;
      }
      entry.check = 0.5;
      if (!physics.sleeping && budget.active(key(animal.id))) {
        changed = physics.step(dt, contact);
        if (physics.sleeping) entry.contacts = signature();
      }
    }
    if (changed) {
      const shift = new Vector3(physics.points[0].x,
        Math.min(...physics.points.map((p, i) => p.y - physics.radii[i])), physics.points[0].z);
      physics.shiftOrigin(shift); origin.add(shift);
      animal.x = origin.x; animal.z = origin.z;
      animal.geographic = planetPositionToGeographic(animal.x, animal.z, origin.y);
    }
    // Replace, never mutate, persisted arrays. Snapshot/Continue also deep-copy.
    if (changed || animal.corpsePhysics!.pose.sleeping !== physics.sleeping) {
      animal.corpsePhysics = { version: 1, y: origin.y, rig: entry.rig.signature, pose: physics.snapshot() };
    }
    entry.dirty ||= changed;
    setAnimalCorpseReady(animal, physics.sleeping && !!entry.matrix && !entry.dirty);
    model.userData.corpsePhysics = 'articulated';
    return true;
  }
  function pose(id: string) {
    const entry = entries.get(id);
    if (!entry) return false;
    const { model } = entry;
    model.updateWorldMatrix(true, false);
    const matrix = model.matrixWorld.elements, stage = model.userData.carcassStage;
    if (!entry.dirty && entry.stage === stage && entry.matrix && matrix.every((n, i) => n === entry.matrix![i])) return false;
    entry.rig.apply(entry.physics, model.position);
    entry.matrix = matrix.slice(); entry.stage = stage; entry.dirty = false;
    setAnimalCorpseReady(entry.animal, entry.physics.sleeping);
    return true;
  }
  function dispose() { for (const id of entries.keys()) remove(id); budget.forget(owner); }
  return { prepare, update, pose, remove, dispose, visible: (id: string) => budget.visible(key(id)) };
}
