// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
import { isInternalNode, type WorkflowInternalNode } from '../graph-inspection.js';

type SourceGeometry = {
  getNodesInside(pane: { x: number; y: number; width: number; height: number }, options?: { partially?: boolean; excludeNonSelectable?: boolean }): WorkflowInternalNode<WorkflowCanvasNode>[];
  isViewportInitialized(): boolean;
  updateNodeDimensions(updates: readonly { id: string; nodeElement: HTMLElement; forceUpdate?: boolean }[]): void;
};
const observers: TestObserver[] = [];
const canvases: WorkflowCanvas[] = [];
class TestObserver {
  constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
  observe() {} unobserve() {} disconnect() {}
  notify() { this.callback([], this as unknown as ResizeObserver); }
}
afterEach(() => { canvases.splice(0).forEach(canvas => canvas.destroy()); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); observers.length = 0; });
function setup(controlled = false, withObserver = true) {
  vi.stubGlobal('ResizeObserver', withObserver ? TestObserver : undefined);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 20 },
    { id: 'b', label: 'B', position: { x: 300, y: 10 }, width: 40, height: 20 },
    { id: 'hidden', label: 'Hidden', position: { x: 10, y: 10 }, width: 40, height: 20, hidden: true },
  ], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  canvases.push(canvas);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  let width = 0; let height = 0;
  Object.defineProperties(root, { clientWidth: { get: () => width }, clientHeight: { get: () => height } });
  return { canvas, source: canvas as unknown as SourceGeometry, host, setPane: (w: number, h: number) => { width = w; height = h; observers.forEach(observer => observer.notify()); } };
}

it('reports live viewport initialization across hidden, mounted and destroyed states', () => {
  const f = setup();
  expect(f.source.isViewportInitialized()).toBe(false);
  f.setPane(400, 300); expect(f.source.isViewportInitialized()).toBe(true);
  f.setPane(0, 0); expect(f.source.isViewportInitialized()).toBe(false);
  f.canvas.destroy(); expect(f.source.isViewportInitialized()).toBe(false);
});

it('queries current internal graph geometry in pane coordinates and excludes hidden nodes', () => {
  const f = setup(); f.setPane(400, 300);
  f.canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const internal = f.canvas.getInternalNode('b')!;
  const internalId: string = internal.id;
  expect(internalId).toBe('b'); expect(isInternalNode(internal)).toBe(true);
  expect(f.canvas.getInternalNode('missing')).toBeUndefined();
  expect(internal.internals.handleBounds).toBeDefined();
  expect(f.source.getNodesInside({ x: 0, y: 0, width: 100, height: 100 }).map(node => node.userNode.id)).toEqual(['a']);
  f.canvas.setViewport({ x: -300, y: 0, zoom: 1 });
  expect(f.source.getNodesInside({ x: 0, y: 0, width: 100, height: 100 }).map(node => node.userNode.id)).toEqual(['b']);
  f.canvas.destroy();
});

it('does not return descendants of a collapsed group as visible nodes', () => {
  const f = setup(); f.setPane(400, 300);
  f.canvas.setGraph({ nodes: [
    { id: 'group', label: 'Group', position: { x: 10, y: 10 }, width: 100, height: 80, group: { expanded: false } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 10, y: 10 }, width: 20, height: 20 },
  ], edges: [] });
  f.canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  expect(f.source.getNodesInside({ x: 0, y: 0, width: 200, height: 200 }).map(node => node.userNode.id)).toEqual(['group']);
  f.canvas.destroy();
});

it('reports measured dimensions as a controlled proposal without mutating graph records', () => {
  const f = setup(true); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  Object.defineProperties(element, { offsetWidth: { value: 90, configurable: true }, offsetHeight: { value: 50, configurable: true } });
  const before = f.canvas.graphState.getSnapshot();
  const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  f.source.updateNodeDimensions([{ id: 'a', nodeElement: element, forceUpdate: true }]);
  expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({ collection: 'nodes', changes: expect.arrayContaining([expect.objectContaining({ type: 'dimensions', id: 'a', dimensions: { width: 90, height: 50 } })]) })]));
  expect(f.canvas.graphState.getSnapshot()).toEqual(before);
  const count = proposals.length;
  f.source.updateNodeDimensions([{ id: 'a', nodeElement: element, forceUpdate: true }]);
  expect(proposals).toHaveLength(count);
  f.canvas.destroy();
});

