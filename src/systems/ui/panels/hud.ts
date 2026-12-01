export function renderHud() {
  return `  <div id="hud" class="hidden">
    <div class="topbar">
      <div class="vitals"><div id="healthVital" class="vital"><span>♥</span><div><i id="healthBar"></i></div></div><div id="airVital" class="vital air-vital hidden" role="status" aria-label="Breath"><span id="airLabel">Air</span><div><i id="airBar"></i></div><strong id="airSeconds"></strong></div><div class="vital stamina"><span>◆</span><div><i id="staminaBar"></i></div></div><div id="needsHud" class="needs-hud" aria-label="Hunger and thirst"></div></div>
      <div class="time-card"><strong id="timeText">06:00</strong><span id="seasonText">SPRING · DAY 1</span></div>
      <button id="pauseButton" class="icon-button" aria-label="Pause game">Ⅱ</button>
    </div>
    <canvas id="minimap" width="180" height="180" role="button" tabindex="0" aria-label="Open world atlas"></canvas>
    <div id="objective" class="objective"><span id="survivorLabel">FIRST STEPS</span><strong id="objectiveText">Gather wood and stone</strong></div>
    <div id="vehicleIndicator" class="vehicle-indicator hidden" aria-live="off">SPEED 0.0</div>
    <div id="shelterStatus" class="shelter-status hidden" aria-live="polite"></div>
    <div id="restStatus" class="rest-status hidden" role="status"></div>
    <div id="resources" class="resources">
      <button id="resourceToggle" class="resource-toggle" type="button" aria-expanded="false" aria-controls="resourceCounts" aria-label="Show all resource counts">
        <span aria-hidden="true">▣</span><span id="resourceSummary"></span><span class="resource-chevron" aria-hidden="true">⌃</span>
      </button>
      <div id="resourceCounts" class="resource-counts"></div>
      <span id="packHud" class="pack-hud"></span>
    </div>
    <div id="controlsHint">Click or right-click world for mouse look · WASD move · E interact · Space gather · B build</div>
    <div id="joystick"><div id="stick"></div></div>
    <div class="mobile-actions" aria-label="Action pad">
      <button id="exitVehicle" class="hidden pad-exit" type="button" aria-label="Exit vehicle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21H4V3h8v18ZM8 12h.01M14 12h7m-3-3 3 3-3 3"/></svg></button>
      <button id="jumpButton" class="pad-jump" aria-label="Jump"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-6 6 6-6 6 6"/></svg><span>Jump</span></button>
      <button id="actionA" class="pad-a" aria-label="Primary action"><strong>A</strong><span>Gather</span></button>
      <button id="actionB" class="pad-b" aria-label="Interact"><strong>B</strong><span>Interact</span></button>
      <button id="weaponButton" class="pad-weapon" aria-label="Attack with fists"><svg id="weaponIcon" viewBox="0 0 24 24" aria-hidden="true"></svg><span id="weaponLabel">Fists</span><b id="weaponAmmo" class="hidden"></b></button>
    </div>
    <div class="quickbar">
      <button id="toolHubButton" aria-label="Open tools, fists selected" aria-expanded="false" aria-controls="toolHub"><svg id="toolHubIcon" class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"></svg><small>Tools</small></button>
      <button data-tool="build" aria-label="Build structures">▦<small>Build</small></button>
      <button id="terrainTool" class="hidden" aria-label="Terrain editing">Terrain</button>
      <button id="paintTool" class="hidden" aria-label="Paint surfaces">Paint</button>
    </div>
  </div>
`;
}
