import type { Group, PerspectiveCamera, Scene } from 'three';
import type { SaveData } from '../save';
import type { AnimalState } from '../wildlife';
import type { World } from '../world';
import type { PlayerMotionState } from './player-motion';
import type { CameraInputState } from './camera-input';
import type { GameSessionState } from './session';

export interface GameContext {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly player: Group;
  readonly motion: PlayerMotionState;
  readonly cameraInput: CameraInputState;
  readonly session: GameSessionState;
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
