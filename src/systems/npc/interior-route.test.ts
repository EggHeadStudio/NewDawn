import { expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { ResidenceProperty } from '../ownership/residence-ownership';
import type { NpcTaskPoint } from './home-builder';
import { createNpcInteriorRoutes } from './interior-route';
import { newAutonomousNpc } from './workers';

it('walks an authorized three-room route one secured door at a time', () => {
  const doors: StructuralPiece[] = [1, 3].map(x => ({
    id: `door-${x}`, kind: 'door', x, y: 1, z: 0, rotation: 1, level: 0, open: false,
  }));
  const floorIds = ['floor-0', 'floor-2', 'floor-4'];
  const property: ResidenceProperty = {
    floorIds, secure: true,
    rooms: floorIds.map((id, index) => {
      const x = index * 2;
      const doorIds = doors.filter(door => Math.abs(door.x - x) === 1).map(door => door.id);
      return {
        anchorId: id, elevation: 1, structurallyComplete: true, secure: true, floorIds: [id], coverIds: [`roof-${x}`],
        boundaryIds: doorIds, doorIds, windowIds: [], pieceIds: [id, ...doorIds],
        cells: [{ x, z: 0, floorId: id, coverId: `roof-${x}`, floored: true, covered: true }],
      };
    }),
  };
  const worker = newAutonomousNpc(1847, 0, 0);
  let position: NpcTaskPoint = { x: 0, y: 1.18, z: 0 };
  let canOpen = false;
  const observed: string[] = [];
  const routing = createNpcInteriorRoutes({
    structures: () => doors,
    position: () => position,
    canOccupy: () => true,
    canOperate: () => canOpen,
    swingClear: () => true,
    changed: () => { observed.push(doors.filter(door => door.open).map(door => door.id).join(',')); },
  });
  const goal = { x: 4, y: 1.18, z: 0 };
  const step = () => routing.waypoint(worker, property, position, goal, 'rest');
  position = step()!;
  expect(step()).toEqual(position);
  expect(observed).toEqual([]);
  canOpen = true;
  for (let frame = 0; frame < 10; frame++) {
    const waypoint = step();
    if (!waypoint) break;
    position = waypoint;
  }
  expect(observed).toEqual(['door-1', '', 'door-3', '']);
  expect(step()).toBeNull();
  expect(position.x).toBeGreaterThan(3.2);
});
