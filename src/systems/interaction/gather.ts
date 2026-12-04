import * as THREE from 'three';
import { miningToolRequirement, requiresPickaxe, type DepositKind, type MineralInventory } from '../../economy';
import type { Effects } from '../../effects';
import type { HandTool, Inventory, Tool } from '../../gameplay';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import type { OnboardingState } from '../../onboarding';
import { nearestPlanetPosition, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { TREE_WORK_REACH } from '../../tree-harvest';
import type { AnimalState } from '../../wildlife';
import type { World } from '../../world';
import type { CharacterAction } from '../character/animation';

interface GatherActionButton {
  querySelector(selector: 'span'): { textContent: string | null } | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
}

export interface GatherDependencies {
  readonly world: Pick<World, 'findNearestDeposit' | 'findNearest' | 'resourceLocation' | 'resourceDistance'
    | 'treeHarvestState' | 'isTreeFalling' | 'mineDeposit' | 'workTree' | 'gatherNearest'>;
  readonly player: THREE.Group;
  readonly playerGeographic: GeographicPosition;
  readonly enemies: THREE.Group[];
  readonly wildlife: AnimalState[];
  readonly tools: Tool[];
  readonly selectedWeapon: HandTool;
  readonly resources: Inventory;
  readonly mineralInventory: MineralInventory;
  readonly ironPickaxe: boolean;
  readonly onboarding: OnboardingState;
  readonly effects: Pick<Effects, 'burst'>;
  readonly actionA: GatherActionButton;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly climbing: boolean;
  readonly prone: boolean;
  readonly proneBlend: number;
  readonly carryingBody?: boolean;
  gatherHintTimer: number;
  gatherHint: string;
  attackCooldown: number;
  animationAction: CharacterAction;
  animationActionTime: number;
  stones: number;
  gameplayBlocked(): boolean;
  hostileWorkerInReach(): unknown;
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  meleeAttack(): void;
  axeConstructionInReach(): boolean;
  packCanCollect(amount: number): boolean;
  updateResources(): void;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

const depositNames: Record<DepositKind, string> = {
  stone: 'stone', clay: 'clay', sand: 'sand', coal: 'coal',
  copperOre: 'copper ore', ironOre: 'iron ore', limestone: 'limestone',
};

export function createGatherRuntime(deps: GatherDependencies) {
  function nearestGatherTarget() {
    const deposit = deps.world.findNearestDeposit(deps.player.position.x, deps.player.position.z, 3.2);
    const natural = deps.world.findNearest(deps.player.position.x, deps.player.position.z, 3.2);
    if (deposit && (!natural || planetDistanceMeters(deps.world.resourceLocation(deposit), deps.player.position)
      < deps.world.resourceDistance(natural, deps.player.position.x, deps.player.position.z))) {
      return { kind: 'deposit' as const, object: deposit };
    }
    return natural ? { kind: 'resource' as const, object: natural } : null;
  }

  function updateGatherHint(dt: number) {
    deps.gatherHintTimer -= dt;
    if (deps.gatherHintTimer > 0) return;
    deps.gatherHintTimer = 0.25;
    const target = nearestGatherTarget();
    let label = 'Gather';
    let accessible = 'Primary action';
    deps.gatherHint = 'gather';
    if (target?.kind === 'deposit') {
      const mineral = target.object.userData.mineral as DepositKind;
      const name = depositNames[mineral];
      const requirement = miningToolRequirement(mineral, deps.tools.includes('pickaxe'), deps.selectedWeapon === 'pickaxe');
      const verb = requiresPickaxe(mineral) ? 'mine' : 'gather';
      label = requirement === 'equip' ? 'Equip pickaxe' : name[0].toUpperCase() + name.slice(1);
      accessible = `${verb[0].toUpperCase()}${verb.slice(1)} ${name}${requirement === 'craft' ? ', pickaxe required' : requirement === 'equip' ? ', select pickaxe in Tools' : ''}`;
      deps.gatherHint = requirement === 'craft' ? `${name} (pickaxe required)`
        : requirement === 'equip' ? `${name} (select pickaxe in Tools)` : `${verb} ${name}`;
    } else if (target?.object.userData.resource === 'wood') {
      const tree = target.object;
      const harvest = deps.world.treeHarvestState(tree);
      const name = harvest?.phase === 'logs' ? 'cut wood' : harvest?.phase === 'fallen' ? 'trunk' : 'tree';
      if (harvest?.phase !== 'logs' && deps.selectedWeapon !== 'saw') {
        label = 'Saw needed';
        accessible = `Saw ${name}, saw required`;
        deps.gatherHint = `saw ${name} (saw required)`;
      } else if (deps.world.resourceDistance(tree, deps.player.position.x, deps.player.position.z) >= TREE_WORK_REACH) {
        label = 'Get closer';
        accessible = `Move closer to ${name}`;
        deps.gatherHint = `move closer to ${name}`;
      } else if (deps.world.isTreeFalling(tree)) {
        label = 'Wait';
        accessible = 'Wait for tree to fall';
        deps.gatherHint = 'wait for tree to fall';
      } else if (harvest?.phase === 'logs') {
        label = 'Collect';
        accessible = `Collect cut wood, ${harvest.remaining} remaining`;
        deps.gatherHint = `collect wood (${harvest.remaining} left)`;
      } else {
        label = harvest?.phase === 'fallen' ? 'Saw trunk' : 'Saw tree';
        accessible = `Saw ${name}`;
        deps.gatherHint = `saw ${name}`;
      }
    }
    if (deps.enemies.some(item => !item.userData.dead && deps.worldDistance(item.position, deps.player.position) < 2.8)
      || deps.wildlife.some(item => item.health > 0
        && geographicDistanceMeters(item.geographic ?? planetPositionToGeographic(item.x, item.z), deps.playerGeographic) < 2)) {
      deps.gatherHint = 'attack';
    }
    const actionLabel = deps.actionA.querySelector('span')!;
    if (actionLabel.textContent !== label) actionLabel.textContent = label;
    if (deps.actionA.getAttribute('aria-label') !== accessible) deps.actionA.setAttribute('aria-label', accessible);
  }

  function gather(includeCombat = true) {
    if (deps.carryingBody) { deps.toast('Drop the body first'); return; }
    if (!deps.gameStarted || deps.gameplayBlocked() || deps.driving || deps.buildMode || deps.climbing) return;
    if (deps.prone || deps.proneBlend >= 0.05) { deps.toast('Stand up first'); return; }
    if (includeCombat && (deps.enemies.some(item => !item.userData.dead && deps.worldDistance(item.position, deps.player.position) < 2.8)
      || deps.hostileWorkerInReach()
      || (deps.selectedWeapon === 'axe' && deps.axeConstructionInReach())
      || deps.wildlife.some(item => item.health > 0
        && geographicDistanceMeters(item.geographic ?? planetPositionToGeographic(item.x, item.z), deps.playerGeographic) < 2))) {
      deps.meleeAttack();
      return;
    }
    const target = nearestGatherTarget();
    if (target?.kind === 'deposit') {
      if (deps.attackCooldown > 0) return;
      const requirement = miningToolRequirement(target.object.userData.mineral as DepositKind, deps.tools.includes('pickaxe'), deps.selectedWeapon === 'pickaxe');
      if (requirement) {
        deps.toast(requirement === 'craft' ? 'Craft a pickaxe to mine this deposit' : 'Select the pickaxe in Tools to mine this deposit');
        return;
      }
      const amount = deps.ironPickaxe ? 2 : 1;
      if (!deps.packCanCollect(amount)) return;
      const result = deps.world.mineDeposit(target.object, deps.selectedWeapon === 'pickaxe' && deps.tools.includes('pickaxe'));
      if (!result) return;
      if (result.needsPickaxe) { deps.toast('Craft a pickaxe to mine this deposit'); return; }
      deps.attackCooldown = 0.6;
      deps.animationAction = deps.selectedWeapon === 'pickaxe' ? 'mine' : 'gather';
      deps.animationActionTime = 0.6;
      deps.effects.burst(result.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 'stone');
      deps.onboarding.gathered = true;
      if (result.mineral === 'stone') deps.resources.stone += amount;
      else deps.mineralInventory[result.mineral] += amount;
      deps.toast(`+${amount} ${result.mineral} · ${result.progress}/3`);
      deps.updateResources();
      deps.updateObjective();
      void deps.saveGame(false);
      return;
    }
    const natural = target?.object;
    if (natural?.userData.resource === 'wood') {
      if (deps.attackCooldown > 0) return;
      const harvest = deps.world.treeHarvestState(natural);
      if (harvest?.phase === 'logs' && !deps.packCanCollect(Math.min(3, harvest.remaining))) return;
      const result = deps.world.workTree(natural, deps.selectedWeapon === 'saw', deps.player.position);
      if (!result) return;
      if (result.kind === 'needs-saw') { deps.toast('Select the starter saw in Tools to cut trees'); return; }
      if (result.kind === 'out-of-reach') { deps.toast('Move closer to the tree or logs'); return; }
      if (result.kind === 'falling') { deps.toast('Wait for the tree to fall'); return; }
      if (result.kind === 'limit') { deps.toast('Collect some cut wood before starting another tree'); return; }
      const target = nearestPlanetPosition(result.position.x, result.position.z, deps.player.position.x, deps.player.position.z);
      if (Math.hypot(target.x - deps.player.position.x, target.z - deps.player.position.z) > 0.01) {
        deps.player.rotation.y = Math.atan2(target.x - deps.player.position.x, target.z - deps.player.position.z);
      }
      deps.attackCooldown = 0.75;
      deps.animationAction = result.kind === 'collected' ? 'gather' : 'saw';
      deps.animationActionTime = 0.75;
      if (result.kind !== 'collected') deps.player.userData.sawTarget = result.position.clone();
      if (result.kind !== 'collected') deps.effects.burst(result.position, 'wood');
      if (result.kind === 'felling') deps.toast(`Sawing tree · ${result.progress}/3`);
      else if (result.kind === 'felled') deps.toast('Tree falling · saw the trunk when it lands');
      else if (result.kind === 'sawing') deps.toast(`Sawing trunk · ${result.progress}/2`);
      else if (result.kind === 'cut') deps.toast(`Trunk cut · collect ${result.total} wood`);
      else {
        deps.resources.wood += result.amount;
        deps.onboarding.gathered = true;
        deps.toast(`+${result.amount} wood · ${result.remaining} left`);
      }
      deps.updateResources();
      deps.updateObjective();
      void deps.saveGame(false);
      return;
    }
    if (natural) {
      const amount = natural.userData.resource === 'stone' && deps.tools.includes('pickaxe') ? 4 : 2;
      if (!deps.packCanCollect(amount * (natural.userData.resource === 'stone' ? 2 : 1))) return;
    }
    const found = deps.world.gatherNearest(deps.player.position.x, deps.player.position.z, 3.2);
    if (!found) { deps.toast('Move closer to a tree, rock, or berry bush'); return; }
    deps.animationAction = found.resource === 'stone' && deps.selectedWeapon === 'pickaxe' ? 'mine' : 'gather';
    deps.animationActionTime = 0.6;
    const amount = found.resource === 'wood' ? (deps.tools.includes('axe') ? 5 : 3)
      : found.resource === 'stone' && deps.tools.includes('pickaxe') ? 4 : 2;
    deps.effects.burst(found.position.clone().add(new THREE.Vector3(0, found.resource === 'food' ? 0.45 : 0.6, 0)), found.resource);
    deps.onboarding.gathered = true;
    deps.resources[found.resource] += amount;
    if (found.resource === 'stone') deps.stones += amount;
    deps.toast(`+${amount} ${found.resource}`);
    deps.updateResources();
    deps.updateObjective();
    void deps.saveGame(false);
  }

  return { nearestGatherTarget, updateGatherHint, gather };
}
