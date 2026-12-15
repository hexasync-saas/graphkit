import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { runInNewContext } from 'node:vm';
import { createGraphState } from '../graph-state.js';
import { createWorkflowHistory } from '../history.js';
import { deserializeWorkflowGraph, serializeWorkflowGraph } from '../graph-serialization.js';

const initial = { nodes: [{ id: 'a', label: 'A', metadata: { color: 'red' } }, { id: 'b', label: 'B', metadata: { color: 'blue' } }], edges: [{ id: 'ab', source: 'a', target: 'b', weight: 2 }] };

describe('graph state', () => {
  it('reports only certified committed node operations and omits metadata for opaque changes', () => {
    let reject = false; const state = createGraphState({ nodes: [{ id: 'a', value: 0 }], edges: [] }, { onChange: () => !reject }); const events: unknown[] = []; state.subscribeChanges(event => events.push(event.nodeMutations));
    state.proposeChanges({ nodes: [{ type: 'update', id: 'a', patch: { value: 1 } }, { type: 'remove', id: 'a' }, { type: 'add', item: { id: 'a', value: 2 } }] });
    expect(events).toEqual([[{ id: 'a', kind: 'other' }, { id: 'a', kind: 'replace' }, { id: 'a', kind: 'replace' }]]);
    reject = true; state.proposeChanges({ nodes: [{ type: 'update', id: 'a', patch: { value: 3 } }] }); expect(events).toHaveLength(1); reject = false;
    class HostChange { readonly type = 'update' as const; readonly id = 'a'; readonly patch = { value: 4 }; }
    state.proposeChanges({ nodes: [new HostChange()] }); expect(events).toEqual([events[0], undefined]); state.destroy();
  });
  it('does not certify node mutations when a controlled host accepts through sync', () => {
    type N = { id: string; value: number }; type E = { id: string; source: string; target: string };
    let state: ReturnType<typeof createGraphState<N, E>>; const events: unknown[] = [];
    state = createGraphState<N, E>({ nodes: [{ id: 'a', value: 0 }], edges: [] }, { controlled: { nodes: true }, onChange: graph => { state.sync(graph); return true; } });
    state.subscribeChanges(event => events.push({ origin: event.origin, operations: event.nodeMutations })); state.updateNode('a', { value: 1 });
    expect(events).toEqual([{ origin: 'sync', operations: undefined }]); state.destroy();
  });
  it('certifies in-place batch changes but leaves replacement, accessor and opaque values conservative', () => {
    const state = createGraphState({ nodes: [{ id: 'a', value: 0, measured: { width: 10, height: 10 } }], edges: [] }); const operations: unknown[] = []; state.subscribeChanges(event => operations.push(event.nodeMutations));
    state.batch(draft => { draft.nodes[0]!.value = 1; }); expect(operations.at(-1)).toEqual([{ id: 'a', kind: 'other' }]);
    state.batch(draft => { draft.nodes[0]!.measured.width = 20; }); expect(operations.at(-1)).toEqual([{ id: 'a', kind: 'measured' }]);
    state.batch(draft => { draft.nodes[0] = { id: 'a', value: 2, measured: { width: 20, height: 10 } }; }); expect(operations.at(-1)).toBeUndefined();
    let reads = 0; state.batch(draft => { Object.defineProperty(draft.nodes[0]!, 'measured', { enumerable: true, configurable: true, get() { reads++; return { width: 30, height: 10 }; } }); }); expect(reads).toBeGreaterThan(0); expect(operations.at(-1)).toBeUndefined(); state.destroy();
    class HostSize { width = 10; height = 10; } const host = new Proxy(new HostSize(), {}); const external = createGraphState({ nodes: [{ id: 'a', value: 0, measured: host }], edges: [] }); let metadata: unknown = 'unset'; external.subscribeChanges(event => { metadata = event.nodeMutations; }); external.batch(draft => { draft.nodes[0]!.value = 1; }); expect(metadata).toBeUndefined(); external.destroy();
  });
  it('falls back to unknown batch provenance when a host callback replaces the draft record', () => {
    let held: { nodes: { id: string; value: number; measured: { width: number; height: number } }[] } | undefined; let metadata: unknown = 'unset';
    const state = createGraphState({ nodes: [{ id: 'a', value: 0, measured: { width: 10, height: 10 } }], edges: [] }, { onChange: () => { held!.nodes[0] = { id: 'a', value: 2, measured: { width: 10, height: 10 } }; return true; } });
    state.subscribeChanges(event => { metadata = event.nodeMutations; }); state.batch(draft => { held = draft; draft.nodes[0]!.value = 1; }); expect(state.getNode('a')?.value).toBe(2); expect(metadata).toBeUndefined(); state.destroy();
  });
  it('applies mixed indexed insertions, removals and updates in their original order atomically', () => {
    const state = createGraphState({ nodes: [{ id: 'a', value: 0 }, { id: 'b', value: 0 }, { id: 'c', value: 0 }], edges: [] });
    const proposals: string[] = []; state.subscribeProposals(p => proposals.push(p.changes.map(c => c.type).join(',')));
    state.proposeChanges({ nodes: [{ type: 'add', index: 1, item: { id: 'x', value: 0 } }, { type: 'update', id: 'b', patch: { value: 1 } }, { type: 'remove', id: 'a' }, { type: 'update', id: 'c', patch: { value: 2 } }, { type: 'add', index: 1, item: { id: 'a', value: 3 } }, { type: 'replace', id: 'x', item: { id: 'x', value: 4 } }] });
    expect(state.getSnapshot().nodes).toEqual([{ id: 'x', value: 4 }, { id: 'a', value: 3 }, { id: 'b', value: 1 }, { id: 'c', value: 2 }]);
    expect(proposals).toEqual(['add,update,remove,update,add,replace']);
    expect(() => state.proposeChanges({ nodes: [{ type: 'add', index: 1, item: { id: 'd', value: 0 } }, { type: 'update', id: 'missing', patch: { value: 5 } }] })).toThrow(/Unknown graph element/);
    expect(state.getSnapshot().nodes.map(n => n.id)).toEqual(['x', 'a', 'b', 'c']); expect(proposals).toHaveLength(1); state.destroy();
  });
  it('keeps indexed changes detached when a controlled host rejects or synchronizes reentrantly', () => {
    const graph = { nodes: [{ id: 'a', value: 0 }, { id: 'b', value: 0 }], edges: [] };
    let accept = false; let state: ReturnType<typeof createGraphState<typeof graph.nodes[number], never>>;
    state = createGraphState(graph, { onChange: () => { if (accept) state.sync({ nodes: [...graph.nodes].reverse(), edges: [] }); return accept; } });
    const apply = () => state.proposeChanges({ nodes: [{ type: 'add', index: 1, item: { id: 'x', value: 1 } }, { type: 'update', id: 'b', patch: { value: 2 } }] });
    apply(); expect(state.getSnapshot().nodes.map(n => n.id)).toEqual(['a', 'b']);
    accept = true; apply(); expect(state.getSnapshot().nodes).toEqual([{ id: 'b', value: 0 }, { id: 'a', value: 0 }]); state.destroy();
  });
  it('preserves opaque change getters and rejects a reentrant indexed batch', () => {
    let reads = 0; let reenter = false;
    const state = createGraphState({ nodes: [{ id: 'a', value: 0 }, { id: 'b', value: 0 }, { id: 'c', value: 0 }], edges: [] });
    class HostChange {
      readonly type = 'update' as const; readonly patch = { value: 2 };
      get id() { reads++; if (reenter) { reenter = false; state.updateNode('a', { value: 9 }); } return 'c'; }
    }
    const apply = () => state.proposeChanges({ nodes: [{ type: 'add', index: 3, item: { id: 'x', value: 0 } }, new HostChange()] });
    apply(); expect(reads).toBeGreaterThanOrEqual(4); expect(state.getNode('c')?.value).toBe(2); state.removeNode('x');
    reenter = true; expect(apply).toThrow(/changed during batch/); expect(state.getNode('a')?.value).toBe(9); expect(state.getNode('x')).toBeUndefined(); state.destroy();
  });
  it('copies only committed nodes, preserving shared cyclic data and opaque values', () => {
    class HostValue { value = 7; }
    const opaque = new HostValue(); const shared: { self?: unknown; values: Map<string, number>; opaque: HostValue } = { values: new Map([['x', 1]]), opaque }; shared.self = shared;
    let edgeReads = 0; const edgeData = new Proxy(new HostValue(), { getPrototypeOf(target) { edgeReads++; return Reflect.getPrototypeOf(target); } });
    const state = createGraphState({ nodes: [{ id: 'a', data: shared }, { id: 'b', data: shared }], edges: [{ id: 'ab', source: 'a', target: 'b', data: edgeData }] });
    try {
      edgeReads = 0; const nodes = state.getNodes!();
      expect(edgeReads).toBe(0); expect(nodes[0]!.data).toBe(nodes[1]!.data);
      expect(nodes[0]!.data.self).toBe(nodes[0]!.data); expect(nodes[0]!.data.opaque).toBe(opaque);
      nodes[0]!.data.values.set('x', 9);
      expect(state.getSnapshot().nodes[0]!.data.values.get('x')).toBe(1);
    } finally { state.destroy(); }
  });

  it('serializes a reconnect that clears optional handle IDs', () => {
    const graph = { nodes: initial.nodes.map((node) => ({ ...node, position: { x: 0, y: 0 } })), edges: [{ ...initial.edges[0]!, sourceHandle: 'old', targetHandle: 'old' }] };
    const state = createGraphState(graph);
    expect(state.reconnectEdge('ab', { source: 'b', target: 'a', sourceHandle: null, targetHandle: null })).not.toBe(false);
    const saved = serializeWorkflowGraph(state.getSnapshot(), { x: 0, y: 0, zoom: 1 });
    expect(deserializeWorkflowGraph(saved).graph.edges[0]).not.toHaveProperty('sourceHandle');
    expect(deserializeWorkflowGraph(saved).graph.edges[0]).not.toHaveProperty('targetHandle');
  });
  it('reconnects an edge in place with Vue Flow identity and preserves its metadata', () => {
    const graph = { ...initial, edges: [initial.edges[0]!, { id: 'ba', source: 'b', target: 'a', weight: 3 }] };
    const state = createGraphState(graph);
    const result = state.reconnectEdge('ab', { source: 'b', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
    if (!result) throw new Error('Expected successful reconnection');
    expect(result.status).toBe('committed');
    expect(state.getSnapshot().edges.map((edge) => edge.id)).toEqual(['xy-edge__bout-bin', 'ba']);
    expect(result.edge).toMatchObject({ weight: 2, source: 'b', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('reports proposed and cancelled reconnects honestly and supports preserving the edge id', () => {
    const state = createGraphState(initial, { controlled: { edges: true } });
    const result = state.reconnectEdge('ab', { source: 'b', target: 'a' }, { shouldReplaceId: false });
    if (!result) throw new Error('Expected reconnection proposal');
    expect(result.status).toBe('proposed');
    expect(state.getEdge('ab')!.source).toBe('a');
    const vetoed = createGraphState(initial, { onChange: () => false });
    expect(vetoed.reconnectEdge('ab', { source: 'b', target: 'a' })).toMatchObject({ status: 'cancelled' });
    expect(vetoed.getEdge('ab')!.source).toBe('a');
  });

  it('rejects invalid reconnects without modifying the graph', () => {
    const state = createGraphState({ ...initial, edges: [initial.edges[0]!, { id: 'xy-edge__b-a', source: 'a', target: 'b', weight: 3 }] });
    expect(state.reconnectEdge('missing', { source: 'a', target: 'b' })).toBe(false);
    expect(state.reconnectEdge('ab', { source: '', target: 'b' })).toBe(false);
    expect(state.reconnectEdge('ab', { source: 'b', target: 'missing' })).toBe(false);
    expect(state.reconnectEdge('ab', { source: 'b', target: 'a' })).toBe(false);
    expect(state.getEdge('ab')).toEqual(initial.edges[0]);
  });

  it('exposes reconnect proposals and recognizes synchronous controlled acceptance', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { edges: true }, onChange: (proposal) => state.sync(proposal) });
    const changes: string[] = [];
    state.subscribeProposals((proposal) => changes.push(...proposal.changes.map((change) => change.type)));
    const result = state.reconnectEdge('ab', { source: 'b', target: 'a' }, { shouldReplaceId: false });
    if (!result) throw new Error('Expected successful reconnection');
    expect(result.status).toBe('committed');
    expect(state.getEdge('ab')!.source).toBe('b');
    expect(changes).toEqual(['replace']);
  });

  it('rejects duplicate endpoint and handle combinations and failed graph validation', () => {
    const graph = { ...initial, edges: [initial.edges[0]!, { id: 'other', source: 'b', target: 'a', weight: 3 }] };
    const state = createGraphState(graph);
    expect(state.reconnectEdge('ab', { source: 'b', target: 'a' }, { shouldReplaceId: false })).toBe(false);
    const checked = createGraphState(initial, { validate: (snapshot) => { if (snapshot.edges[0]?.source === 'b') throw new Error('invalid connection'); } });
    expect(() => checked.reconnectEdge('ab', { source: 'b', target: 'a' })).toThrow('invalid connection');
    expect(checked.getEdge('ab')).toEqual(initial.edges[0]);
  });
  it('deletes every deletable descendant across branches while retaining protected children', async () => {
    const state = createGraphState({ nodes: [
      { id: 'root' }, { id: 'first', parentId: 'root' }, { id: 'second', parentId: 'root' },
      { id: 'nested', parentId: 'first' }, { id: 'locked', parentId: 'second', deletable: false },
    ], edges: [] });
    const result = await state.deleteElements({ nodes: ['root'] });
    expect(result.nodes.map((node) => node.id)).toEqual(['root', 'first', 'second', 'nested']);
    expect(state.getSnapshot().nodes.map((node) => node.id)).toEqual(['locked']);
  });
  it('notifies change subscribers and history about an order-only commit', () => {
    const state = createGraphState({ nodes: initial.nodes, edges: [...initial.edges, { id: 'ba', source: 'b', target: 'a', weight: 1 }] });
    const history = createWorkflowHistory(state); const orders: string[][] = [];
    state.subscribeChanges(event => orders.push([...event.after.nodes, ...event.after.edges].map(item => item.id)));
    state.batch(draft => { draft.nodes.reverse(); });
    history.begin(); state.batch(draft => { draft.edges.reverse(); }); history.commit();
    expect(orders).toEqual([['b', 'a', 'ab', 'ba'], ['b', 'a', 'ba', 'ab']]);
    expect(history.undo(() => 'accept')).toBe('committed');
    expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['ab', 'ba']);
    history.dispose(); state.destroy();
  });
  it('updates the correct IDs after reorder, removal, insertion and host sync', () => {
    const state = createGraphState(initial);
    state.sync({ nodes: [...initial.nodes].reverse(), edges: initial.edges });
    state.updateNode('a', { label: 'A after reorder' });
    expect(state.getSnapshot().nodes.map((node) => node.label)).toEqual(['B', 'A after reorder']);
    state.removeNode('b');
    state.addNode({ id: 'c', label: 'C', metadata: { color: 'green' } });
    state.addEdge({ id: 'ca', source: 'c', target: 'a', weight: 1 });
    state.addEdge({ id: 'ac', source: 'a', target: 'c', weight: 2 });
    state.sync({ ...state.getSnapshot(), edges: [...state.getSnapshot().edges].reverse() });
    state.updateNode('c', { label: 'C updated' });
    state.updateEdge('ca', { weight: 9 });
    expect(state.getNode('c')?.label).toBe('C updated');
    expect(state.getSnapshot().edges.map((edge) => [edge.id, edge.weight])).toEqual([['ac', 2], ['ca', 9]]);
    expect(() => state.updateNode('b', { label: 'missing' })).toThrow(/unknown node/i);
  });

  it('keeps indexed updates aligned after a cancelled or reentrant controlled proposal', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    let cancel = true;
    state = createGraphState(initial, { onChange: () => { if (cancel) return false; state.sync({ nodes: [...initial.nodes].reverse(), edges: initial.edges }); return true; } });
    state.updateNode('a', { label: 'cancelled' });
    expect(state.getNode('a')?.label).toBe('A');
    cancel = false;
    state.updateNode('a', { label: 'replaced by host' });
    expect(state.getSnapshot().nodes.map((node) => node.id)).toEqual(['b', 'a']);
    state.updateNode('a', { label: 'proposal after reorder' });
    expect(state.getNode('a')?.label).toBe('A');
  });
  it('removes nodes with Vue Flow cascade options, protected edges and child behavior', () => {
    const graph = { nodes: [{ id: 'p' }, { id: 'child', parentId: 'p', deletable: false }, { id: 'other' }, { id: 'locked', deletable: false }], edges: [{ id: 'e', source: 'p', target: 'other' }, { id: 'protected', source: 'child', target: 'other', deletable: false }] };
    const keep = createGraphState(graph);
    const events: string[] = [];
    keep.subscribeProposals((proposal) => events.push(proposal.collection));
    keep.removeNodes(['p', 'locked'], { removeConnectedEdges: false });
    expect(keep.getSnapshot().nodes.map((node) => node.id)).toEqual(['child', 'other', 'locked']);
    expect(keep.getSnapshot().edges.map((edge) => edge.id)).toEqual(['e', 'protected']);
    expect(events).toEqual(['nodes']);
    const cascade = createGraphState(graph);
    const ordered: string[] = [];
    cascade.subscribeProposals((proposal) => ordered.push(proposal.collection));
    cascade.removeNodes(['p'], { removeChildren: true });
    expect(cascade.getSnapshot().nodes.map((node) => node.id)).toEqual(['other', 'locked']);
    expect(cascade.getSnapshot().edges.map((edge) => edge.id)).toEqual(['protected']);
    expect(ordered).toEqual(['edges', 'nodes']);
    cascade.removeEdge('protected');
    expect(cascade.getEdge('protected')).toBeDefined();
  });

  it('preserves retained edges and independently controlled collections until host sync', () => {
    const controlledNodes = createGraphState(initial, { controlled: { nodes: true } });
    controlledNodes.removeNodes(['a'], { removeConnectedEdges: false });
    expect(controlledNodes.getSnapshot()).toEqual(initial);
    controlledNodes.sync({ nodes: [initial.nodes[1]!], edges: initial.edges });
    expect(controlledNodes.getEdge('ab')).toEqual(initial.edges[0]);
    const controlledEdges = createGraphState(initial, { controlled: { edges: true } });
    controlledEdges.removeNodes(['a']);
    expect(controlledEdges.getNode('a')).toBeUndefined();
    expect(controlledEdges.getEdge('ab')).toEqual(initial.edges[0]);
  });
  it('emits ordered proposals separately from commits with independently controlled collections', () => {
    const state = createGraphState(initial, { controlled: { nodes: true } });
    const events: string[] = [];
    state.subscribeProposals((proposal) => events.push(`${proposal.collection}:${proposal.changes.map((change) => change.type).join(',')}`));
    state.subscribeChanges((event) => events.push(`commit:${event.origin}`));
    state.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: true }], edges: [{ type: 'update', id: 'ab', patch: { weight: 4 } }] });
    expect(events).toEqual(['nodes:select', 'edges:update', 'commit:mutation']);
    expect(state.getNode('a')).not.toHaveProperty('selected');
    expect(state.getEdge('ab')!.weight).toBe(4);
    const graph = state.getSnapshot();
    state.sync(graph);
    expect(events).toEqual(['nodes:select', 'edges:update', 'commit:mutation']);
  });

  it('does not publish proposals for invalid or cancelled changes', () => {
    const state = createGraphState(initial, { onChange: () => false });
    const proposals: string[] = [];
    state.subscribeProposals((proposal) => proposals.push(proposal.collection));
    state.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: true }] });
    expect(() => state.proposeChanges({ nodes: [{ type: 'remove', id: 'missing' }] })).toThrow(/unknown/i);
    expect(proposals).toEqual([]);
    expect(state.getSnapshot()).toEqual(initial);
  });

  it('handles asynchronous delete cancellation, graph revisions and deletion notification order', async () => {
    let resolve!: (value: boolean) => void;
    let decision: boolean | Promise<boolean> = false;
    const state = createGraphState(initial, { onBeforeDelete: () => decision });
    const events: string[] = [];
    state.subscribeDeletion((event) => events.push(`${event.phase}:${event.type}`));
    state.subscribeProposals((event) => events.push(`proposal:${event.collection}`));
    expect(await state.deleteElements({ nodes: ['a'] })).toEqual({ nodes: [], edges: [], proposed: { nodes: [], edges: [] }, status: 'cancelled' });
    expect(events).toEqual([]);
    decision = new Promise((accept) => { resolve = accept; });
    const pending = state.deleteElements({ nodes: ['a'] });
    state.updateNode('b', { label: 'changed' });
    resolve(true);
    await expect(pending).rejects.toThrow(/changed while deletion/i);
    expect(events).toEqual(['proposal:nodes']);
    events.length = 0;
    decision = true;
    const result = await state.deleteElements({ nodes: ['a'] });
    expect(result.nodes.map((node) => node.id)).toEqual(['a']);
    expect(result.edges.map((edge) => edge.id)).toEqual(['ab']);
    expect(result.status).toBe('committed');
    expect(events).toEqual(['proposed:edges', 'proposed:nodes', 'proposed:delete', 'proposal:nodes', 'proposal:edges']);
    expect(state.getNode('a')).toBeUndefined();
    expect(state.getEdge('ab')).toBeUndefined();
  });

  it('allows the deletion hook to replace the set and propagates failure without deletion events', async () => {
    const state = createGraphState(initial, { onBeforeDelete: (selection) => ({ nodes: [], edges: selection.edges }) });
    const removed = await state.deleteElements({ nodes: ['a'] });
    expect(removed.nodes).toEqual([]);
    expect(state.getNode('a')).toBeDefined();
    expect(state.getEdge('ab')).toBeUndefined();
    const error = new Error('Delete rejected by host');
    const rejected = createGraphState(initial, { onBeforeDelete: async () => { throw error; } });
    const events: string[] = [];
    rejected.subscribeDeletion((event) => events.push(event.type));
    await expect(rejected.deleteElements({ nodes: ['a'] })).rejects.toBe(error);
    expect(events).toEqual([]);
    expect(rejected.getSnapshot()).toEqual(initial);
    const vetoed = createGraphState(initial, { onChange: () => false });
    vetoed.subscribeDeletion((event) => events.push(event.type));
    expect(await vetoed.deleteElements({ nodes: ['a'] })).toEqual({ nodes: [], edges: [], proposed: { nodes: [], edges: [] }, status: 'cancelled' });
    expect(events).toEqual([]);
  });

  it('preserves dangling edges when the host returns a node-only delete set', async () => {
    const state = createGraphState(initial, { onBeforeDelete: (selection) => ({ nodes: selection.nodes, edges: [] }) });
    const events: string[] = [];
    state.subscribeDeletion((event) => events.push(event.type));
    const result = await state.deleteElements({ nodes: ['a'] });
    expect(result.status).toBe('committed');
    expect(events).toEqual(['nodes', 'delete']);
    expect(state.getNode('a')).toBeUndefined();
    expect(state.getEdge('ab')).toEqual(initial.edges[0]);
  });

  it('includes deletable descendants and lets controlled hosts accept proposals', async () => {
    const graph = { nodes: [{ id: 'parent', parentId: undefined }, { id: 'child', parentId: 'parent' }, { id: 'other', parentId: undefined }], edges: [{ id: 'e', source: 'child', target: 'other' }] };
    const state = createGraphState(graph, { controlled: { nodes: true, edges: true } });
    const proposals: string[] = [];
    state.subscribeProposals((proposal) => proposals.push(`${proposal.collection}:${proposal.changes.length}`));
    const removed = await state.deleteElements({ nodes: ['parent'] });
    expect(removed.status).toBe('proposed');
    expect(removed.nodes).toEqual([]);
    expect(removed.edges).toEqual([]);
    expect(removed.proposed.nodes.map((node) => node.id)).toEqual(['parent', 'child']);
    expect(removed.proposed.edges.map((edge) => edge.id)).toEqual(['e']);
    expect(proposals).toEqual(['nodes:2', 'edges:1']);
    expect(state.getSnapshot()).toEqual(graph);
    state.sync({ nodes: [graph.nodes[2]!], edges: [] });
    expect(state.getNode('parent')).toBeUndefined();
  });

  it('distinguishes partial deletion from later host acceptance', async () => {
    const state = createGraphState(initial, { controlled: { nodes: true } });
    const changes: { origin: string; nodes: string[]; edges: string[] }[] = [];
    state.subscribeChanges((event) => changes.push({ origin: event.origin, nodes: event.nodes.removed.map((node) => node.id), edges: event.edges.removed.map((edge) => edge.id) }));
    const result = await state.deleteElements({ nodes: ['a'] });
    expect(result.status).toBe('partial');
    expect(result.nodes).toEqual([]);
    expect(result.edges.map((edge) => edge.id)).toEqual(['ab']);
    expect(result.proposed.nodes.map((node) => node.id)).toEqual(['a']);
    expect(state.getNode('a')).toBeDefined();
    expect(changes).toEqual([{ origin: 'mutation', nodes: [], edges: ['ab'] }]);
    state.sync({ nodes: [initial.nodes[1]!], edges: [] });
    expect(changes).toEqual([{ origin: 'mutation', nodes: [], edges: ['ab'] }, { origin: 'sync', nodes: ['a'], edges: [] }]);
  });

  it('reports synchronous host acceptance as committed, rather than a pending proposal', async () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { nodes: true, edges: true }, onChange: (proposal) => { state.sync(proposal); } });
    const result = await state.deleteElements({ nodes: ['a'] });
    expect(result.status).toBe('committed');
    expect(result.nodes.map((node) => node.id)).toEqual(['a']);
    expect(result.edges.map((edge) => edge.id)).toEqual(['ab']);
  });

  it('returns original removed records even when a deletion hook changes its private copy', async () => {
    const state = createGraphState(initial, { onBeforeDelete: (selection) => {
      selection.nodes[0]!.label = 'Changed by hook';
      return selection;
    } });
    const result = await state.deleteElements({ nodes: ['a'] });
    expect(result.nodes[0]!.label).toBe('A');
    expect(result.proposed.nodes[0]!.label).toBe('Changed by hook');
  });

  it('rejects a pending deletion when the instance is destroyed', async () => {
    let accept!: (value: boolean) => void;
    const state = createGraphState(initial, { onBeforeDelete: () => new Promise((resolve) => { accept = resolve; }) });
    const pending = state.deleteElements({ nodes: ['a'] });
    state.destroy();
    accept(true);
    await expect(pending).rejects.toThrow(/destroyed/i);
  });
  it('reports committed node and edge changes, cancellation and host sync in order', () => {
    const state = createGraphState(initial, { onChange: (draft) => draft.nodes.length !== 4 });
    const events: { origin: string; added: string[]; updated: string[]; removedEdges: string[] }[] = [];
    const unsubscribe = state.subscribeChanges((event) => {
      events.push({ origin: event.origin, added: event.nodes.added.map((node) => node.id), updated: event.nodes.updated.map((change) => change.after.id), removedEdges: event.edges.removed.map((edge) => edge.id) });
      event.after.nodes[0]!.metadata.color = 'subscriber mutation';
    });
    state.batch((draft) => { draft.nodes[0]!.label = 'Changed'; draft.nodes.push({ id: 'c', label: 'C', metadata: { color: 'green' } }); draft.edges = []; });
    state.addNode({ id: 'd', label: 'D', metadata: { color: 'green' } });
    state.sync(initial);
    unsubscribe(); unsubscribe();
    state.removeNode('a');
    expect(events).toEqual([
      { origin: 'mutation', added: ['c'], updated: ['a'], removedEdges: ['ab'] },
      { origin: 'sync', added: [], updated: ['a'], removedEdges: [] },
    ]);
    expect(state.getNode('b')!.metadata.color).toBe('blue');
  });

  it('delivers reentrant commits to all change listeners in commit order', () => {
    const state = createGraphState(initial);
    const calls: string[] = [];
    state.subscribeChanges((event) => { calls.push(`first:${event.after.nodes.length}`); if (event.after.nodes.length === 3) state.removeNode('b'); });
    state.subscribeChanges((event) => calls.push(`second:${event.after.nodes.length}`));
    state.addNode({ id: 'c', label: 'C', metadata: { color: 'green' } });
    expect(calls).toEqual(['first:3', 'second:3', 'first:2', 'second:2']);
  });
  it('isolates plain metadata from a different JavaScript realm', () => {
    const data = runInNewContext('({ nested: { value: 1 } })') as { nested: { value: number } };
    const state = createGraphState({ nodes: [{ id: 'a', data }], edges: [] });
    state.getSnapshot().nodes[0]!.data.nested.value = 2;
    expect(data.nested.value).toBe(1);
    expect(state.getNode('a')!.data.nested.value).toBe(1);
  });

  it('isolates cross-realm Date, Map and Set without relying on toStringTag', () => {
    const data = runInNewContext(`(() => { const date = new Date('2025-01-01T00:00:00Z'); const map = new Map(); const set = new Set([date]); map.set('set', set); map.set('self', map); return {date, map, set}; })()`) as { date: Date; map: Map<string, unknown>; set: Set<unknown> };
    const state = createGraphState({ nodes: [{ id: 'a', data }], edges: [] });
    const copy = state.getSnapshot().nodes[0]!.data;
    expect(copy.date.getUTCFullYear()).toBe(2025);
    expect(copy.map.get('self')).toBe(copy.map);
    expect(copy.map.get('set')).toBe(copy.set);
    expect(copy.set.has(copy.date)).toBe(true);
    copy.date.setUTCFullYear(2000);
    copy.map.clear();
    expect(data.date.getUTCFullYear()).toBe(2025);
    expect(state.getSnapshot().nodes[0]!.data.map.size).toBe(2);
  });

  it('copies, freezes and compares deeply nested data without overflowing the stack', () => {
    const data: { next?: unknown } = {};
    let cursor = data;
    for (let i = 0; i < 5000; i++) { const next: { next?: unknown } = {}; cursor.next = next; cursor = next; }
    const state = createGraphState({ nodes: [{ id: 'a', data }, { id: 'b', data: {} }], edges: [] });
    let notifications = 0;
    state.subscribe((view) => view.nodes[0], () => { notifications++; });
    state.updateNode('b', { data: { next: true } });
    expect(notifications).toBe(0);
    expect(state.getSnapshot().nodes[0]!.data === data).toBe(false);
  });

  it('notifies selectors only when selected values change and honors a custom comparator', () => {
    const state = createGraphState(initial);
    let changes = 0; let identityChanges = 0;
    state.subscribe((view) => view.nodes[0], () => { changes++; });
    state.subscribe((view) => view.nodes[0], () => { identityChanges++; }, () => false);
    state.updateNode('b', { label: 'changed' });
    expect(changes).toBe(0);
    expect(identityChanges).toBe(1);
    state.updateNode('a', { label: 'changed' });
    expect(changes).toBe(1);
  });

  it('preserves shared aliases when graph updates split or join references', () => {
    const shared = { value: 1 };
    const state = createGraphState({ nodes: [{ id: 'a', data: shared }, { id: 'b', data: shared }], edges: [] });
    let snapshot = state.getSnapshot();
    expect(snapshot.nodes[0]!.data).toBe(snapshot.nodes[1]!.data);
    state.batch((draft) => { draft.nodes[1]!.data = { value: 1 }; });
    snapshot = state.getSnapshot();
    expect(snapshot.nodes[0]!.data).not.toBe(snapshot.nodes[1]!.data);
    state.batch((draft) => { draft.nodes[1]!.data = draft.nodes[0]!.data; });
    snapshot = state.getSnapshot();
    expect(snapshot.nodes[0]!.data).toBe(snapshot.nodes[1]!.data);
  });

  it('retains an unchanged plain selection when another record has mutable collection data', () => {
    const state = createGraphState({ nodes: [{ id: 'a', data: { value: 1 } }, { id: 'b', data: { value: 2, options: new Map([['x', 1]]) } }], edges: [] });
    let notifications = 0;
    state.subscribe((view) => view.nodes[0], () => { notifications++; });
    state.updateNode('b', { data: { value: 3, options: new Map([['x', 1]]) } });
    expect(notifications).toBe(0);
  });

  it('retains an unchanged collection selection and isolates subscriber mutations', () => {
    const state = createGraphState({ nodes: [
      { id: 'a', data: { date: new Date('2025-01-01T00:00:00Z'), map: new Map([['x', 1]]), set: new Set(['x']) } },
      { id: 'b', data: { date: new Date('2025-01-01T00:00:00Z'), map: new Map([['x', 1]]), set: new Set(['x']) } },
    ], edges: [] });
    let notifications = 0;
    let selected: ReturnType<typeof state.getSnapshot>['nodes'][number] | undefined;
    state.subscribe((view) => { selected = view.nodes[0]; return view.nodes[0]; }, () => { notifications++; });
    state.updateNode('b', { data: { date: new Date('2026-01-01T00:00:00Z'), map: new Map([['y', 2]]), set: new Set(['y']) } });
    expect(notifications).toBe(0);
    selected!.data.map.set('private', 99);
    selected!.data.date.setUTCFullYear(2000);
    selected!.data.set.add('private');
    expect(state.getNode('a')!.data.map.has('private')).toBe(false);
    expect(state.getNode('a')!.data.date.getUTCFullYear()).toBe(2025);
    expect(state.getNode('a')!.data.set.has('private')).toBe(false);
    state.updateNode('b', { data: { date: new Date('2027-01-01T00:00:00Z'), map: new Map([['z', 3]]), set: new Set(['z']) } });
    expect(notifications).toBe(1);
    expect(selected!.data.map.has('private')).toBe(false);
    state.updateNode('a', { data: { date: new Date('2025-01-01T00:00:00Z'), map: new Map([['x', 2]]), set: new Set(['x']) } });
    expect(notifications).toBe(2);
  });

  it('notifies when committed collection changes match a previously mutated subscriber view', () => {
    const state = createGraphState({ nodes: [{ id: 'a', data: new Map([['x', 1]]) }], edges: [] });
    let selected: ReturnType<typeof state.getSnapshot>['nodes'][number] | undefined;
    let calls = 0;
    state.subscribe((view) => { selected = view.nodes[0]; return view.nodes[0]; }, () => { calls++; });
    selected!.data.set('x', 2);
    expect(state.getNode('a')!.data.get('x')).toBe(1);
    state.updateNode('a', { data: new Map([['x', 2]]) });
    expect(calls).toBe(1);
    expect(state.getNode('a')!.data.get('x')).toBe(2);
  });
  it('indexes snapshots and isolates nested metadata across updates', () => {
    const state = createGraphState(initial);
    state.updateNode('a', { label: 'New' });
    state.updateEdge('ab', { weight: 3 });
    expect(state.getNode('a')).toEqual({ id: 'a', label: 'New', metadata: { color: 'red' } });
    expect(state.getEdge('ab')?.weight).toBe(3);
    const snapshot = state.getSnapshot();
    expect(snapshot.nodes[0]!.metadata).not.toBe(initial.nodes[0]!.metadata);
    snapshot.nodes[0]!.metadata.color = 'changed';
    expect(state.getNode('a')!.metadata.color).toBe('red');
    expect(initial.nodes[0]!.metadata.color).toBe('red');
    snapshot.nodes[0]!.label = 'changed';
    expect(state.getNode('a')!.label).toBe('New');
  });

  it('preserves functions and DOM references while copying positions', () => {
    const action = () => 'ok';
    const element = new JSDOM('<!doctype html><div></div>').window.document.querySelector('div')!;
    const metadata = { action, element };
    const position = { x: 1, y: 2 };
    const state = createGraphState({ nodes: [{ id: 'n', position, metadata }], edges: [] });
    const node = state.getNode('n')!;
    expect(node.metadata).not.toBe(metadata);
    expect(node.metadata.action).toBe(action);
    expect(node.metadata.element).toBe(element);
    node.position.x = 100;
    expect(state.getNode('n')!.position.x).toBe(1);
    position.y = 99;
    expect(state.getNode('n')!.position.y).toBe(2);
  });

  it('isolates nested arrays, cycles and cancelled batches between instances', () => {
    const data: { items: { name: string }[]; self?: unknown } = { items: [{ name: 'original' }] };
    data.self = data;
    const graph = { nodes: [{ id: 'a', data }], edges: [] as { id: string; source: string; target: string }[] };
    const first = createGraphState(graph, { onChange: () => false });
    const second = createGraphState(graph);
    data.items[0]!.name = 'input changed';
    const snapshot = first.getSnapshot();
    expect(snapshot.nodes[0]!.data.self).toBe(snapshot.nodes[0]!.data);
    snapshot.nodes[0]!.data.items[0]!.name = 'snapshot changed';
    first.batch((draft) => { draft.nodes[0]!.data.items[0]!.name = 'cancelled'; });
    expect(first.getNode('a')!.data.items[0]!.name).toBe('original');
    expect(second.getNode('a')!.data.items[0]!.name).toBe('original');
  });

  it('preserves and isolates enumerable symbol metadata', () => {
    const key = Symbol('host metadata');
    const state = createGraphState({ nodes: [{ id: 'a', data: { [key]: { value: 1 } } }], edges: [] });
    const copy = state.getSnapshot();
    copy.nodes[0]!.data[key].value = 2;
    expect(state.getNode('a')!.data[key].value).toBe(1);
  });

  it('commits batches atomically, rejects duplicate IDs and permits dangling edges', () => {
    const state = createGraphState(initial);
    state.batch((draft) => { draft.nodes.push({ id: 'c', label: 'C', metadata: { color: 'green' } }); draft.edges.push({ id: 'bc', source: 'b', target: 'c', weight: 1 }); });
    expect(state.getEdge('bc')?.target).toBe('c');
    const before = state.getSnapshot();
    expect(() => state.batch((draft) => { draft.nodes.push(draft.nodes[0]!); })).toThrow(/duplicate/i);
    expect(state.getSnapshot()).toEqual(before);
    state.batch((draft) => { draft.nodes.splice(0, 1); });
    expect(state.getEdge('ab')).toBeDefined();
    state.removeNode('b');
    expect(state.getSnapshot().edges).toEqual([]);
  });

  it('emits proposals before selector notifications and honors cancellation and unsubscribe', () => {
    const events: string[] = [];
    const state = createGraphState(initial, { onChange: (next) => { events.push('proposal'); return next.nodes.length !== 4; } });
    const unsubscribe = state.subscribe((graph) => graph.nodes.length, (value, previous) => events.push(`${previous}->${value}`));
    state.addNode({ id: 'c', label: 'C', metadata: { color: 'green' } });
    state.addNode({ id: 'd', label: 'D', metadata: { color: 'green' } });
    expect(events).toEqual(['proposal', '2->3', 'proposal']);
    expect(state.getNode('d')).toBeUndefined();
    unsubscribe();
    state.removeNode('c');
    expect(events).toEqual(['proposal', '2->3', 'proposal', 'proposal']);
  });

  it('rejects a stale draft if the batch callback mutates the state reentrantly', () => {
    const state = createGraphState(initial);
    expect(() => state.batch((draft) => {
      state.updateNode('a', { label: 'inner' });
      draft.nodes[1]!.label = 'outer';
    })).toThrow(/changed during batch/i);
    expect(state.getNode('a')!.label).toBe('inner');
    expect(state.getNode('b')!.label).toBe('B');
  });

  it('shares immutable views to subscribers without freezing caller metadata', () => {
    const metadata = { editable: true };
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 1, y: 2 }, metadata }], edges: [] as { id: string; source: string; target: string }[] });
    const seen: object[] = [];
    state.subscribe((snapshot) => {
      if (snapshot.nodes[0]!.position.x === 3) {
        seen.push(snapshot);
        expect(Reflect.set(snapshot.nodes[0]!.position, 'x', 99)).toBe(false);
        expect(Reflect.set(snapshot.nodes[0]!, 'id', 'bad')).toBe(false);
        expect(Reflect.set(snapshot.nodes, '0', null)).toBe(false);
        expect(snapshot.nodes[0]!.metadata).not.toBe(metadata);
        expect(Reflect.set(snapshot.nodes[0]!.metadata, 'editable', false)).toBe(false);
        expect(Object.isFrozen(metadata)).toBe(false);
      }
      return snapshot.nodes[0]!.position.x;
    }, () => {});
    state.subscribe((snapshot) => {
      if (snapshot.nodes[0]!.position.x === 3) seen.push(snapshot);
      return snapshot.nodes[0]!.position.x;
    }, () => {});
    state.updateNode('a', { position: { x: 3, y: 2 } });
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(state.getNode('a')!.position.x).toBe(3);
  });

  it('isolates Date, Map and Set values including cycles in snapshots, batches and selectors', () => {
    const date = new Date('2025-01-01T00:00:00Z');
    const map = Object.assign(new Map<string, unknown>(), { details: { label: 'original' } });
    const set = new Set<unknown>();
    map.set('self', map);
    map.set('members', set);
    set.add(map);
    set.add({ date });
    const state = createGraphState({ nodes: [{ id: 'a', data: { date, map, set } }], edges: [] }, { onChange: () => false });
    const initial = state.getSnapshot().nodes[0]!.data;
    expect(initial.map.get('self')).toBe(initial.map);
    initial.map.details.label = 'changed';
    expect(map.details.label).toBe('original');
    expect(initial.map.get('members')).toBe(initial.set);
    expect(initial.set.has(initial.map)).toBe(true);
    expect([...initial.set].find((v) => v && typeof v === 'object' && 'date' in v)).toEqual({ date: initial.date });
    initial.date.setFullYear(2000);
    initial.map.clear();
    initial.set.clear();
    state.batch((draft) => { draft.nodes[0]!.data.date.setFullYear(2001); draft.nodes[0]!.data.map.clear(); });
    state.subscribe((view) => {
      view.nodes[0]!.data.date.setFullYear(2002);
      view.nodes[0]!.data.map.clear();
      view.nodes[0]!.data.set.clear();
      return view.nodes.length;
    }, () => {});
    const actual = state.getSnapshot().nodes[0]!.data;
    expect(actual.date.getUTCFullYear()).toBe(2025);
    expect(actual.map.size).toBe(2);
    expect(actual.set.size).toBe(2);
    expect(date.getUTCFullYear()).toBe(2025);
    expect(map.size).toBe(2);
  });

  it('keeps host class instances including subclasses of built-in types opaque', () => {
    class HostMap extends Map<string, string> {}
    const host = new HostMap([['key', 'value']]);
    const state = createGraphState({ nodes: [{ id: 'a', data: { host } }], edges: [] });
    expect(state.getSnapshot().nodes[0]!.data.host).toBe(host);
  });

  it('delivers committed snapshots in order to every subscriber during reentrant writes', () => {
    const state = createGraphState(initial);
    const events: string[] = [];
    state.subscribe((graph) => graph.nodes.length, (count) => {
      events.push(`first:${count}`);
      if (count === 3) state.addNode({ id: 'd', label: 'D', metadata: { color: 'green' } });
    });
    state.subscribe((graph) => graph.nodes.length, (count) => events.push(`second:${count}`));
    state.addNode({ id: 'c', label: 'C', metadata: { color: 'green' } });
    expect(events).toEqual(['first:3', 'second:3', 'first:4', 'second:4']);
  });

  it('isolates disposal and stops subsequent updates', () => {
    const one = createGraphState(initial);
    const two = createGraphState(initial);
    one.destroy(); one.destroy();
    expect(() => one.updateNode('a', { label: 'x' })).toThrow(/destroyed/i);
    two.updateNode('a', { label: 'ok' });
    expect(two.getNode('a')!.label).toBe('ok');
  });

  it('does not overwrite a host accepting a proposal synchronously', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => { state.sync(proposal); } });
    state.updateNode('a', { label: 'accepted' });
    expect(state.getNode('a')!.label).toBe('accepted');
  });

  it('commits uncontrolled edges when a host synchronously accepts only controlled nodes', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => {
      state.sync({ nodes: proposal.nodes, edges: state.getSnapshot().edges });
    } });
    const observed: string[] = [];
    state.subscribe((snapshot) => `${snapshot.nodes[0]!.label}:${snapshot.edges[0]!.weight}`, (value) => observed.push(value));
    state.batch((draft) => { draft.nodes[0]!.label = 'Accepted'; draft.edges[0]!.weight = 9; });
    expect(state.getNode('a')!.label).toBe('Accepted');
    expect(state.getEdge('ab')!.weight).toBe(9);
    expect(observed).toEqual(['Accepted:9']);
  });

  it('preserves synchronous host changes to uncontrolled records while applying unrelated draft changes', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => {
      state.sync({ nodes: proposal.nodes, edges: [{ ...initial.edges[0]!, weight: 7 }] });
    } });
    state.batch((draft) => {
      draft.edges[0]!.weight = 9;
      draft.edges.push({ id: 'ba', source: 'b', target: 'a', weight: 3 });
    });
    expect(state.getEdge('ab')!.weight).toBe(7);
    expect(state.getEdge('ba')!.weight).toBe(3);
  });

  it('makes sync readable inside the callback and delivers its combined commit once', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    const events: string[] = [];
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => {
      state.sync({ nodes: proposal.nodes, edges: initial.edges });
      expect(state.getNode('a')!.label).toBe('host');
      expect(events).toEqual([]);
    } });
    state.subscribeChanges((event) => events.push(`${event.after.nodes[0]!.label}:${event.after.edges[0]!.weight}`));
    state.batch((draft) => { draft.nodes[0]!.label = 'host'; draft.edges[0]!.weight = 9; });
    expect(events).toEqual(['host:9']);
  });

  it('publishes an explicit host sync when the proposal callback throws', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    const seen: string[] = [];
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => {
      state.sync({ nodes: proposal.nodes, edges: initial.edges });
      throw new Error('host callback failed');
    } });
    state.subscribeChanges((event) => seen.push(event.after.nodes[0]!.label));
    expect(() => state.updateNode('a', { label: 'host' })).toThrow('host callback failed');
    expect(seen).toEqual(['host']);
    expect(state.getNode('a')!.label).toBe('host');
  });

  it('preserves callback and notification failures after a synchronous host sync', () => {
    let state: ReturnType<typeof createGraphState<typeof initial.nodes[number], typeof initial.edges[number]>>;
    state = createGraphState(initial, { controlled: { nodes: true }, onChange: (proposal) => {
      state.sync(proposal);
      throw new Error('callback');
    } });
    state.subscribeChanges(() => { throw new Error('listener'); });
    try { state.updateNode('a', { label: 'host' }); throw new Error('expected failure'); }
    catch (error) {
      expect(error).toBeInstanceOf(AggregateError);
      expect((error as AggregateError).errors.map((failure: Error) => failure.message)).toEqual(['callback', 'listener']);
    }
  });

  it('proposes a mixed controlled batch even when partial commit would leave a dangling edge', () => {
    const proposals: typeof initial[] = [];
    const state = createGraphState(initial, { controlled: { nodes: true }, onChange: (next) => { proposals.push(next); } });
    state.batch((draft) => {
      draft.nodes.push({ id: 'c', label: 'C', metadata: { color: 'green' } });
      draft.edges.push({ id: 'bc', source: 'b', target: 'c', weight: 5 });
    });
    expect(state.getNode('c')).toBeUndefined();
    expect(state.getEdge('bc')?.target).toBe('c');
    expect(proposals[0]!.edges.find((edge) => edge.id === 'bc')?.target).toBe('c');
    state.sync(proposals[0]!);
    expect(state.getEdge('bc')?.target).toBe('c');
  });

  it('supports independently controlled nodes and edges until the host accepts them', () => {
    const proposals: typeof initial[] = [];
    const state = createGraphState(initial, { controlled: { nodes: true }, onChange: (next) => { proposals.push(next); } });
    state.updateNode('a', { label: 'Proposed' });
    expect(state.getNode('a')!.label).toBe('A');
    expect(proposals[0]!.nodes[0]!.label).toBe('Proposed');
    state.updateEdge('ab', { weight: 4 });
    expect(state.getEdge('ab')!.weight).toBe(4);
    state.sync({ nodes: proposals[0]!.nodes, edges: state.getSnapshot().edges });
    expect(state.getNode('a')!.label).toBe('Proposed');
  });

  it.each([undefined, 'source'] as const)('does not create a revision for a controlled-only proposal (identity=%s)', dataIdentity => {
    const state = createGraphState(initial, { controlled: { nodes: true }, dataIdentity });
    const revision = state.getRevision!(); const before = state.getSnapshot(); const proposals: string[] = [];
    state.subscribeProposals(event => proposals.push(event.collection));
    state.proposeChanges({ nodes: [{type:'update',id:'a',patch:{label:'Proposed'}}] });
    expect(proposals).toEqual(['nodes']); expect(state.getRevision!()).toBe(revision); expect(state.getSnapshot()).toEqual(before);
    state.destroy();
  });
});

