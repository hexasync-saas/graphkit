// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createWorkflowCanvas, createWorkflowNodeCardRenderer, createWorkflowRendererRegistry, type WorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../index.js';

// The canvas reads all sizes before it calls the first renderer. Host code in a renderer can change the graph, the canvas
// or other nodes, or throw, so what was read before a call must not be delivered blindly after it.
type Act = (context: WorkflowCanvasRendererContext, phase: 'mount' | 'update') => void;
const undo: (() => void)[] = []; let width: (element: HTMLElement) => number; let observers: { report: (elements: Iterable<Element>) => void; elements: Set<Element> }[] = [];
const replace = (target: object, name: string, descriptor: PropertyDescriptor) => {
  const original = Object.getOwnPropertyDescriptor(target, name); Object.defineProperty(target, name, { configurable: true, ...descriptor });
  undo.push(() => { if (original) Object.defineProperty(target, name, original); else Reflect.deleteProperty(target, name); });
};
beforeEach(() => {
  width = () => 100; observers = [];
  replace(HTMLElement.prototype, 'offsetWidth', { get(this: HTMLElement) { return width(this); } });
  replace(HTMLElement.prototype, 'offsetHeight', { get: () => 40 });
});
afterEach(() => { for (const step of undo.splice(0).reverse()) step(); document.body.replaceChildren(); });
const observeSizes = () => replace(globalThis, 'ResizeObserver', { value: class {
  elements = new Set<Element>(); report: (elements: Iterable<Element>) => void;
  constructor(callback: (entries: { target: Element }[]) => void) { this.report = elements => callback([...elements].map(target => ({ target }))); observers.push(this); }
  observe(element: Element) { this.elements.add(element); } unobserve(element: Element) { this.elements.delete(element); } disconnect() { this.elements.clear(); }
} });
const nodes = (count: number, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode[] => Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `N${index}`, type: 'host', position: { x: index * 200, y: 0 }, data: { version: 0 }, ...extra }));
const setup = (graphNodes: WorkflowCanvasNode[], onError: (error: unknown) => void = error => { throw error; }) => {
  const calls: string[] = []; const hook: { act?: Act; measure?: () => void } = {}; const host = document.createElement('div'); document.body.append(host);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => onError(failure.error));
  renderers.register('node', 'host', (_, initial) => {
    const tell = (context: WorkflowCanvasRendererContext, phase: 'mount' | 'update') => { calls.push(`${phase} ${context.id} ${context.geometry.width} v${((context.state as WorkflowCanvasNode).data as { version: number } | undefined)?.version}`); hook.act?.(context, phase); };
    hook.measure = initial.commands.requestMeasurement; tell(initial, 'mount'); return { update: context => tell(context, 'update'), dispose() { calls.push(`dispose ${initial.id}`); } };
  });
  return { calls, hook, host, renderers, create: (): WorkflowCanvas => createWorkflowCanvas(host, { nodes: graphNodes, edges: [] }, { renderers }) };
};
/** Runs `act` in the first update of n0 only. */
const once = (hook: { act?: Act }, act: () => void) => { hook.act = context => { if (context.id !== 'n0') return; hook.act = undefined; act(); }; };

it('tells later renderers the current state when one changes the graph during a measurement', () => {
  const { calls, hook, create } = setup(nodes(3)); const canvas = create(); calls.length = 0; width = () => 130;
  once(hook, () => canvas.graphState.updateNode('n1', { data: { version: 1 } })); canvas.updateNodeInternals('n0');
  expect(calls.filter(call => call.includes('n1'))).toEqual(['update n1 130 v1']); expect(calls.at(-1)).toBe('update n2 130 v0');
});

it('skips a renderer that another one removed and still tells the rest', () => {
  const { calls, hook, create } = setup(nodes(3)); const canvas = create(); calls.length = 0; width = () => 130;
  once(hook, () => canvas.graphState.removeNode('n1')); canvas.updateNodeInternals('n0');
  expect(calls).toContain('dispose n1'); expect(calls.some(call => call.startsWith('update n1'))).toBe(false); expect(calls).toContain('update n2 130 v0');
});

it('calls no renderer after one has destroyed the canvas', () => {
  const { calls, hook, create } = setup(nodes(3)); const canvas = create(); calls.length = 0; width = () => 130;
  once(hook, () => canvas.destroy()); expect(() => canvas.updateNodeInternals('n0')).toThrow('Workflow lifecycle has been disposed.');
  expect(calls).toEqual(['update n0 130 v0', 'dispose n0', 'dispose n1', 'dispose n2']);
});

it('tells the later nodes their size after a renderer error was rethrown', async () => {
  const { calls, hook, create } = setup(nodes(3)); create(); calls.length = 0; width = () => 130;
  once(hook, () => { throw new Error('host failure'); });
  for (let pass = 0; pass < 3; pass++) { hook.measure!(); await Promise.resolve(); }
  expect(calls).toEqual(['update n0 130 v0', 'dispose n0', 'update n1 130 v0', 'update n2 130 v0']);
});

