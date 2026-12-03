type Point = { x: number; z: number };

/**
 * Test-input steering only, not product navigation. Keep tracking the actual
 * animal; if real keyboard movement stalls against a tree or a living worker,
 * finish a short lateral/backward waypoint instead of pressing into it forever.
 */
export function createWildlifePursuit() {
  let previous: Point | undefined;
  let stationary = 0;
  let attempts = 0;
  let waypoint: Point | undefined;
  const angles = [Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75, Math.PI];
  return (player: Point, animal: Point): Point => {
    stationary = previous && Math.hypot(player.x - previous.x, player.z - previous.z) < 0.05 ? stationary + 1 : 0;
    previous = { ...player };
    if (waypoint && Math.hypot(player.x - waypoint.x, player.z - waypoint.z) < 0.5) waypoint = undefined;
    if (stationary >= 3) {
      const angle = angles[attempts++ % angles.length];
      const dx = animal.x - player.x, dz = animal.z - player.z;
      const length = Math.hypot(dx, dz) || 1;
      waypoint = {
        x: player.x + (dx * Math.cos(angle) - dz * Math.sin(angle)) / length * 3,
        z: player.z + (dx * Math.sin(angle) + dz * Math.cos(angle)) / length * 3,
      };
      stationary = 0;
    }
    return { x: (waypoint ?? animal).x - player.x, z: (waypoint ?? animal).z - player.z };
  };
}
