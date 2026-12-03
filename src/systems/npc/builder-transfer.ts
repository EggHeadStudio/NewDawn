import type { Inventory, Tool } from '../../gameplay';
import { NPC_MATERIAL_CAPACITY, type BuilderMaterial } from './home-state';
import { npcBuilderCargo } from './home-builder';
import type { WorkerState } from './workers';

/** Explicit fabrication price, not a transfer of the player's uncounted saw selection. */
export const NPC_SAW_COST = { wood: 2, iron: 2 } as const;
export interface NpcBuilderPlayerStock {
  resources: Inventory;
  ingots: { iron: number; glass: number };
  /** Existing counted tools; an explicitly counted saw is removed rather than fabricated. */
  tools?: Array<Tool | 'saw'>;
}
export type NpcSupplyTransferResult =
  | { ok: true; amount: number; fabricated: boolean }
  | { ok: false; reason: 'invalid-amount' | 'worker-unavailable' | 'already-equipped' | 'pack-full' | 'insufficient-stock' | 'out-of-reach' | 'blocked' };

/** Atomic debit/credit only; session handles live reach, visibility and persistence. */
export function transferNpcBuilderSupply(player: NpcBuilderPlayerStock, worker: WorkerState,
  material: BuilderMaterial | 'saw', amount = 1): NpcSupplyTransferResult {
  if (!Number.isInteger(amount) || amount < 1 || amount > NPC_MATERIAL_CAPACITY
    || (material === 'saw' && amount !== 1)) return { ok: false, reason: 'invalid-amount' };
  if ((worker.health ?? 100) <= 0 || (worker.grudgeSeconds ?? 0) > 0) return { ok: false, reason: 'worker-unavailable' };
  if (material === 'saw') {
    if (worker.equipment?.saw) return { ok: false, reason: 'already-equipped' };
    const tool = player.tools?.indexOf('saw') ?? -1;
    if (tool >= 0) player.tools!.splice(tool, 1);
    else {
      if (!Number.isInteger(player.resources.wood) || player.resources.wood < NPC_SAW_COST.wood
        || !Number.isInteger(player.ingots.iron) || player.ingots.iron < NPC_SAW_COST.iron) return { ok: false, reason: 'insufficient-stock' };
      player.resources.wood -= NPC_SAW_COST.wood;
      player.ingots.iron -= NPC_SAW_COST.iron;
    }
    (worker.equipment ??= {}).saw = true;
    return { ok: true, amount: 1, fabricated: tool < 0 };
  }
  if (npcBuilderCargo(worker) + amount > NPC_MATERIAL_CAPACITY) return { ok: false, reason: 'pack-full' };
  const available = material === 'glass' ? player.ingots.glass : player.resources[material];
  if (!Number.isInteger(available) || available < amount) return { ok: false, reason: 'insufficient-stock' };
  if (material === 'glass') player.ingots.glass -= amount;
  else player.resources[material] -= amount;
  // Keep the entire optional saved inventory, including food/water, intact.
  worker.inventory ??= { food: 0 };
  worker.inventory[material] = (worker.inventory[material] ?? 0) + amount;
  return { ok: true, amount, fabricated: false };
}
