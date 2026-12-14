// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasEdge, type WorkflowCanvasOptions, type WorkflowCanvasRendererContext } from '../index.js';

// jsdom has no layout, so this spec records the order of operations instead of a duration. A browser recomputes layout
// when code measures after a write that invalidated it: `layouts` holds the element measured each time that happens.
type Box = { x: number; y: number; width: number; height: number };
let layouts: Element[] = []; let textReads: string[] = []; let onTextRead: ((id: string) => void) | undefined;
let records: MutationObserver; const restore: (() => void)[] = [];
const invalidating = new Set(['style', 'class', 'x', 'y', 'width', 'height', 'd', 'transform', 'visibility']);
const recordRead = (element: Element) => {
  if (records.takeRecords().some(record => record.type !== 'attributes' || invalidating.has(record.attributeName!))) layouts.push(element);
};
const override = (target: object, name: string, descriptor: PropertyDescriptor) => {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restore.push(() => { if (original) Object.defineProperty(target, name, original); else Reflect.deleteProperty(target, name); });
};
const boxOf = (text: Element): Box => {
  const width = text.textContent!.length * 10;
  return { x: Number(text.getAttribute('x')) - width / 2, y: Number(text.getAttribute('y')) - 5, width, height: 10 };
};
beforeEach(() => {
  layouts = []; textReads = []; onTextRead = undefined;
  records = new MutationObserver(() => {}); records.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  override(SVGElement.prototype, 'getBBox', { value(this: SVGElement) {
    recordRead(this); const id = this.dataset.edgeLabel ?? ''; textReads.push(id); onTextRead?.(id);
    return this.style.display === 'none' ? { x: 0, y: 0, width: 0, height: 0 } : boxOf(this);
  } });
  for (const [name, value] of [['offsetWidth', 100], ['offsetHeight', 40]] as const) override(HTMLElement.prototype, name, { get(this: HTMLElement) { recordRead(this); return value; } });
  for (const [name, value] of [['clientWidth', 1200], ['clientHeight', 800]] as const) override(Element.prototype, name, { get(this: Element) { recordRead(this); return value; } });
  const rect = Element.prototype.getBoundingClientRect;
  override(Element.prototype, 'getBoundingClientRect', { value(this: Element) { recordRead(this); return rect.call(this); } });
});
afterEach(() => { for (const undo of restore.splice(0).reverse()) undo(); records.disconnect(); vi.restoreAllMocks(); document.body.replaceChildren(); });

const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 600, y: 0 } }];
const edgesOf = (count: number, extra: (index: number) => Partial<WorkflowCanvasEdge> = () => ({}), text = 'Label') =>
  Array.from({ length: count }, (_, index) => ({ id: `e${index}`, source: 'a', target: 'b', label: `${text} ${index}`, ...extra(index) }) as WorkflowCanvasEdge);
