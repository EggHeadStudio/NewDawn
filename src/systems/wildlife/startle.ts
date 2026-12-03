export interface PlayerWildlifeMotion {
  movement: number;
  running: boolean;
}

export function playerStartlesWildlife(distance: number, motion?: PlayerWildlifeMotion): boolean {
  return distance < 4 || Boolean(motion && motion.running && motion.movement > 0.08 && distance < 8);
}
