import { Group, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { moveGeographic, transportBearing } from '../../geography';
import { geographicToPlanetPosition, movePlanetPosition, PLANET_HEIGHT, PLANET_WIDTH, planetDistanceMeters,
  planetPositionToGeographic, projectedAngleToBearing } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createWorldFrameRuntime, projectGeographicPosition, transportAngle, transportProjectedAngle } from './frame';

describe('world frame integration', () => {
  it.each([
    [-44.67192, -167.0278, false], [85, 40, false], [60, -179.99999, false], [70, 30, true],
  ] as const)('preserves a projected heading and physical speed at %s, %s (reflected: %s)', (latitude, longitude, reflected) => {
    const point = geographicToPlanetPosition(latitude, longitude);
    if (reflected) { point.x -= PLANET_WIDTH / 2; point.z = PLANET_HEIGHT - point.z; }
    const angle = 0.78;
    const start = planetPositionToGeographic(point.x, point.z);
    const moved = movePlanetPosition(point, projectedAngleToBearing(point, angle), 4);
    const dx = moved.x - point.x, dz = moved.z - point.z;
    expect(Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) / Math.hypot(dx, dz)).toBeLessThan(0.00002);
    expect(planetDistanceMeters(point, moved)).toBeCloseTo(4, 5);
    const transported = transportProjectedAngle(angle, start, moved.geographic, moved);
    expect(Math.abs(Math.atan2(Math.sin(transported - angle), Math.cos(transported - angle)))).toBeLessThan(0.00002);
  });

  it('relocates only after the movement threshold and rebases nearby projectiles', () => {
    const frame = new PlanetaryRuntimeFrame({ x: 0, z: 0 });
    const player = new Group();
    const scene = new Scene();
    let playerGeographic = planetPositionToGeographic(0, 0);
    const nearStone = { mesh: new Group(), motion: { rebase: vi.fn() } };
    const nearEnemy = { mesh: new Group(), motion: { rebase: vi.fn() } };
    const farStone = { mesh: new Group(), motion: { rebase: vi.fn() } };
    const relocate = vi.spyOn(frame, 'relocate');
    const runtime = createWorldFrameRuntime({
      runtimeFrame: frame, renderOrigin: frame.renderOrigin, scene, player,
      get playerGeographic() { return playerGeographic; },
      thrownStones: [nearStone, farStone], enemyProjectiles: [nearEnemy],
    });

    const near = movePlanetPosition({ x: 0, z: 0 }, 90, 23);
    player.position.set(near.x, 0, near.z);
    playerGeographic = near.geographic;
    runtime.updateRuntimeFrame();
    expect(relocate).not.toHaveBeenCalled();

    const moved = movePlanetPosition({ x: 0, z: 0 }, 90, 25);
    player.position.set(moved.x, 0, moved.z);
    playerGeographic = moved.geographic;
    nearStone.mesh.position.copy(player.position);
    nearEnemy.mesh.position.copy(player.position);
    const distant = movePlanetPosition(player.position, 90, 1200);
    farStone.mesh.position.set(distant.x, 0, distant.z);
    runtime.updateRuntimeFrame();
    expect(relocate).toHaveBeenCalledTimes(1);
    expect(nearStone.motion.rebase).toHaveBeenCalledWith(frame.tangent);
    expect(nearEnemy.motion.rebase).toHaveBeenCalledWith(frame.tangent);
    expect(farStone.motion.rebase).not.toHaveBeenCalled();
  });

  it('rebases the scene using the live player position and shared render origin', () => {
    const frame = new PlanetaryRuntimeFrame({ x: 0, z: 0 });
    const scene = new Scene();
    let player = new Group();
    const runtime = createWorldFrameRuntime({
      runtimeFrame: frame, renderOrigin: frame.renderOrigin, scene,
      get player() { return player; },
      playerGeographic: planetPositionToGeographic(0, 0),
      thrownStones: [], enemyProjectiles: [],
    });
    player = new Group();
    player.position.set(2050, 7, -2050);
    runtime.rebaseWorld();
    expect(frame.renderOrigin.toArray()).toEqual([2048, 0, -2048]);
    expect(scene.position.toArray()).toEqual([-2048, 0, 2048]);
  });

  it('projects near the existing longitude copy and transports the original angle', () => {
    const point = geographicToPlanetPosition(0, -179.99999);
    const position = planetPositionToGeographic(point.x, point.z);
    const projected = projectGeographicPosition(position, new Vector3(PLANET_WIDTH / 2 + 5, 0, 0));
    expect(projected.x).toBeGreaterThan(PLANET_WIDTH / 2);
    const destination = moveGeographic(position, 45, 50);
    const angle = 0.7;
    expect(transportAngle(angle, position, destination))
      .toBeCloseTo(transportBearing(position, destination, angle * 180 / Math.PI) * Math.PI / 180, 12);
  });
});