it.each(['a graph change', 'an error'])('delivers the released size of every node after %s in one of them', async cause => {
  const errors: unknown[] = []; const { calls, hook, create } = setup(nodes(3, { initialWidth: 150, initialHeight: 40 }), error => { if (cause === 'an error') throw error; errors.push(error); });
  width = element => Number.parseFloat(element.style.width) || 100;
  const canvas = create(); expect(calls.filter(call => call.startsWith('mount'))).toHaveLength(3); calls.length = 0;
  once(hook, () => { if (cause === 'an error') throw new Error('host failure'); canvas.graphState.updateNode('n1', { data: { version: 1 } }); });
  await Promise.resolve(); await Promise.resolve();
  expect(hook.act).toBeUndefined(); canvas.updateNodeInternals('n2');
  expect(calls.filter(call => call.includes('n1')).at(-1)).toBe(`update n1 100 v${cause === 'an error' ? 0 : 1}`); expect(calls.filter(call => call.includes('n2')).at(-1)).toBe('update n2 100 v0'); expect(errors).toEqual([]);
});

it.each(['mount', 'update'] as const)('delivers the final size when the %s of one renderer resizes the other nodes', phase => {
  const { calls, hook, create } = setup(nodes(3)); let styled = false; width = () => styled ? 150 : 100;
  const restyle: Act = (context, at) => { if (at === phase && context.id === 'n1') styled = true; };
  if (phase === 'mount') { hook.act = restyle; create(); } else { const canvas = create(); hook.act = restyle; canvas.graphState.updateNode('n1', { data: { version: 1 } }); }
  // A node can first be told the size from before the change; the final size follows once.
  for (const id of ['n0', 'n1', 'n2']) { const own = calls.filter(call => call.includes(id)); expect(own.at(-1)).toMatch(/^update n\d 150/); expect(own.filter(call => call.includes(' 150 '))).toHaveLength(1); }
});

it('tells a node its final size when its observer has nothing to report', async () => {
  observeSizes(); const { calls, hook, create } = setup(nodes(1)); create(); for (const observer of observers) observer.report(observer.elements);
  calls.length = 0; width = () => 130; once(hook, () => { width = () => 100; }); hook.measure!(); await Promise.resolve();
  expect(calls).toEqual(['update n0 130 v0', 'update n0 100 v0']);
});

it('draws a change that the host made to a look it keeps', () => {
  class Look { title = 'before'; indicators = [{ label: 'one' }]; }
  const look = new Look(); const { host, create } = setup([{ id: 'a', label: 'A', position: { x: 0, y: 0 }, cardLook: look }]); const canvas = create();
  look.title = 'after'; canvas.graphState.updateNode('a', { data: { version: 1 } });
  expect(host.querySelector('[data-node-id=a] [data-card-field=title]')!.textContent).toBe('after');
});

it('completes a card before host code can look at it', () => {
  const { hook, host, renderers, create } = setup([{ id: 'card', label: 'Card', position: { x: 0, y: 0 }, shape: 'diamond', cardLook: { title: 'Card' } }, { id: 'wrapped', label: 'Wrapped', type: 'wrapped', position: { x: 300, y: 0 }, shape: 'diamond' }, ...nodes(1)]);
  const padding = (element: Element | null | undefined) => (element as HTMLElement | null)?.style.paddingTop; const seen: (string | undefined)[] = [];
  const cards = createWorkflowNodeCardRenderer({ look: node => ({ title: node.label }) });
  renderers.register('node', 'wrapped', (container, context) => { const card = cards.factory(container, context); seen.push(padding(container.firstElementChild)); return { update(next) { card.update(next); seen.push(padding(container.firstElementChild)); }, dispose: () => card.dispose() }; });
  hook.act = () => { seen.push(padding(host.querySelector('[data-node-id=card] [data-workflow-node-card]'))); };
  create(); expect(seen).toHaveLength(2); expect(seen.every(value => Number.parseFloat(value ?? '') > 0)).toBe(true);
});

it('leaves no empty node behind when a rethrown error ends the pass, and draws it in the next one', () => {
  const { calls, hook, host, create } = setup([{ id: 'a', label: 'A', position: { x: 0, y: 0 } }]); const canvas = create();
  once(hook, () => { throw new Error('host failure'); });
  expect(() => canvas.graphState.addNodes([...nodes(1), { id: 'b', label: 'B', position: { x: 400, y: 0 }, cardLook: { title: 'Card B' } }, { id: 'c', label: 'C', position: { x: 600, y: 0 }, group: { expanded: true } }])).toThrow('host failure');
  // The cards are drawn before the host renderer that failed; the node whose renderer failed has no content and goes.
  expect(host.querySelector('[data-node-id=n0]')).toBeNull();
  for (const element of host.querySelectorAll('[data-node-id]:not([data-node-id=a])')) expect(element.querySelector('[data-workflow-node-card], [data-renderer-node] > *')).not.toBeNull();
  // The next graph update draws the node whose renderer failed, now that its host succeeds.
  canvas.graphState.updateNode('a', { label: 'A2' });
  expect(host.querySelector('[data-node-id=n0] [data-renderer-node]')).not.toBeNull(); expect(calls.filter(call => call.startsWith('mount n0'))).toHaveLength(2);
  expect(host.querySelector('[data-node-id=b] [data-card-field=title]')!.textContent).toBe('Card B');
});
