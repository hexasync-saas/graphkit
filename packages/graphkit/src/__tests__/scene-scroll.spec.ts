// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { restoreWorkflowScroll, workflowScrollScreenScale, divideScrollCoordinateExactly, type WorkflowScrollRect, type WorkflowScrollSnapshot } from '../scene-scroll.js';

it('only normalizes a verified axis-aligned screen scale', () => {
  const scene = document.createElement('div'); const style = document.createElement('span').style;
  for (const name of ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']) style.setProperty(name, '0px');
  style.width = '180px'; style.height = '40px'; style.transform = 'matrix(2, 0, 0, 2, 15, 8)';
  Object.defineProperty(scene, 'offsetWidth', { value: 180 }); Object.defineProperty(scene, 'offsetHeight', { value: 40 });
  const bounds = vi.spyOn(scene, 'getBoundingClientRect').mockReturnValue(new DOMRect(15, 8, 360, 80));
  let scale = 2; let shear = 0;
  class Matrix { a = scale; b = shear; c = 0; d = scale; is2D = true; }
  Object.defineProperty(scene, 'computedStyleMap', { value: () => ({ get: () => ({ toMatrix: () => new Matrix() }) }), configurable: true });
  const view = { DOMMatrixReadOnly: Matrix, getComputedStyle: () => document.createElement('span').style } as unknown as Window & typeof globalThis;
  expect(workflowScrollScreenScale(scene, style, view)).toBe(2);
  scale = 0.5; bounds.mockReturnValue(new DOMRect(15, 8, 90, 20)); expect(workflowScrollScreenScale(scene, style, view)).toBe(0.5);
  scale = 1.5; bounds.mockReturnValue(new DOMRect(15, 8, 270, 60)); expect(workflowScrollScreenScale(scene, style, view)).toBe(1.5);
  scale = 1.5000001192092896; expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined();
  scale = 0.7; expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined();
  scale = Number.MAX_VALUE; expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined();
  scale = 2; shear = 0.1; expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined(); shear = 0;
  bounds.mockReturnValue(new DOMRect(15, 8, 359, 80)); expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined();
  Object.defineProperty(scene, 'computedStyleMap', { value: undefined }); expect(workflowScrollScreenScale(scene, style, view)).toBeUndefined();
});

it('only divides geometry when the quotient is mathematically exact', () => {
  expect(divideScrollCoordinateExactly(60, 1.5)).toBe(40);
  expect(divideScrollCoordinateExactly(-60, 1.5)).toBe(-40);
  expect(divideScrollCoordinateExactly(35, 1.5)).toBeUndefined();
  expect(divideScrollCoordinateExactly(Number.MIN_VALUE, 2)).toBeUndefined();
  expect(divideScrollCoordinateExactly(0, 1.5)).toBe(0);
});

function fixture({ left = 0, top = 40 } = {}) {
  const source = document.createElement('div'); const sourceScrollBox = document.createElement('div'); const sourceChild = document.createElement('div');
  source.append(sourceScrollBox); sourceScrollBox.append(sourceChild);
  const root = document.createElement('div'); const box = document.createElement('div'); const child = document.createElement('div'); root.append(box); box.append(child); document.body.append(root);
  box.style.cssText = 'display:block;overflow-x:hidden;overflow-y:hidden;isolation:isolate'; child.style.cssText = 'display:block;position:static;z-index:auto';
  const scrolls = new WeakMap<Element, WorkflowScrollSnapshot>(); const rects = new WeakMap<Element, WorkflowScrollRect>(); const originals = new WeakMap<Element, Element>(); const children = new WeakMap<Element, Element[]>(); const styles = new WeakMap<Element, CSSStyleDeclaration>(); const pseudos = new WeakMap<Element, Map<string, CSSStyleDeclaration>>();
  const zero = { left: 0, top: 0, clientWidth: 0, clientHeight: 0, scrollWidth: 0, scrollHeight: 0 };
  const pairs = [[root, source], [box, sourceScrollBox], [child, sourceChild]] as const;
  for (const [copy, original] of pairs) { originals.set(copy, original); scrolls.set(original, { ...zero }); children.set(original, [...original.children]); const snapshot = document.createElement('span').style; snapshot.cssText = copy.style.cssText; styles.set(original, snapshot); const style = document.createElement('span').style; style.content = 'none'; pseudos.set(original, new Map([['::before', style], ['::after', style]])); }
  const dimensions = { clientWidth: 100, clientHeight: 40, scrollWidth: 100 + Math.abs(left), scrollHeight: 40 + top };
  scrolls.set(sourceScrollBox, { left, top, ...dimensions });
  for (const [name, value] of Object.entries(dimensions)) Object.defineProperty(box, name, { value, configurable: true });
  const { scrollWidth, scrollHeight } = dimensions;
  rects.set(sourceScrollBox, { left: 0, top: 0, width: 100, height: 40 }); rects.set(sourceChild, { left: -left, top: -top, width: scrollWidth, height: scrollHeight });
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 40)); vi.spyOn(child, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, scrollWidth, scrollHeight));
  const run = (safe = true) => restoreWorkflowScroll(root, originals, scrolls, rects, children, styles, pseudos, safe);
  return { root, box, child, sourceScrollBox, sourceChild, styles, rects, run };
}

