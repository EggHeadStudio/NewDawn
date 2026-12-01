export function renderBuildPanel() {
  return `  <div id="buildPanel" class="panel hidden" role="dialog" aria-labelledby="buildTitle"><button id="closeBuild" class="close" aria-label="Close build menu">×</button><h2 id="buildTitle">CHOOSE A BUILDING</h2><p>Select a category, then a structure to start placing it.</p><button id="buildBack" class="secondary hidden" type="button">BACK</button><div id="buildCatalog"></div></div>
`;
}
