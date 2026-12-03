export function renderRoofConfirm() {
  return `<div id="roofConfirmBackdrop" class="roof-confirm-backdrop hidden"></div>
  <div id="roofConfirm" class="panel roof-confirm hidden" role="dialog" aria-modal="true" aria-labelledby="roofConfirmTitle">
    <button id="roofConfirmClose" class="close" type="button" aria-label="Not yet">×</button>
    <h2 id="roofConfirmTitle">Build the automatic roof?</h2>
    <p>Only enclosed areas with floors will be roofed.</p>
    <div class="roof-confirm-actions"><button id="roofConfirmYes" type="button">YES, RIGHT AWAY</button>
      <button id="roofConfirmNo" type="button">NO, NOT YET</button></div>
  </div>`;
}

export function installRoofConfirm(onOpen: () => void) {
  const panel = document.querySelector<HTMLElement>('#roofConfirm')!;
  const backdrop = document.querySelector<HTMLElement>('#roofConfirmBackdrop')!;
  const yes = document.querySelector<HTMLButtonElement>('#roofConfirmYes')!;
  const no = document.querySelector<HTMLButtonElement>('#roofConfirmNo')!;
  const close = document.querySelector<HTMLButtonElement>('#roofConfirmClose')!;
  let answer: ((accepted: boolean) => void) | null = null;
  let previousFocus: HTMLElement | null = null;
  const finish = (accepted: boolean) => {
    if (!answer) return;
    const callback = answer;
    answer = null;
    panel.classList.add('hidden');
    backdrop.classList.add('hidden');
    if (previousFocus?.isConnected) previousFocus.focus();
    previousFocus = null;
    callback(accepted);
  };
  yes.addEventListener('click', () => finish(true));
  no.addEventListener('click', () => finish(false));
  close.addEventListener('click', () => finish(false));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
    if (event.key === 'Tab') {
      const buttons = [close, yes, no];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if ((!event.shiftKey && index === buttons.length - 1) || (event.shiftKey && index === 0)) {
        event.preventDefault();
        buttons[event.shiftKey ? buttons.length - 1 : 0].focus();
      }
    }
  });
  return (callback: (accepted: boolean) => void) => {
    if (answer) return false;
    answer = callback;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    onOpen();
    backdrop.classList.remove('hidden');
    panel.classList.remove('hidden');
    no.focus();
    return true;
  };
}
