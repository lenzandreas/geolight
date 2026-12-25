/**
 * A pane that shows its content whole, in the middle, and lets the player zoom in and move it about:
 * a pinch, a wheel, a drag, + and - and the arrow keys, as on the universe map. The content is plain
 * DOM that the camera scales and moves; what can be clicked in it stays so, except by a drag.
 */
import type { Point } from './constellation';
import { h } from './dom';
import { t } from '../i18n';

/** How fast a wheel step and a trackpad pinch zoom (per pixel of delta), and one + or - key press. */
export const ZOOM_RATE = { wheel: 0.0015, pinch: 0.01, key: 1.25 };
/** A drag: how far the pointer moves before it pans rather than clicks, and how fast a flung view slows (ms). */
export const DRAG = { slop: 6, decay: 325 };
/** The largest zoom, and the smallest at which stars and names can still be read and tapped. */
const MAX = 2.5;
const READABLE = 0.7;

/**
 * The factor a wheel event zooms by, or null if it pans. Ctrl + wheel (and a trackpad pinch, which
 * arrives as one) zooms, and so does a mouse wheel, which moves in whole lines or large steps. A
 * trackpad's small smooth steps pan.
 */
export function wheelZoom(e: WheelEvent): number | null {
  const wheelish = e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 40 && e.deltaX === 0 && Number.isInteger(e.deltaY));
  if (!e.ctrlKey && !wheelish) return null;
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  return Math.exp(-dy * (e.ctrlKey ? ZOOM_RATE.pinch : ZOOM_RATE.wheel));
}

/**
 * `size` is the content's own size. Where the whole of it would be too small to read (a phone held
 * sideways), the pane starts closer, on `focus` (a point of the content).
 */
