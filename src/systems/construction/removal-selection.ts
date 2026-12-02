import type * as THREE from 'three';
import type { StructuralPiece } from '../../construction';
import type { RemovableBuilding } from '../../construction-removal';
import type { RoadSegment } from '../../roads';
import type { RemovalTarget } from './removal-picker';

type SelectionBuilding = RemovableBuilding & { x: number; y: number; z: number };
type RemovalDecision = { ok: true } | { ok: false; reason: string };
type NameElement = Pick<Element, 'textContent'>;
type StatusElement = Pick<HTMLElement, 'textContent'> & { classList: Pick<DOMTokenList, 'toggle'> };

export interface RemovalSelectionDependencies<T extends SelectionBuilding> {
  readonly structures: readonly StructuralPiece[];
  readonly constructionRevision: number;
  readonly catalog: readonly { kind: string; name: string }[];
  readonly removalOutline: THREE.Group;
  readonly removalOutlineLines: THREE.LineSegments;
  readonly removalOutlineFill: THREE.Mesh;
  readonly renderOrigin: THREE.Vector3;
  removalTargetKey(target: RemovalTarget<T>): string;
  packRoom(): number;
  planPieceRemoval(id: string, pieces: readonly StructuralPiece[], room: number): RemovalDecision;
  planBuildingRemoval(record: T, room: number): RemovalDecision;
  planRoadRemoval(road: RoadSegment, room: number): RemovalDecision;
  pickRemovalTarget(clientX: number, clientY: number): RemovalTarget<T> | null;
  positionRemovalOutline(outline: THREE.Group, target: RemovalTarget<T>, origin: THREE.Vector3): void;
  getNameElement(): NameElement;
  getStatusElement(): StatusElement;
  now(): number;
}

export function createRemovalSelection<T extends SelectionBuilding>(deps: RemovalSelectionDependencies<T>) {
  let selectedTarget: RemovalTarget<T> | null = null;
  let removalFeedback: { key: string | null; message: string; until: number; invalid: boolean } | null = null;
  let removalPieceCheck: { piece: StructuralPiece; revision: number; room: number; problem: string | null } | null = null;

  function removalTargetProblem(target: RemovalTarget<T>) {
    if (target.category === 'piece') {
      const room = (0, deps.packRoom)();
      if (removalPieceCheck?.piece === target.piece && removalPieceCheck.revision === deps.constructionRevision
        && removalPieceCheck.room === room) return removalPieceCheck.problem;
      const plan = (0, deps.planPieceRemoval)(target.piece.id, deps.structures, room);
      const problem = plan.ok ? null : plan.reason;
      removalPieceCheck = { piece: target.piece, revision: deps.constructionRevision, room, problem };
      return problem;
    }
    const plan = target.category === 'building'
      ? (0, deps.planBuildingRemoval)(target.record, (0, deps.packRoom)())
      : (0, deps.planRoadRemoval)(target.road, (0, deps.packRoom)());
    return plan.ok ? null : plan.reason;
  }

  function setRemovalTarget(target: RemovalTarget<T> | null) {
    const key = target ? (0, deps.removalTargetKey)(target) : null;
    if (removalFeedback && (removalFeedback.key !== key || (0, deps.now)() >= removalFeedback.until)) removalFeedback = null;
    selectedTarget = target;
    const name = target ? target.category === 'road' ? `${target.road.kind[0].toUpperCase()}${target.road.kind.slice(1)} road`
      : target.category === 'piece' && target.piece.roofCover === 'clay' ? 'Clay-tiled roof'
      : deps.catalog.find(item => item.kind === (target.category === 'piece' ? target.piece.kind : target.record.kind))?.name ?? 'Construction'
      : 'Aim at your construction';
    const problem = target ? removalTargetProblem(target) : null;
    const message = removalFeedback?.message ?? (problem || (target ? 'Click or tap to remove' : 'Click or tap to remove · Drag to orbit'));
    const nameElement = (0, deps.getNameElement)();
    const status = (0, deps.getStatusElement)();
    if (nameElement.textContent !== name) nameElement.textContent = name;
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('invalid', removalFeedback?.invalid ?? Boolean(problem));
    if (!target) { deps.removalOutline.visible = false; return; }
    (0, deps.positionRemovalOutline)(deps.removalOutline, target, deps.renderOrigin);
    const color = problem ? '#ff8b76' : '#ffe28a';
    (deps.removalOutlineLines.material as THREE.LineBasicMaterial).color.set(color);
    (deps.removalOutlineFill.material as THREE.MeshBasicMaterial).color.set(color);
  }

  function showRemovalFeedback(target: RemovalTarget<T> | null, message: string, invalid: boolean) {
    removalFeedback = { key: target ? (0, deps.removalTargetKey)(target) : null, message, invalid, until: (0, deps.now)() + 4000 };
    setRemovalTarget(target);
  }

  function aimRemoval(clientX: number, clientY: number) {
    const target = (0, deps.pickRemovalTarget)(clientX, clientY);
    setRemovalTarget(target);
    return target;
  }

  function clearRemovalFeedback() {
    removalFeedback = null;
  }

  return {
    get selectedTarget() { return selectedTarget; },
    setRemovalTarget, showRemovalFeedback, aimRemoval, clearRemovalFeedback,
  };
}
