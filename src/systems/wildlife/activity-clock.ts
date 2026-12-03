import { seededNoise } from '../../world';
import type { AnimalState } from '../../wildlife';

export function wildlifeRestPeriod(animal: AnimalState, minutes: number | undefined, seed: number) {
  if (minutes === undefined) return false;
  if (!Number.isFinite(minutes)) throw new RangeError('Wildlife time must be finite');
  const offset = (seededNoise(animal.homeX, animal.homeZ, seed + 617) - 0.5) * 90;
  const localMinutes = ((minutes + offset) % 1440 + 1440) % 1440;
  if (animal.species === 'wolf' || animal.species === 'fox') return localMinutes >= 600 && localMinutes < 960;
  return localMinutes >= 1260 || localMinutes < 300;
}
