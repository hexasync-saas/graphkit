import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceSetReconnect } from '../source-set-reconnect.js';

type Node = { id: string; position: { x: number; y: number }; data?: { x: number } };
type Edge = { id: string; source: string; target: string; label?: string; sourceHandle?: string | null; targetHandle?: string | null };
const graph = () => ({ nodes: [{ id: 'a', position: { x: 0, y: 0 }, data: { x: 1 } }, { id: 'b', position: { x: 1, y: 0 } }] as Node[], edges: [{ id: 'e', source: 'a', target: 'b', label: 'stored' }, { id: 'p', source: 'a', target: 'b' }] as Edge[] });

it('retains explicit parallel/dangling edges, applies connection defaults and reports bad input', () => {
  const state = createGraphState<Node, Edge>(graph());
  const policy = createWorkflowSourceSetReconnect(state, { defaultEdgeOptions: { label: 'default' }, isNodeResolved: () => true, isValidConnection: edge => edge.source !== 'b' });
  const result = policy.setEdges([{ id: 'e', source: 'a', target: 'b' }, { id: 'p', source: 'a', target: 'b' }, { id: 'dangling', source: 'b', target: 'missing' }, { source: 'a', target: 'missing' }, { source: 'b', target: 'a' }, { source: '', target: 'a' }]);
  expect(result).toEqual({ status: 'committed', rejected: [{ index: 4, reason: 'invalid-connection' }, { index: 5, reason: 'invalid-edge' }] });
  expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['e', 'p', 'dangling', 'xy-edge__a-missing']);
  expect(state.getEdge('xy-edge__a-missing')?.label).toBe('default');
});

it('keeps the graph when IDs collide, permits empty sets and detaches updaters', () => {
  const state = createGraphState<Node, Edge>(graph()); const policy = createWorkflowSourceSetReconnect(state);
  expect(policy.setNodes([{ id: 'x', position: { x: 0, y: 0 } }, { id: 'x', position: { x: 1, y: 0 } }])).toEqual({ status: 'invalid', rejected: [{ index: 1, reason: 'duplicate-id' }] });
  expect(state.getSnapshot()).toEqual(graph());
  expect(policy.setNodes(nodes => { nodes[0]!.data!.x = 99; return []; }).status).toBe('committed');
  expect(state.getSnapshot().nodes).toEqual([]);
  expect(policy.setEdges([]).status).toBe('committed');
});

it('uses host old-edge metadata and preserves index and explicit parallel endpoints on reconnect', () => {
  const state = createGraphState<Node, Edge>(graph()); const policy = createWorkflowSourceSetReconnect(state);
  expect(policy.reconnectEdge({ id: 'e', source: 'a', target: 'b', label: 'host' }, { source: 'a', target: 'b' }, false).status).toBe('committed');
  expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['e', 'p']);
  expect(state.getEdge('e')?.label).toBe('host');
  expect(policy.reconnectEdge({ id: 'e', source: 'a', target: 'b' }, { source: 'b', target: 'missing' }).status).toBe('committed');
  expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['xy-edge__b-missing', 'p']);
});

it('handles controlled defer, rejection, synchronous host sync, and resolver absence', () => {
  const controlled = createGraphState<Node, Edge>(graph(), { controlled: { edges: true } });
  const policy = createWorkflowSourceSetReconnect(controlled);
  expect(policy.setEdges([]).status).toBe('proposed'); expect(controlled.getSnapshot().edges).toHaveLength(2);
  const veto = createGraphState<Node, Edge>(graph(), { onChange: () => false });
  expect(createWorkflowSourceSetReconnect(veto).setEdges([]).status).toBe('cancelled');
  const sync = createGraphState<Node, Edge>(graph(), { controlled: { edges: true }, onChange: next => { sync.sync(next); } });
  expect(createWorkflowSourceSetReconnect(sync).setEdges([]).status).toBe('committed');
  expect(createWorkflowSourceSetReconnect(controlled, { isValidConnection: () => true }).setEdges(graph().edges).status).toBe('unresolved');
});

it('rejects reentrant validators without committing stale input', () => {
  const state = createGraphState<Node, Edge>(graph());
  const policy = createWorkflowSourceSetReconnect(state, { isNodeResolved: () => true, isValidConnection: () => { state.sync({ ...graph(), edges: [] }); return true; } });
  expect(() => policy.setEdges(graph().edges)).toThrow('Graph changed');
  expect(state.getSnapshot().edges).toEqual([]);
});

it('isolates host updater and validator snapshots from committed records', () => {
  const state = createGraphState<Node, Edge>(graph(), { controlled: { nodes: true } });
  const policy = createWorkflowSourceSetReconnect(state, { isNodeResolved: () => true, isValidConnection: edge => {
    (edge as Edge).label = 'mutated-validator'; return true;
  } });
  expect(policy.setNodes(nodes => { nodes[0]!.data!.x = 55; nodes.push({ id: 'c', position: { x: 0, y: 0 } }); return nodes; }).status).toBe('proposed');
  expect(state.getNode('a')?.data?.x).toBe(1);
  expect(policy.setEdges([{ id: 'new', source: 'a', target: 'b', label: 'original' }]).status).toBe('committed');
  expect(state.getEdge('new')?.label).toBe('original');
});

it('reports existing but unresolved endpoints before validation and allows retry when measured', () => {
  const before = graph(); const state = createGraphState<Node, Edge>(before); let ready = false;
  const validate = vi.fn(() => false); const policy = createWorkflowSourceSetReconnect(state, { isNodeResolved: id => id !== 'b' || ready, isValidConnection: validate });
  expect(policy.setEdges(before.edges)).toEqual({ status: 'unresolved', rejected: [] });
  expect(policy.reconnectEdge(before.edges[0]!, { source: 'b', target: 'a' }, false)).toEqual({ status: 'unresolved', rejected: [] });
  expect(validate).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before);
  ready = true; expect(policy.reconnectEdge(before.edges[0]!, { source: 'b', target: 'a' }, false).status).toBe('invalid');
  expect(validate).toHaveBeenCalledOnce(); expect(state.getSnapshot()).toEqual(before); state.destroy();
});
it('keeps dangling-edge source semantics when internal geometry is unresolved', () => {
  const before = { ...graph(), edges: [] as Edge[] }; const state = createGraphState<Node, Edge>(before); const validate = vi.fn(() => false);
  const policy = createWorkflowSourceSetReconnect(state, { isNodeResolved: () => false, isValidConnection: validate });
  expect(policy.setEdges([{ id: 'dangling', source: 'a', target: 'missing' }]).status).toBe('committed');
  expect(validate).not.toHaveBeenCalled(); expect(state.getEdge('dangling')).toMatchObject({ source: 'a', target: 'missing' }); state.destroy();
});
