import { PLANET_WIDTH } from '../../planet';

export const HIGHLAND_SNOW_LINE = 34;
export const STARTER_HIGHLAND = { x: 380, z: 120 };

export function highlandSnowCoverage(x: number, z: number, height: number) {
  const line = HIGHLAND_SNOW_LINE + 1.4 * Math.sin(x * Math.PI / 24) * Math.cos(z * Math.PI / 24);
  const fraction = Math.max(0, Math.min(1, (height - line + 3) / 6));
  return fraction * fraction * (3 - 2 * fraction);
}

export function highlandCentres(seed: number) {
  // Place the dry range near the maximum of the equatorial dry-region field.
  const phase = ((Math.PI / 2 - seed * 0.02) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const desertX = Math.round(phase * PLANET_WIDTH / (4 * Math.PI) - PLANET_WIDTH / 2);
  return [STARTER_HIGHLAND, { x: desertX, z: 0 }];
}

export function highlandUplift(x: number, z: number, centres: ReturnType<typeof highlandCentres>) {
  for (const centre of centres) {
    const raw = x - centre.x;
    const dx = Math.abs(raw) > PLANET_WIDTH / 2 ? raw - Math.sign(raw) * PLANET_WIDTH : raw;
    const dz = z - centre.z;
    if (Math.abs(dx) >= 222 || Math.abs(dz) >= 170) continue;
    const radius = Math.hypot(dx / 222, dz / 170);
    if (radius >= 1) continue;
    const skirt = (1 - radius * radius) ** 2;
    const ridge = 0.91 + 0.08 * Math.cos(dx / 48 + dz / 39) + 0.06 * Math.sin(dz / 32);
    return 57 * skirt * ridge;
  }
  return 0;
}
