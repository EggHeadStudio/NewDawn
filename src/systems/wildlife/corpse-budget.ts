import { MAX_ACTIVE_RAGDOLLS, MAX_VISIBLE_BODIES } from './body-ragdoll';

export type CorpseCandidate = { key: string; distance: number; awake: boolean; carried?: boolean };
/** One scene-wide fixed-step admission budget for BOTH human and animal remains.
 * Candidates are submitted during one step and admitted on the next. Selections
 * do not change halfway through simulation, so two runtimes cannot each use four
 * physics slots in the same step. Round-robin service prevents queue starvation.
 */
export function createCorpseBudget() {
  const owners = new Map<symbol, readonly CorpseCandidate[]>();
  const served = new Map<string, number>();
  let visible = new Set<string>(), active = new Set<string>(), checks = new Set<string>(), tick = 0;
  return {
    submit(owner: symbol, candidates: readonly CorpseCandidate[]) { owners.set(owner, candidates); },
    forget(owner: symbol) { owners.delete(owner); },
    beginStep() {
      tick++; checks.clear();
      const candidates = [...owners.values()].flat().filter(c => Number.isFinite(c.distance) && (c.carried || c.distance < 60))
        .sort((a, b) => Number(!!b.carried) - Number(!!a.carried) || a.distance - b.distance || a.key.localeCompare(b.key));
      const admitted = candidates.slice(0, MAX_VISIBLE_BODIES);
      visible = new Set(admitted.map(c => c.key));
      active = new Set(admitted.filter(c => c.awake && !c.carried)
        .sort((a, b) => (served.get(a.key) ?? -1) - (served.get(b.key) ?? -1) || a.distance - b.distance)
        .slice(0, MAX_ACTIVE_RAGDOLLS).map(c => c.key));
      for (const key of active) served.set(key, tick);
      const live = new Set(candidates.map(c => c.key));
      for (const key of served.keys()) if (!live.has(key)) served.delete(key);
    },
    visible(key: string) { return visible.has(key); },
    active(key: string) { return active.has(key); },
    check(key: string) {
      if (checks.has(key)) return true;
      if (checks.size >= MAX_ACTIVE_RAGDOLLS) return false;
      checks.add(key); return true;
    },
    reset() { owners.clear(); served.clear(); visible.clear(); active.clear(); checks.clear(); tick = 0; },
  };
}
export type CorpseBudget = ReturnType<typeof createCorpseBudget>;
