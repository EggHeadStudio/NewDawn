import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { animateAnimal, createAnimal, disposeAnimal, updateBirdFlightHeight } from './animal-assets';
import { authoredAnimalAction, authoredAnimalPlayback } from './authored-animal';

it('keeps the continuous tapered snake above sloping terrain while its wave moves', () => {
  const snake = createAnimal('snake', 0);
  const body = snake.getObjectByName('snake-body') as THREE.Mesh;
  const ground = (x: number, z: number) => 2 + x * 0.2 + z * 0.3;
  snake.position.set(10, ground(10, 5), 5);
  snake.rotation.y = 0.7;
  const before = new Float32Array(body.geometry.getAttribute('position').array);
  animateAnimal(snake, 'snake', true, 700, ground);
  const vertices = body.geometry.getAttribute('position'), point = new THREE.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i).applyAxisAngle(new THREE.Vector3(0, 1, 0), snake.rotation.y).add(snake.position);
    expect(point.y - ground(point.x, point.z)).toBeGreaterThan(0);
  }
  expect(vertices.array).not.toEqual(before);
  expect(body.geometry.index!.count / 3).toBeLessThan(1000);
  disposeAnimal(snake);
});
describe('authored animal action selection', () => {
  it('keeps cattle walking at their nominal walk speed and calibrates the actual clip rate', () => {
    expect(authoredAnimalAction('cow', 1.1, 'wander', 'graze')).toBe('walk');
    expect(authoredAnimalAction('cow', 2.6, 'flee', 'graze')).toBe('trot');
    expect(authoredAnimalPlayback('cow', 'walk', 1.1)).toBe(1);
    expect(authoredAnimalPlayback('cow', 'trot', 2.6)).toBe(1);
    expect(authoredAnimalAction('horse', 0, 'rest', 'graze')).toBe('graze');
    expect(authoredAnimalAction('horse', 1.5, 'wander', 'graze')).toBe('walk');
    expect(authoredAnimalAction('horse', 3.5, 'flee', 'graze')).toBe('trot');
    expect(authoredAnimalAction('horse', 7, 'flee', 'graze')).toBe('gallop');
    expect(authoredAnimalPlayback('horse', 'walk', 1.5)).toBeCloseTo(1.25);
    expect(authoredAnimalPlayback('horse', 'trot', 3.5)).toBeCloseTo(3.5 / 3.12);
    expect(authoredAnimalPlayback('horse', 'gallop', 7)).toBeCloseTo(7 / 9.1);
  });
  it('uses idle rather than grazing or sniffing when pursuit or flight is blocked', () => {
    expect(authoredAnimalAction('deer', 0, 'flee', 'graze')).toBe('idle');
    expect(authoredAnimalAction('cow', 0, 'wander', 'graze')).toBe('idle');
    expect(authoredAnimalAction('squirrel', 0, 'flee', 'sniff')).toBe('idle');
    expect(authoredAnimalAction('bird', 0, 'wander', 'peck')).toBe('idle');
    expect(authoredAnimalAction('deer', 0, 'rest', 'graze')).toBe('graze');
    expect(authoredAnimalAction('deer', 0.4, 'rest', 'graze')).toBe('walk');
    expect(authoredAnimalAction('squirrel', 0, 'rest', 'sniff')).toBe('sniff');
    expect(authoredAnimalAction('bird', 0, 'rest', 'peck')).toBe('peck');
    expect(authoredAnimalAction('bird', 0.4, 'rest', 'peck')).toBe('idle');
    expect(authoredAnimalAction('bird', 0, 'fly', 'peck')).toBe('fly');
    expect(authoredAnimalAction('wolf', 5, 'chase', 'idle')).toBe('run');
    expect(authoredAnimalAction('bear', 4.5, 'flee', 'idle')).toBe('run');
    expect(authoredAnimalPlayback('wolf', 'run', 5)).toBe(1);
    expect(authoredAnimalPlayback('bear', 'run', 4.5)).toBe(1);
    expect(authoredAnimalAction('snake', 1.2, 'wander', 'idle')).toBe('slither');
    expect(authoredAnimalPlayback('snake', 'slither', 1.2)).toBe(1);
  });
});

describe('bird flight height', () => {
  it('takes off and lands gradually without moving on a zero-duration update', () => {
    let height = 0;
    expect(updateBirdFlightHeight(height, true, 0)).toBe(0);
    height = updateBirdFlightHeight(height, true, 1 / 30);
    expect(height).toBeGreaterThan(0);
    expect(height).toBeLessThan(0.2);
    for (let frame = 0; frame < 60; frame++) height = updateBirdFlightHeight(height, true, 1 / 30);
    expect(height).toBeGreaterThan(2.4);
    expect(height).toBeLessThan(2.5);
    height = updateBirdFlightHeight(height, false, 1 / 30);
    expect(height).toBeGreaterThan(2.3);
    for (let frame = 0; frame < 150; frame++) height = updateBirdFlightHeight(height, false, 1 / 30);
    expect(height).toBeLessThan(0.01);
    expect(height).toBeGreaterThan(0);
  });

});

describe('squirrel fallback', () => {
  it('remains a small ground animal when authored art is unavailable', () => {
    const squirrel = createAnimal('squirrel', 0);
    const bounds = new THREE.Box3().setFromObject(squirrel);
    expect(bounds.max.y).toBeLessThan(0.4);
    expect(bounds.max.y).toBeGreaterThan(0.2);
    disposeAnimal(squirrel);
  });
});
