import { describe, expect, it } from 'vitest';
import { createGraphState, type GraphProposal } from '../graph-state.js';

type Node = { id: string; selected?: boolean; data: { value: number } };
type Edge = { id: string; source: string; target: string; selected?: boolean; deletable?: boolean };
const initial = (): { nodes: Node[]; edges: Edge[] } => ({ nodes: [{ id: 'a', selected: true, data: { value: 1 } }, { id: 'b', data: { value: 2 } }], edges: [{ id: 'ab', source: 'a', target: 'b', selected: true }, { id: 'locked', source: 'b', target: 'a', deletable: false }] });

describe('graph collection and selection actions', () => {
  it.each([[false, false], [false, true], [true, false], [true, true]])('keeps unrelated reentrant edge updates during reset (nodes controlled=%s, edges controlled=%s)', (nodes, edges) => {
    const input = initial(); input.edges[0]!.selected = false;
    const state = createGraphState(input, { controlled: { nodes, edges } }); const calls: string[] = [];
    state.subscribeProposals(event => { calls.push(event.collection); if (event.collection === 'nodes') state.updateEdge('ab', { selected: true }); });
    try {
      state.resetSelectedElements();
      expect(state.getNode('a')!.selected).toBe(nodes ? true : false);
      expect(state.getEdge('ab')!.selected).toBe(false);
      expect(calls).toEqual(edges ? ['nodes', 'edges'] : ['nodes', 'edges', 'edges']);
    } finally { state.destroy(); }
  });
  it('keeps reentrant host node edits and replacement during reset', () => {
    const state = createGraphState(initial()); let changed = false;
    state.subscribeProposals(event => { if (event.collection === 'nodes' && !changed) { changed = true; state.setNodes([{ id: 'a', selected: true, data: { value: 77 } }, { id: 'b', data: { value: 2 } }]); } });
    try { state.resetSelectedElements(); expect(state.getNode('a')).toMatchObject({ selected: true, data: { value: 77 } }); }
    finally { state.destroy(); }
  });
  it('preserves shared node/edge data during a reentrant edge-only reset', () => {
    const data = { value: 9 }; const state = createGraphState({ nodes: [{ id: 'a', selected: true, data }, { id: 'b', data: { value: 2 } }], edges: [{ id: 'e', source: 'a', target: 'b', selected: false, data }] });
    state.subscribeProposals(event => { if (event.collection === 'nodes') state.updateEdge('e', { selected: true }); });
    try { state.resetSelectedElements(); const result = state.getSnapshot(); expect(result.nodes[0]!.data).toBe(result.edges[0]!.data); }
    finally { state.destroy(); }
  });
  it('sets each collection using isolated arrays or an updater, and supports plural add and protected removal', () => {
    const source = initial(); const state = createGraphState(source); const proposals: string[] = [];
    state.subscribeProposals(event => proposals.push(`${event.collection}:${event.changes.map(change => change.type).join(',')}`));
    state.setNodes(nodes => { nodes[0]!.data.value = 9; return [...nodes].reverse(); });
    expect(source.nodes[0]!.data.value).toBe(1); expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['b', 'a']);
    const newEdges = [{ id: 'xy', source: 'a', target: 'b' }]; state.setEdges(newEdges); newEdges[0]!.source = 'changed';
    expect(state.getEdge('xy')!.source).toBe('a');
    state.addNodes(nodes => [{ id: 'c', data: { value: nodes.length } }, { id: 'd', data: { value: 4 } }]);
    state.addEdges([{ id: 'cd', source: 'c', target: 'd' }, { id: 'dc', source: 'd', target: 'c', deletable: false }]);
    state.removeEdges(edges => edges.map(edge => edge.id));
    expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['dc']);
    expect(proposals.at(-1)).toBe('edges:remove,remove');
    expect(() => state.addNodes([{ id: 'z', data: { value: 0 } }, { id: 'a', data: { value: 0 } }])).toThrow(/duplicate/i);
    expect(state.getNode('z')).toBeUndefined(); state.destroy();
  });
  it.each([[false, false], [true, false], [false, true], [true, true]])('proposes replacement with nodes controlled=%s, edges controlled=%s', (nodes, edges) => {
    const state = createGraphState(initial(), { controlled: { nodes, edges } });
    const events: GraphProposal<Node, Edge>[] = []; state.subscribeProposals(event => events.push(event));
    state.setNodes([{ id: 'n', data: { value: 4 } }]); state.setEdges([{ id: 'e', source: 'n', target: 'n' }]);
    expect(events.map(event => event.collection)).toEqual(['nodes', 'edges']);
    expect(state.getSnapshot().nodes[0]!.id).toBe(nodes ? 'a' : 'n'); expect(state.getSnapshot().edges[0]!.id).toBe(edges ? 'ab' : 'e');
    state.destroy();
  });
  it('emits a replayable controlled proposal when a setter only changes order', () => {
    const state = createGraphState(initial(), { controlled: { nodes: true } }); const mirror = createGraphState(initial());
    state.subscribeProposals(event => { if (event.collection === 'nodes') mirror.proposeChanges({ nodes: event.changes }); });
    state.setNodes(nodes => [...nodes].reverse());
    expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'b']);
    expect(mirror.getSnapshot().nodes.map(node => node.id)).toEqual(['b', 'a']);
    state.destroy(); mirror.destroy();
  });
  it('applies replacement or additive selection and explicit removals when reset is disabled', () => {
    const state = createGraphState(initial(), { elementsSelectable: false });
    state.addSelectedNodes(['b']); expect(state.getNode('a')?.selected).toBe(false); expect(state.getNode('b')?.selected).toBe(true); expect(state.getEdge('ab')?.selected).toBe(false);
    state.addSelectedEdges([{ id: 'ab' }], { additive: true }); expect(state.getNode('b')?.selected).toBe(true); expect(state.getEdge('ab')?.selected).toBe(true);
    state.resetSelectedElements(); expect(state.getNode('b')?.selected).toBe(true); expect(state.getEdge('ab')?.selected).toBe(true);
    state.removeSelectedNodes(); state.removeSelectedEdges(); expect(state.getNode('b')?.selected).toBe(false); expect(state.getEdge('ab')?.selected).toBe(false);
    state.addSelectedNodes(['a'], { additive: true }); state.addSelectedEdges(['ab']); expect(state.getNode('a')?.selected).toBe(false); expect(state.getEdge('ab')?.selected).toBe(true);
    state.destroy();
  });
  it('protects a newer state when an updater reenters and supports synchronous controlled acceptance', () => {
    let state: ReturnType<typeof createGraphState<Node, Edge>>; let accepting = false;
    state = createGraphState(initial(), { controlled: { nodes: true }, onChange: graph => { if (accepting) state.sync(graph); } });
    expect(() => state.setNodes(nodes => { state.sync({ ...state.getSnapshot(), nodes: [{ id: 'host', data: { value: 7 } }] }); return nodes; })).toThrow(/changed during batch/i);
    expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['host']);
    accepting = true; state.addNodes([{ id: 'added', data: { value: 3 } }]); expect(state.getNode('added')).toBeDefined();
    state.destroy();
  });
});
