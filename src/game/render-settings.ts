import type { VegetationQuality } from '../vegetation-lod';

export interface RenderSettings {
  renderDistance: number;
  graphicsQuality: VegetationQuality;
  fogStart: number;
  fogEnd: number;
}

export function createRenderSettings(coarsePointer: boolean): RenderSettings {
  return {
    renderDistance: coarsePointer ? 1 : 2,
    graphicsQuality: 'medium',
    fogStart: 42,
    fogEnd: 92,
  };
}
