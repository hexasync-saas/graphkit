import { expect, it, vi } from 'vitest';
import { searchCanvasGraphNodes } from '../canvas-search-text.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';
import type { GraphState } from '../graph-state.js';

it('uses a detached host snapshot when its state has no private node capability', () => {
  const node: WorkflowCanvasNode = { id: 'a', label: 'Fallback', position: { x: 0, y: 0 }, cardLook: { title: 'Invoice' }, data: { nested: { value: 1 } } };
  const getSnapshot = vi.fn(() => ({ nodes: [node], edges: [] as WorkflowCanvasEdge[] }));
  const host = { getSnapshot } as unknown as GraphState<WorkflowCanvasNode, WorkflowCanvasEdge>;
  const found = searchCanvasGraphNodes(host, 'Invoice');
  expect(found.map(item => item.id)).toEqual(['a']); expect(getSnapshot).toHaveBeenCalledOnce();
  (found[0]!.data as { nested: { value: number } }).nested.value = 2;
  expect((node.data as { nested: { value: number } }).nested.value).toBe(1);
});

it('never exposes committed data through runtime text coercion', async () => {
  const { createGraphState } = await import('../graph-state.js');
  let captured: { map: Map<string, number> } | undefined;
  const title = { map: new Map([['x', 1]]), toString() { captured = this; this.map.set('x', 99); return 'found'; } };
  const node = { id: 'a', label: 'A', position: { x: 0, y: 0 }, cardLook: { title } } as unknown as WorkflowCanvasNode;
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [node], edges: [] });
  try {
    expect(searchCanvasGraphNodes(state, 'found').map(item => item.id)).toEqual(['a']);
    expect(captured?.map.get('x')).toBe(99);
    const snapshot = state.getSnapshot().nodes[0]!;
    expect(((snapshot.cardLook!.title as unknown as typeof title).map).get('x')).toBe(1);
  } finally { state.destroy(); }
});

it('uses a detached snapshot for primitive text and inherited accessors', async () => {
  const { createGraphState } = await import('../graph-state.js');
  const node: WorkflowCanvasNode = { id: 'a', label: 'A', position: { x: 0, y: 0 }, cardLook: { title: 'Invoice' } };
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [node], edges: [] });
  const readNodes = state.getNodes!; const snapshot = vi.fn(() => readNodes()); state.getNodes = snapshot;
  try {
    expect(searchCanvasGraphNodes(state, 'Invoice').map(item => item.id)).toEqual(['a']);
    expect(snapshot).toHaveBeenCalledOnce();
    Object.defineProperty(Object.prototype, 'subtitle', { configurable: true, get() { return 'Inherited'; } });
    expect(searchCanvasGraphNodes(state, 'Inherited').map(item => item.id)).toEqual(['a']);
    expect(snapshot).toHaveBeenCalledTimes(2);
  } finally { Reflect.deleteProperty(Object.prototype, 'subtitle'); state.getNodes = readNodes; state.destroy(); }
});

it('uses a detached snapshot for a runtime non-string id with custom conversion', async () => {
  const { createGraphState } = await import('../graph-state.js');
  const id = { map: new Map([['x', 1]]), toLowerCase() { this.map.set('x', 99); return 'find'; } };
  const node = { id, label: 'A', position: { x: 0, y: 0 } } as unknown as WorkflowCanvasNode;
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [node], edges: [] });
  try {
    expect(searchCanvasGraphNodes(state, 'find')).toHaveLength(1);
    expect(((state.getSnapshot().nodes[0]!.id as unknown as typeof id).map).get('x')).toBe(1);
  } finally { state.destroy(); }
});

it('searches detached node snapshots without cloning unrelated edges', async () => {
  const { createGraphState } = await import('../graph-state.js');
  class HostValue { value = 1; }
  let edgeReads = 0;
  const edgeData = new Proxy(new HostValue(), { getPrototypeOf(target) { edgeReads++; return Reflect.getPrototypeOf(target); } });
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'a', label: 'Invoice', position: { x: 0, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'a', data: edgeData }] });
  try {
    edgeReads = 0;
    expect(searchCanvasGraphNodes(state, 'Invoice').map(node => node.id)).toEqual(['a']);
    expect(edgeReads).toBe(0);
  } finally { state.destroy(); }
});
