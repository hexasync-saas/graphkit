import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
type Node = { id: string; parentId?: string; deletable?: boolean };
type Edge = { id: string; source: string; target: string; deletable?: boolean };
const graph = () => ({
  nodes: [
    { id: 'parent' },
    { id: 'child', parentId: 'parent' },
    { id: 'locked', parentId: 'parent', deletable: false },
    { id: 'other' },
  ],
  edges: [
    { id: 'link', source: 'child', target: 'other' },
    { id: 'protected', source: 'parent', target: 'other', deletable: false },
  ],
});
it('accepts object references, resolves committed records and emits existing deletion and proposal order', async () => {
  const state = createGraphState<Node, Edge>(graph());
  const events: string[] = [];
  state.subscribeDeletion((event) => events.push(`delete:${event.type}`));
  state.subscribeProposals((event) =>
    events.push(`proposal:${event.collection}`),
  );
  const result = await state.deleteElements({
    nodes: [{ id: 'parent' }],
    edges: [{ id: 'link' }],
  });
  expect(result.status).toBe('committed');
  expect(result.nodes.map((n) => n.id)).toEqual(['parent', 'child']);
  expect(result.edges.map((e) => e.id)).toEqual(['link']);
  expect(events).toEqual([
    'delete:edges',
    'delete:nodes',
    'delete:delete',
    'proposal:nodes',
    'proposal:edges',
  ]);
  expect(state.getNode('locked')).toBeDefined();
  expect(state.getEdge('protected')).toBeDefined();
  state.destroy();
});
it('keeps controlled mixed-ID/object requests as proposals until host synchronization', async () => {
  const state = createGraphState<Node, Edge>(graph(), {
    controlled: { nodes: true, edges: true },
  });
  const result = await state.deleteElements({
    nodes: [{ id: 'parent' }, 'missing'],
    edges: [{ id: 'link' }],
  });
  expect(result.status).toBe('proposed');
  expect(result.nodes).toEqual([]);
  expect(result.proposed.nodes.map((n) => n.id)).toEqual(['parent', 'child']);
  expect(state.getSnapshot()).toEqual(graph());
  state.destroy();
});
it('rejects malformed references without invoking delete hooks, events or changes', async () => {
  let calls = 0;
  const state = createGraphState<Node, Edge>(graph(), {
    onBeforeDelete: () => {
      calls++;
      return true;
    },
  });
  const events: string[] = [];
  state.subscribeDeletion((e) => events.push(e.type));
  for (const selection of [
    { nodes: [null] },
    { edges: [{ id: 42 }] },
    { nodes: 'parent' },
  ])
    await expect(state.deleteElements(selection as never)).rejects.toThrow(
      TypeError,
    );
  expect(calls).toBe(0);
  expect(events).toEqual([]);
  expect(state.getSnapshot()).toEqual(graph());
  state.destroy();
});

it('rejects stale deletion when the host default policy changes the graph after the async hook', async () => {
  let state!: ReturnType<typeof createGraphState<Node, Edge>>;
  let calls = 0;
  state = createGraphState<Node, Edge>(graph(), {
    defaultEdgeDeletable: () => {
      calls++;
      if (calls === 2) state.addNode({ id: 'newer' });
      return true;
    },
    onBeforeDelete: async () => true,
  });
  await expect(
    state.deleteElements({ edges: [{ id: 'link' }] }),
  ).rejects.toThrow(/changed while deletion/i);
  expect(state.getNode('newer')).toBeDefined();
  expect(state.getEdge('link')).toBeDefined();
  state.destroy();
});

it('orders incident edges before explicit edges through async hook, events and committed result', async () => {
  const initial = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'explicit', source: 'b', target: 'c' }, { id: 'incident', source: 'a', target: 'b' }] };
  const seen: string[][] = []; const events: string[] = [];
  const state = createGraphState<Node, Edge>(initial, { onBeforeDelete: async selection => { seen.push(selection.edges.map(edge => edge.id)); await Promise.resolve(); return selection; } });
  state.subscribeDeletion(event => { events.push(event.type); expect(event.selection.edges.map(edge => edge.id)).toEqual(['incident', 'explicit']); expect(state.getSnapshot()).toEqual(initial); });
  const result = await state.deleteElements({ nodes: ['a'], edges: ['explicit'] });
  expect(seen).toEqual([['incident', 'explicit']]); expect(events).toEqual(['edges', 'nodes', 'delete']);
  expect(result.edges.map(edge => edge.id)).toEqual(['incident', 'explicit']); state.destroy();
});
