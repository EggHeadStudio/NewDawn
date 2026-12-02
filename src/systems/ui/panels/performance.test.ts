import { Vector2 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installPerformancePanel } from './performance';

class EventTargetStub {
  private listeners = new Map<string, Array<() => void>>();
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type: string) { for (const listener of this.listeners.get(type) ?? []) listener(); }
}

class Element extends EventTargetStub {
  textContent = '';
  private classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    contains: (name: string) => this.classes.has(name),
  };
}

function fixture() {
  const elements = new Map<string, Element>();
  for (const selector of ['#performanceMonitor', '#performanceData', '#showPerformance',
    '#hidePerformance', '#startBenchmark', '#copyPerformance']) elements.set(selector, new Element());
  const element = (selector: string) => {
    const found = elements.get(selector);
    if (!found) throw new Error(`Missing ${selector}`);
    return found;
  };
  element('#performanceMonitor').classList.add('hidden');
  const document = Object.assign(new EventTargetStub(), { hidden: false, querySelector: element });
  const window = new EventTargetStub();
  const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  vi.stubGlobal('navigator', { clipboard });
  const deps = {
    renderer: {
      info: { render: { calls: 4, triangles: 10 }, memory: { geometries: 3, textures: 2 } },
      getDrawingBufferSize: (target: Vector2) => target.set(844, 390), getPixelRatio: () => 1.25,
    },
    world: { vegetationStats: () => ({ near: 1, mid: 2, cover: 30 }), loadedChunkCount: 2, terrainReady: true },
    gameStarted: false,
    graphicsQuality: 'medium' as 'low' | 'medium' | 'high',
    gameplayBlocked: vi.fn().mockReturnValue(false), resetFrameClock: vi.fn(), toast: vi.fn(),
  };
  return { deps, element, document, window, clipboard, panel: installPerformancePanel(deps) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('performance panel controller', () => {
  it('reports the live world and resets frame samples when gameplay stops', async () => {
    const f = fixture();
    f.element('#showPerformance').dispatch('click');
    f.panel.record(1000);
    f.panel.record(1016);
    f.panel.render(2000);
    expect(f.element('#performanceData').textContent).toContain('Frame avg 16.0 ms');
    expect(f.element('#performanceData').textContent).toContain('Chunks 2  cover instances 30');
    f.deps.world = { vegetationStats: () => ({ near: 4, mid: 5, cover: 90 }), loadedChunkCount: 7, terrainReady: false };
    f.deps.graphicsQuality = 'high';
    f.panel.render(3000);
    expect(f.element('#performanceData').textContent).toContain('Chunks 7  cover instances 90');
    expect(f.element('#performanceData').textContent).toContain('Quality high  terrain atlases loading or fallback');
    f.element('#copyPerformance').dispatch('click');
    await Promise.resolve();
    expect(f.clipboard.writeText).toHaveBeenCalledWith(f.element('#performanceData').textContent);
    expect(f.deps.toast).toHaveBeenCalledWith('Performance report copied');
    f.panel.interrupt();
    f.panel.record(4000);
    f.panel.render(5000);
    expect(f.element('#performanceData').textContent).toContain('Collecting frame timings...');
  });

  it('guards benchmark starts and reports completion or interruption', () => {
    const f = fixture();
    f.element('#showPerformance').dispatch('click');
    f.element('#startBenchmark').dispatch('click');
    expect(f.deps.toast).toHaveBeenCalledWith('Resume gameplay before starting the test');
    f.deps.gameStarted = true;
    f.element('#startBenchmark').dispatch('click');
    f.panel.record(1000);
    f.window.dispatch('resize');
    f.panel.render(2000);
    expect(f.element('#performanceData').textContent).toContain('30-second test cancelled: viewport changed');
    f.element('#startBenchmark').dispatch('click');
    f.panel.record(3000);
    f.panel.record(33000);
    f.panel.render(34000);
    expect(f.element('#performanceData').textContent).toContain('30-second test complete (30.0 s, 1 frames)');
    expect(f.element('#performanceData').textContent).toContain('Quality medium, render 844 x 390, pixel ratio 1.25');
    f.element('#startBenchmark').dispatch('click');
    f.document.hidden = true;
    f.document.dispatch('visibilitychange');
    f.panel.render(35000);
    expect(f.deps.resetFrameClock).toHaveBeenCalledOnce();
    expect(f.element('#performanceData').textContent).toContain('30-second test cancelled: page hidden');
  });

  it('reports clipboard failures instead of claiming the report was copied', async () => {
    const f = fixture();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    f.clipboard.writeText.mockRejectedValue(new Error('clipboard unavailable'));
    f.element('#copyPerformance').dispatch('click');
    await Promise.resolve();
    expect(error).toHaveBeenCalledWith('Could not copy performance report', expect.any(Error));
    expect(f.deps.toast).toHaveBeenCalledWith('Copy failed; select the report text');
  });
});
