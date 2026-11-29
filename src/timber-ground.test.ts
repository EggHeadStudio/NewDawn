import { expect, it } from 'vitest';
import { timberGroundPose } from './timber-ground';

it.each([0, 0.4, -0.4])('rests a rigid trunk on a %s slope without burying its underside', slope => {
  const pose = timberGroundPose({ x: 0, z: 0 }, 0, 5, 0.2, (x, z) => 2 + x * slope + z * 0.1);
  for (let i = 0; i <= 12; i++) {
    const along = pose.horizontal * i / 12;
    const bottom = pose.y + pose.axis.y / pose.axis.x * along - 0.2;
    expect(bottom - (2 + along * slope)).toBeGreaterThanOrEqual(-0.001);
    expect(bottom - (2 + along * slope)).toBeLessThan(0.03);
  }
  expect(pose.axis.x * 5).toBeCloseTo(pose.horizontal, 3);
});