it.each([
  { x: 'hidden', y: 'auto', left: 0, top: 40 },
  { x: 'hidden', y: 'scroll', left: 0, top: 40 },
  { x: 'auto', y: 'hidden', left: 40, top: 0 },
  { x: 'scroll', y: 'hidden', left: -40, top: 0 },
  { x: 'auto', y: 'scroll', left: 40, top: 40 },
])('restores overflow-x:$x and overflow-y:$y with hidden native scrollbars', ({ x, y, left, top }) => {
  const { root, box, child, sourceScrollBox, styles, run } = fixture({ left, top });
  const original = styles.get(sourceScrollBox)!;
  for (const style of [box.style, original]) {
    style.overflowX = x;
    style.overflowY = y;
    style.setProperty('scrollbar-width', 'none');
  }
  try {
    run();
    expect(child.style.left).toBe(`${-left}px`);
    expect(child.style.top).toBe(`${-top}px`);
    expect(box.style.overflowX).toBe('hidden');
    expect(box.style.overflowY).toBe('hidden');
    expect(original.overflowX).toBe(x);
    expect(original.overflowY).toBe(y);
  } finally { root.remove(); }
});

it.each([
  { x: 'hidden', y: 'auto', left: 0, top: 40 },
  { x: 'hidden', y: 'scroll', left: 0, top: 40 },
  { x: 'auto', y: 'hidden', left: 40, top: 0 },
  { x: 'scroll', y: 'auto', left: 40, top: 40 },
])('rejects overflow-x:$x and overflow-y:$y with visible native scrollbars', ({ x, y, left, top }) => {
  const { root, box, sourceScrollBox, styles, run } = fixture({ left, top });
  for (const style of [box.style, styles.get(sourceScrollBox)!]) {
    style.overflowX = x;
    style.overflowY = y;
  }
  try { expect(() => run()).toThrow(/scrolled workflow scene/i); }
  finally { root.remove(); }
});

it.each(['source', 'clone'])('rejects a scrollbar mismatch in the %s', changed => {
  const { root, box, sourceScrollBox, styles, run } = fixture();
  box.style.overflowY = 'auto'; styles.get(sourceScrollBox)!.overflowY = 'auto';
  if (changed === 'source') box.style.setProperty('scrollbar-width', 'none');
  else styles.get(sourceScrollBox)!.setProperty('scrollbar-width', 'none');
  try { expect(() => run()).toThrow(/scrolled workflow scene/i); }
  finally { root.remove(); }
});

it('restores a verified isolated scroller without modifying its source', () => {
  const { root, child, sourceChild, run } = fixture();
  try { run(); expect(child.style.position).toBe('relative'); expect(child.style.top).toBe('-40px'); expect(sourceChild.style.position).toBe(''); }
  finally { root.remove(); }
});

it('finds a retained scroller inside a host-created wrapper', () => {
  const { root, box, child, run } = fixture(); const wrapper = document.createElement('div'); root.append(wrapper); wrapper.append(box);
  try { run(); expect(child.style.top).toBe('-40px'); }
  finally { root.remove(); }
});

it('keeps an already-pinned sticky child above static siblings', () => {
  const { root, child, sourceChild, styles, rects, run } = fixture();
  child.style.position = 'sticky'; styles.get(sourceChild)!.position = 'sticky';
  rects.set(sourceChild, { left: 0, top: 0, width: 100, height: 80 });
  try { run(); expect(child.style.position).toBe('relative'); expect(child.style.top).toBe('0px'); expect(child.style.zIndex).toBe('1'); }
  finally { root.remove(); }
});

it('places a sticky child at its captured position when the unscrolled clone differs', () => {
  const { root, child, sourceChild, styles, rects, run } = fixture();
  child.style.position = 'sticky'; styles.get(sourceChild)!.position = 'sticky';
  rects.set(sourceChild, { left: 0, top: 0, width: 100, height: 80 });
  vi.mocked(child.getBoundingClientRect).mockReturnValue(new DOMRect(0, 40, 100, 80));
  try { run(); expect(child.style.position).toBe('relative'); expect(child.style.top).toBe('-40px'); expect(child.style.zIndex).toBe('1'); }
  finally { root.remove(); }
});

it('restores the clone style if a sticky offset cannot be represented exactly', () => {
  const { root, child, sourceChild, styles, rects, run } = fixture();
  child.style.position = 'sticky'; styles.get(sourceChild)!.position = 'sticky';
  rects.set(sourceChild, { left: 0, top: 0.5, width: 100, height: 80 });
  const original = child.getAttribute('style');
  try { expect(() => run()).toThrow(/scrolled workflow scene/i); expect(child.getAttribute('style')).toBe(original); }
  finally { root.remove(); }
});

it('rejects positioned children, changed layout and unverified stylesheet context', () => {
  for (const variant of ['sticky', 'layout', 'stylesheet'] as const) {
    const { root, child, run } = fixture();
    try {
      if (variant === 'sticky') child.style.position = 'sticky';
      if (variant === 'layout') vi.mocked(child.getBoundingClientRect).mockReturnValue(new DOMRect(0, 1, 100, 80));
      expect(() => run(variant !== 'stylesheet')).toThrow(/scrolled workflow scene/i);
      expect(child.style.top).toBe('');
    } finally { root.remove(); }
  }
});

it('fails closed for a copy whose source has no captured scroll snapshot (shadow gradient or use copies)', () => {
  const root = document.createElement('div'); const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient'); root.append(gradient);
  const capturedRoot = document.createElement('div'); const uncaptured = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  const originals = new WeakMap<Element, Element>([[gradient, uncaptured]]);
  const scrolls = new WeakMap<Element, WorkflowScrollSnapshot>([[capturedRoot, { left: 0, top: 0, clientWidth: 0, clientHeight: 0, scrollWidth: 0, scrollHeight: 0 }]]);
  expect(() => restoreWorkflowScroll(root, originals, scrolls, new WeakMap(), new WeakMap(), new WeakMap(), new WeakMap(), true)).toThrow(new Error('Cannot preserve this scrolled workflow scene.'));
});
