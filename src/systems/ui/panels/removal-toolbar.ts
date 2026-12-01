export function renderRemovalToolbar() {
  return `  <div id="removeToolbar" class="remove-toolbar hidden" aria-label="Removal tool">
    <header><strong>REMOVE MODE</strong><button id="removeExit" type="button" aria-label="Exit removal mode">EXIT</button></header>
    <span id="removeTargetName">Aim at your construction</span>
    <small id="removeStatus" role="status" aria-live="polite">Click or tap to remove · Drag to orbit</small>
  </div>
`;
}
