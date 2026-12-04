import { describe, expect, it } from 'vitest';
import { emptyStock } from '../../storage';
import { npcHomePlan } from './home-plan';
import { npcHomeStorage } from './home-storage';
import type { NpcProductionStore } from './production';
import { newAutonomousNpc } from './workers';

describe('owned home supply destination', () => {
  it('associates existing same-level nearby owned Storage with a completed home, never a remote work store', () => {
    const worker = newAutonomousNpc(19, 0, 0);
    const pieces = npcHomePlan('aino', { x: 12, y: 3, z: 0 });
    const source: NpcProductionStore = { kind: 'storage', x: 0, y: 3, z: 0, owner: 'aino', contents: emptyStock() };
    const home: NpcProductionStore = { ...source, x: 16, contents: emptyStock() };
    const otherOwner: NpcProductionStore = { ...home, x: 14, owner: 'leena' };
    expect(npcHomeStorage(worker, pieces, [source, otherOwner, home])).toBe(home);
    home.owner = 'player';
    expect(npcHomeStorage(worker, pieces, [source, otherOwner, home])).toBeNull();
    home.owner = 'aino'; home.y = 5.4;
    expect(npcHomeStorage(worker, pieces, [source, home])).toBeNull();
    home.y = 3;
    pieces.find(p => p.kind === 'stoneFloor')!.owner = 'leena';
    expect(npcHomeStorage(worker, pieces, [source, home])).toBeUndefined();
  });
  it('does not make a floor-only building site or someone else’s home into a household destination', () => {
    const worker = newAutonomousNpc(19, 0, 0);
    const pieces = npcHomePlan('aino', { x: 12, y: 3, z: 0 });
    const store: NpcProductionStore = { kind: 'storage', x: 16, y: 3, z: 0, owner: 'aino', contents: emptyStock() };
    expect(npcHomeStorage(worker, [pieces[0]], [store])).toBeUndefined();
    expect(npcHomeStorage(worker, npcHomePlan('leena', { x: 12, y: 3, z: 0 }), [store])).toBeUndefined();
    expect(store.contents).toEqual(emptyStock());
  });
});
