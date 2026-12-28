type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

/** Minimal hyperscript helper: h('button', { class: 'x', onclick: fn }, 'Label'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** SVG element with attributes and optional text. */
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Inline SVG icons (stroke-based, inherit currentColor). */
export const PATHS: Record<string, string> = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  book: 'M5 4.5h11a3 3 0 013 3V20H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11M9 8.5h6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  hint: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  // An arrow around a pivot: rotl anticlockwise, rotr (its mirror image) clockwise.
  rotl: 'M18.7 18.2A8 8 0 1 0 5 13.2M1.8 10.2L5 13.4l3.2-3.2M13 11.6a.9.9 0 100 1.8.9.9 0 000-1.8z',
  rotr: 'M5.3 18.2A8 8 0 1 1 19 13.2M22.2 10.2L19 13.4l-3.2-3.2M11 11.6a.9.9 0 100 1.8.9.9 0 000-1.8z',
  // An arrow down into the tray.
  tray: 'M12 3v8M8.8 8l3.2 3.2L15.2 8M4 13.5h4.2l1.3 2.3h5l1.3-2.3H20V18a2 2 0 01-2 2H6a2 2 0 01-2-2z',
  bin: 'M5 7h14M10 7V4.5h4V7M7 7l.8 13h8.4L17 7M10.3 10.5v6M13.7 10.5v6',
  // Two sliders.
  sliders: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM8 13.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z',
  zoomOut: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20M7.5 10.5h6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  close: 'M6 6l12 12M18 6L6 18',
  otherLight: 'M3 12h2.5M9 12h2.5M15 12h2.5M20.5 12h.5M3 6h.5M8 6h2.5M14 6h2.5M20 6h1M3 18h.5M8 18h2.5M14 18h2.5M20 18h1',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M20 14.2A8.5 8.5 0 119.8 4a6.8 6.8 0 0010.2 10.2z',
};

export function icon(name: keyof typeof PATHS | string, filled = false): SVGSVGElement {
  const el = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'icon' });
  el.append(svg('path', { d: PATHS[name] ?? '', fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return el;
}

export function iconButton(name: string, label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', { class: `icon-btn ${cls}`, 'aria-label': label, title: label, type: 'button' });
  b.append(icon(name));
  b.addEventListener('click', onClick);
  return b;
}

/** A card over a dimmed screen; with `onClose`, a click beside the card or Escape closes it. */
export function overlay(card: HTMLElement, onClose?: () => void): HTMLElement {
  const el = h('div', { class: 'overlay' }, card);
  if (onClose) {
    el.addEventListener('click', (e) => e.target === el && onClose());
    el.addEventListener('keydown', (e) => e.key === 'Escape' && onClose());
  }
  return el;
}
