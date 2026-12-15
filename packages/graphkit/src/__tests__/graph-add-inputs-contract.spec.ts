import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
type Node = { id: string; data?: { value: number } };
type Edge = {
  id: string;
  source: string;
  target: string;
  data?: { value: number };
};
const graph = () => ({
  nodes: [{ id: 'a', data: { value: 1 } }, { id: 'b' }],
  edges: [] as Edge[],
});
it('supports single, array, and detached updater inputs while retaining parallel edges', () => {
  const state = createGraphState<Node, Edge>(graph());
  const proposals: string[] = [];
  state.subscribeProposals((event) => proposals.push(event.collection));
  state.addNodes({ id: 'c' });
  state.addNodes([{ id: 'd' }]);
  state.addNodes((nodes) => {
    nodes[0]!.data!.value = 99;
    return { id: 'e' };
  });
  state.addEdges({ id: 'ab1', source: 'a', target: 'b' });
  state.addEdges([{ id: 'ab2', source: 'a', target: 'b' }]);
  state.addEdges((edges) => {
    edges[0]!.source = 'changed';
    return { id: 'ab3', source: 'a', target: 'b' };
  });
  expect(state.getNode('a')?.data?.value).toBe(1);
  expect(state.getEdge('ab1')?.source).toBe('a');
  expect(state.getSnapshot().edges.map((edge) => edge.id)).toEqual([
    'ab1',
    'ab2',
    'ab3',
  ]);
  expect(proposals).toEqual([
    'nodes',
    'nodes',
    'nodes',
    'edges',
    'edges',
    'edges',
  ]);
  state.destroy();
});
it('retains controlled ownership, atomic validation and reentrant updater protection', () => {
  let state!: ReturnType<typeof createGraphState<Node, Edge>>;
  const proposals: string[] = [];
  state = createGraphState<Node, Edge>(graph(), {
    controlled: { nodes: true, edges: true },
    validate: (snapshot) => {
      if (snapshot.nodes.some((n) => n.id === 'invalid'))
        throw new Error('host validation');
    },
  });
  state.subscribeProposals((event) => proposals.push(event.collection));
  state.addNodes({ id: 'new' });
  state.addEdges({ id: 'edge', source: 'a', target: 'b' });
  expect(proposals).toEqual(['nodes', 'edges']);
  expect(state.getSnapshot()).toEqual(graph());
  expect(() => state.addNodes([{ id: 'valid' }, { id: 'invalid' }])).toThrow(
    'host validation',
  );
  expect(state.getNode('valid')).toBeUndefined();
  expect(() =>
    state.addEdges((edges) => {
      state.sync({ ...graph(), nodes: [{ id: 'newer' }] });
      return edges;
    }),
  ).toThrow(/changed during batch/i);
  expect(state.getNode('newer')).toBeDefined();
  state.destroy();
});
