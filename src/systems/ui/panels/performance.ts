export function renderPerformancePanel() {
  return `  <div id="performanceMonitor" class="performance-monitor hidden" role="region" aria-label="Performance monitor">
    <strong>PERFORMANCE MONITOR</strong><pre id="performanceData"></pre>
    <div><button id="startBenchmark" type="button">START 30s TEST</button><button id="copyPerformance" type="button">COPY REPORT</button><button id="hidePerformance" type="button">HIDE</button></div>
  </div>
`;
}
