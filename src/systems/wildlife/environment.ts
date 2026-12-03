import type { Season, Weather } from '../../calendar';

/** Local, already climate-adjusted conditions, not the global calendar weather. */
export interface WildlifeEnvironment {
  temperatureC: number;
  windMps: number;
  weather: Weather;
  season: Season;
  /** 0 disables insects; useful for reduced-intensity/child-friendly settings. */
  insectIntensity?: number;
}

export function scavengerFlyActivity(environment: WildlifeEnvironment | undefined) {
  // Fail closed until the caller supplies the actual local climate.
  if (!environment || !Number.isFinite(environment.temperatureC) || !Number.isFinite(environment.windMps)) return 0;
  if (environment.weather === 'Storm' || environment.weather === 'Snow' || environment.season === 'Winter') return 0;
  const warmth = Math.max(0, Math.min(1, (environment.temperatureC - 8) / 12));
  const shelter = Math.max(0, Math.min(1, 1 - environment.windMps / 10));
  const intensity = environment.insectIntensity ?? 1;
  if (!Number.isFinite(intensity)) return 0;
  return warmth * shelter * (environment.weather === 'Rain' ? 0.15 : 1) * Math.max(0, Math.min(1, intensity));
}
