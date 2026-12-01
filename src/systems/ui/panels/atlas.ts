export function renderAtlasPanel() {
  return `  <div id="atlasPanel" class="atlas-panel hidden" role="dialog" aria-modal="true" aria-labelledby="atlasTitle">
    <header><div><span>EXPEDITION RECORD</span><h2 id="atlasTitle">WORLD ATLAS</h2></div><button id="closeAtlas" class="close" aria-label="Close world atlas">×</button></header>
    <div class="atlas-layout">
      <aside class="atlas-controls">
        <label>Scale <select id="atlasLevel"><option value="world">World</option><option value="continent">Continent</option><option value="region">Region</option><option value="local">Local</option></select></label>
        <div class="atlas-buttons"><button id="atlasZoomOut" aria-label="Zoom out">−</button><span id="atlasZoom">4×</span><button id="atlasZoomIn" aria-label="Zoom in">+</button></div>
        <p id="atlasDestination"><span>Select a destination on the map.</span> <output></output></p>
        <button id="atlasTeleport" class="secondary" disabled>TRAVEL TO SELECTION</button>
        <button id="atlasReturn" class="secondary" disabled>RETURN TO PREVIOUS PLACE</button>
        <div id="atlasTeleportConfirm" class="hidden" role="group" aria-label="Confirm map travel">
          <p>Travel to this location?</p>
          <button id="confirmTeleport" class="secondary">CONFIRM TRAVEL</button>
          <button id="cancelTeleport" class="secondary">CANCEL</button>
        </div>
        <p class="atlas-layers">Old World layer: historical places and borders are not yet mapped or explorable. New World settlements and borders appear only when simulated.</p>
        <label>Marker name <input id="atlasMarkerName" maxlength="32" value="Camp"></label>
        <button id="atlasAddMarker" class="secondary">ADD MARKER</button>
        <button id="atlasMeasure" class="secondary">MEASURE ROUTE</button>
        <div id="atlasCoordinates" class="atlas-coordinates"></div>
        <div id="atlasMarkerList" class="atlas-marker-list" data-no-translate></div>
      </aside>
      <canvas id="atlasCanvas" width="920" height="620" aria-label="Interactive world atlas"></canvas>
    </div>
  </div>
`;
}
