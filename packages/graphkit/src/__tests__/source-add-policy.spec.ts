import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceAddPolicy } from '../source-add-policy.js';

type Node = { id: string; position: { x: number; y: number } };
type Edge = { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; label?: string };
const nodes: Node[] = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 1, y: 1 } }];

it('filters invalid nodes with explicit outcomes and avoids empty proposals', () => {
  const onChange = vi.fn();
  const state = createGraphState<Node, Edge>({ nodes, edges: [] }, { onChange });
  const policy = createWorkflowSourceAddPolicy(state);
  expect(policy.addNodes([{ id: 'bad' } as Node, nodes[0]!, { id: 'c', position: { x: 2, y: 2 } }])).toEqual({
    proposed: 1, status: 'committed', rejected: [{ index: 0, reason: 'invalid-node' }, { index: 1, reason: 'duplicate-id' }],
  });
  expect(policy.addNodes({ id: 'bad' } as Node).proposed).toBe(0);
  expect(onChange).toHaveBeenCalledTimes(1);
});

it('applies defaults and endpoint dedup only to connections and reports ID collisions', () => {
  const existing: Edge = { id: 'ab', source: 'a', target: 'b' };
  const state = createGraphState<Node, Edge>({ nodes, edges: [existing] });
  const policy = createWorkflowSourceAddPolicy(state, { defaultEdgeOptions: { label: 'default' } });
  expect(policy.addEdges([
    { id: 'parallel', source: 'a', target: 'b' },
    { source: 'a', target: 'b', sourceHandle: null },
    { source: 'b', target: 'a' },
    { source: 'b', target: 'a' },
    { id: 'ab', source: 'b', target: 'a' },
    { source: '', target: 'a' },
  ])).toEqual({ proposed: 2, status: 'committed', rejected: [
    { index: 1, reason: 'duplicate-connection' }, { index: 3, reason: 'duplicate-id' },
    { index: 4, reason: 'duplicate-id' }, { index: 5, reason: 'invalid-edge' },
  ] });
  expect(state.getEdge('parallel')?.label).toBeUndefined();
  expect(state.getEdge('xy-edge__b-a')?.label).toBe('default');
  state.addEdges({ id: 'local-parallel', source: 'a', target: 'b' });
  expect(state.getSnapshot().edges).toHaveLength(4);
});

it('validates only when both nodes exist and passes detached input', () => {
  const state = createGraphState<Node, Edge>({ nodes, edges: [] });
  const validate = vi.fn((edge: Readonly<Edge>) => edge.source !== 'a');
  const policy = createWorkflowSourceAddPolicy(state, { isValidConnection: validate });
  expect(policy.addEdges([{ id: 'bad', source: 'a', target: 'b' }, { id: 'dangling', source: 'a', target: 'missing' }])).toEqual({
    proposed: 1, status: 'committed', rejected: [{ index: 0, reason: 'invalid-connection' }],
  });
  expect(validate).toHaveBeenCalledTimes(1);
  expect(state.getEdge('dangling')).toBeDefined();
});

it('issues controlled proposals without committing and rejects stale reentrant preparation', () => {
  const state = createGraphState<Node, Edge>({ nodes, edges: [] }, { controlled: { edges: true } });
  const proposals: string[] = [];
  state.subscribeProposals(event => proposals.push(event.collection));
  const policy = createWorkflowSourceAddPolicy(state);
  expect(policy.addEdges([{ id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b' }])).toEqual({ proposed: 2, status: 'proposed', rejected: [] });
  expect(proposals).toEqual(['edges']);
  expect(state.getSnapshot().edges).toEqual([]);
  expect(() => policy.addNodes(current => {
    current[0]!.position.x = 999;
    state.addNodes({ id: 'nested', position: { x: 0, y: 0 } });
    return { id: 'stale', position: { x: 0, y: 0 } };
  })).toThrow('Graph changed during source add preparation');
  expect(state.getNode('a')?.position.x).toBe(0);
  expect(state.getNode('stale')).toBeUndefined();
  expect(state.getNode('nested')).toBeDefined();
});

it('propagates validator errors and honors a cancelled graph proposal', () => {
  const state = createGraphState<Node, Edge>({ nodes, edges: [] }, { onChange: () => false });
  const failing = createWorkflowSourceAddPolicy(state, { isValidConnection: () => { throw new Error('host validation'); } });
  expect(() => failing.addEdges({ source: 'a', target: 'b' })).toThrow('host validation');
  const policy = createWorkflowSourceAddPolicy(state);
  expect(policy.addEdges({ source: 'a', target: 'b' })).toEqual({ proposed: 1, status: 'cancelled', rejected: [] });
  expect(state.getSnapshot().edges).toEqual([]);
});

it('observes synchronous controlled acceptance and partial acceptance', () => {
  let count = 0;
  const state = createGraphState<Node, Edge>({ nodes, edges: [] }, {
    controlled: { edges: true },
    onChange: snapshot => {
      count++;
      state.sync({ ...snapshot, edges: count === 1 ? snapshot.edges : snapshot.edges.slice(0, -1) });
    },
  });
  const policy = createWorkflowSourceAddPolicy(state);
  expect(policy.addEdges({ id: 'first', source: 'a', target: 'b' }).status).toBe('committed');
  expect(policy.addEdges([{ id: 'second', source: 'a', target: 'b' }, { id: 'third', source: 'b', target: 'a' }]).status).toBe('partial');
});

it('lets hosts query matching endpoint and handle connections without changing the graph', async () => {
  const { connectionExists } = await import('../source-add-policy.js');
  const edges = [{ id: 'one', source: 'a', target: 'b', sourceHandle: null, targetHandle: '' }, { id: 'two', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }];
  expect(connectionExists({ source: 'a', target: 'b' }, edges)).toBe(true);
  expect(connectionExists({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }, edges)).toBe(true);
  expect(connectionExists({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'other' }, edges)).toBe(false);
  expect(connectionExists({ source: 'b', target: 'a' }, edges)).toBe(false); expect(edges).toHaveLength(2);
});