it('accepts node dimension updates from supplied elements and preserves unknown IDs', () => {
  const f = setup(); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  expect(element).toBeTruthy();
  Object.defineProperties(element, { offsetWidth: { value: 90, configurable: true }, offsetHeight: { value: 50, configurable: true } });
  expect(() => f.source.updateNodeDimensions([{ id: 'missing', nodeElement: element }, { id: 'a', nodeElement: element, forceUpdate: true }])).not.toThrow();
  expect(f.canvas.getInternalNode('a')?.measured).toEqual({ width: 90, height: 50 });
  f.canvas.destroy();
});

it('does not propose dimensions for hidden or unknown nodes', () => {
  const f = setup(true); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const proposals: unknown[] = []; f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  f.source.updateNodeDimensions([{ id: 'hidden', nodeElement: element, forceUpdate: true }, { id: 'missing', nodeElement: element, forceUpdate: true }]);
  expect(proposals).toEqual([]);
  expect(f.canvas.getInternalNode('hidden')?.internals.handleBounds).toBeUndefined();
  f.canvas.destroy();
});

it('does not resurrect a node removed by a synchronous proposal subscriber', () => {
  const f = setup(true); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  Object.defineProperties(element, { offsetWidth: { value: 90, configurable: true }, offsetHeight: { value: 50, configurable: true } });
  f.canvas.graphState.subscribeProposals(event => {
    if (event.collection !== 'nodes') return;
    const snapshot = f.canvas.graphState.getSnapshot();
    f.canvas.graphState.sync({ ...snapshot, nodes: snapshot.nodes.filter(node => node.id !== 'a') });
  });
  expect(() => f.source.updateNodeDimensions([{ id: 'a', nodeElement: element, forceUpdate: true }])).not.toThrow();
  expect(f.canvas.graphState.getNode('a')).toBeUndefined();
  f.canvas.destroy();
});

it('emits the update internals hook before proposing changed dimensions, even without ResizeObserver delivery', () => {
  const f = setup(true, false); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  Object.defineProperties(element, { offsetWidth: { value: 90, configurable: true }, offsetHeight: { value: 50, configurable: true } });
  const sequence: string[] = [];
  f.canvas.on('updateNodeInternals', event => { if (event.type === 'updateNodeInternals') sequence.push(`hook:${event.ids.join(',')}`); });
  f.canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes' && event.changes.some(change => change.type === 'dimensions' && change.id === 'a')) sequence.push('dimensions'); });
  f.canvas.updateNodeInternals(['missing', 'a', 'a']);
  expect(sequence).toEqual(['hook:missing,a,a', 'dimensions']);
  expect(f.canvas.graphState.getNode('a')?.width).toBe(40);
  f.canvas.destroy();
});

it('does not propose a stale internal update when the hook removes the node', () => {
  const f = setup(true, false); f.setPane(400, 300);
  const element = f.host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  Object.defineProperties(element, { offsetWidth: { value: 90, configurable: true }, offsetHeight: { value: 50, configurable: true } });
  const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  f.canvas.on('updateNodeInternals', () => { const graph = f.canvas.getSnapshot(); f.canvas.setGraph({ ...graph, nodes: graph.nodes.filter(node => node.id !== 'a') }); });
  f.canvas.updateNodeInternals(['a']);
  expect(f.canvas.graphState.getNode('a')).toBeUndefined(); expect(proposals).toEqual([]);
  f.canvas.destroy();
});

it.each([false, true])('keeps internal node and rendered geometry coherent during reentrant updates, controlled=%s', controlled => {
  const f = setup(controlled); const initial = f.canvas.getSnapshot();
  f.canvas.setGraph({ ...initial, edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  let during: ReturnType<WorkflowCanvas['getInternalNode']>;
  f.canvas.on('selectionChangeEdges', edges => {
    if (!edges.length) return;
    const next = f.canvas.getSnapshot();
    f.canvas.setGraph({ ...next, nodes: next.nodes.map(node => node.id === 'b' ? { ...node, position: { x: 900, y: 50 } } : node) });
    during = f.canvas.getInternalNode('b');
  });
  const before = f.canvas.getSnapshot();
  f.canvas.setGraph({ ...before, nodes: before.nodes.map(node => ({ ...node, selected: node.id === 'a' })), edges: before.edges.map(edge => ({ ...edge, selected: true })) });
  expect(during!.userNode.position).toEqual({ x: 300, y: 10 });
  expect(during!.internals.positionAbsolute).toEqual({ x: 300, y: 10 });
  const after = f.canvas.getInternalNode('b')!;
  expect(after.userNode.position).toEqual({ x: 900, y: 50 });
  expect(after.internals.positionAbsolute).toEqual({ x: 900, y: 50 });
});
