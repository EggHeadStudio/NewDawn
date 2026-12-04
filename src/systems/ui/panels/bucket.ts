import { spend, type Inventory } from '../../../gameplay';
import type { BucketState } from '../../fire/bucket';

interface BucketPanelDependencies {
  state: BucketState;
  resources: Inventory;
  nearWater(): boolean;
  quench(): boolean;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

export function installBucketPanel(deps: BucketPanelDependencies) {
  const craft = document.querySelector<HTMLButtonElement>('#craftBucket')!;
  const fill = document.querySelector<HTMLButtonElement>('#fillBucket')!;
  const pour = document.querySelector<HTMLButtonElement>('#pourBucket')!;
  const status = document.querySelector('#bucketStatus')!;
  function refresh() {
    craft.disabled = deps.state.load !== 'none';
    fill.disabled = deps.state.load !== 'empty';
    pour.disabled = deps.state.load !== 'water';
    status.textContent = `Bucket: ${deps.state.load === 'water' ? 'full' : deps.state.load === 'empty' ? 'empty' : 'not crafted'}`;
  }
  function finish(message: string) {
    refresh();
    deps.toast(message);
    deps.save();
  }
  craft.addEventListener('click', () => {
    if (deps.state.load !== 'none') return;
    if (!spend(deps.resources, { wood: 3 })) { deps.toast('Need 3 wood to craft a bucket'); return; }
    deps.state.load = 'empty';
    deps.updateResources();
    finish('Bucket crafted');
  });
  fill.addEventListener('click', () => {
    if (deps.state.load !== 'empty') return;
    if (!deps.nearWater()) { deps.toast('Move close to the shore to fill the bucket'); return; }
    deps.state.load = 'water';
    finish('Bucket filled');
  });
  pour.addEventListener('click', () => {
    if (deps.state.load !== 'water') return;
    if (!deps.quench()) { deps.toast('No reachable fire to extinguish'); return; }
    finish('Fire extinguished with water');
  });
  refresh();
  return refresh;
}
