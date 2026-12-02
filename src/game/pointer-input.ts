interface PointerPosition {
  x: number;
  y: number;
}

interface RemovalGesture extends PointerPosition {
  id: number;
  type: string;
  lastX: number;
  lastY: number;
  target: string | null;
  dragged: boolean;
}

interface PaintGesture extends PointerPosition {
  id: number;
  target: string | null;
  dragged: boolean;
}

export interface PointerInputState {
  cameraPointers: Map<number, PointerPosition>;
  toolPointers: Set<number>;
  uiTouchPointers: Set<number>;
  placementTouch: (PointerPosition & { id: number }) | null;
  removalGesture: RemovalGesture | null;
  removalEpoch: number;
  removalMouseAim: PointerPosition | null;
  removalAimTimer: number;
  rightDragDistance: number;
  leftClickStart: PointerPosition | null;
  paintGesture: PaintGesture | null;
  paintAimTarget: string | null;
}

export function createPointerInputState(): PointerInputState {
  return {
    cameraPointers: new Map(),
    toolPointers: new Set(),
    uiTouchPointers: new Set(),
    placementTouch: null,
    removalGesture: null,
    removalEpoch: 0,
    removalMouseAim: null,
    removalAimTimer: 0,
    rightDragDistance: 0,
    leftClickStart: null,
    paintGesture: null,
    paintAimTarget: null,
  };
}
