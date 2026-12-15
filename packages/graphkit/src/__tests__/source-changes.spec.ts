import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowSourceChanges, type SourceNodeChange } from '../source-changes.js';

type Node = { id: string; position?: { x: number; y: number }; data?: unknown; measured?: { width: number; height: number }; width?: number; height?: number; resizing?: boolean; dragging?: boolean; selected?: boolean };
type Edge = { id: string; source: string; target: string; data?: unknown; selected?: boolean };
const graph = () => ({ nodes: [{ id: 'a', data: { one: 1 }, position: { x: 1, y: 2 } }, { id: 'b' }] as Node[], edges: [{ id: 'e', source: 'a', target: 'b', data: { one: 1 } }] as Edge[] });

it('applies data, dimensions and optional position in source order', () => {
  const state = createGraphState<Node, Edge>(graph()); const policy = createWorkflowSourceChanges(state);
  policy.applyNodeChanges([
    { type: 'data', id: 'a', data: { two: 2 } },
    { type: 'position', id: 'a', dragging: true },
    { type: 'dimensions', id: 'a', dimensions: { width: 10, height: 20 }, setAttributes: 'width', resizing: true },
    { type: 'dimensions', id: 'a', resizing: false },
    { type: 'select', id: 'missing', selected: true },
  ]);
  expect(state.getNode('a')).toEqual({ id: 'a', data: { one: 1, two: 2 }, position: { x: 1, y: 2 }, dragging: true, measured: { width: 10, height: 20 }, width: 10, resizing: false });
  policy.applyEdgeChanges([{ type: 'data', id: 'e', data: ['x'], replace: true }, { type: 'select', id: 'e', selected: true }]);
  expect(state.getEdge('e')).toEqual({ id: 'e', source: 'a', target: 'b', data: ['x'], selected: true });
});

it('gives removal precedence and deduplicates additions like source', () => {
  const state = createGraphState<Node, Edge>(graph()); const policy = createWorkflowSourceChanges(state);
  policy.applyNodeChanges([
    { type: 'add', id: 'a', item: { id: 'a', selected: true } },
    { type: 'add', id: 'c', item: { id: 'c', data: { old: true } } },
    { type: 'add', id: 'c', item: { id: 'c', data: { new: true } } },
    { type: 'replace', id: 'b', item: { id: 'b', selected: true } },
    { type: 'remove', id: 'b' },
    { type: 'update', id: 'b', item: { selected: false } },
  ]);
  expect(state.getSnapshot().nodes).toEqual([{ id: 'a', data: { one: 1 }, position: { x: 1, y: 2 } }, { id: 'c', data: { new: true } }]);
});

it('honors controlled proposals and rejects reentrant changeset iteration', () => {
  const state = createGraphState<Node, Edge>(graph(), { controlled: { nodes: true } });
  const proposals: string[] = []; state.subscribeProposals(event => proposals.push(event.collection));
  const policy = createWorkflowSourceChanges(state);
  policy.applyNodeChanges([{ type: 'select', id: 'a', selected: true }]);
  expect(state.getNode('a')?.selected).toBeUndefined(); expect(proposals).toEqual(['nodes']);
  function* reentrant(): Iterable<SourceNodeChange<Node>> {
    state.sync({ ...graph(), nodes: [{ id: 'a', selected: true }] });
    yield { type: 'select', id: 'a', selected: false };
  }
  expect(() => policy.applyNodeChanges(reentrant())).toThrow('changed');
  expect(state.getNode('a')?.selected).toBe(true);
});

it('keeps graph identity validation when a replacement changes ID', () => {
  const state = createGraphState<Node, Edge>(graph());
  expect(() => createWorkflowSourceChanges(state).applyNodeChanges([{ type: 'replace', id: 'a', item: { id: 'b' } }])).toThrow();
  expect(state.getSnapshot()).toEqual(graph());
});
