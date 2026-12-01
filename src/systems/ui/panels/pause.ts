export function renderPausePanel() {
  return `  <div id="pausePanel" class="panel hidden"><div class="panel-header"><h2>PAUSED</h2><button id="closePause" class="close" type="button" aria-label="Close pause menu">×</button></div>
    <label class="setting">Auto follow <input id="cameraFollow" type="checkbox" checked></label>
    <label class="setting">Camera distance <input id="cameraDistance" type="range" min="5" max="24" step="1" value="12"></label>
    <label class="setting">Rotation speed <input id="cameraSpeed" type="range" min="0.3" max="2" step="0.1" value="1"></label>
    <label class="setting">Smoothing <input id="cameraSmoothing" type="range" min="2" max="12" step="1" value="5"></label>
    <label class="setting">Mouse sensitivity <input id="mouseSensitivity" type="range" min="0.3" max="2" step="0.1" value="1"></label>
    <label class="setting">Invert vertical look <input id="invertMouse" type="checkbox"></label>
    <label class="setting">Legacy right-drag <input id="legacyCamera" type="checkbox"></label>
    <label class="setting">Game speed <input id="gameSpeed" type="range" min="0.5" max="8" step="0.1" value="2.2"></label>
    <label class="setting">Terrain distance <input id="renderDistance" type="range" min="1" max="3" step="1" value="1"></label>
    <label class="setting">Fog start <input id="fogStart" type="range" min="12" max="160" step="2" value="42"></label>
    <label class="setting">Fog end <input id="fogEnd" type="range" min="24" max="220" step="2" value="92"></label>
    <label class="setting">Quality <select id="graphicsQuality"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option></select></label>
    <label class="setting">Mobile button size <select id="buttonSize"><option value="normal">Normal</option><option value="large">Large</option></select></label>
    <button id="showPerformance" class="secondary" type="button">SHOW PERFORMANCE MONITOR</button>
    <button id="pauseControls" class="secondary" type="button">CONTROLS GUIDE</button>
    <button id="skipIntroduction" class="secondary">SKIP INTRODUCTION</button><button id="restartIntroduction" class="secondary">RESTART INTRODUCTION</button>
    <p>Game version: ${__APP_VERSION__}<br><a href="${import.meta.env.BASE_URL}assets/environment/sky/moon-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Moon texture: Solar System Scope (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/red-squirrel-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Squirrel model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/gray-wolf-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Wolf model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/grizzly-bear-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Bear model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/environment/trees/vinish-trees-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Palm model: vinish.dev (CC BY 4.0)</a></p><button id="exitFullscreen" class="secondary">EXIT FULLSCREEN</button>
    <button id="resumeGame" class="primary">RESUME</button><button id="saveGame" class="secondary">SAVE WORLD</button><button id="returnMenu" class="secondary">MAIN MENU</button></div>
`;
}