it('reports snapshot-copy safety only for internally copied plain graphs',()=>{
 const state=createGraphState<{id:string;data:unknown},{id:string;source:string;target:string}>({nodes:[{id:'a',data:{nested:{value:1}}}],edges:[]});
 try {expect(state.canSkipSnapshotRead?.()).toBe(true);class Host{value=1;}state.sync({nodes:[{id:'a',data:new Host()}],edges:[]});expect(state.canSkipSnapshotRead?.()).toBe(false);state.sync({nodes:[{id:'a',data:{nested:{value:2}}}],edges:[]});expect(state.canSkipSnapshotRead?.()).toBe(false);state.sync({nodes:[{id:'a',data:new Map([['value',1]])}],edges:[]});expect(state.canSkipSnapshotRead?.()).toBe(false);}finally{state.destroy();}
});

it('keeps provenance tied to the committed graph after failed writes',()=>{
 const state=createGraphState<{id:string;data:unknown},{id:string;source:string;target:string}>({nodes:[{id:'a',data:{value:1}}],edges:[]});
 try {expect(state.canSkipSnapshotRead?.()).toBe(true);expect(()=>state.batch(draft=>{draft.nodes.push({id:'b',data:new (class Host{})()});throw new Error('fail');})).toThrow('fail');expect(state.canSkipSnapshotRead?.()).toBe(true);expect(()=>state.sync({nodes:[{id:'a',data:null},{id:'a',data:null}],edges:[]})).toThrow();expect(state.canSkipSnapshotRead?.()).toBe(true);}finally{state.destroy();}
});


it('preserves synchronous local deletion before its promise settles when no deletion hook is installed', async () => {
  const state = createGraphState({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  const pending = state.deleteElements({ nodes: ['a'] });
  expect(state.getSnapshot()).toEqual({ nodes: [{ id: 'b' }], edges: [] });
  expect((await pending).status).toBe('committed');
});


it('commits after the hook in its original microtask before a later queued update', async () => {
  const state = createGraphState({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onBeforeDelete: () => true });
  const pending = state.deleteElements({ nodes: ['a'] });
  queueMicrotask(() => state.updateNode('b', { name: 'updated' } as never));
  expect((await pending).status).toBe('committed');
  expect(state.getNode('a')).toBeUndefined();
});

it('does not read host-owned metadata again just to expose an unused prepared deletion', async () => {
  class HostData {}
  let reads = 0;
  const data = new Proxy(new HostData(), { getPrototypeOf(target) { if (++reads > 11) throw new Error('Unexpected host metadata read'); return Reflect.getPrototypeOf(target); } });
  const state = createGraphState({ nodes: [{ id: 'a', data }], edges: [] });
  reads = 0;
  expect((await state.deleteElements({ nodes: ['a'] })).status).toBe('committed');
});
