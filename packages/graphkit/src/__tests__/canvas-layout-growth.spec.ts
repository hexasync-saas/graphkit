// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasGraph, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../index.js';

// jsdom has no layout, so this spec counts the moments at which a browser must compute one: a size or computed style is
// read after a write. One layout visits every node of the scene, so a count that grows with the graph is quadratic work.
let layouts = 0; let sites = new Map<string, number>(); let records: MutationObserver; const restore: (() => void)[] = [];
const invalidating = new Set(['style', 'class', 'hidden', 'd', 'x', 'y', 'width', 'height']);
const read = () => {
  if (!records.takeRecords().some(record => record.type !== 'attributes' || invalidating.has(record.attributeName!))) return;
  layouts++;
  const site = new Error().stack!.split('\n').slice(3, 7).map(line => /at (?:Object\.)?(\S+)/.exec(line)?.[1] ?? '?').join(' < '); sites.set(site, (sites.get(site) ?? 0) + 1);
};
const override = (target: object, name: string, descriptor: PropertyDescriptor) => {
  const original = Object.getOwnPropertyDescriptor(target, name); Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restore.push(() => { if (original) Object.defineProperty(target, name, original); else Reflect.deleteProperty(target, name); });
};
beforeEach(() => {
  layouts = 0; sites = new Map(); records = new MutationObserver(() => {}); records.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  for (const [name, value] of [['offsetWidth', 100], ['offsetHeight', 40], ['offsetLeft', 3], ['offsetTop', 2]] as const) override(HTMLElement.prototype, name, { get(this: HTMLElement) { read(); return value + (this.querySelector('b') ? 7 : 0); } });
  for (const [name, value] of [['clientWidth', 1200], ['clientHeight', 800]] as const) override(Element.prototype, name, { get() { read(); return value; } });
  const rect = Element.prototype.getBoundingClientRect; override(Element.prototype, 'getBoundingClientRect', { value(this: Element) { read(); return rect.call(this); } });
  override(SVGElement.prototype, 'getBBox', { value() { read(); return { x: 0, y: 0, width: 10, height: 10 }; } });
  const computed = window.getComputedStyle.bind(window); vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => { read(); return computed(element, pseudo); });
});
afterEach(() => { for (const undo of restore.splice(0).reverse()) undo(); records.disconnect(); vi.restoreAllMocks(); document.body.replaceChildren(); });

type Make = (index: number) => Partial<WorkflowCanvasNode>;
const kinds: Record<string, Make> = {
  'plain nodes': () => ({}),
  'cards': index => ({ cardLook: { title: `Card ${index}`, subtitle: 'Text', icon: 'i' } }),
  'cards with a height': index => ({ cardLook: { title: `Card ${index}`, icon: 'i' }, height: 60 }),
  'shaped cards': index => ({ cardLook: { title: `Card ${index}` }, shape: (['stadium', 'diamond', 'ellipse', 'hexagon'] as const)[index % 4]! }),
  'groups': index => index % 2 ? { parentId: `n${index - 1}` } : { group: { expanded: true } },
  'rendered nodes': () => ({ type: 'host' }),
  'nodes with an initial size': index => ({ initialWidth: 200, initialHeight: 60, cardLook: { title: `Card ${index}` }, ...(index % 3 ? {} : { shape: 'stadium' as const }) }),
  'resizable nodes': () => ({ resizable: true, selected: true, width: 120, height: 60, resizeControls: { handles: ['se', 'nw'], lines: ['e'] } }),
};
const graphOf = (count: number, make: Make): WorkflowCanvasGraph => ({
  nodes: Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Node ${index}`, position: { x: (index % 10) * 320, y: Math.floor(index / 10) * 120 }, ...make(index) })),
  edges: Array.from({ length: count - 1 }, (_, index) => ({ id: `e${index}`, source: `n${index}`, target: `n${index + 1}`, label: `Edge ${index}` })),
});
const run = (count: number, make: Make) => {
  const host = document.createElement('div'); document.body.append(host);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(error => { throw error; });
  renderers.register('node', 'host', (container, context) => { const text = document.createElement('b'); container.append(text); const update = (next: typeof context) => { text.textContent = String(next.geometry.width); }; update(context); return { update, dispose() {} }; });
  records.takeRecords(); layouts = 0; sites = new Map();
  const canvas = createWorkflowCanvas(host, graphOf(count, make), { renderers }); const mount = layouts; const mountSites = sites;
  records.takeRecords(); layouts = 0; sites = new Map(); canvas.graphState.updateNode('n1', { label: 'Renamed' }); const update = layouts; const updateSites = sites;
  canvas.destroy(); host.remove(); return { mount, update, mountSites, updateSites };
};

it.each(Object.keys(kinds))('computes as many layouts for a large graph as for a small one: %s', kind => {
  // jsdom computes the style of a resize handle slowly, and eight such nodes already separate constant work from growing work.
  const large = run(kind === 'resizable nodes' ? 8 : 50, kinds[kind]!); const small = run(kind === 'resizable nodes' ? 5 : 20, kinds[kind]!);
  if (process.env.LAYOUT_SITES) console.log(kind, { mount: [small.mount, large.mount], update: [small.update, large.update] }, [...large.mountSites].filter(([, n]) => n > 8), [...large.updateSites].filter(([, n]) => n > 8));
  expect({ mount: large.mount, update: large.update }, JSON.stringify([...large.mountSites, ...large.updateSites].filter(([, count]) => count > 8))).toEqual({ mount: small.mount, update: small.update });
});
