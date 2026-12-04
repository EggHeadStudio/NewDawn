import * as THREE from 'three';
import { floorSurface, type StructuralPiece } from '../../construction';
import type { HandTool, Inventory, Tool } from '../../gameplay';
import { availableStoneHand, MAX_DROPPED_STONES, type HandledStones } from '../../handled-stones';
import type { OnboardingState } from '../../onboarding';
import { movePlanetPosition, nearestPlanetPosition, planetCoordinates, planetDistanceMeters, projectedAngleToBearing } from '../../planet';
import type { World } from '../../world';
import type { TorchState } from '../fire/torch';

export interface PhysicalStoneDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'findNearest' | 'resourceDistance' | 'resourceLocation' | 'heightAt'
    | 'copyGroundStoneVisual' | 'gatherNearest'>;
  readonly player: THREE.Group;
  readonly structures: readonly StructuralPiece[];
  readonly handledStones: HandledStones;
  readonly resources: Inventory;
  readonly tools: Tool[];
  readonly torch: Pick<TorchState, 'equipped'>;
  readonly onboarding: OnboardingState;
  readonly selectedWeapon: HandTool;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly climbing: boolean;
  readonly toolMode: string;
  stones: number;
  gameplayBlocked(): boolean;
  newPieceId(): string;
  packCanCollect(amount: number): boolean;
  updateResources(): void;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

