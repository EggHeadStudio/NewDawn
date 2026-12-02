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
    f.state.health = 5;
    f.damage.hurtWorkerByAlien(f, 5);
    expect(f.state.health).toBe(0);
    expect(f.floor.owner).toBe('vacant');
    expect(f.runtime).toMatchObject({ blockedTime: 0, attackCooldown: 2, grudgeSaveTimer: 4 });
    expect(f.events).toEqual(['refresh', 'Aino has died', 'save:false']);
    f.damage.hurtWorkerByAlien(f, 5);
    f.damage.hurtWorker(f);
    expect(f.events).toHaveLength(3);
    expect(() => f.damage.hurtWorkerByAlien(f, 0)).toThrow(RangeError);
  });
});
