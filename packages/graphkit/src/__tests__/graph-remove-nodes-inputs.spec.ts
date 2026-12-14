import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';

type Node = {
  id: string;
  parentId?: string;
  deletable?: boolean;
  data?: { value: number };
};
type Edge = { id: string; source: string; target: string; deletable?: boolean };
const graph = () => ({
  nodes: [
    { id: 'parent', data: { value: 1 } },
    { id: 'child', parentId: 'parent', deletable: false },
    { id: 'other' },
  ],
  edges: [
    { id: 'link', source: 'parent', target: 'other' },
    { id: 'locked', source: 'child', target: 'other', deletable: false },
  ],
});
const make = () => createGraphState<Node, Edge>(graph());

it.each(
  (
    [
      'parent',
      { id: 'parent' },
      ['parent'],
      [{ id: 'parent' }],
      ['missing', { id: 'parent' }],
    ] as const
  ).map((input) => [input] as const),
)('accepts ID, object and array node inputs: %j', (input) => {
  const state = make();
  const proposals: string[] = [];
  state.subscribeProposals((proposal) => proposals.push(proposal.collection));
  state.removeNodes(input);
  expect(state.getNode('parent')).toBeUndefined();
  expect(state.getNode('child')).toBeDefined();
  expect(state.getEdge('link')).toBeUndefined();
  expect(state.getEdge('locked')).toBeDefined();
  expect(proposals).toEqual(['edges', 'nodes']);
  state.destroy();
});

it('passes a detached snapshot to updater inputs and respects explicit cascade options', () => {
  const state = make();
  state.removeNodes(
    (nodes) => {
      nodes[0]!.data!.value = 99;
      nodes[2]!.data = { value: 77 };
      return [{ id: 'parent' }];
    },
    { removeChildren: true, removeConnectedEdges: false },
  );
  expect(state.getNode('parent')).toBeUndefined();
  expect(state.getNode('child')).toBeUndefined();
  expect(state.getNode('other')).not.toHaveProperty('data');
  expect(state.getEdge('link')).toBeDefined();
  state.destroy();
});

it('discards updater results after a reentrant graph change and preserves the newer committed graph', () => {
  const state = make();
  expect(() =>
    state.removeNodes((nodes) => {
      nodes[0]!.data!.value = 999;
      state.updateNode('other', { data: { value: 7 } });
      return 'parent';
    }),
  ).toThrow(/changed.*removal/i);
  expect(state.getNode('parent')?.data?.value).toBe(1);
  expect(state.getNode('other')?.data?.value).toBe(7);
  expect(state.getEdge('link')).toBeDefined();
  state.destroy();
});

it('emits edge and node proposals while preserving separately controlled graph collections', () => {
  const state = createGraphState<Node, Edge>(graph(), {
    controlled: { nodes: true, edges: true },
  });
  const proposals: string[] = [];
  state.subscribeProposals((proposal) => proposals.push(proposal.collection));
  state.removeNodes((nodes) => nodes.filter((node) => node.id === 'parent'));
  expect(proposals).toEqual(['edges', 'nodes']);
  expect(state.getSnapshot()).toEqual(graph());
  state.destroy();
});

it('rejects malformed inputs and propagates updater failures without graph changes or proposals', () => {
  const state = make();
  const before = state.getSnapshot();
  const proposals: string[] = [];
  state.subscribeProposals((p) => proposals.push(p.collection));
  for (const input of [null, undefined, 42, {}, [null], [{ id: 1 }]]) {
    expect(() => state.removeNodes(input as never)).toThrow(TypeError);
  }
  const failure = new Error('host updater failed');
  expect(() =>
    state.removeNodes(() => {
      throw failure;
    }),
  ).toThrow(failure);
  expect(state.getSnapshot()).toEqual(before);
  expect(proposals).toEqual([]);
  state.destroy();
});

it('rejects an updater result if the callback destroys the state', () => {
  const state = make();
  expect(() =>
    state.removeNodes(() => {
      state.destroy();
      return 'parent';
    }),
  ).toThrow(/destroyed/i);
});
