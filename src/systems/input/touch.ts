import type { Vector2 } from 'three';

export function installJoystick(area: HTMLDivElement, stick: HTMLDivElement, move: Vector2, gameplayBlocked: () => boolean) {
  let pointer: number | null = null;
  area.addEventListener('pointerdown', start);
  area.addEventListener('pointermove', update);
  area.addEventListener('pointerup', stop);
  area.addEventListener('pointercancel', stop);
  area.addEventListener('lostpointercapture', stop);

  function start(event: PointerEvent) {
    if (gameplayBlocked() || pointer !== null) return;
    pointer = event.pointerId;
    area.setPointerCapture(event.pointerId);
    update(event);
  }
  function update(event: PointerEvent) {
    if (gameplayBlocked() || event.pointerId !== pointer || !area.hasPointerCapture(event.pointerId)) return;
    const rect = area.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.min(38, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const x = Math.cos(angle) * length;
    const y = Math.sin(angle) * length;
    stick.style.transform = `translate(${x}px, ${y}px)`;
    move.set(x / 38, y / 38);
  }
  function stop(event: PointerEvent) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    move.set(0, 0);
    stick.style.transform = 'translate(0, 0)';
  }
  return {
    get active() { return pointer !== null; },
    reset() {
      if (pointer !== null && area.hasPointerCapture(pointer)) area.releasePointerCapture(pointer);
      pointer = null;
      stick.style.transform = 'translate(0, 0)';
    },
  };
}

interface TouchActionDependencies {
  gameplayBlocked(): boolean;
  driving(): boolean;
  suppressClick(): void;
}

export function createTouchActions(deps: TouchActionDependencies) {
  const resetters: Array<() => void> = [];

  function setupAction(button: HTMLButtonElement, action: () => void, setDrivingInput?: (pressed: boolean) => void,
    drivingInputActive: () => boolean = deps.driving) {
    let touch: { id: number; x: number; y: number } | null = null;
    let touchTap: boolean | null = null;
    let touchActionHandled = false;
    let drivingPointer: number | null = null;
    button.addEventListener('pointerdown', event => {
      if (deps.gameplayBlocked()) return;
      if (touch || drivingPointer !== null) return;
      touchTap = event.pointerType === 'touch' ? false : null;
      if (drivingInputActive() && setDrivingInput) {
        drivingPointer = event.pointerId;
        setDrivingInput(true);
        button.setPointerCapture(event.pointerId);
      } else if (event.pointerType === 'touch') {
        touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
        button.setPointerCapture(event.pointerId);
      }
    });
    button.addEventListener('pointerup', event => {
      if (drivingPointer === event.pointerId) {
        drivingPointer = null;
        setDrivingInput?.(false);
      }
      if (!touch || touch.id !== event.pointerId) return;
      const rect = button.getBoundingClientRect();
      const tapped = Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 15
        && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      touch = null;
      touchTap = tapped;
      deps.suppressClick();
      if (tapped && !deps.driving() && !deps.gameplayBlocked()) {
        action();
        touchActionHandled = true;
      }
    });
    const cancel = (event: PointerEvent) => {
      if (touch?.id === event.pointerId) { touch = null; touchTap = false; touchActionHandled = false; deps.suppressClick(); }
      if (drivingPointer === event.pointerId) { drivingPointer = null; setDrivingInput?.(false); }
    };
    button.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', event => {
      cancel(event);
    });
    resetters.push(() => {
      const pointer = touch?.id ?? drivingPointer;
      if (touch) { touchTap = false; deps.suppressClick(); }
      touch = null;
      touchActionHandled = false;
      drivingPointer = null;
      setDrivingInput?.(false);
      if (pointer !== null && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    });
    button.addEventListener('click', event => {
      if (event.detail === 0) {
        if (!deps.driving() && !deps.gameplayBlocked()) action();
        return;
      }
      if (touchTap !== null) {
        const tapped = touchTap;
        touchTap = null;
        const alreadyHandled = touchActionHandled;
        touchActionHandled = false;
        if (!tapped || alreadyHandled) return;
      }
      if (!deps.driving() && !deps.gameplayBlocked()) action();
    });
  }

  function enableMultiTouchClick(button: HTMLButtonElement) {
    let touch: { id: number; x: number; y: number } | null = null;
    button.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return;
      if (touch) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointerup', event => {
      if (!touch || event.pointerId !== touch.id) return;
      const rect = button.getBoundingClientRect();
      const tapped = Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 15
        && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      touch = null;
      deps.suppressClick();
      if (tapped) button.click();
    });
    const cancel = (event: PointerEvent) => {
      if (touch?.id === event.pointerId) { touch = null; deps.suppressClick(); }
    };
    button.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', cancel);
    resetters.push(() => {
      const pointer = touch?.id;
      if (touch) deps.suppressClick();
      touch = null;
      if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    });
  }

  return {
    setupAction,
    enableMultiTouchClick,
    reset() { resetters.forEach(reset => reset()); },
  };
}
