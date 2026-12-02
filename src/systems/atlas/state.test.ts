import { describe, expect, it } from 'vitest';
import type { AtlasState } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import { resetAtlasState, restoreAtlasState } from './state';

function atlas(): AtlasState {
  return {
    explored: ['old-region'],
    markers: [{ id: 'old', name: 'Old', latitude: 0, longitude: 0, altitude: 0, kind: 'home' }],
    zoom: 4, centerLatitude: 30, centerLongitude: 40, level: 'region',
    detailZoom: 64, returnPosition: planetPositionToGeographic(200, 300),
  };
}

describe('Atlas state restoration', () => {
  it('resets the existing arrays and removes optional travel data for a new world', () => {
    const state = atlas();
    const explored = state.explored;
    const markers = state.markers;
    resetAtlasState(state);
    expect(state).toEqual({ explored: [], markers: [], zoom: 1, centerLatitude: 0, centerLongitude: 0, level: 'world' });
    expect(state.explored).toBe(explored);
    expect(state.markers).toBe(markers);
    expect('returnPosition' in state).toBe(false);
    restoreAtlasState(state, undefined);
    expect(state.explored).toEqual([]);
    expect('detailZoom' in state).toBe(false);
  });

  it('restores detached markers and return data while normalizing the saved center', () => {
    const state = atlas();
    const saved = atlas();
    saved.centerLatitude = 120;
    saved.centerLongitude = 190;
    saved.markers[0].name = 'Saved home';
    const explored = state.explored;
    const markers = state.markers;
    restoreAtlasState(state, saved);
    expect(state.explored).toBe(explored);
    expect(state.markers).toBe(markers);
    expect(state.centerLatitude).toBe(90);
    expect(state.centerLongitude).toBe(-170);
    expect(state.markers[0]).toEqual(saved.markers[0]);
    expect(state.markers[0]).not.toBe(saved.markers[0]);
    expect(state.returnPosition).toEqual(saved.returnPosition);
    expect(state.returnPosition).not.toBe(saved.returnPosition);
    saved.markers[0].name = 'Changed later';
    expect(state.markers[0].name).toBe('Saved home');
  });
});
