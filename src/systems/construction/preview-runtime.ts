import * as THREE from 'three';
import { isEdgePiece, isWindow, pieceIronCost, replacementTarget, type StructuralPiece } from '../../construction';
import { createPieceGhost } from '../../construction-render';
import type { ConstructionInputState } from '../../game/construction-input';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import type { HandledStones } from '../../handled-stones';
import type { World } from '../../world';
import { catalog, isPieceKind, type BuildKind } from '../ui/panels/build';

interface BuildPreviewDependencies {
  readonly scene: THREE.Scene;
  readonly input: ConstructionInputState;
  readonly buildTarget: THREE.Vector3;
  readonly structures: StructuralPiece[];
  readonly handledStones: HandledStones;
  readonly player: THREE.Group;
  readonly world: Pick<World, 'heightAt'>;
  gameplayBlocked(): boolean;
  createBuilding(kind: BuildingKind): THREE.Group;
  updateBuildTarget(x: number, z: number): void;
  selectedPiece(): StructuralPiece;
  placementIssue(): string | null;
  pointerOverHud(x: number, y: number): boolean;
  terrainPoint(x: number, y: number): THREE.Vector3 | null;
  toast(message: string): void;
}

export function createBuildPreview(deps: BuildPreviewDependencies) {
  let buildGhost: THREE.Group | null = null;
  let placementFootprint: THREE.Mesh | null = null;
  let ghostMaterial: THREE.MeshBasicMaterial | null = null;

  function selectBuild(kind: BuildKind) {
    if (!deps.input.buildMode) return;
    if (deps.handledStones.hand === 'right') { (0, deps.toast)('Move or put away the stone before building'); return; }
    deps.input.buildKind = kind;
    deps.input.manualBuildOrientation = false;
    removeGhost();
    buildGhost = isPieceKind(kind) ? createPieceGhost(kind) : (0, deps.createBuilding)(kind);
    ghostMaterial = new THREE.MeshBasicMaterial({ color: '#85d6ad', transparent: true, opacity: 0.48, depthWrite: false, toneMapped: false });
    const originalMaterials = new Set<THREE.Material>();
    buildGhost.traverse(object => {
      if (object instanceof THREE.Mesh) {
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => originalMaterials.add(material));
        object.material = ghostMaterial!;
        object.castShadow = false;
      }
      if (object instanceof THREE.Light) object.visible = false;
    });
    originalMaterials.forEach(material => material.dispose());
    const radius = isPieceKind(kind) ? 0.95 : buildingRadius(kind);
    placementFootprint = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.88, radius, 48),
      new THREE.MeshBasicMaterial({ color: '#a6ffce', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    placementFootprint.rotation.x = -Math.PI / 2;
    placementFootprint.position.y = 0.12;
    placementFootprint.renderOrder = 10;
    buildGhost.add(placementFootprint);
    const x = Math.round(deps.player.position.x + Math.sin(deps.player.rotation.y) * 3.5);
    const z = Math.round(deps.player.position.z + Math.cos(deps.player.rotation.y) * 3.5);
    (0, deps.updateBuildTarget)(x, z);
    buildGhost.position.copy(deps.buildTarget);
    deps.input.targetOnTerrain = true;
    deps.scene.add(buildGhost);
    if (document.activeElement instanceof HTMLElement && document.querySelector('#buildPanel')!.contains(document.activeElement)) document.activeElement.blur();
    document.querySelector('#buildPanel')!.classList.add('hidden');
    document.querySelector('#placementToolbar')!.classList.remove('hidden');
    document.querySelector('#floorControls')!.classList.toggle('hidden', !isPieceKind(kind));
    document.querySelector('#roofControls')!.classList.toggle('hidden', !isPieceKind(kind));
    document.querySelector('#autoOrient')!.classList.toggle('hidden', !isPieceKind(kind) || !isEdgePiece(kind));
    document.querySelector('#floorLevel')!.textContent = `LEVEL ${deps.input.buildLevel}`;
    const item = catalog.find(entry => entry.kind === kind)!;
    const costs = Object.entries(item.cost).map(([resource, amount]) => `${amount} ${resource}`);
    if (isPieceKind(kind) && isWindow(kind)) costs.push('1 glass');
    if (isPieceKind(kind) && pieceIronCost(kind)) costs.push(`${pieceIronCost(kind)} iron ingots`);
    document.querySelector('#placementName')!.textContent = `${item.name} · ${costs.join(' / ')}`;
    updatePlacement();
  }

  function removeGhost() {
    if (buildGhost) {
      deps.scene.remove(buildGhost);
      buildGhost.traverse(object => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
      ghostMaterial?.dispose();
      if (placementFootprint?.material instanceof THREE.Material) placementFootprint.material.dispose();
    }
    buildGhost = null;
    ghostMaterial = null;
    placementFootprint = null;
  }

  function aimBuilding(clientX: number, clientY: number) {
    if (!buildGhost || (0, deps.gameplayBlocked)()) return false;
    if ((0, deps.pointerOverHud)(clientX, clientY)) {
      deps.input.targetOnTerrain = false;
      updatePlacement();
      return false;
    }
    const point = (0, deps.terrainPoint)(clientX, clientY);
    deps.input.targetOnTerrain = Boolean(point);
    if (point) {
      (0, deps.updateBuildTarget)(point.x, point.z);
    }
    updatePlacement();
    return deps.input.targetOnTerrain;
  }

  function updatePlacement() {
    if (!buildGhost || !ghostMaterial || !placementFootprint) return;
    const problem = (0, deps.placementIssue)();
    ghostMaterial.color.set(problem ? '#ed756e' : '#85d6ad');
    (placementFootprint.material as THREE.MeshBasicMaterial).color.set(problem ? '#ff8b82' : '#a6ffce');
    const status = document.querySelector<HTMLElement>('#placementStatus')!;
    const replacement = isPieceKind(deps.input.buildKind) ? replacementTarget((0, deps.selectedPiece)(), deps.structures) : undefined;
    const message = problem ?? (replacement ? `Replace ${replacement.kind} · cost 2 wood · refund 1 wood` : 'Ready to place');
    if (status.dataset.baseMessage !== message) {
      status.dataset.baseMessage = message;
      status.textContent = message;
    }
    status.classList.toggle('invalid', Boolean(problem));
    const coordinates = document.querySelector('#placementCoordinates')!;
    const grid = `Grid ${deps.buildTarget.x}, ${deps.buildTarget.z}${isPieceKind(deps.input.buildKind) ? ` · Level ${deps.input.buildLevel} · Elev ${deps.buildTarget.y.toFixed(2)}` : ''}`;
    if (coordinates.textContent !== grid) coordinates.textContent = grid;
  }

  function update(dt: number) {
    if (buildGhost) {
      const blend = 1 - Math.exp(-14 * dt);
      buildGhost.position.x = THREE.MathUtils.lerp(buildGhost.position.x, deps.buildTarget.x, blend);
      buildGhost.position.z = THREE.MathUtils.lerp(buildGhost.position.z, deps.buildTarget.z, blend);
      buildGhost.position.y = isPieceKind(deps.input.buildKind)
        ? THREE.MathUtils.lerp(buildGhost.position.y, deps.buildTarget.y, blend)
        : deps.world.heightAt(buildGhost.position.x, buildGhost.position.z);
      buildGhost.rotation.y = deps.input.buildRotation;
      updatePlacement();
    }
  }

  return { get ghost() { return buildGhost; }, selectBuild, removeGhost, aimBuilding, updatePlacement, update };
}
