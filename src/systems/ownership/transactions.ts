import type { Group } from 'three';
import type { StructuralPiece } from '../../construction';
import type { SaveData } from '../../save';
import type { HomeRecipient } from './residence-ownership';

export interface ResidencePerson {
  recipient: HomeRecipient;
  actor: Group;
  name: string;
  setTrust(value: number): void;
}

interface ResidenceTransactionDependencies {
  readonly structures: StructuralPiece[];
  saveBarrier: Promise<void> | null;
  refreshPanel(): void;
  refreshMarkers(): void;
  saveGame(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void): Promise<boolean>;
  toast(message: string): void;
}

export function createResidenceTransactions(deps: ResidenceTransactionDependencies) {
  async function saveResidenceChange(proposed: StructuralPiece[], person?: ResidencePerson) {
    if (deps.saveBarrier) return false;
    const livePieces = new Map(deps.structures.map(piece => [piece.id, piece]));
    const changed = proposed.filter(piece => piece.owner !== livePieces.get(piece.id)?.owner
      || JSON.stringify(piece.shelterGuest) !== JSON.stringify(livePieces.get(piece.id)?.shelterGuest));
    if (!changed.length) {
      console.error('Residence change has no affected floors');
      deps.toast('Home could not be changed');
      return false;
    }
    const trust = person?.recipient.trust;
    let release!: () => void;
    deps.saveBarrier = new Promise<void>(resolve => { release = resolve; });
    try {
      deps.refreshPanel();
      const saved = await deps.saveGame(false, snapshot => {
        const savedPieces = new Map((snapshot.structures ?? []).map(piece => [piece.id, piece]));
        for (const piece of changed) {
          const target = savedPieces.get(piece.id);
          if (!target) throw new Error('Residence floor is missing from save snapshot');
          target.owner = piece.owner;
          if (piece.shelterGuest) target.shelterGuest = { ...piece.shelterGuest };
          else delete target.shelterGuest;
        }
        if (person && trust !== undefined) {
          const target = person.recipient.id === 'taru' ? snapshot.npcState
            : person.recipient.id === 'aino' ? snapshot.autonomousNpc
              : person.recipient.id === 'leena' ? snapshot.secondSurvivor
                : snapshot.additionalWorkers?.find(worker => worker.id === person.recipient.id);
          if (!target) throw new Error('Residence recipient is missing from save snapshot');
          target.trust = trust;
        }
      });
      if (!saved) return false;
      for (const piece of changed) {
        const target = livePieces.get(piece.id)!;
        target.owner = piece.owner;
        if (piece.shelterGuest) target.shelterGuest = { ...piece.shelterGuest };
        else delete target.shelterGuest;
      }
      if (person && trust !== undefined) person.setTrust(trust);
      deps.refreshMarkers();
      return true;
    } catch (error) {
      console.error('Home change could not be saved', error);
      deps.toast('Home could not be saved');
      return false;
    } finally {
      deps.saveBarrier = null;
      release();
      deps.refreshPanel();
    }
  }

  return { saveResidenceChange };
}
