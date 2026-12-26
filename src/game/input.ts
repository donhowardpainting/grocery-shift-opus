/** Keyboard, touch stick and drag-to-look. Never uses pointer lock. */
export interface PointerEvt {
  kind: 'down' | 'move' | 'up' | 'tap' | 'hover';
  /** normalised device coords */
  x: number;
  y: number;
  clientX: number;
  clientY: number;
}

export class Input {
  keys = new Set<string>();
  joyX = 0;
  joyY = 0;
  lookDX = 0;
  lookDY = 0;
  onAction: () => void = () => undefined;
  onDigit: (n: number) => void = () => undefined;
  onEscape: () => void = () => undefined;
  onPointer: (e: PointerEvt) => void = () => undefined;
  onGesture: () => void = () => undefined;
  enabled = false;
  private drag: { id: number; x: number; y: number; sx: number; sy: number; t: number; moved: boolean } | null = null;
  private off: (() => void)[] = [];

  constructor(private el: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, 'keydown', (e) => {
      this.onGesture();
      if (e.code === 'Escape') return this.onEscape();
      if (!this.enabled) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Space' || (e.code === 'Enter' && tag !== 'BUTTON')) this.onAction();
      const m = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
      if (m) this.onDigit(Number(m[1]));
    });
    on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
      // stop a focused HUD button from also firing on Space
      if (e.code === 'Space' && this.enabled) e.preventDefault();
    });
    on(window, 'blur', () => this.reset());
    on(window, 'pointerdown', () => this.onGesture());
    on(el, 'pointerdown', (e) => {
      if (this.drag) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointers cannot be captured */
      }
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
      this.emit('down', e);
    });
    on(el, 'pointermove', (e) => {
      const d = this.drag;
      if (!d) return this.emit('hover', e);
      if (d.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 7) d.moved = true;
      if (d.moved) {
        const k = e.pointerType === 'touch' ? 1.55 : 1;
        this.lookDX += (e.clientX - d.x) * k;
        this.lookDY += (e.clientY - d.y) * k;
      }
      d.x = e.clientX;
      d.y = e.clientY;
      this.emit('move', e);
    });
    const end = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      this.emit('up', e);
      if (!d.moved && e.type === 'pointerup') this.emit('tap', e);
    };
    on(el, 'pointerup', end);
    on(el, 'pointercancel', end);
    on(el, 'contextmenu', (e) => e.preventDefault());
  }

  private emit(kind: PointerEvt['kind'], e: PointerEvent) {
    if (!this.enabled) return;
    const r = this.el.getBoundingClientRect();
    this.onPointer({ kind, x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1, clientX: e.clientX, clientY: e.clientY });
  }

  reset() {
    this.keys.clear();
    this.joyX = this.joyY = this.lookDX = this.lookDY = 0;
    this.drag = null;
  }

  private k(...c: string[]) {
    return c.some((x) => this.keys.has(x)) ? 1 : 0;
  }
  /** strafe / forward from the keyboard */
  get strafe() {
    return this.k('KeyD') - this.k('KeyA');
  }
  get forward() {
    return this.k('KeyW', 'ArrowUp') - this.k('KeyS', 'ArrowDown');
  }
  get turn() {
    return this.k('ArrowRight') - this.k('ArrowLeft');
  }
  get sprint() {
    return this.k('ShiftLeft', 'ShiftRight') === 1;
  }
  takeLook() {
    const r = { x: this.lookDX, y: this.lookDY };
    this.lookDX = this.lookDY = 0;
    return r;
  }
  dispose() {
    for (const f of this.off) f();
  }
}
