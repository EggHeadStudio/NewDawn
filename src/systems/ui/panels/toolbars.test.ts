import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConstructionInputState } from '../../../game/construction-input';
import { installPaintToolbar } from './paint-toolbar';
import { installRoadToolbar } from './road-toolbar';
import { installTerrainToolbar } from './terrain-toolbar';

class Control extends EventTarget {
  dataset: Record<string, string> = {};
  value = '';
  textContent = '';
  classes = new Set<string>();
  classList = {
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, enabled: boolean) => enabled ? this.classes.add(name) : this.classes.delete(name),
  };
}

function fixture() {
  const terrain = ['lower', 'slope'].map(value => {
    const control = new Control();
    control.dataset.terrain = value;
    return control;
  });
  const roads = ['dirt', 'paving'].map(value => {
    const control = new Control();
    control.dataset.road = value;
    return control;
  });
  const paint = ['natural', 'red'].map(value => {
    const control = new Control();
    control.dataset.paint = value;
    return control;
  });
  const elements = new Map([
    '#terrainStatus', '#terrainBrush', '#terrainUndo', '#paintStatus',
    '#paintErase', '#paintPalette', '#paintToolbar', '#paintUndo',
  ].map(id => [id, new Control()]));
  const element = (id: string) => {
    const result = elements.get(`#${id}`);
    if (!result) throw new Error(`Missing ${id}`);
    return result;
  };
  vi.stubGlobal('document', {
    querySelector: (selector: string) => elements.get(selector),
    querySelectorAll: (selector: string) => {
      if (selector === '[data-terrain]') return terrain;
      if (selector === '[data-road]') return roads;
      if (selector === '[data-paint]') return paint;
      throw new Error(`Unexpected selector ${selector}`);
    },
  });
  const input = createConstructionInputState();
  const calls: string[] = [];
  installTerrainToolbar(input, () => calls.push('terrain-undo'));
  installRoadToolbar(input);
  installPaintToolbar({
    input,
    updatePaintSelection: () => calls.push('paint-selection'),
    setPaintPalette: expanded => calls.push(`palette:${expanded}`),
    undoPaint: () => calls.push('paint-undo'),
  });
  return { input, calls, terrain, roads, paint, element };
}

afterEach(() => vi.unstubAllGlobals());

describe('terrain, road and paint toolbars', () => {
  it('updates terrain operation and brush and delegates undo', () => {
    const f = fixture();
    f.terrain[0].classes.add('selected');
    f.terrain[1].dispatchEvent(new Event('click'));
    expect(f.input.terrainOperation).toBe('slope');
    expect(f.terrain[0].classes.has('selected')).toBe(false);
    expect(f.terrain[1].classes.has('selected')).toBe(true);
    expect(f.element('terrainStatus').textContent).toBe('Slope smoothing: drag to shape a ramp');
    f.element('terrainBrush').value = '5';
    f.element('terrainBrush').dispatchEvent(new Event('input'));
    expect(f.input.terrainBrush).toBe(5);
    expect(f.element('terrainStatus').textContent).toBe('Brush radius 5');
    f.element('terrainUndo').dispatchEvent(new Event('click'));
    expect(f.calls).toEqual(['terrain-undo']);
  });

  it('selects one road material', () => {
    const f = fixture();
    f.roads[0].classes.add('selected');
    f.roads[1].dispatchEvent(new Event('click'));
    expect(f.input.roadKind).toBe('paving');
    expect(f.roads[0].classes.has('selected')).toBe(false);
    expect(f.roads[1].classes.has('selected')).toBe(true);
  });

  it('updates paint selection, palette, erase and undo callbacks', () => {
    const f = fixture();
    f.input.paintErase = true;
    f.paint[1].dispatchEvent(new Event('click'));
    expect(f.input.paintPreset).toBe('red');
    expect(f.input.paintErase).toBe(false);
    expect(f.element('paintStatus').textContent).toBe('Red paint selected');
    expect(f.calls).toEqual(['paint-selection', 'palette:false']);
    f.calls.length = 0;
    f.element('paintErase').dispatchEvent(new Event('click'));
    expect(f.input.paintErase).toBe(true);
    expect(f.element('paintStatus').textContent).toBe('Original color selected');
    f.element('paintToolbar').classes.add('palette-collapsed');
    f.element('paintPalette').dispatchEvent(new Event('click'));
    f.element('paintUndo').dispatchEvent(new Event('click'));
    expect(f.calls).toEqual(['paint-selection', 'palette:false', 'palette:true', 'paint-undo']);
  });
});
