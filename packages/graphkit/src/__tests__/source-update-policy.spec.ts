import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceUpdatePolicy } from '../source-update-policy.js';

type Node = { id: string; label?: string; data?: { x?: number; y?: number } };
type Edge = { id: string; source: string; target: string; data?: { x?: number; y?: number } };
type Internal = Node & { internals: { x: number } };
const make = () => ({ nodes: [{ id: 'a', data: { x: 1 } }, { id: 'b' }] as Node[], edges: [{ id: 'e', source: 'a', target: 'b', data: { x: 1 } }] as Edge[] });

it('returns missing and unresolved without invoking callbacks or issuing proposals', () => {
  const change = vi.fn(); const state = createGraphState<Node, Edge>(make(), { onChange: change });
  const policy = createWorkflowSourceUpdatePolicy(state);
  const callback = vi.fn();
  expect(policy.updateNode('missing', callback)).toBe('not-found');
  expect(policy.updateNode('a', callback)).toBe('unresolved');
  expect(policy.updateEdge('missing', callback)).toBe('not-found');
  expect(callback).not.toHaveBeenCalled(); expect(change).not.toHaveBeenCalled();
  state.destroy(); expect(() => policy.updateEdge('missing', callback)).toThrow();
});

it('supplies detached host internal node and supports node and edge merge and replace', () => {
  const state = createGraphState<Node, Edge>(make());
  const internal: Internal = { id: 'a', data: { x: 1 }, internals: { x: 7 } };
  const policy = createWorkflowSourceUpdatePolicy<Node, Edge, Internal>(state, { getInternalNode: () => internal });
  expect(policy.updateNode('a', node => { node.internals.x = 42; return { label: 'seen' }; })).toBe('committed');
  expect(internal.internals.x).toBe(7);
  expect(state.getNode('a')).toMatchObject({ label: 'seen', data: { x: 1 } });
  policy.updateNodeData('a', node => ({ y: node.internals.x }));
  expect(state.getNode('a')?.data).toEqual({ x: 1, y: 7 });
  policy.updateNodeData('a', { y: 8 }, { replace: true });
  expect(state.getNode('a')?.data).toEqual({ y: 8 });
  policy.updateNode('a', { id: 'a', label: 'replacement' }, { replace: true });
  expect(state.getNode('a')).toEqual({ id: 'a', label: 'replacement' });
  policy.updateEdgeData('e', edge => ({ y: edge.data?.x }));
  expect(state.getEdge('e')?.data).toEqual({ x: 1, y: 1 });
  policy.updateEdge('e', { id: 'e', source: 'b', target: 'a' }, { replace: true });
  expect(state.getEdge('e')).toEqual({ id: 'e', source: 'b', target: 'a' });
});

it('keeps controlled changes as proposals and rejects reentrant callbacks and resolvers', () => {
  const state = createGraphState<Node, Edge>(make(), { controlled: { nodes: true, edges: true } });
  const proposals = vi.fn(); state.subscribeProposals(proposals);
  const policy = createWorkflowSourceUpdatePolicy<Node, Edge, Internal>(state, { getInternalNode: id => ({ id, internals: { x: 1 } }) });
  expect(policy.updateNode('a', { label: 'pending' })).toBe('proposed');
  expect(policy.updateEdgeData('e', { y: 2 })).toBe('proposed');
  expect(state.getNode('a')?.label).toBeUndefined(); expect(state.getEdge('e')?.data).toEqual({ x: 1 });
  expect(proposals).toHaveBeenCalledTimes(2);
  expect(() => policy.updateNode('a', () => { state.sync({ ...make(), nodes: [{ id: 'a', label: 'new' }] }); return { label: 'stale' }; })).toThrow('changed during update');
  expect(state.getNode('a')?.label).toBe('new');
  const bad = createWorkflowSourceUpdatePolicy(state, { getInternalNode: () => { state.sync(make()); return { id: 'a' }; } });
  expect(() => bad.updateNode('a', { label: 'stale' })).toThrow('changed during internal node resolution');
});

it('uses source object spread for non-plain data merges and preserves replacement values', () => {
  class HostData { value = 5; }
  type FlexibleEdge = { id: string; source: string; target: string; data?: unknown };
  const state = createGraphState<Node, FlexibleEdge>({ nodes: make().nodes, edges: [{ id: 'e', source: 'a', target: 'b', data: null }] });
  const policy = createWorkflowSourceUpdatePolicy(state);
  expect(policy.updateEdgeData('e', ['x', 'y'])).toBe('committed');
  expect(state.getEdge('e')?.data).toEqual({ 0: 'x', 1: 'y' });
  policy.updateEdgeData('e', 'abc');
  expect(state.getEdge('e')?.data).toEqual({ 0: 'a', 1: 'b', 2: 'c' });
  policy.updateEdgeData('e', null);
  expect(state.getEdge('e')?.data).toEqual({ 0: 'a', 1: 'b', 2: 'c' });
  policy.updateEdgeData('e', 42);
  expect(state.getEdge('e')?.data).toEqual({ 0: 'a', 1: 'b', 2: 'c' });
  policy.updateEdgeData('e', new Map([['ignored', 1]]));
  expect(state.getEdge('e')?.data).toEqual({ 0: 'a', 1: 'b', 2: 'c' });
  policy.updateEdgeData('e', new HostData());
  expect(state.getEdge('e')?.data).toEqual({ 0: 'a', 1: 'b', 2: 'c', value: 5 });
  policy.updateEdgeData('e', ['p', 'q'], { replace: true });
  expect(state.getEdge('e')?.data).toEqual(['p', 'q']);
  policy.updateEdgeData('e', null, { replace: true });
  expect(state.getEdge('e')?.data).toBeNull();
  policy.updateEdgeData('e', 42, { replace: true });
  expect(state.getEdge('e')?.data).toBe(42);
  policy.updateEdgeData('e', new Map([['key', 'value']]), { replace: true });
  expect(state.getEdge('e')?.data).toEqual(new Map([['key', 'value']]));
  policy.updateEdgeData('e', { next: 1 });
  expect(state.getEdge('e')?.data).toEqual({ next: 1 });
  const instance = new HostData();
  policy.updateEdgeData('e', instance, { replace: true });
  expect(state.getEdge('e')?.data).toBe(instance);
  policy.updateEdgeData('e', { extra: true });
  expect(state.getEdge('e')?.data).toEqual({ value: 5, extra: true });
  expect(() => state.updateEdgeData('e', [] as never)).toThrow();
});

it('reports cancellation, synchronous controlled acceptance, no-op and indeterminate host changes', () => {
  const cancelled = createGraphState<Node, Edge>(make(), { onChange: () => false });
  expect(createWorkflowSourceUpdatePolicy(cancelled).updateEdgeData('e', { y: 2 })).toBe('cancelled');
  const controlled = createGraphState<Node, Edge>(make(), { controlled: { edges: true }, onChange: snapshot => { controlled.sync(snapshot); } });
  const policy = createWorkflowSourceUpdatePolicy(controlled);
  expect(policy.updateEdgeData('e', { y: 2 })).toBe('committed');
  expect(policy.updateEdgeData('e', { y: 2 })).toBe('unchanged');
  const changed = createGraphState<Node, Edge>(make(), { controlled: { edges: true }, onChange: () => {
    changed.sync({ ...make(), edges: [{ id: 'e', source: 'b', target: 'a' }] }); return false;
  } });
  expect(createWorkflowSourceUpdatePolicy(changed).updateEdgeData('e', { y: 2 })).toBe('indeterminate');
});
