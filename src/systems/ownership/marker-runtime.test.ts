import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createResidenceMarkerRuntime } from './marker-runtime';
import type { ResidentialMarkers } from './residential-markers';
import { indexResidentialShelter } from './residential-shelter';

function fixture() {
  const structures: StructuralPiece[] = [
    { id: 'floor', kind: 'floor', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false, owner: 'player' },
  ];
  const position = { x: 0, y: 0, z: 0 };
  const markers = { clear: vi.fn(), refresh: vi.fn<ResidentialMarkers['refresh']>() };
  const currentResidenceIndex = vi.fn(() => indexResidentialShelter(structures));
  const toast = vi.fn();
  const runtime = createResidenceMarkerRuntime({
    structures, get playerPosition() { return position; }, markers, currentResidenceIndex,
    ownerName: owner => `Owner ${owner}`, toast,
  });
  return { structures, position, markers, currentResidenceIndex, toast, runtime };
}

afterEach(() => vi.restoreAllMocks());

describe('residence marker runtime', () => {
  it('refreshes at the existing distance and timer thresholds using the current player position', () => {
    const f = fixture();
    f.runtime.update(0.1);
    expect(f.markers.refresh).toHaveBeenCalledTimes(1);
    const ownerName = f.markers.refresh.mock.calls[0][2];
    expect(ownerName('vacant')).toBe('VACANT / VAPAA');
    expect(ownerName('player')).toBe('Owner player');

    f.position.x = 15;
    f.runtime.update(2);
    expect(f.markers.refresh).toHaveBeenCalledTimes(1);
    f.position.x = 16;
    f.runtime.update(1.9);
    expect(f.markers.refresh).toHaveBeenCalledTimes(1);
    f.runtime.update(0.2);
    expect(f.markers.refresh).toHaveBeenCalledTimes(2);
    expect(f.markers.refresh.mock.calls[1][1]).toBe(f.position);
  });

  it('clears markers without indexing when there are no owners or when indexing is unavailable', () => {
    const f = fixture();
    delete f.structures[0].owner;
    f.runtime.refresh();
    expect(f.markers.clear).toHaveBeenCalledTimes(1);
    expect(f.currentResidenceIndex).not.toHaveBeenCalled();

    f.structures[0].owner = 'player';
    f.currentResidenceIndex.mockReturnValue({ status: 'unavailable', reason: 'too-many-pieces' });
    f.runtime.refresh();
    expect(f.markers.clear).toHaveBeenCalledTimes(2);
    expect(f.markers.refresh).not.toHaveBeenCalled();
  });

  it('reports rendering errors without replacing ownership data', () => {
    const f = fixture();
    const error = new Error('marker texture unavailable');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    f.markers.refresh.mockImplementation(() => { throw error; });
    f.runtime.refresh();
    expect(log).toHaveBeenCalledWith('Could not render home ownership markers', error);
    expect(f.toast).toHaveBeenCalledWith('Home markers could not be displayed');
    expect(f.structures[0].owner).toBe('player');
  });
});
