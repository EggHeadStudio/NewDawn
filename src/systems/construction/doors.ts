import type { Object3D } from 'three';
import { hatchBlocksBody, isGate, pieceBlocks, type StructuralPiece } from '../../construction';
import type { WorkerState } from '../npc/workers';

type Actor = Pick<Object3D, 'position'>;

interface DoorDependencies {
  readonly player: Actor;
  readonly npc: Actor;
  structureCollisionDirty: boolean;
  workerEntries(): ReadonlyArray<{ actor: Actor; state: Pick<WorkerState, 'health'> }>;
  gateClearance(piece: StructuralPiece): 'blocked' | 'unavailable' | null;
  doorClearance(piece: StructuralPiece): 'blocked' | 'unavailable' | null;
  refreshConstruction(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

export function createDoorInteraction(deps: DoorDependencies) {
  return function interactWithDoor(piece: StructuralPiece) {
    if (piece.kind === 'hatch') {
      if ([deps.player, deps.npc, ...deps.workerEntries().map(entry => entry.actor)].some(actor => piece.open
        ? hatchBlocksBody({ ...piece, open: false }, actor.position.x, actor.position.y, actor.position.z)
        : pieceBlocks({ ...piece, open: true }, actor.position.x, actor.position.y, actor.position.z))) {
        deps.toast('Step clear of the hatch first');
        return;
      }
      piece.open = !piece.open;
      deps.structureCollisionDirty = true;
      deps.refreshConstruction();
      deps.toast(piece.open ? 'Hatch opened' : 'Hatch closed');
      void deps.saveGame(false);
      return;
    }
    if (isGate(piece.kind)) {
      const clearance = deps.gateClearance(piece);
      if (clearance) {
        deps.toast(clearance === 'unavailable' ? 'Cannot verify gate clearance' : 'Keep the gate swing clear');
        return;
      }
      piece.open = !piece.open;
      deps.structureCollisionDirty = true;
      deps.toast(piece.open ? 'Gate opened' : 'Gate closed');
      void deps.saveGame(false);
      return;
    }
    if (piece.open && pieceBlocks({ ...piece, open: false }, deps.player.position.x, deps.player.position.y, deps.player.position.z)) {
      deps.toast('Step out of the doorway first');
      return;
    }
    if (piece.open && [deps.npc, ...deps.workerEntries().filter(entry => (entry.state.health ?? 100) > 0).map(entry => entry.actor)]
      .some(actor => pieceBlocks({ ...piece, open: false }, actor.position.x, actor.position.y, actor.position.z))) {
      deps.toast('Someone is in the doorway');
      return;
    }
    const clearance = deps.doorClearance(piece);
    if (clearance) {
      deps.toast(clearance === 'unavailable' ? 'Cannot verify door clearance' : 'Keep the door swing clear');
      return;
    }
    piece.open = !piece.open;
    deps.structureCollisionDirty = true;
    deps.toast(piece.open ? 'Door opened' : 'Door closed');
    void deps.saveGame(false);
  };
}
