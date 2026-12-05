import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { SurfacePaint } from '../../paint';
import { newAutonomousNpc } from '../npc/workers';
import { createConstructionLifecycle } from './lifecycle';

function fixture() {
  const stages = { pieces: new Set<string>(), roads: new Set<string>() };
  const calls: string[] = [];
  const structures: StructuralPiece[] = [];
  const surfacePaint: SurfacePaint[] = [];
  const worker = { actor: new Group(), state: newAutonomousNpc(1847, 0, 0) };
  const road = new Group();
  const lifecycle = createConstructionLifecycle({
    constructionStages: {
      hiddenPieceIds: () => new Set(stages.pieces),
      hiddenRoadIds: () => new Set(stages.roads),
      update: vi.fn(dt => { calls.push(`update:${dt}`); }),
    },
    constructionRenderer: {
      setHiddenPieceIds: ids => { calls.push(`hidden:${[...ids].join(',')}`); },
      refresh: (pieces, paint) => {
        expect(pieces).toBe(structures);
        expect(paint).toBe(surfacePaint);
        calls.push('render');
      },
    },
    structures, surfacePaint, roadModels: new Map([['road', road]]),
    invalidateCollision: () => { calls.push('collision'); },
    refreshDroppedStoneModels: force => { calls.push(`stones:${force}`); },
    workerEntries: () => [worker],
    placeWorkerOnSurface: (actor, state) => {
      expect(actor).toBe(worker.actor);
      expect(state).toBe(worker.state);
      calls.push('worker');
    },
    refreshResidenceMarkers: () => { calls.push('markers'); },
  });
  return { stages, calls, lifecycle, road, worker };
}

describe('construction lifecycle', () => {
  it('increments the revision and resettles workers before refreshing ownership markers', () => {
    const f = fixture();
    f.stages.pieces.add('floor');
    f.lifecycle.refreshConstruction();
    expect(f.lifecycle.revision).toBe(1);
    expect(f.calls).toEqual(['collision', 'hidden:floor', 'stones:true', 'render', 'worker', 'markers']);
    f.lifecycle.refreshConstruction();
    expect(f.lifecycle.revision).toBe(2);
  });

  it('leaves dead workers to the body solver when supporting construction changes', () => {
    const f = fixture();
    f.worker.state.health = 0;
    f.lifecycle.refreshConstruction();
    expect(f.calls).toEqual(['collision', 'hidden:', 'stones:true', 'render', 'markers']);
  });

  it('refreshes only changed piece stages and restores road visibility when stages finish', () => {
    const f = fixture();
    f.lifecycle.syncConstructionStages(0.1);
    expect(f.lifecycle.revision).toBe(0);
    expect(f.calls).toEqual(['update:0.1']);

    f.stages.roads.add('road');
    f.stages.pieces.add('wall');
    f.lifecycle.syncConstructionStages(0.2);
    expect(f.lifecycle.revision).toBe(1);
    expect(f.road.visible).toBe(false);
    expect(f.calls.slice(1)).toEqual(['update:0.2', 'collision', 'hidden:wall', 'stones:true', 'render', 'worker', 'markers']);

    f.lifecycle.syncConstructionStages(0.3);
    expect(f.lifecycle.revision).toBe(1);
    f.stages.roads.clear();
    f.stages.pieces.clear();
    f.lifecycle.syncConstructionStages(0.4);
    expect(f.lifecycle.revision).toBe(2);
    expect(f.road.visible).toBe(true);
  });
});