export function createPhysicalStoneRuntime(deps: PhysicalStoneDependencies) {
  const heldStoneGeometry = new THREE.IcosahedronGeometry(0.15, 1);
  const stoneVertices = heldStoneGeometry.getAttribute('position');
  for (let i = 0; i < stoneVertices.count; i++) {
    const x = stoneVertices.getX(i), y = stoneVertices.getY(i), z = stoneVertices.getZ(i);
    const distortion = 1 + 0.19 * Math.sin(x * 91 + y * 57 + z * 71);
    stoneVertices.setXYZ(i, x * distortion, y * distortion, z * distortion);
  }
  heldStoneGeometry.computeVertexNormals();
  const heldStoneMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(heldStoneGeometry,
    new THREE.MeshStandardMaterial({ color: '#626b63', roughness: 1 }));
  heldStoneMesh.name = 'held-stone';
  heldStoneMesh.scale.set(1, 0.75, 0.86);
  let hasGroundStoneVisual = false;
  let droppedStoneOffset = 0.11;
  const droppedStoneGroup = new THREE.Group();
  deps.scene.add(droppedStoneGroup);
  const droppedStoneModels = new Map<string, THREE.Mesh>();
  let stoneVisualTimer = 0;
  let lastStoneHandlingStatus = '';
  const stoneTargetMarker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24),
    new THREE.MeshBasicMaterial({ color: '#f5df9b', side: THREE.DoubleSide, depthTest: false }));
  stoneTargetMarker.rotation.x = -Math.PI / 2;
  stoneTargetMarker.visible = false;
  deps.scene.add(stoneTargetMarker);

  function stoneActionAvailable() {
    return deps.gameStarted && !deps.gameplayBlocked() && !deps.driving && !deps.buildMode && !deps.climbing && deps.toolMode === 'normal';
  }

  function nearestPhysicalStone() {
    const dropped = deps.handledStones.dropped
      .map(stone => ({ stone, distance: Math.hypot(planetDistanceMeters(stone, deps.player.position), stone.y - deps.player.position.y) }))
      .filter(candidate => candidate.distance < 3.2)
      .sort((a, b) => a.distance - b.distance)[0];
    const natural = deps.world.findNearest(deps.player.position.x, deps.player.position.z, 3.2, 'stone');
    const naturalDistance = natural ? Math.hypot(deps.world.resourceDistance(natural, deps.player.position.x, deps.player.position.z),
      natural.position.y - deps.player.position.y) : Infinity;
    return dropped && dropped.distance <= naturalDistance
      ? { kind: 'dropped' as const, stone: dropped.stone }
      : natural && naturalDistance < 3.2 ? { kind: 'natural' as const, object: natural } : null;
  }

  function refreshStoneHandling() {
    const status = document.querySelector('#stoneHandlingStatus')!;
    const hubOpen = !document.querySelector('#toolHub')!.classList.contains('hidden');
    const candidate = deps.handledStones.hand || !hubOpen ? null : nearestPhysicalStone();
    const message = deps.handledStones.hand
      ? `Stone in ${deps.handledStones.hand} hand · G swap · H pack · J drop`
      : candidate ? 'Stone within reach · F pick up · H take from Pack'
        : 'No stone within reach · H take from Pack';
    if (message !== lastStoneHandlingStatus) { lastStoneHandlingStatus = message; status.textContent = message; }
    stoneTargetMarker.visible = Boolean(candidate && deps.gameStarted && !deps.driving && !deps.buildMode
      && deps.toolMode === 'normal' && hubOpen);
    if (candidate && stoneTargetMarker.visible) {
      const position = candidate.kind === 'natural' ? deps.world.resourceLocation(candidate.object) : candidate.stone;
      const point = nearestPlanetPosition(position.x, position.z, deps.player.position.x, deps.player.position.z);
      const height = candidate.kind === 'dropped' ? candidate.stone.y : deps.world.heightAt(point.x, point.z);
      stoneTargetMarker.position.set(point.x, height + 0.08, point.z);
    }
  }

  function updateHeldStoneVisual() {
    if (!deps.handledStones.hand || deps.driving) {
      heldStoneMesh.visible = false;
      return;
    }
    const authored = deps.player.getObjectByName('authored-character');
    const bone = deps.handledStones.hand === 'right' ? 'hand_r' : 'hand_l';
    const fallback = deps.handledStones.hand === 'right' ? 'elbowR' : 'elbowL';
    const hand = authored?.getObjectByName(bone) ?? deps.player.getObjectByName(fallback);
    if (!hand) { heldStoneMesh.visible = false; return; }
    if (heldStoneMesh.parent !== hand) hand.add(heldStoneMesh);
    heldStoneMesh.position.set(0, authored ? 0 : -0.25, authored ? 0 : 0.06);
    heldStoneMesh.visible = true;
  }

  function installPhysicalStoneVisual() {
    if (hasGroundStoneVisual) return;
    const visual = deps.world.copyGroundStoneVisual();
    if (!visual) return;
    visual.geometry.center();
    visual.geometry.scale(0.3, 0.3, 0.3);
    visual.geometry.computeBoundingBox();
    droppedStoneOffset = -(visual.geometry.boundingBox?.min.y ?? -0.15) * heldStoneMesh.scale.y;
    const previousGeometry = heldStoneMesh.geometry;
    const previousMaterial = heldStoneMesh.material;
    heldStoneMesh.geometry = visual.geometry;
    heldStoneMesh.material = visual.material;
    for (const model of droppedStoneModels.values()) {
      model.geometry = visual.geometry;
      model.material = visual.material;
    }
    previousGeometry.dispose();
    previousMaterial.dispose();
    hasGroundStoneVisual = true;
  }

  function refreshDroppedStoneModels(resample = false) {
    if (!deps.handledStones.dropped.length && !droppedStoneModels.size) return;
    const ids = new Set(deps.handledStones.dropped.map(stone => stone.id));
    for (const [id, model] of droppedStoneModels) {
      if (!ids.has(id)) { droppedStoneGroup.remove(model); droppedStoneModels.delete(id); }
    }
    for (const stone of deps.handledStones.dropped) {
      let model = droppedStoneModels.get(stone.id);
      if (!model) {
        model = new THREE.Mesh(heldStoneMesh.geometry, heldStoneMesh.material);
        model.name = 'dropped-stone';
        model.scale.copy(heldStoneMesh.scale);
        droppedStoneModels.set(stone.id, model);
        droppedStoneGroup.add(model);
        resample = true;
      }
      const point = nearestPlanetPosition(stone.x, stone.z, deps.player.position.x, deps.player.position.z);
      model.visible = planetDistanceMeters(stone, deps.player.position) < 120;
      if (model.visible) {
        if (resample) stone.y = floorSurface(deps.structures, point.x, point.z, stone.y, deps.world.heightAt(point.x, point.z));
        model.position.set(point.x, stone.y + droppedStoneOffset, point.z);
      }
    }
  }

  function physicalStoneHand() {
    if (deps.handledStones.hand) { deps.toast('Put away or drop the held stone first'); return null; }
    const hand = availableStoneHand(deps.selectedWeapon !== 'fists', deps.torch.equipped);
    if (!hand) deps.toast('Both hands are occupied; put away a tool or torch');
    return hand;
  }

  function pickUpStone() {
    if (!stoneActionAvailable()) return;
    const hand = physicalStoneHand();
    if (!hand) return;
    const candidate = nearestPhysicalStone();
    if (!candidate) { deps.toast('Move closer to a stone'); return; }
    if (candidate.kind === 'dropped') {
      deps.handledStones.dropped.splice(deps.handledStones.dropped.indexOf(candidate.stone), 1);
      refreshDroppedStoneModels();
    } else {
      const amount = deps.tools.includes('pickaxe') ? 4 : 2;
      if (!deps.packCanCollect(amount * 2 - 1)) return;
      const found = deps.world.gatherNearest(deps.player.position.x, deps.player.position.z, 3.2, 'stone');
      if (!found) { deps.toast('The stone is no longer available'); return; }
      deps.resources.stone += amount - 1;
      deps.stones += amount;
      deps.onboarding.gathered = true;
      deps.updateObjective();
    }
    deps.handledStones.hand = hand;
    updateHeldStoneVisual();
    deps.updateResources();
    refreshStoneHandling();
    deps.toast(`Stone picked up in ${hand} hand`);
    void deps.saveGame(false);
  }

  function swapStoneHand() {
    if (!stoneActionAvailable()) return;
    if (!deps.handledStones.hand) { deps.toast('Pick up a stone first'); return; }
    const next = deps.handledStones.hand === 'right' ? 'left' : 'right';
    if (next === 'left' ? deps.torch.equipped : deps.selectedWeapon !== 'fists') {
      deps.toast(next === 'left' ? 'Left hand holds the torch' : 'Right hand holds a tool');
      return;
    }
    deps.handledStones.hand = next;
    updateHeldStoneVisual();
    refreshStoneHandling();
    deps.toast(`Stone moved to ${next} hand`);
    void deps.saveGame(false);
  }

  function transferHeldStone() {
    if (!stoneActionAvailable()) return;
    if (deps.handledStones.hand) {
      if (!deps.packCanCollect(1)) return;
      deps.resources.stone += 1;
      deps.handledStones.hand = null;
      deps.toast('Stone placed in Pack');
    } else {
      const hand = physicalStoneHand();
      if (!hand) return;
      if (deps.resources.stone < 1) { deps.toast('No stone in Pack'); return; }
      deps.resources.stone -= 1;
      deps.handledStones.hand = hand;
      deps.toast(`Stone taken from Pack into ${hand} hand`);
    }
    updateHeldStoneVisual();
    deps.updateResources();
    refreshStoneHandling();
    void deps.saveGame(false);
  }

  function dropHeldStone() {
    if (!stoneActionAvailable()) return;
    if (!deps.handledStones.hand) { deps.toast('Pick up a stone first'); return; }
    if (deps.handledStones.dropped.length >= MAX_DROPPED_STONES) { deps.toast('Too many dropped stones; pick some up first'); return; }
    const point = movePlanetPosition(deps.player.position, projectedAngleToBearing(deps.player.position, deps.player.rotation.y), 0.8);
    const canonical = planetCoordinates(point.x, point.z);
    const height = floorSurface(deps.structures, point.x, point.z, deps.player.position.y, deps.world.heightAt(point.x, point.z));
    deps.handledStones.dropped.push({ id: deps.newPieceId(), x: canonical.x, y: height, z: canonical.z });
    deps.handledStones.hand = null;
    refreshDroppedStoneModels();
    updateHeldStoneVisual();
    refreshStoneHandling();
    deps.toast('Stone dropped');
    void deps.saveGame(false);
  }

  function updatePhysicalStones(dt: number) {
    stoneVisualTimer -= dt;
    if (stoneVisualTimer <= 0) {
      stoneVisualTimer = 0.25;
      installPhysicalStoneVisual();
      refreshDroppedStoneModels();
      refreshStoneHandling();
    }
  }

  function stoneHandlingSnapshot() {
    return {
      hand: deps.handledStones.hand,
      dropped: deps.handledStones.dropped.map(stone => ({ ...stone })),
      heldVisible: heldStoneMesh.visible && Boolean(deps.handledStones.hand),
      heldParent: heldStoneMesh.parent?.name ?? null,
      targetVisible: stoneTargetMarker.visible,
      authoredStone: hasGroundStoneVisual,
    };
  }

  function detachHeldStone() {
    heldStoneMesh.removeFromParent();
  }

  function clearDroppedStoneModels() {
    droppedStoneGroup.clear();
    droppedStoneModels.clear();
    stoneTargetMarker.visible = false;
  }

  return {
    refreshStoneHandling, updateHeldStoneVisual, refreshDroppedStoneModels,
    pickUpStone, swapStoneHand, transferHeldStone, dropHeldStone, updatePhysicalStones,
    stoneHandlingSnapshot, detachHeldStone, clearDroppedStoneModels,
  };
}
