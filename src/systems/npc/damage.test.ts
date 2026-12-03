import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { newWorkerRuntime } from './runtime';
import { newAutonomousNpc } from './workers';
import { createWorkerDamage } from './damage';

function fixture() {
  const state = newAutonomousNpc(1847, 0, 0);
  const runtime = newWorkerRuntime();
  runtime.blockedTime = 3;
  runtime.attackCooldown = 2;
  runtime.grudgeSaveTimer = 4;
  const floor: StructuralPiece = { id: 'floor', kind: 'floor', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false, owner: 'aino' };
  const events: string[] = [];
  const damage = createWorkerDamage({
    structures: [floor],
    refreshConstruction: () => { events.push('refresh'); },
    toast: message => { events.push(message); },
    saveGame: async notify => { events.push(`save:${notify}`); return true; },
  });
  return { state, runtime, floor, events, damage };
}

describe('worker damage coordination', () => {
  it('records an attack and resets retaliation timers before saving', () => {
    const f = fixture();
    f.state.order = 'follow';
    f.damage.hurtWorker(f);
    expect(f.state.health).toBe(75);
    expect(f.state.grudgeSeconds).toBe(120);
    expect(f.state.order).toBeUndefined();
    expect(f.floor.owner).toBe('aino');
    expect(f.runtime).toMatchObject({ blockedTime: 0, attackCooldown: 0, grudgeSaveTimer: 0 });
    expect(f.events).toEqual(['Aino remembers your attack', 'save:false']);
  });

  it('vacates a dead owner before saving and ignores later hits', () => {
    const f = fixture();
    const attacker = new THREE.Group();
    f.state.health = 5;
    f.damage.hurtWorkerByAlien(f, 5, attacker);
    expect(f.state.health).toBe(0);
    expect(f.floor.owner).toBe('vacant');
    expect(f.runtime).toMatchObject({ blockedTime: 0, attackCooldown: 2, grudgeSaveTimer: 4 });
    expect(f.events).toEqual(['refresh', 'Aino has died', 'save:false']);
    f.damage.hurtWorkerByAlien(f, 5, attacker);
    f.damage.hurtWorker(f);
    expect(f.events).toHaveLength(3);
    expect(() => f.damage.hurtWorkerByAlien(f, 0, attacker)).toThrow(RangeError);
  });

  it('remembers an attacker after a surviving hit without changing the order', () => {
    const f = fixture();
    const attacker = new THREE.Group();
    attacker.position.set(1, 2, 3);
    f.state.order = 'stay';
    f.damage.hurtWorkerByAlien(f, 10, attacker);
    expect(f.state.health).toBe(90);
    expect(f.state.order).toBe('stay');
    expect(f.runtime.threatMemory).toBe(3);
    expect(f.runtime.threat?.actor).toBe(attacker);
    attacker.position.x = 9;
    expect(f.runtime.threat?.lastSeen.x).toBe(1);
    expect(f.events).toEqual(['An alien attacked Aino', 'save:false']);
  });

  it('preserves orders and vacates a home when a predator kills its owner', () => {
    const f = fixture();
    const wolf = { id: 'wolf-0', species: 'wolf' as const, x: 1, z: 2, homeX: 1, homeZ: 2,
      heading: 0, health: 3, behavior: 'chase' as const, decisionTimer: 1, attackTimer: 0, decisions: 0 };
    f.state.order = 'stay';
    f.damage.hurtWorkerByPredator(f, 8, wolf);
    expect(f.state).toMatchObject({ health: 92, order: 'stay' });
    expect(f.runtime.predatorThreat?.animal).toBe(wolf);
    expect(f.runtime.predatorMemory).toBe(3);
    expect(f.events).toEqual(['A predator attacked Aino', 'save:false']);
    f.state.health = 8;
    f.damage.hurtWorkerByPredator(f, 8, wolf);
    expect(f.floor.owner).toBe('vacant');
    expect(f.events.slice(-3)).toEqual(['refresh', 'Aino has died', 'save:false']);
  });
});
