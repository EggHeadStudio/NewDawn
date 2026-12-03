import { expect, it } from 'vitest';
import { createWildlifePursuit } from './wildlife-pursuit';

it('tracks a moving animal through real movement steps and detours around a blocking worker cluster without crossing it', () => {
  const steer = createWildlifePursuit();
  let player = { x: 0, z: 0 };
  const animal = { x: 0, z: 30 };
  let detoured = false, arrived = false;
  for (let tick = 0; tick < 240; tick++) {
    animal.x = Math.sin(tick * 0.02) * 2;
    if (Math.hypot(player.x - animal.x, player.z - animal.z) < 5.5) { arrived = true; break; }
    const direction = steer(player, animal);
    const length = Math.hypot(direction.x, direction.z);
    const next = { x: player.x + direction.x / length * 0.3, z: player.z + direction.z / length * 0.3 };
    // Impenetrable test cluster, including player clearance.
    if (Math.hypot(next.x, next.z - 4) >= 1.1) player = next;
    expect(Math.hypot(player.x, player.z - 4)).toBeGreaterThanOrEqual(1.1);
    if (Math.abs(player.x) > 1.1) detoured = true;
  }
  expect(detoured).toBe(true);
  expect(arrived).toBe(true);
});

it('tries another side when the first detour is also physically blocked', () => {
  const steer = createWildlifePursuit();
  const player = { x: 0, z: 0 }, animal = { x: 0, z: 30 };
  for (let tick = 0; tick < 4; tick++) steer(player, animal);
  expect(steer(player, animal).x).toBeLessThan(0);
  for (let tick = 0; tick < 3; tick++) steer(player, animal);
  expect(steer(player, animal).x).toBeGreaterThan(0);
});