const mount = (edges: WorkflowCanvasEdge[], options: Partial<WorkflowCanvasOptions> = {}) => {
  const host = document.createElement('div'); document.body.append(host);
  return { host, canvas: createWorkflowCanvas(host, { nodes, edges }, { jumps: false, ...options }) };
};
const begin = () => { records.takeRecords(); layouts = []; textReads = []; };
const fit = (host: Element) => host.querySelector('.graphkit-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
const textLayouts = () => layouts.filter(element => element.matches('[data-edge-label]')).length;
const failed = { execution: 'failed' } as Partial<WorkflowCanvasEdge>;
const attributes = (element: Element | null, names: string[]) => names.map(name => Number(element?.getAttribute(name)));
const label = (host: Element, id: string) => host.querySelector<SVGElement>(`[data-edge-label="${id}"]`)!;
const expectPlaced = (host: Element, count: number) => {
  for (let index = 0; index < count; index++) {
    const box = boxOf(label(host, `e${index}`));
    expect(attributes(host.querySelector(`[data-edge-label-background="e${index}"]`), ['x', 'y', 'width', 'height'])).toEqual([box.x - 8, box.y - 2, box.width + 16, box.height + 4]); // the default look's padding: 8 across, 2 down
  }
};
const marks = (host: Element) => [...host.querySelectorAll('[data-edge-failure]')].map(mark => mark.getAttribute('transform'));

it('measures all labels in one layout on a first draw', () => {
  const { host, canvas } = mount(edgesOf(5, () => failed));
  expect({ reads: textReads, layouts: textLayouts() }).toEqual({ reads: ['e0', 'e1', 'e2', 'e3', 'e4'], layouts: 1 });
  expectPlaced(host, 5); expect(new Set(marks(host)).size).toBe(5); canvas.destroy();
});

it('measures all labels in one layout on setGraph', () => {
  const { host, canvas } = mount(edgesOf(5, () => failed));
  begin(); canvas.setGraph({ nodes, edges: edgesOf(6, () => failed, 'Renamed') });
  expect({ reads: textReads, layouts: textLayouts() }).toEqual({ reads: ['e0', 'e1', 'e2', 'e3', 'e4', 'e5'], layouts: 1 });
  expectPlaced(host, 6); expect(new Set(marks(host)).size).toBe(6); canvas.destroy();
});

it('measures all labels in one layout on a label refresh', () => {
  const { host, canvas } = mount(edgesOf(5, () => failed)); const before = marks(host);
  for (let index = 0; index < 5; index++) label(host, `e${index}`).textContent = `Resized label ${index}`;
  begin(); label(host, 'e0').style.fontSize = '20px'; canvas.refreshEdgeLabelMeasurements();
  expect({ reads: textReads, layouts: textLayouts() }).toEqual({ reads: ['e0', 'e1', 'e2', 'e3', 'e4'], layouts: 1 });
  expectPlaced(host, 5); expect(marks(host)).not.toEqual(before); canvas.destroy();
});

it.each([
  ['labels with a background', () => ({})],
  ['failure labels without a background', () => ({ ...failed, labelShowBg: false })],
] as const)('needs the same number of layouts for any number of %s', (_name, extra) => {
  const count = (edges: number) => {
    begin(); const { host, canvas } = mount(edgesOf(edges, extra)); const first = layouts.length;
    begin(); canvas.setGraph({ nodes, edges: edgesOf(edges, extra, 'Next') }); const update = layouts.length;
    begin(); fit(host); const fitted = layouts.length;
    expect(fitted).toBeGreaterThan(0); canvas.destroy(); return { first, update, fitted };
  };
  expect(count(9)).toEqual(count(2));
});

it('does not measure a label for a failure mark that has a usable background', () => {
  const { host, canvas } = mount(edgesOf(3, () => failed)); const before = marks(host);
  begin(); canvas.trace('a', { direction: 'both', depth: 'all' }); canvas.clearTrace();
  expect(textReads).toEqual([]); expect(marks(host)).toEqual(before); canvas.destroy();
});

it('reveals hidden labels, reads them in one layout and restores them during fit', () => {
  const { host, canvas } = mount(edgesOf(6));
  for (let index = 0; index < 6; index++) label(host, `e${index}`).style.display = 'none';
  begin(); fit(host); expect(layouts.filter(element => element.closest('svg')).length).toBe(1);
  for (let index = 0; index < 6; index++) expect(label(host, `e${index}`).style.display).toBe('none');
  canvas.destroy();
});

it('measures jump labels in one layout when a trace reveals them', () => {
  const host = document.createElement('div'); document.body.append(host);
  const chain = [...nodes, { id: 'c', label: 'C', position: { x: 2400, y: 0 } }];
  const edges = [...edgesOf(4, () => ({ target: 'c' })), { id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }];
  const canvas = createWorkflowCanvas(host, { nodes: chain, edges });
  const hidden = () => [0, 1, 2, 3].filter(index => label(host, `e${index}`).style.display === 'none').length;
  expect(hidden()).toBe(4); canvas.refreshEdgeLabelMeasurements();
  begin(); canvas.trace('a');
  expect(hidden()).toBe(0); expect({ reads: textReads.length, layouts: textLayouts() }).toEqual({ reads: 4, layouts: 1 });
  expectPlaced(host, 4); canvas.destroy();
});

it('reads the row height only for node shapes that use it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const rows: string[] = []; const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!.get!;
  override(HTMLElement.prototype, 'offsetHeight', { get(this: HTMLElement) { if (this.dataset.cardRows !== undefined) rows.push(this.closest<HTMLElement>('[data-node-id]')!.dataset.nodeId!); return height.call(this); } });
  const canvas = createWorkflowCanvas(host, { nodes: (['rect', 'hexagon', 'diamond', 'ellipse'] as const).map((shape, index) => ({ id: shape, label: shape, shape, cardLook: { title: shape }, position: { x: index * 300, y: 0 } })), edges: [] });
  expect(new Set(rows)).toEqual(new Set(['diamond', 'ellipse'])); canvas.destroy();
});

it.each(['renderer', 'measurement'] as const)('keeps the graph set by a %s in the middle of a draw', async source => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let armed = false; const order: string[] = [];
  const act = (id: string) => { order.push(id); if (armed && id === 'e2') { armed = false; canvas.setGraph({ nodes, edges: edgesOf(4, () => failed, 'Nested longer') }); } };
  registry.register('edge', 'probe', (_container, context) => { act(context.id); return { update() {}, dispose() {} }; });
  const { host, canvas } = mount(edgesOf(1), { renderers: registry });
  order.length = 0; armed = true; if (source === 'measurement') onTextRead = act;
  canvas.setGraph({ nodes, edges: edgesOf(5, index => source === 'renderer' && index === 2 ? { type: 'probe' } : {}) });
  expect(armed).toBe(false); expect(canvas.graphState.getSnapshot().edges).toHaveLength(4);
  expect(label(host, 'e3').textContent).toBe('Nested longer 3'); await vi.waitFor(() => expectPlaced(host, 4)); expect(marks(host)).toHaveLength(4);
  expect(host.querySelector('[data-edge-label="e4"]')).toBeNull(); canvas.destroy();
});

it('stops measuring when a measurement destroys the canvas', () => {
  const { host, canvas } = mount(edgesOf(1)); begin(); onTextRead = id => { if (id === 'e2') canvas.destroy(); };
  canvas.setGraph({ nodes, edges: edgesOf(5, undefined, 'Next') });
  expect(textReads.at(-1)).toBe('e2'); expect(host.childElementCount).toBe(0);
});
