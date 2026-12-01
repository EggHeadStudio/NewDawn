type Point = { x: number; y: number };
type Contact = Point & { start: Point };

export type AtlasGestureUpdate =
  | { kind: 'pan'; dx: number; dy: number }
  | { kind: 'pinch'; from: Point; to: Point; scale: number }
  | { kind: 'select'; point: Point };

const TAP_SLOP = 8;

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class AtlasGesture {
  private contacts = new Map<number, Contact>();
  private ignored = new Set<number>();
  private multi = false;
  private dragged = false;

  start(id: number, x: number, y: number) {
    if (![id, x, y].every(Number.isFinite)) throw new RangeError('Invalid atlas pointer');
    if ((this.contacts.size >= 2 || this.ignored.size > 0) && !this.contacts.has(id)) {
      this.ignored.add(id);
      this.multi = true;
      return;
    }
    this.contacts.set(id, { x, y, start: { x, y } });
    if (this.contacts.size > 1) this.multi = true;
  }

  move(id: number, x: number, y: number): AtlasGestureUpdate | null {
    if (![id, x, y].every(Number.isFinite)) throw new RangeError('Invalid atlas pointer');
    const contact = this.contacts.get(id);
    if (!contact) return null;
    const before = [...this.contacts.values()].map(point => ({ x: point.x, y: point.y }));
    contact.x = x;
    contact.y = y;
    const after = [...this.contacts.values()];
    if (after.length === 2) {
      const previousDistance = distance(before[0], before[1]);
      if (previousDistance < 1) return null;
      return { kind: 'pinch', from: midpoint(before[0], before[1]),
        to: midpoint(after[0], after[1]), scale: distance(after[0], after[1]) / previousDistance };
    }
    if (this.multi) return null;
    const total = { x: x - contact.start.x, y: y - contact.start.y };
    if (!this.dragged && Math.hypot(total.x, total.y) <= TAP_SLOP) return null;
    const dx = this.dragged ? x - before[0].x : total.x;
    const dy = this.dragged ? y - before[0].y : total.y;
    this.dragged = true;
    return { kind: 'pan', dx, dy };
  }

  end(id: number, cancelled = false): AtlasGestureUpdate | null {
    if (this.ignored.delete(id)) {
      if (this.contacts.size === 0 && this.ignored.size === 0) this.reset();
      return null;
    }
    const contact = this.contacts.get(id);
    if (!contact) return null;
    const select = !cancelled && this.contacts.size === 1 && !this.multi && !this.dragged
      ? { kind: 'select', point: { x: contact.x, y: contact.y } } as const : null;
    this.contacts.delete(id);
    if (this.contacts.size === 0 && this.ignored.size === 0) this.reset();
    return select;
  }

  reset() {
    this.contacts.clear();
    this.ignored.clear();
    this.multi = false;
    this.dragged = false;
  }
}
