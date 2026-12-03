export function renderPlacementToolbar() {
  return `  <div id="placementToolbar" class="placement-toolbar hidden" aria-label="Building placement">
    <header><div><strong id="placementName"></strong><span id="placementStatus" role="status"></span></div><button id="cancelBuild" type="button" aria-label="Cancel building placement">×</button></header><small id="placementCoordinates"></small>
    <div id="floorControls" class="floor-controls hidden"><button id="floorDown" type="button" aria-label="Lower building level">−</button><span id="floorLevel">LEVEL 0</span><button id="floorUp" type="button" aria-label="Raise building level">+</button><button id="autoOrient" class="hidden" type="button">AUTO EDGE</button><label><input id="autoRoof" type="checkbox"> Auto roof</label></div>
    <details id="roofControls" class="hidden"><summary>ROOF STYLE</summary><div class="roof-controls"><label>Roof <select id="roofStyle" aria-label="Automatic roof style"><option value="flat">Flat</option><option value="gable" selected>Gable</option><option value="single">Single slope</option></select></label><label>Axis <select id="roofAxis" aria-label="Roof slope axis"><option value="auto">Auto</option><option value="x">East–west</option><option value="z">North–south</option></select></label><button id="applyRoof" type="button">APPLY TO AIMED ROOM</button><small>Reshape complete auto roof: 0 wood, no refund.</small><button id="tileRoof" type="button">TILE AIMED ROOF · 2 CLAY / 1 COAL</button></div></details>
    <div class="placement-buttons"><button id="rotateBuild" type="button">ROTATE <kbd>R</kbd></button><button id="changeBuild" type="button">CHANGE</button><button id="confirmBuild" type="button">PLACE</button></div>
    <small class="placement-hint">Point at ground · Click to place · Right-drag to orbit</small>
  </div>
`;
}
