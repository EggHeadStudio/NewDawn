import { Vector2 } from 'three';
import { FrameSamples, SustainedBenchmark } from '../../../performance-monitor';
import type { World } from '../../../world';

export function renderPerformancePanel() {
  return `  <div id="performanceMonitor" class="performance-monitor hidden" role="region" aria-label="Performance monitor">
    <strong>PERFORMANCE MONITOR</strong><pre id="performanceData"></pre>
    <div><button id="startBenchmark" type="button">START 30s TEST</button><button id="copyPerformance" type="button">COPY REPORT</button><button id="hidePerformance" type="button">HIDE</button></div>
  </div>
`;
}

interface PerformancePanelDependencies {
  readonly renderer: {
    readonly info: {
      readonly render: { readonly calls: number; readonly triangles: number };
      readonly memory: { readonly geometries: number; readonly textures: number };
    };
    getDrawingBufferSize(target: Vector2): Vector2;
    getPixelRatio(): number;
  };
  readonly world: Pick<World, 'vegetationStats' | 'loadedChunkCount' | 'terrainReady'>;
  readonly gameStarted: boolean;
  readonly graphicsQuality: 'low' | 'medium' | 'high';
  gameplayBlocked(): boolean;
  resetFrameClock(): void;
  toast(message: string): void;
}

export function installPerformancePanel(deps: PerformancePanelDependencies) {
  const frameSamples = new FrameSamples();
  const performanceMonitor = document.querySelector<HTMLElement>('#performanceMonitor')!;
  const performanceData = document.querySelector<HTMLElement>('#performanceData')!;
  let performanceUpdate = 0;
  let benchmark: SustainedBenchmark | null = null;
  let benchmarkReport = '30-second test not started.';
  let benchmarkContext = '';
  function cancelBenchmark(reason: string) {
    if (!benchmark) return;
    benchmark = null;
    benchmarkReport = `30-second test cancelled: ${reason}. Start again during uninterrupted gameplay.`;
  }
  document.querySelector('#showPerformance')!.addEventListener('click', () => {
    frameSamples.reset();
    performanceUpdate = 0;
    performanceData.textContent = 'Resume gameplay to collect frame timings.';
    performanceMonitor.classList.remove('hidden');
  });
  document.querySelector('#hidePerformance')!.addEventListener('click', () => {
    cancelBenchmark('monitor hidden');
    performanceMonitor.classList.add('hidden');
    frameSamples.reset();
  });
  document.querySelector('#startBenchmark')!.addEventListener('click', () => {
    if (!deps.gameStarted || deps.gameplayBlocked() || document.hidden) {
      deps.toast('Resume gameplay before starting the test');
      return;
    }
    benchmark = new SustainedBenchmark();
    const size = deps.renderer.getDrawingBufferSize(new Vector2());
    benchmarkContext = `Quality ${deps.graphicsQuality}, render ${size.x} x ${size.y}, pixel ratio ${deps.renderer.getPixelRatio().toFixed(2)}`;
    benchmarkReport = '30-second test starting; keep playing without pausing.';
    performanceUpdate = 0;
  });
  document.addEventListener('visibilitychange', () => {
    deps.resetFrameClock();
    if (document.hidden) cancelBenchmark('page hidden');
  });
  window.addEventListener('resize', () => cancelBenchmark('viewport changed'));
  document.querySelector('#copyPerformance')!.addEventListener('click', () => {
    if (!navigator.clipboard) { deps.toast('Clipboard unavailable; select the report text'); return; }
    void navigator.clipboard.writeText(performanceData.textContent ?? '').then(
      () => deps.toast('Performance report copied'),
      error => { console.error('Could not copy performance report', error); deps.toast('Copy failed; select the report text'); },
    );
  });
  return {
    interrupt() {
      frameSamples.reset();
      cancelBenchmark('gameplay interrupted');
    },
    record(now: number) {
      if (!performanceMonitor.classList.contains('hidden')) frameSamples.record(now);
      if (benchmark) {
        const state = benchmark.record(now);
        if (state === 'overflow') cancelBenchmark('sample capacity exceeded');
        else if (state === 'complete') {
          const timing = benchmark.summary();
          if (timing) {
            benchmarkReport = `30-second test complete (${(benchmark.elapsedMs / 1000).toFixed(1)} s, ${timing.count} frames)\n`
              + `FPS avg ${timing.averageFps.toFixed(1)}  median ${timing.medianFps.toFixed(1)}\n`
              + `Frame avg ${timing.meanMs.toFixed(1)} ms  p95 ${timing.p95Ms.toFixed(1)} ms  spikes >50 ms ${timing.spikes}\n`
              + benchmarkContext;
          } else {
            benchmarkReport = '30-second test failed: no valid frame samples.';
          }
          benchmark = null;
          performanceUpdate = 0;
        }
      }
    },
    render(now: number) {
      if (!performanceMonitor.classList.contains('hidden') && now - performanceUpdate >= 1000) {
        performanceUpdate = now;
        const timing = frameSamples.summary();
        const vegetation = deps.world.vegetationStats();
        const size = deps.renderer.getDrawingBufferSize(new Vector2());
        performanceData.textContent = [
          benchmark ? `30-second test running: ${(benchmark.elapsedMs / 1000).toFixed(1)} s; keep playing.` : benchmarkReport,
          timing ? `FPS ${timing.fps.toFixed(1)}  avg ${timing.averageFps.toFixed(1)}  median ${timing.medianFps.toFixed(1)}`
            : 'Collecting frame timings...',
          timing ? `Frame avg ${timing.meanMs.toFixed(1)} ms  p95 ${timing.p95Ms.toFixed(1)} ms (${timing.count} frames)` : '',
          'Live scene snapshot:',
          `Calls ${deps.renderer.info.render.calls}  triangles ${deps.renderer.info.render.triangles}`,
          `Geometries ${deps.renderer.info.memory.geometries}  textures ${deps.renderer.info.memory.textures}`,
          `Chunks ${deps.world.loadedChunkCount}  cover instances ${vegetation.cover}`,
          `Authored trees near ${vegetation.near}  mid ${vegetation.mid}`,
          `Render ${size.x} x ${size.y}  pixel ratio ${deps.renderer.getPixelRatio().toFixed(2)}`,
          `Quality ${deps.graphicsQuality}  terrain atlases ${deps.world.terrainReady ? 'ready' : 'loading or fallback'}`,
          'Frame timings are browser observations, not GPU timings.',
        ].filter(Boolean).join('\n');
      }
    },
  };
}
