/** Tiny DOM helpers. No framework: the panels are a few dozen elements. */

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Sets text only when it changed, so the browser has nothing to redo on most frames. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setShown(node: HTMLElement, shown: boolean): void {
  const display = shown ? '' : 'none';
  if (node.style.display !== display) node.style.display = display;
}

export function setWidth(node: HTMLElement, fraction: number): void {
  const width = `${(Math.max(0, Math.min(1, fraction)) * 100).toFixed(1)}%`;
  if (node.style.width !== width) node.style.width = width;
}

/** How long a hovered row's info lines are reused before being worked out again. */
const INFO_REFRESH_MS = 250;

export interface RowSpec {
  /** Stable identity, used to reuse the element between updates. */
  key: string;
  title: string;
  /** Short text on the right of the title, such as a count. */
  right?: string;
  /** Second line, usually the cost. */
  sub?: string;
  disabled?: boolean;
  /** Highlight as owned or active. */
  on?: boolean;
  onClick(): void;
  /** Lines for the info box while this row is hovered or focused. */
  info(): string[];
}

interface RowRecord {
  el: HTMLButtonElement;
  title: HTMLElement;
  right: HTMLElement;
  sub: HTMLElement;
  spec: RowSpec;
}

export interface RowList {
  el: HTMLElement;
  render(specs: RowSpec[]): void;
  /** Info lines of the row under the pointer, or null. */
  hoveredInfo(): string[] | null;
  flash(key: string): void;
}

/**
 * A list of clickable rows that is rebuilt only when its set of keys changes.
 * `onDenied` is called when a disabled row is clicked.
 */
export function rowList(onDenied?: () => void): RowList {
  const el = h('div', 'rows');
  const records = new Map<string, RowRecord>();
  let order = '';
  let hovered: RowRecord | null = null;
  // Info lines can be costly (a purchase preview copies the game), so they are reused for a moment.
  let cached: { record: RowRecord; at: number; lines: string[] } | null = null;

  function make(spec: RowSpec): RowRecord {
    const button = h('button', 'row');
    button.type = 'button';
    // What the tour points at (src/data/tutorial.ts).
    button.dataset.tour = `row-${spec.key}`;
    const top = h('span', 'row-top');
    const title = h('span', 'row-title');
    const right = h('span', 'row-right');
    const sub = h('span', 'row-sub');
    top.append(title, right);
    button.append(top, sub);
    const record: RowRecord = { el: button, title, right, sub, spec };
    button.addEventListener('click', () => {
      if (record.spec.disabled) onDenied?.();
      else record.spec.onClick();
      cached = null;
    });
    const enter = (): void => {
      hovered = record;
    };
    const leave = (): void => {
      if (hovered === record) hovered = null;
    };
    button.addEventListener('pointerenter', enter);
    button.addEventListener('pointerleave', leave);
    button.addEventListener('focus', enter);
    button.addEventListener('blur', leave);
    return record;
  }

  return {
    el,
    render(specs) {
      const nextOrder = specs.map((spec) => spec.key).join('|');
      if (nextOrder !== order) {
        order = nextOrder;
        const keep = new Set(specs.map((spec) => spec.key));
        for (const [key, record] of records) {
          if (!keep.has(key)) {
            if (hovered === record) hovered = null;
            records.delete(key);
          }
        }
        el.replaceChildren(
          ...specs.map((spec) => {
            let record = records.get(spec.key);
            if (!record) {
              record = make(spec);
              records.set(spec.key, record);
            }
            return record.el;
          }),
        );
      }
      for (const spec of specs) {
        const record = records.get(spec.key);
        if (!record) continue;
        record.spec = spec;
        setText(record.title, spec.title);
        setText(record.right, spec.right ?? '');
        setText(record.sub, spec.sub ?? '');
        setShown(record.sub, Boolean(spec.sub));
        record.el.classList.toggle('is-disabled', Boolean(spec.disabled));
        record.el.classList.toggle('is-on', Boolean(spec.on));
        record.el.setAttribute('aria-disabled', spec.disabled ? 'true' : 'false');
      }
    },
    hoveredInfo() {
      if (!hovered) return null;
      const now = performance.now();
      if (!cached || cached.record !== hovered || now - cached.at > INFO_REFRESH_MS) {
        cached = { record: hovered, at: now, lines: hovered.spec.info() };
      }
      return cached.lines;
    },
    flash(key) {
      const record = records.get(key);
      if (!record) return;
      record.el.classList.remove('flash');
      // Reading a layout property restarts the animation.
      void record.el.offsetWidth;
      record.el.classList.add('flash');
      record.el.scrollIntoView({ block: 'nearest' });
    },
  };
}

export interface Meter {
  el: HTMLElement;
  fill: HTMLElement;
}

export function meter(className = ''): Meter {
  const el = h('div', `meter ${className}`.trim());
  const fill = h('div', 'meter-fill');
  el.append(fill);
  return { el, fill };
}
