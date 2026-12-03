import type { Group, PerspectiveCamera, Scene } from 'three';
import type { SaveData } from '../save';
import type { AnimalState } from '../wildlife';
import type { World } from '../world';
import type { PlayerMotionState } from './player-motion';
import type { CameraInputState } from './camera-input';
import type { GameSessionState } from './session';
import type { ConstructionInputState } from './construction-input';
import type { VehicleMotionState } from './vehicle-motion';
import type { CombatState } from './combat-state';
import type { PointerInputState } from './pointer-input';
import type { RoofState } from './roof-state';
import type { RenderSettings } from './render-settings';
import type { PopulationState } from '../systems/npc/population-state';
import type { InventoryState } from '../systems/inventory/state';
import type { SurvivalState } from '../systems/survival/state';
import type { CharacterProfile } from '../systems/character/profile';
import type { WorldRuntimeState } from './world-state';
import type { ActorState } from './actor-state';
import type { ConstructionState } from './construction-state';

export interface GameContext {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly player: Group;
  readonly motion: PlayerMotionState;
  readonly cameraInput: CameraInputState;
  readonly session: GameSessionState;
  readonly constructionInput: ConstructionInputState;
  readonly vehicleMotion: VehicleMotionState;
  readonly combat: CombatState;
  readonly pointerInput: PointerInputState;
  readonly roof: RoofState;
  readonly renderSettings: RenderSettings;
  readonly population: PopulationState;
  readonly inventory: InventoryState;
  readonly survival: SurvivalState;
  readonly characterProfile: CharacterProfile;
  readonly actorState: ActorState;
  readonly worldState: WorldRuntimeState;
  readonly constructionState: ConstructionState;
  readonly world: World;
  readonly save: {
    save(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void): Promise<boolean>;
    load(): Promise<boolean>;
  };
  readonly ui: {
    root: Pick<ParentNode, 'querySelector'>;
    toast(message: string): void;
  };
  readonly events: EventTarget;
  readonly entities: {
    readonly vehicle: Group;
    readonly driving: boolean;
    readonly buildings: readonly Group[];
    readonly enemies: readonly Group[];
    readonly wildlife: readonly AnimalState[];
  };
}
