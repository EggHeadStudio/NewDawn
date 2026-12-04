import * as THREE from 'three';
import { FLOOR_HEIGHT, floorSurface, isLadder, pieceLocal, type StructuralPiece } from '../../construction';
import type { DivingState } from '../../diving';
import type { LadderClimbState } from '../../game/player-motion';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import type { GeographicPosition } from '../../geography';
import type { HandledStones } from '../../handled-stones';
import { LADDER_LANE, LADDER_SPEED, LADDER_TOP_EXIT, ladderPassageProblem, ladderPoint, ladderPointBlocked, type LadderPoint } from '../../ladder';
import { resolvePlanetActorMove, type SolidBuilding } from '../../physics';
import { movePlanetPosition, nearestPlanetPosition, planetPositionToGeographic, projectedAngleToBearing } from '../../planet';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import type { World } from '../../world';
import type { CharacterAction } from '../character/animation';
import type { TorchState } from '../fire/torch';

export type { LadderClimbState } from '../../game/player-motion';

export interface TraversalDependencies {
  readonly player: THREE.Group;
  readonly npc: THREE.Group;
  readonly world: Pick<World, 'heightAt'>;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly (SolidBuilding & { kind: BuildingKind })[];
  readonly serviceStation: ServiceStation | null;
  readonly handledStones: Pick<HandledStones, 'hand'>;
  readonly torch: Pick<TorchState, 'equipped'>;
  readonly divingState: DivingState;
  readonly previousInput: THREE.Vector2;
  readonly keys: Set<string>;
  readonly ladderHeldKeys: Set<string>;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly swimming: boolean;
  readonly buildMode: boolean;
  readonly toolMode: 'normal' | 'terrain' | 'road' | 'paint' | 'remove';
  climbing: LadderClimbState | null;
  grounded: boolean;
  prone: boolean;
  pronePending: boolean;
  proneSlope: number;
  pendingGroundJump: number | null;
  lastJumpPress: number;
  surfacing: boolean;
  diveStartTime: number;
  playerVerticalVelocity: number;
  playerGeographic: GeographicPosition;
  animationAction: CharacterAction;
  animationActionTime: number;
  workerEntries(): readonly { actor: THREE.Group }[];
  gameplayBlocked(): boolean;
  setToolHub(open: boolean): void;
  clearMovement(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

/**
 * Dependencies must expose current runtime state, including actors replaced on reset.
 * The factory itself does not read them; the original callbacks run on invocation.
 */
export function createTraversal(deps: TraversalDependencies) {
  function startJump() {
    if (deps.driving || !deps.gameStarted || deps.gameplayBlocked()) return;
    if (deps.climbing) {
      const ladder = deps.structures.find(piece => piece.id === deps.climbing!.ladderId);
      if (ladder && (Math.abs(deps.player.position.y - deps.climbing.bottom) < 0.03
        || (deps.player.position.y >= ladder.y + FLOOR_HEIGHT + 0.16
          && pieceLocal(ladder, deps.player.position.x, deps.player.position.z).z >= 1))) {
        deps.climbing = null;
        deps.grounded = true;
        setJumpLabel();
        void deps.saveGame(false);
      } else deps.toast('Use up or down to reach a landing');
      return;
    }
    if (!deps.swimming && !deps.prone && deps.grounded && !deps.buildMode && deps.toolMode === 'normal' && tryMountLadder()) return;
    if (deps.swimming) {
      deps.pendingGroundJump = null;
      if (deps.divingState.diving) {
        deps.surfacing = true;
        deps.diveStartTime = 0;
        setJumpLabel();
        return;
      }
      const now = performance.now();
      if (now - deps.lastJumpPress <= 400) {
        deps.divingState.diving = true;
        deps.surfacing = false;
        deps.diveStartTime = 0.7;
        deps.lastJumpPress = -Infinity;
        setJumpLabel();
        void deps.saveGame(false);
      } else deps.lastJumpPress = now;
      return;
    }
    if (deps.prone) {
      deps.pendingGroundJump = null;
      deps.prone = false;
      deps.pronePending = false;
      deps.lastJumpPress = -Infinity;
      setJumpLabel();
      return;
    }
    const now = performance.now();
    if (deps.pendingGroundJump !== null) {
      if (deps.grounded && now <= deps.pendingGroundJump) {
        deps.pendingGroundJump = null;
        deps.lastJumpPress = -Infinity;
        enterProne();
        return;
      }
      commitGroundJump();
    }
    if (!deps.grounded) {
      if (now - deps.lastJumpPress <= 400) {
        deps.lastJumpPress = -Infinity;
        deps.pronePending = true;
      } else deps.lastJumpPress = now;
      return;
    }
    deps.lastJumpPress = now;
    deps.pendingGroundJump = now + 180;
  }

  function commitGroundJump() {
    deps.pendingGroundJump = null;
    if (!deps.gameStarted || deps.gameplayBlocked() || deps.driving || deps.swimming || deps.climbing || deps.prone || !deps.grounded) return;
    deps.lastJumpPress = performance.now();
    deps.playerVerticalVelocity = 7.2;
    deps.grounded = false;
    deps.animationAction = 'attack';
    deps.animationActionTime = 0.45;
  }

  function setJumpLabel() {
    const button = document.querySelector<HTMLButtonElement>('#jumpButton')!;
    const label = deps.climbing ? 'Climbing' : deps.swimming && deps.divingState.diving ? 'Surface' : deps.prone ? 'Stand up'
      : deps.grounded && !deps.swimming && !deps.buildMode && deps.toolMode === 'normal' && ladderAtFeet() ? 'Grab ladder' : 'Jump';
    if (button.dataset.jumpState === label) return;
    button.dataset.jumpState = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span')!.textContent = label;
  }

  function ladderPositionClear(point: LadderPoint, ladder: StructuralPiece) {
    const stationCenter = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
    return !ladderPointBlocked(point, deps.structures, ladder)
      && !deps.buildingRecords.some(building => Math.hypot(point.x - building.x, point.z - building.z) < buildingRadius(building.kind) + 0.3)
      && !Boolean(stationCenter && serviceStationWall(point.x, point.z, stationCenter))
      && deps.world.heightAt(point.x, point.z) <= point.y + 0.08
      && ![deps.npc, ...deps.workerEntries().map(entry => entry.actor)].some(actor =>
        Math.hypot(actor.position.x - point.x, actor.position.z - point.z) < 0.65
        && Math.abs(actor.position.y - point.y) < 1.65);
  }

  function ladderAtFeet() {
    return deps.structures.filter(piece => {
      if (!isLadder(piece.kind)) return false;
      const local = pieceLocal(piece, deps.player.position.x, deps.player.position.z);
      return Math.abs(local.x) < 0.3 && local.z >= 0.2 && local.z <= 1.3
        && (Math.abs(deps.player.position.y - piece.y - 0.18) < 0.28
          || Math.abs(deps.player.position.y - piece.y - FLOOR_HEIGHT - 0.18) < 0.1);
    })
      .sort((a, b) => Math.abs(a.y - deps.player.position.y) - Math.abs(b.y - deps.player.position.y))[0];
  }

  function tryMountLadder() {
    const nearby = ladderAtFeet();
    if (!nearby) return false;
    if (deps.handledStones.hand || deps.torch.equipped) { deps.toast('Free your hands before climbing'); return true; }
    const top = deps.player.position.y > nearby.y + 1.2;
    const local = pieceLocal(nearby, deps.player.position.x, deps.player.position.z);
    if ((!top && local.z > 0.55) || (top && local.z < 1)) {
      deps.toast('Stand in front of the ladder'); return true;
    }
    const problem = ladderPassageProblem(nearby, deps.structures);
    if (problem) { deps.toast(problem); return true; }
    const lane = ladderPoint(nearby, LADDER_LANE);
    const bottom = floorSurface(deps.structures, lane.x, lane.z, nearby.y + 0.18, deps.world.heightAt(lane.x, lane.z));
    if (Math.abs(bottom - nearby.y - 0.18) > 0.28 || !ladderPositionClear(deps.player.position, nearby)) {
      deps.toast('Ladder passage is blocked'); return true;
    }
    deps.climbing = { ladderId: nearby.id, anchor: { x: deps.player.position.x, y: deps.player.position.y, z: deps.player.position.z },
      laneAlong: top ? LADDER_LANE : local.z, bottom: top ? bottom : deps.player.position.y };
    deps.setToolHub(false);
    deps.playerVerticalVelocity = 0;
    deps.grounded = false;
    deps.player.rotation.y = nearby.rotation * Math.PI / 2;
    setJumpLabel();
    deps.clearMovement();
    deps.toast('W/S or joystick up/down · reload returns to this landing');
    void deps.saveGame(false);
    return true;
  }

  function advanceLadder(inputZ: number, dt: number) {
    const state = deps.climbing;
    if (!state) return 0;
    const ladder = deps.structures.find(piece => piece.id === state.ladderId && isLadder(piece.kind));
    if (!ladder) return 0;
    const input = Math.abs(inputZ) > 0.1 ? Math.max(-1, Math.min(1, -inputZ)) : 0;
    if (!input) return 0;
    const top = ladder.y + FLOOR_HEIGHT + 0.18;
    const position = deps.player.position.clone();
    const local = pieceLocal(ladder, position.x, position.z);
    const step = LADDER_SPEED * Math.abs(input) * dt;
    if (position.y >= top - 0.001 && (local.z > state.laneAlong + 0.001 || input > 0)) {
      const along = input > 0 ? Math.min(LADDER_TOP_EXIT, local.z + step) : Math.max(state.laneAlong, local.z - step);
      const next = ladderPoint(ladder, along, local.x);
      position.x = next.x;
      position.z = next.z;
    } else position.y = input > 0 ? Math.min(top, position.y + step) : Math.max(state.bottom, position.y - step);
    const hatchOpen = deps.structures.some(piece => piece.kind === 'hatch' && piece.open && piece.x === ladder.x
      && piece.z === ladder.z && Math.abs(piece.y - ladder.y - FLOOR_HEIGHT) < 0.05);
    const exit = ladderPoint(ladder, 2);
    const landingExists = deps.structures.some(piece => (piece.kind === 'floor' || piece.kind === 'stoneFloor')
      && piece.x === exit.x && piece.z === exit.z && Math.abs(piece.y - ladder.y - FLOOR_HEIGHT) < 0.05);
    if (!hatchOpen || !landingExists || !ladderPositionClear(position, ladder)) return 0;
    deps.player.position.copy(position);
    deps.playerGeographic = planetPositionToGeographic(position.x, position.z, position.y);
    deps.player.rotation.y = ladder.rotation * Math.PI / 2;
    if ((input < 0 && position.y <= state.bottom + 0.001)
      || (input > 0 && position.y >= top - 0.001
        && pieceLocal(ladder, position.x, position.z).z >= LADDER_TOP_EXIT - 0.001)) {
      deps.climbing = null;
      deps.grounded = true;
      for (const key of deps.keys) if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) deps.ladderHeldKeys.add(key);
      deps.clearMovement();
      setJumpLabel();
      void deps.saveGame(false);
    }
    return Math.abs(input);
  }

  function proneSurface(position: { x: number; y: number; z: number }, bearing: number) {
    bearing = projectedAngleToBearing(position, THREE.MathUtils.degToRad(bearing));
    const end = movePlanetPosition(position, bearing, 2.1);
    const endGround = deps.world.heightAt(end.x, end.z);
    const endFloor = floorSurface(deps.structures, end.x, end.z, position.y, endGround);
    const slope = (endFloor - position.y) / 2.1;
    if (Math.abs(slope) > 0.45) return undefined;
    for (let distance = 0.3; distance <= 2.1; distance += 0.3) {
      const along = movePlanetPosition(position, bearing, distance);
      for (const side of [-0.3, 0, 0.3]) {
        const point = side === 0 ? along : movePlanetPosition(along, bearing + (side < 0 ? -90 : 90), Math.abs(side));
        const ground = deps.world.heightAt(point.x, point.z);
        const expected = position.y + slope * distance;
        const floor = floorSurface(deps.structures, point.x, point.z, expected, ground);
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
        if (Math.abs(floor - expected) > 0.15
          || resolvePlanetActorMove(position.x, position.z, point.x, point.z,
            floor, deps.structures, deps.buildingRecords, 0.2).blocked
          || station && serviceStationWall(point.x, point.z, station, 0.2)) return undefined;
      }
    }
    return Math.atan(slope);
  }

  function enterProne() {
    deps.pronePending = false;
    if (deps.driving || deps.swimming || deps.buildMode || deps.toolMode !== 'normal' || deps.gameplayBlocked()) {
      deps.toast('Exit the current tool first');
      return;
    }
    const slope = proneSurface(deps.player.position, THREE.MathUtils.radToDeg(deps.player.rotation.y));
    if (slope === undefined) {
      deps.toast('Not enough level space to lie down');
      return;
    }
    deps.proneSlope = slope;
    deps.prone = true;
    deps.previousInput.set(0, 0);
    setJumpLabel();
    deps.toast('Prone · press Jump or V to stand');
  }

  return {
    startJump, commitGroundJump, setJumpLabel, ladderPositionClear, ladderAtFeet,
    tryMountLadder, advanceLadder, proneSurface, enterProne,
  };
}
