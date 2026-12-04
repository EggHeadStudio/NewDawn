import { isWindow, pieceCosts, pieceIronCost, type PieceKind } from '../../../construction';
import { buildingCosts, type BuildingKind, type Inventory } from '../../../gameplay';

export type BuildKind = BuildingKind | PieceKind;

export function isPieceKind(kind: BuildKind): kind is PieceKind {
  return Object.hasOwn(pieceCosts, kind);
}

export const catalog: Array<{ kind: BuildKind; name: string; cost: Partial<Inventory>; icon: string }> = [
  { kind: 'floor', name: 'Wood floor', cost: pieceCosts.floor, icon: '▦' },
  { kind: 'stoneFloor', name: 'Stone floor', cost: pieceCosts.stoneFloor, icon: '▦' },
  { kind: 'wall', name: 'Wood wall', cost: pieceCosts.wall, icon: '▤' },
  { kind: 'stoneWall', name: 'Stone wall', cost: pieceCosts.stoneWall, icon: '▤' },
  { kind: 'woodPost', name: 'Wood post', cost: pieceCosts.woodPost, icon: '▏' },
  { kind: 'woodBeam', name: 'Wood beam', cost: pieceCosts.woodBeam, icon: '━' },
  { kind: 'metalPost', name: 'Metal post', cost: pieceCosts.metalPost, icon: '▏' },
  { kind: 'metalBeam', name: 'Metal beam', cost: pieceCosts.metalBeam, icon: '━' },
  { kind: 'halfWall', name: 'Wood half wall', cost: pieceCosts.halfWall, icon: '▤' },
  { kind: 'porchRailing', name: 'Porch railing', cost: pieceCosts.porchRailing, icon: '⊓' },
  { kind: 'woodFenceLow', name: 'Low wood fence', cost: pieceCosts.woodFenceLow, icon: '▥' },
  { kind: 'woodFence', name: 'Tall wood fence', cost: pieceCosts.woodFence, icon: '▥' },
  { kind: 'woodGate', name: 'Wood gate', cost: pieceCosts.woodGate, icon: '⊓' },
  { kind: 'metalFenceLow', name: 'Low metal fence', cost: pieceCosts.metalFenceLow, icon: '▥' },
  { kind: 'metalFence', name: 'Tall metal fence', cost: pieceCosts.metalFence, icon: '▥' },
  { kind: 'metalGate', name: 'Metal gate', cost: pieceCosts.metalGate, icon: '⊓' },
  { kind: 'stoneBarrierLow', name: 'Low stone boundary', cost: pieceCosts.stoneBarrierLow, icon: '▤' },
  { kind: 'stoneBarrier', name: 'Tall stone boundary', cost: pieceCosts.stoneBarrier, icon: '▤' },
  { kind: 'doorframe', name: 'Door frame', cost: pieceCosts.doorframe, icon: '⊓' },
  { kind: 'door', name: 'Wood door', cost: pieceCosts.door, icon: '▯' },
  { kind: 'metalDoor', name: 'Metal door', cost: pieceCosts.metalDoor, icon: '▯' },
  { kind: 'windowframe', name: 'Window frame', cost: pieceCosts.windowframe, icon: '⊞' },
  { kind: 'window', name: 'Glass window', cost: pieceCosts.window, icon: '◫' },
  { kind: 'reinforcedWindow', name: 'Reinforced window', cost: pieceCosts.reinforcedWindow, icon: '▦' },
  { kind: 'roof', name: 'Wood roof', cost: pieceCosts.roof, icon: '▱' },
  { kind: 'stairs', name: 'Wood stairs', cost: pieceCosts.stairs, icon: '◢' },
  { kind: 'hatch', name: 'Wood hatch', cost: pieceCosts.hatch, icon: '▣' },
  { kind: 'woodLadder', name: 'Wood ladder', cost: pieceCosts.woodLadder, icon: '♯' },
  { kind: 'metalLadder', name: 'Metal ladder', cost: pieceCosts.metalLadder, icon: '♯' },
  { kind: 'woodTable', name: 'Wood table', cost: pieceCosts.woodTable, icon: '▰' },
  { kind: 'woodBench', name: 'Wood bench', cost: pieceCosts.woodBench, icon: '▱' },
  { kind: 'shelter', name: 'Shelter', cost: buildingCosts.shelter, icon: '⌂' },
  { kind: 'storage', name: 'Storage', cost: buildingCosts.storage, icon: '▣' },
  { kind: 'lamp', name: 'Lamp', cost: buildingCosts.lamp, icon: '◉' },
  { kind: 'generator', name: 'Generator', cost: buildingCosts.generator, icon: '⚙' },
  { kind: 'turbine', name: 'Wind Turbine', cost: buildingCosts.turbine, icon: '✣' },
  { kind: 'battery', name: 'Battery', cost: buildingCosts.battery, icon: '▰' },
  { kind: 'cable', name: 'Cable post', cost: buildingCosts.cable, icon: '⌁' },
  { kind: 'smelter', name: 'Smelter', cost: buildingCosts.smelter, icon: '♨' },
  { kind: 'torchpost', name: 'Wooden Torch Post', cost: buildingCosts.torchpost, icon: '♨' },
  { kind: 'campfire', name: 'Campfire', cost: buildingCosts.campfire, icon: '♨' },
  { kind: 'wallLight', name: 'Enclosed wall light', cost: pieceCosts.wallLight, icon: '◉' },
  { kind: 'ceilingLight', name: 'Enclosed ceiling light', cost: pieceCosts.ceilingLight, icon: '◉' },
];

