import type { SaveData } from '../save';
import type { GameContext } from './context';

export interface GameSystem {
  id: string;
  init(ctx: GameContext): void;
  update(ctx: GameContext, dt: number): void;
  onSave?(ctx: GameContext, snapshot: SaveData): void;
  onLoad?(ctx: GameContext, save: SaveData): void;
  dispose?(ctx: GameContext): void;
}

export class GameSystemRegistry {
  private readonly systems: GameSystem[] = [];
  private state: 'registering' | 'initializing' | 'running' | 'disposed' = 'registering';

  constructor(private readonly context: GameContext) {}

  register(system: GameSystem) {
    if (this.state !== 'registering') throw new Error('Cannot register systems after initialization');
    if (this.systems.some(existing => existing.id === system.id)) throw new Error(`Duplicate system: ${system.id}`);
    this.systems.push(system);
  }

  init() {
    if (this.state !== 'registering') throw new Error('Cannot initialize systems twice');
    this.state = 'initializing';
    for (const system of this.systems) system.init(this.context);
    this.state = 'running';
  }

  update(dt: number) {
    this.requireRunning();
    for (const system of this.systems) system.update(this.context, dt);
  }

  onSave(snapshot: SaveData) {
    this.requireRunning();
    for (const system of this.systems) system.onSave?.(this.context, snapshot);
  }

  onLoad(save: SaveData) {
    this.requireRunning();
    for (const system of this.systems) system.onLoad?.(this.context, save);
  }

  dispose() {
    this.requireRunning();
    this.state = 'disposed';
    for (const system of [...this.systems].reverse()) system.dispose?.(this.context);
  }

  private requireRunning() {
    if (this.state !== 'running') throw new Error('Game systems are not running');
  }
}
