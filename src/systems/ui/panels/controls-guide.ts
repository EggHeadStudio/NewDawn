export function renderControlsGuide() {
  return `  <div id="controlsGuide" class="controls-guide hidden" role="dialog" aria-modal="true" aria-labelledby="controlsTitle">
    <div class="controls-guide-card">
      <header><h2 id="controlsTitle">CONTROLS GUIDE</h2><button id="closeControls" type="button" aria-label="Close controls guide">×</button></header>
      <h3>Movement and camera</h3>
      <p>WASD or arrows move; hold Shift to run. On touch, move the joystick farther to run; release it to stop.</p>
      <p>Click the world for mouse look. Right-click to show the cursor, then right-click the world to lock it again. In construction or legacy mode, right-drag to orbit. The browser may also release the cursor with Esc. Use the wheel to zoom. On touch, drag the world to look and pinch to zoom.</p>
      <p>On the ground, double-press V or Jump quickly to lie down without jumping; move with WASD, arrows or the joystick to crawl quietly. Press again to stand. One press jumps after a short delay. A double-press in the air lies down after landing.</p>
      <h3>Water</h3>
      <p>Wade into deep water to swim. Double-press V or Jump while swimming to dive. Move forward and aim the camera up or down to change depth. Press V or Jump underwater to surface.</p>
      <p>Air lasts 30 active seconds underwater. When it runs out, health falls; surfacing restores air, not health.</p>
      <p>To heal, stay still in a roofed room you built. Rest consumes 1 food and 1 water from Pack per meal; movement or damage interrupts it.</p>
      <h3>Actions and items</h3>
      <p>Space or A gathers; E or B interacts. Space attacks nearby threats. On touch, use the weapon button to attack.</p>
      <p>E or B harvests fresh animal carcasses into real Pack food. Bodies stay fresh for 12 game hours, rot with flies until 24 hours, then remain as skeletons until 48 hours. E or B picks up human or alien remains with empty hands; press again to release them from your shoulder. Carrying and decay persist through Continue.</p>
      <p>Inspect a survivor with E or B to see their health, fullness, hydration and carried supplies. Give water from your Pack for them to carry and drink. Hungry survivors can gather and eat nearby berry bushes. Thirsty survivors can drink water from Storage or station supplies; they use real water. At the shore they can distil water using Storage wood.</p>
      <p>Newly generated survivors have individual names, looks and needs priorities. Existing survivors keep their saved identities.</p>
      <p>Independent survivors following you can step onto low wood or stone floors through open doors. Closed doors block them; routes may still stall.</p>
      <p>Inside a complete home, use Tools → Home to inspect or claim it. You can give your home to a living, non-hostile survivor inside; their trust rises. Open doors and hatches leave a home exposed.</p>
      <p>Storage holds up to 2400 resource units. Its visible supplies reflect its contents; survivors can bring gathered materials when there is room.</p>
      <p>Tools selects equipment and opens Pack, terrain, paint and Remove. Keys 1–4 select fists, saw, axe and pickaxe; C throws a stone.</p>
      <p>F picks up a stone, G swaps hands, H moves it between hand and Pack, J drops it. Touch: use the matching buttons in Tools.</p>
      <h3>Building and travel</h3>
      <p>B or Build opens construction categories, including roads and paving. Choose a category and item; Back returns to the previous level. Aim and click or use Space / A to place; R rotates, [ and ] change level. Use the on-screen controls on touch.</p>
      <p>Face a structure at close range with an axe, then press Space or tap the weapon button to damage it. Destroying a support can bring down other pieces without returning materials.</p>
      <p>Place a wood hatch at the upper level above stairs. E or B opens and closes it from nearby.</p>
      <p>Rotate the ladder and hatch with R or Rotate so the hatch opens away from the ladder exit. Place a floor on the exit side. Open the hatch, stand at the ladder and press V or Jump. W/S or the joystick climbs; hold up to step onto the landing, then release before walking. Reload returns to the landing where you started.</p>
      <p>Tools → Remove starts persistent removal. Point at your construction and click or tap; Exit, Escape or touch B leaves removal.</p>
      <p>M or the minimap opens the atlas. E / B enters the rover. Drive with WASD / arrows or joystick; on touch hold A to accelerate and B to brake or reverse. E or the exit button leaves when stopped.</p>
      <p>In the atlas, drag to move and use the wheel, zoom buttons or a two-finger pinch to zoom. Select a point and confirm travel; Return goes back to the previous place. Unsafe or unavailable destinations are refused.</p>
    </div>
  </div>
`;
}

export function installControlsGuide(root: ParentNode) {
  const guide = root.querySelector<HTMLElement>('#controlsGuide')!;
  const closeButton = root.querySelector<HTMLButtonElement>('#closeControls')!;
  let opener: HTMLButtonElement | null = null;

  function close() {
    guide.classList.add('hidden');
    opener?.focus();
    opener = null;
  }

  for (const selector of ['#menuControls', '#pauseControls']) {
    const button = root.querySelector<HTMLButtonElement>(selector)!;
    button.addEventListener('click', () => {
      opener = button;
      guide.classList.remove('hidden');
      closeButton.focus();
    });
  }
  closeButton.addEventListener('click', close);

  return {
    handleKey(event: KeyboardEvent) {
      if (guide.classList.contains('hidden')) return false;
      if (event.code === 'Escape') { event.preventDefault(); close(); }
      if (event.code === 'Tab') { event.preventDefault(); closeButton.focus(); }
      return true;
    },
  };
}
