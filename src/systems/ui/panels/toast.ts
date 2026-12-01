export function renderToast() {
  return `  <div id="toast" class="toast" role="status" aria-live="polite" aria-atomic="true"></div>
`;
}

export function createToastNotifier() {
  const panelNotification = document.createElement('div');
  panelNotification.id = 'panelNotification';
  panelNotification.className = 'panel-notification';
  panelNotification.setAttribute('role', 'status');
  panelNotification.setAttribute('aria-live', 'polite');
  panelNotification.setAttribute('aria-atomic', 'true');
  let lastUiAction: Element | null = null;
  document.addEventListener('click', event => {
    lastUiAction = event.target instanceof Element ? event.target.closest('button') : null;
  }, true);
  let notificationHost: HTMLElement | null = null;
  const notificationObserver = new MutationObserver(() => {
    if (panelNotification.closest('.hidden') || (notificationHost && getComputedStyle(notificationHost).display === 'none')) {
      panelNotification.remove();
      notificationObserver.disconnect();
      notificationHost = null;
    }
  });
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  return (message: string) => {
    const element = document.querySelector('#toast')!;
    element.textContent = message;
    element.classList.add('visible');
    const surfaces = [
      '.update-panel:not(.hidden)',
      '.atlas-panel:not(.hidden) .atlas-controls',
      '.tool-hub:not(.hidden)',
      '.performance-monitor:not(.hidden)',
      '.character-panel:not(.hidden) .character-options',
      '.screen.active .menu-card',
      '.panel:not(.hidden)',
      '.placement-toolbar:not(.hidden)',
      '.tool-toolbar:not(.hidden)',
    ];
    const activeSurface = surfaces.map(selector => document.querySelector<HTMLElement>(selector))
      .find(surface => surface && getComputedStyle(surface).display !== 'none');
    notificationObserver.disconnect();
    if (activeSurface) {
      panelNotification.textContent = '';
      const action = lastUiAction?.closest('.pack-grid, .build-actions, .tool-hub-grid, .floor-controls, .roof-controls, .placement-buttons, .tool-actions, .paint-presets, .performance-monitor > div, .update-panel > div') ?? lastUiAction;
      const hubHeader = activeSurface.matches('.tool-hub') ? activeSurface.querySelector('header') : null;
      if (hubHeader) hubHeader.insertBefore(panelNotification, hubHeader.querySelector('button'));
      else if (action && activeSurface.contains(action)) action.insertAdjacentElement('afterend', panelNotification);
      else activeSurface.prepend(panelNotification);
      panelNotification.textContent = message;
      panelNotification.scrollIntoView({ block: 'nearest' });
      notificationHost = activeSurface.closest<HTMLElement>('.atlas-panel, .character-panel, .screen') ?? activeSurface;
      notificationObserver.observe(notificationHost, { attributes: true, attributeFilter: ['class'] });
    } else {
      panelNotification.remove();
      notificationHost = null;
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      element.classList.remove('visible');
      panelNotification.remove();
      notificationObserver.disconnect();
      notificationHost = null;
    }, Math.max(1800, Math.min(6000, message.length * 80)));
  };
}