export function zoomPane(content: HTMLElement, size: { width: number; height: number }, focus: Point): HTMLElement {
  const overview = h('button', { class: 'btn room-overview', type: 'button', hidden: true }, t('overview'));
  const pane = h('div', { class: 'zoom-pane' }, content, overview);
  content.classList.add('zoom-content');

  let view = { w: 0, h: 0 };
  /** Content point u is at `at + s·u` in the pane. */
  let s = 1;
  let at: Point = { x: 0, y: 0 };
  /** The player has moved the view: a resize then keeps it instead of starting over. */
  let touched = false;
  const whole = () => Math.min(1, view.w / size.width, view.h / size.height);
  const start = () => Math.max(whole(), READABLE);

  /**
   * Puts the camera there. It stays on what the pane shows at the smallest zoom (the content with the
   * room round it), so a zoom keeps its point in place, and never leaves the content behind.
   */
  const place = (zoom: number, to: Point) => {
    s = Math.min(MAX, Math.max(whole(), zoom));
    const w = whole();
    const axis = (v: number, len: number, room: number) => {
      const margin = (s * (room / w - len)) / 2;
      const lo = Math.max(room - margin - s * len, room / 2 - s * len);
      const hi = Math.min(margin, room / 2);
      return hi <= lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
    };
    at = { x: axis(to.x, size.width, view.w), y: axis(to.y, size.height, view.h) };
    content.style.transform = `translate(${at.x}px, ${at.y}px) scale(${s})`;
    pane.classList.toggle('pannable', s > w + 1e-3);
    overview.hidden = s <= start() + 1e-3;
  };
  const home = () => {
    touched = false;
    const z = start();
    // In the middle where it fits, else on the focus with the pane filled.
    const axis = (f: number, len: number, room: number) => (z * len <= room ? (room - z * len) / 2 : Math.min(0, Math.max(room - z * len, room / 2 - z * f)));
    place(z, { x: axis(focus.x, size.width, view.w), y: axis(focus.y, size.height, view.h) });
  };
  const panBy = (dx: number, dy: number) => {
    touched = true;
    place(s, { x: at.x + dx, y: at.y + dy });
  };
  /** Zooms about a point of the pane, moving what is there to `to`. */
  const zoomBy = (f: number, p: Point, to = p) => {
    touched = true;
    const z = Math.min(MAX, Math.max(whole(), s * f));
    place(z, { x: to.x - (z / s) * (p.x - at.x), y: to.y - (z / s) * (p.y - at.y) });
  };
  overview.addEventListener('click', () => {
    stop();
    home();
    // The button goes away: the keyboard stays in the pane.
    content.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  });

  // The pane has a size only once it is on the page.
  new ResizeObserver(() => {
    view = { w: pane.clientWidth, h: pane.clientHeight };
    if (!view.w || !view.h) return;
    if (touched) place(s, at);
    else home();
  }).observe(pane);

  /* ---------- Gestures ---------- */
  let motion = 0;
  const stop = () => {
    cancelAnimationFrame(motion);
    motion = 0;
  };
  const fling = (v: Point) => {
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const before = at;
      panBy(v.x * dt, v.y * dt);
      const decay = Math.exp(-dt / DRAG.decay);
      v = { x: v.x * decay, y: v.y * decay };
      const moved = Math.abs(at.x - before.x) + Math.abs(at.y - before.y);
      motion = pane.isConnected && Math.hypot(v.x, v.y) > 0.02 && (moved > 0.01 || dt <= 0) ? requestAnimationFrame(tick) : 0;
    };
    motion = requestAnimationFrame(tick);
  };
  const local = (e: MouseEvent): Point => {
    const r = pane.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pointers = new Map<number, Point>();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  /** The gesture under way: where it began, whether it has moved the view, and its last moves. */
  let from: Point = { x: 0, y: 0 };
  let dragged = false;
  let pinched = false;
  let samples: Array<{ p: Point; time: number }> = [];
  /** From now on this is a drag: the pane follows the pointers wherever they go, and nothing gets clicked. */
  const take = () => {
    dragged = true;
    pane.classList.add('dragging');
    for (const id of pointers.keys()) pane.setPointerCapture(id);
  };
  pane.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stop();
    if (e.isPrimary) {
      pointers.clear();
      dragged = pinched = false;
      from = local(e);
      samples = [];
    }
    pointers.set(e.pointerId, local(e));
    if (pointers.size > 1) {
      pinched = true;
      take();
    }
  });
  pane.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    if (pointers.size > 1) {
      const before = spread();
      pointers.set(e.pointerId, p);
      const after = spread();
      // The fingers' midpoint moves the view, their spread zooms it.
      zoomBy(before.d > 1 ? after.d / before.d : 1, before.mid, after.mid);
      return;
    }
    if (!dragged) {
      if (Math.hypot(p.x - from.x, p.y - from.y) < DRAG.slop) return;
      take();
    }
    pointers.set(e.pointerId, p);
    panBy(p.x - prev.x, p.y - prev.y);
    samples = [...samples.slice(-5), { p, time: e.timeStamp }];
  });
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    pane.classList.remove('dragging');
    const [a, b] = [samples[0], samples[samples.length - 1]];
    // A drag that was still moving when it ended flings the view on.
    if (e.type === 'pointerup' && dragged && !pinched && samples.length > 1 && e.timeStamp - b.time < 80) {
      const dt = Math.max(1, b.time - a.time);
      fling({ x: (b.p.x - a.p.x) / dt, y: (b.p.y - a.p.y) / dt });
    }
  };
  pane.addEventListener('pointerup', lift);
  pane.addEventListener('pointercancel', lift);
  // The click that ends a drag opens nothing (one from the keyboard has no count, and does).
  pane.addEventListener(
    'click',
    (e) => {
      if (!dragged || e.detail === 0) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  pane.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stop();
      const f = wheelZoom(e);
      if (f === null) panBy(-e.deltaX, -e.deltaY);
      else zoomBy(f, local(e));
    },
    { passive: false },
  );

  /* ---------- The keyboard ---------- */
  pane.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = e.key === '+' || e.key === '=' ? ZOOM_RATE.key : e.key === '-' ? 1 / ZOOM_RATE.key : 0;
    const arrows: Record<string, Point> = { ArrowLeft: { x: 80, y: 0 }, ArrowRight: { x: -80, y: 0 }, ArrowUp: { x: 0, y: 80 }, ArrowDown: { x: 0, y: -80 } };
    if (!f && !arrows[e.key]) return;
    e.preventDefault();
    stop();
    if (f) zoomBy(f, { x: view.w / 2, y: view.h / 2 });
    else panBy(arrows[e.key].x, arrows[e.key].y);
  });
  // What the keyboard moves on to comes into view.
  content.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement;
    if (!el.matches(':focus-visible')) return;
    const r = el.getBoundingClientRect();
    const p = local(new MouseEvent('focus', { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
    const EDGE = 60;
    const into = (v: number, room: number) => (v < EDGE ? EDGE - v : v > room - EDGE ? room - EDGE - v : 0);
    const [dx, dy] = [into(p.x, view.w), into(p.y, view.h)];
    if (dx || dy) place(s, { x: at.x + dx, y: at.y + dy });
  });
  return pane;
}
