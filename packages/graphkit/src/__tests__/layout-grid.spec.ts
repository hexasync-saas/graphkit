import { expect, it, vi } from 'vitest';
import { createWorkflowGridLayout } from '../layout-grid.js';
import { createWorkflowLayoutController } from '../layout-controller.js';
import { createGraphState, type GraphStateSnapshot } from '../graph-state.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';
type Graph = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;

const node = (id: string, fields: Record<string, unknown> = {}) => ({ id, label: id, position: { x: 0, y: 0 }, width: 100, height: 50, ...fields });
const signal = () => new AbortController().signal;

it('keeps fixed nodes, lays free nodes clear of them and retains graph order', async () => {
  const graph = { nodes: [node('fixed', { position: { x: 10, y: 20 } }), node('a'), node('b')], edges: [] } as Graph;
  const result = await createWorkflowGridLayout({ pinned: new Set(['fixed']), gap: 10 })(graph, { direction: 'down', signal: signal() });
  expect(result.map(item => item.id)).toEqual(['fixed', 'a', 'b']); expect(result[0]?.position).toEqual({ x: 10, y: 20 }); expect(result[1]!.position.y).toBeGreaterThanOrEqual(80); expect(result[2]!.position.x).toBeGreaterThan(result[1]!.position.x);
});

it('retains pinned nodes and header anchors captured before an asynchronous yield', async () => {
  const pinned = new Set(['fixed']);
  const anchor = { x: 100, y: 200 };
  const headerAnchors = new Map([['anchored', anchor]]);
  const graph = { nodes: [node('fixed', { position: { x: 10, y: 20 } }), node('anchored'), ...Array.from({ length: 254 }, (_, index) => node(`free-${index}`))], edges: [] } as Graph;
  const pending = createWorkflowGridLayout({ pinned, headerAnchors, headerOffset: () => ({ x: 0, y: 0 }) })(graph, { direction: 'down', signal: signal() });
  pinned.clear(); anchor.x = 999; headerAnchors.clear();
  const result = await pending;
  expect(result.find(item => item.id === 'fixed')!.position).toEqual({ x: 10, y: 20 });
  expect(result.find(item => item.id === 'anchored')!.position).toEqual({ x: 100, y: 200 });
});

it('sizes nested expanded groups bottom-up while leaving collapsed descendants untouched', async () => {
  const graph = { nodes: [node('outer', { group: { expanded: true } }), node('inner', { parentId: 'outer', group: { expanded: true } }), node('child', { parentId: 'inner' }), node('closed', { parentId: 'outer', group: { expanded: false } }), node('hidden', { parentId: 'closed', position: { x: 99, y: 77 } })], edges: [] } as Graph;
  const result = await createWorkflowGridLayout()(graph, { direction: 'right', signal: signal() }); const byId = new Map(result.map(item => [item.id, item]));
  expect(byId.has('hidden')).toBe(false); expect(byId.get('inner')!.height).toBeGreaterThan(50); expect(byId.get('outer')!.height).toBeGreaterThan(byId.get('inner')!.height!); expect(byId.get('child')!.position.x).toBeGreaterThan(0);
});

it('reports the original layout error and commits grid fallback through the normal transaction', async () => {
  const state = createGraphState({ nodes: [node('a'), node('b')], edges: [] } as Graph); const failure = new Error('layout failed'); const onError = vi.fn(); const onApplied = vi.fn(); const transaction = vi.fn((commit: () => 'committed' | 'cancelled' | 'proposed') => commit());
  const controller = createWorkflowLayoutController({ state, adapters: { failing: async () => { throw failure }, grid: createWorkflowGridLayout() }, request: () => 'accept', onError, onApplied, transact: transaction });
  expect(await controller.run('failing', { fallback: 'grid' })).toBe('committed'); expect(onError).toHaveBeenCalledWith(failure, 'failing'); expect(onApplied).toHaveBeenCalledWith({ adapter: 'grid', direction: 'down' }); expect(transaction).toHaveBeenCalledOnce(); expect(state.getNode('a')!.position).not.toEqual(state.getNode('b')!.position); controller.dispose(); state.destroy();
});

it('leaves controlled graph unchanged when the fallback proposal is deferred', async () => {
  const state = createGraphState({ nodes: [node('a'), node('b')], edges: [] } as Graph); const before = state.getSnapshot(); const error = vi.fn(); const request = vi.fn(() => 'defer' as const);
  const controller = createWorkflowLayoutController({ state, adapters: { failing: async () => { throw new Error('failed') }, grid: createWorkflowGridLayout() }, request, onError: error });
  expect(await controller.run('failing', { fallback: 'grid' })).toBe('proposed'); expect(state.getSnapshot()).toEqual(before); expect(request).toHaveBeenCalledOnce(); expect(error).toHaveBeenCalledOnce(); controller.dispose(); state.destroy();
});

it('places children below the host-measured group header', async () => {
  const graph = { nodes: [node('g', { group: { expanded: true } }), node('child', { parentId: 'g' })], edges: [] } as Graph;
  const result = await createWorkflowGridLayout({ groupPadding: 16, headerHeight: () => 120 })(graph, { direction: 'down', signal: signal() });
  expect(result.find(item => item.id === 'child')!.position.y).toBeGreaterThanOrEqual(152);
});

it('keeps free children inside the frame when a pinned sibling is outside it', async () => {
  const graph = { nodes: [node('g', { width: 300, height: 300, group: { expanded: true } }), node('fixed', { parentId: 'g', position: { x: -100, y: -200 }, width: 40, height: 40 }), node('free', { parentId: 'g', width: 40, height: 40, origin: [0.5, 0.5] })], edges: [] } as Graph;
  const result = await createWorkflowGridLayout({ pinned: new Set(['fixed']), headerHeight: () => 80 })(graph, { direction: 'down', signal: signal() });
  const fixed = result.find(item => item.id === 'fixed')!; const free = result.find(item => item.id === 'free')!;
  expect(fixed.position).toEqual({ x: -100, y: -200 });
  expect(free.position.x - 20).toBeGreaterThanOrEqual(16);
  expect(free.position.y - 20).toBeGreaterThanOrEqual(112);
});
