import { describe, expect, it } from 'vitest';
import { createGraphState, type GraphProposal } from '../graph-state.js';

type Node = { id: string; data: { left?: number; right?: number }; position: { x: number; y: number }; selected?: boolean };
type Edge = { id: string; source: string; target: string; data: { left?: number; right?: number } };
const graph = (): { nodes: Node[]; edges: Edge[] } => ({ nodes: [{ id: 'a', data: { left: 1, right: 2 }, position: { x: 2, y: 3 }, selected: true }, { id: 'b', data: {}, position: { x: 9, y: 8 } }], edges: [{ id: 'ab', source: 'a', target: 'b', data: { left: 1, right: 2 } }] });

describe('programmatic graph updates', () => {
  it('merges and explicitly replaces node and edge data without changing other fields', () => {
    const initial = graph(); const state = createGraphState(initial);
    state.updateNodeData('a', { left: 5 }); state.updateEdgeData('ab', { left: 6 });
    expect(state.getNode('a')).toMatchObject({ data: { left: 5, right: 2 }, selected: true, position: { x: 2, y: 3 } });
    expect(state.getEdge('ab')?.data).toEqual({ left: 6, right: 2 });
    state.updateNodeData('a', { right: 7 }, { replace: true }); state.updateEdgeData('ab', { right: 8 }, { replace: true });
    expect(state.getNode('a')?.data).toEqual({ right: 7 }); expect(state.getEdge('ab')?.data).toEqual({ right: 8 });
    expect(initial.nodes[0]!.data).toEqual({ left: 1, right: 2 });
    expect(() => state.updateNodeData('missing', {})).toThrow(/unknown node/i);
    expect(() => state.updateEdgeData('missing', {})).toThrow(/unknown edge/i);
    state.destroy();
  });
  it.each([[false, false], [false, true], [true, false], [true, true]])('publishes programmatic proposals with nodes controlled=%s and edges controlled=%s', (nodes, edges) => {
    const state = createGraphState(graph(), { controlled: { nodes, edges } });
    const proposals: GraphProposal<Node, Edge>[] = []; state.subscribeProposals(value => proposals.push(value));
    state.updateNodeData('a', { left: 4 }); state.updateEdgeData('ab', { right: 9 });
    expect(proposals.map(p => [p.collection, p.changes[0]?.type])).toEqual([['nodes', 'update'], ['edges', 'update']]);
    expect(state.getNode('a')!.data.left).toBe(nodes ? 1 : 4); expect(state.getEdge('ab')!.data.right).toBe(edges ? 2 : 9);
    state.destroy();
  });
  it('proposes net batch changes once and respects rejection and synchronous acceptance', () => {
    let state: ReturnType<typeof createGraphState<Node, Edge>>;
    let accept = false;
    state = createGraphState(graph(), { controlled: { nodes: true, edges: true }, onChange: next => { if (!accept) return false; state.sync(next); return true; } });
    const events: GraphProposal<Node, Edge>[] = []; state.subscribeProposals(event => events.push(event));
    const change = (draft: ReturnType<typeof graph>) => { draft.nodes[0]!.data.left = 10; draft.edges[0]!.data.right = 11; };
    state.batch(change); expect(events).toEqual([]); expect(state.getNode('a')!.data.left).toBe(1);
    accept = true; state.batch(change);
    expect(events.map(event => [event.collection, event.changes[0]?.type])).toEqual([['nodes', 'replace'], ['edges', 'replace']]);
    expect(state.getNode('a')!.data.left).toBe(10); expect(state.getEdge('ab')!.data.right).toBe(11);
    state.destroy();
  });
  it('reports add, update and remove proposals in invocation order', () => {
    const state = createGraphState(graph()); const events: string[] = [];
    state.subscribeProposals(event => events.push(`${event.collection}:${event.changes.map(change => change.type).join(',')}`));
    state.addNode({ id: 'c', data: {}, position: { x: 1, y: 2 } });
    state.addEdge({ id: 'bc', source: 'b', target: 'c', data: {} });
    state.updateNode('c', { selected: true }); state.updateEdge('bc', { target: 'a' });
    state.removeEdge('bc'); state.removeNode('c');
    expect(events).toEqual(['nodes:add', 'edges:add', 'nodes:update', 'edges:update', 'edges:remove', 'nodes:remove']);
    state.destroy();
  });
});
