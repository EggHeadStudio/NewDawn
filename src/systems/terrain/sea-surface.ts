export const SEA_LEVEL = -0.08;
export const OFFSHORE_DEPTH = [0.65, 2.4] as const;
export const COASTAL_REPEAT_METERS = 384;

const frequency = (cycles: number) => cycles * 2 * Math.PI / COASTAL_REPEAT_METERS;
export const COAST_WAVE = [frequency(24), frequency(16)] as const;
export const OCEAN_SWELL = [frequency(15), frequency(7), frequency(-9), frequency(18)] as const;
const smooth = (lo: number, hi: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** Match the coastal water vertex displacement in world coordinates. */
export function seaDisplacement(x: number, z: number, depth: number, time: number, wind: number, storm: number) {
  const [a, b] = COAST_WAVE;
  const [u, v, s, t] = OCEAN_SWELL;
  x %= COASTAL_REPEAT_METERS;
  z %= COASTAL_REPEAT_METERS;
  const ripple = Math.sin(a * x + b * z - time) + 0.4 * Math.sin(-b * x + a * z - time * 0.65);
  const swell = Math.sin(u * x + v * z - time * 0.7) + 0.42 * Math.sin(s * x + t * z - time * 0.95);
  return (ripple * (0.008 + wind * (0.005 + 0.02 * storm))
    + swell * (0.018 + 0.66 * smooth(...OFFSHORE_DEPTH, depth) * storm)) * smooth(0.02, 0.95, depth);
}
