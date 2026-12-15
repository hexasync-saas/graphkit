import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';

type Node = { id: string };
type Edge = {
  id: string;
  source: string;
  target: string;
  deletable?: boolean;
  data?: { n: number };
};
const graph = () => ({
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [
    { id: 'edge-one', source: 'a', target: 'b', data: { n: 1 } },
    { id: 'locked', source: 'b', target: 'a', deletable: false },
    { id: 'force', source: 'a', target: 'b', deletable: true },
  ],
});
const make = () => createGraphState<Node, Edge>(graph());
it.each(
  (
    [
      'edge-one',
      { id: 'edge-one' },
      ['edge-one'],
      [{ id: 'edge-one' }],
      ['missing', { id: 'edge-one' }],
    ] as const
  ).map((value) => [value] as const),
)('supports single or plural edge reference %j', (input) => {
  const state = make();
  const events: string[] = [];
  state.subscribeProposals((event) => events.push(event.collection));
  state.removeEdges(input);
  expect(state.getEdge('edge-one')).toBeUndefined();
  expect(state.getEdge('locked')).toBeDefined();
  expect(events).toEqual(['edges']);
  state.destroy();
});
it('uses detached updater input, explicit edge overrides, and dynamic default deletability', () => {
  let fallback = false;
  const state = createGraphState<Node, Edge>(graph(), {
    defaultEdgeDeletable: () => fallback,
  });
  state.removeEdges((edges) => {
    edges[0]!.data!.n = 9;
    return ['edge-one', 'force', 'locked'];
  });
  expect(state.getEdge('edge-one')?.data?.n).toBe(1);
  expect(state.getEdge('locked')).toBeDefined();
  expect(state.getEdge('force')).toBeUndefined();
  fallback = true;
  state.removeEdges({ id: 'edge-one' });
  expect(state.getEdge('edge-one')).toBeUndefined();
  state.destroy();
});
it('preserves newer reentrant graph state and rejects invalid or throwing updaters without proposals', () => {
  const state = make();
  const proposals: string[] = [];
  state.subscribeProposals((e) => proposals.push(e.collection));
  expect(() =>
    state.removeEdges((edges) => {
      edges[0]!.data!.n = 9;
      state.updateEdge('force', { data: { n: 3 } });
      return 'edge-one';
    }),
  ).toThrow(/changed.*removal/i);
  expect(state.getEdge('edge-one')?.data?.n).toBe(1);
  expect(state.getEdge('force')?.data?.n).toBe(3);
  proposals.length = 0;
  for (const value of [null, undefined, 42, {}, [null], [{ id: 1 }]])
    expect(() => state.removeEdges(value as never)).toThrow(TypeError);
  const failure = new Error('updater failed');
  expect(() =>
    state.removeEdges(() => {
      throw failure;
    }),
  ).toThrow(failure);
  expect(proposals).toEqual([]);
  state.destroy();
});
it('reports controlled proposal without committing until host sync', () => {
  const state = createGraphState<Node, Edge>(graph(), {
    controlled: { edges: true },
  });
  const events: string[] = [];
  state.subscribeProposals((event) => events.push(event.collection));
  state.removeEdges(() => ({ id: 'edge-one' }));
  expect(events).toEqual(['edges']);
  expect(state.getSnapshot()).toEqual(graph());
  state.destroy();
});

it('does not commit a stale removal when the host default reenters and changes the graph', () => {
  let state!: ReturnType<typeof createGraphState<Node, Edge>>;
  let pending = true;
  state = createGraphState<Node, Edge>(graph(), {
    defaultEdgeDeletable: () => {
      if (pending) {
        pending = false;
        state.addNode({ id: 'newer' });
      }
      return true;
    },
  });
  expect(() => state.removeEdges('edge-one')).toThrow(/changed.*removal/i);
  expect(state.getNode('newer')).toBeDefined();
  expect(state.getEdge('edge-one')).toBeDefined();
  state.destroy();
});