const catalogPaths: Record<BuildKind, string> = {
  floor: 'floors', stoneFloor: 'floors', hatch: 'floors',
  wall: 'walls', stoneWall: 'walls', woodPost: 'walls', woodBeam: 'walls', metalPost: 'walls', metalBeam: 'walls', halfWall: 'walls', porchRailing: 'walls',
  doorframe: 'doors', door: 'doors', metalDoor: 'doors', windowframe: 'windows', window: 'windows', reinforcedWindow: 'windows',
  roof: 'roofs', stairs: 'stairs', woodLadder: 'stairs', metalLadder: 'stairs',
  woodTable: 'furniture', woodBench: 'furniture',
  woodFenceLow: 'fences/wood', woodFence: 'fences/wood', woodGate: 'fences/wood',
  metalFenceLow: 'fences/metal', metalFence: 'fences/metal', metalGate: 'fences/metal',
  stoneBarrierLow: 'fences/stone', stoneBarrier: 'fences/stone',
  lamp: 'lights', torchpost: 'lights', campfire: 'lights', shelter: 'facilities', storage: 'facilities',
  wallLight: 'lights', ceilingLight: 'lights',
  smelter: 'facilities', generator: 'power', turbine: 'power', battery: 'power', cable: 'power',
};
const catalogCategories: Array<{ path: string; label: string }> = [
  { path: 'floors', label: 'Floors' }, { path: 'walls', label: 'Walls' },
  { path: 'windows', label: 'Windows' }, { path: 'doors', label: 'Doors' },
  { path: 'roofs', label: 'Roofs' }, { path: 'stairs', label: 'Stairs and ladders' },
  { path: 'furniture', label: 'Furniture' },
  { path: 'fences', label: 'Fences and boundaries' }, { path: 'fences/wood', label: 'Wood' },
  { path: 'fences/metal', label: 'Metal' }, { path: 'fences/stone', label: 'Stone' },
  { path: 'lights', label: 'Lights' }, { path: 'facilities', label: 'Facilities' },
  { path: 'power', label: 'Power' }, { path: 'roads', label: 'Roads and paving' },
];

interface BuildCatalogDependencies {
  selectBuild(kind: BuildKind): void;
  cancelBuild(): void;
  enterRoadTool(): void;
}

export function installBuildCatalog(deps: BuildCatalogDependencies) {
  const buildCatalog = document.querySelector('#buildCatalog')!;
  const buildBack = document.querySelector<HTMLButtonElement>('#buildBack')!;
  let catalogPath = '';
  function showCatalogPath(path: string, focus = false) {
    catalogPath = path;
    buildBack.classList.toggle('hidden', !path);
    buildCatalog.querySelectorAll<HTMLButtonElement>('[data-build-category]').forEach(button => {
      const category = button.dataset.buildCategory!;
      const parent = category.includes('/') ? category.slice(0, category.lastIndexOf('/')) : '';
      button.classList.toggle('hidden', parent !== path);
    });
    buildCatalog.querySelectorAll<HTMLButtonElement>('[data-menu-path]').forEach(button => {
      button.classList.toggle('hidden', button.dataset.menuPath !== path);
    });
    document.querySelector('#buildPanel')!.scrollTop = 0;
    if (focus) (buildCatalog.querySelector<HTMLButtonElement>('button:not(.hidden)') ?? buildBack).focus();
  }
  catalogCategories.forEach(category => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.buildCategory = category.path;
    button.textContent = category.label;
    button.addEventListener('click', () => showCatalogPath(category.path, true));
    buildCatalog.append(button);
  });
  catalog.forEach(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.building = item.kind;
    button.dataset.menuPath = catalogPaths[item.kind];
    const iron = isPieceKind(item.kind) ? pieceIronCost(item.kind) : 0;
    button.innerHTML = `<span>${item.icon}</span><strong>${item.name}</strong><small>${item.cost.wood ? `${item.cost.wood} wood ` : ''}${item.cost.stone ? `${item.cost.stone} stone ` : ''}${isPieceKind(item.kind) && isWindow(item.kind) ? '1 glass ' : ''}${iron ? `${iron} iron ingots` : ''}</small>`;
    button.addEventListener('click', () => deps.selectBuild(item.kind));
    buildCatalog.append(button);
  });
  const roadEntry = document.createElement('button');
  roadEntry.type = 'button';
  roadEntry.dataset.menuPath = 'roads';
  roadEntry.dataset.buildRoad = '';
  roadEntry.textContent = 'Road and paving tool';
  roadEntry.addEventListener('click', () => { deps.cancelBuild(); deps.enterRoadTool(); });
  buildCatalog.append(roadEntry);
  buildBack.addEventListener('click', () => showCatalogPath(catalogPath.includes('/')
    ? catalogPath.slice(0, catalogPath.lastIndexOf('/')) : '', true));
  showCatalogPath('');
  return showCatalogPath;
}

export function renderBuildPanel() {
  return `  <div id="buildPanel" class="panel hidden" role="dialog" aria-labelledby="buildTitle"><button id="closeBuild" class="close" aria-label="Close build menu">×</button><h2 id="buildTitle">CHOOSE A BUILDING</h2><p>Select a category, then a structure to start placing it.</p><button id="buildBack" class="secondary hidden" type="button">BACK</button><div id="buildCatalog"></div></div>
`;
}
