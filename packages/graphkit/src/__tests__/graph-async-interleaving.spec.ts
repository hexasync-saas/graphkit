import { describe, expect, it } from 'vitest';
import { createGraphState, type GraphChange } from '../graph-state.js';
import { createWorkflowExternalState } from '../external-state.js';

// F03/F04 source-informed interleavings. Source reference: @xyflow/vue 2.0.3 actions.ts
// deleteElements awaits getElementsToRemove(onBeforeDelete), then triggers edgesDelete,
// nodesDelete, delete, then removeNodes (nodes change) and removeEdges (edges change).
type Node = { id: string; parentId?: string; data?: Record<string, unknown>; deletable?: boolean };
type Edge = { id: string; source: string; target: string; data?: Record<string, unknown> };
const graph = () => ({
  nodes: [{ id: 'a', data: { keep: { deep: 1 } } }, { id: 'b' }, { id: 'c' }] as Node[],
  edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] as Edge[],
});
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const apply = <T extends { id: string }>(items: T[], changes: readonly GraphChange<T>[]): T[] => {
  let next = items.map(item => ({ ...item }));
  for (const change of changes) {
    if (change.type === 'remove') next = next.filter(item => item.id !== change.id);
    else if (change.type === 'update') next = next.map(item => item.id === change.id ? { ...item, ...change.patch } : item);
    else if (change.type === 'add') next.push(change.item);
  }
  return next;
};

describe('F04 asynchronous transformed deletion order', () => {
  it('emits no event before the async hook resolves and then follows source edges/nodes/delete, nodes/edges order for a transformed selection', async () => {
    let release!: (value: { nodes: Node[]; edges: Edge[] }) => void;
    const state = createGraphState<Node, Edge>(graph(), { onBeforeDelete: selection => new Promise(resolve => { release = resolve; expect(selection.nodes.map(n => n.id)).toEqual(['b']); }) });
    const events: string[] = [];
    // Local events carry the whole selection; project by type to compare with source edgesDelete/nodesDelete payloads.
    state.subscribeDeletion(event => events.push(`delete:${event.type}:${(event.type === 'edges' ? event.selection.edges : event.type === 'nodes' ? event.selection.nodes : [...event.selection.nodes, ...event.selection.edges]).map(x => x.id).join(',')}`));
    state.subscribeProposals(event => events.push(`proposal:${event.collection}`));
    state.subscribeChanges(event => events.push(`commit:${event.origin}`));
    const pending = state.deleteElements({ nodes: ['b'] });
    await tick();
    expect(events).toEqual([]);
    expect(state.getNode('b')).toBeDefined();
    const current = state.getSnapshot();
    release({ nodes: [current.nodes[1]!], edges: [current.edges[0]!] }); // host narrows to b plus only edge ab
    const result = await pending;
    expect(result.status).toBe('committed');
    expect(result.nodes.map(n => n.id)).toEqual(['b']);
    expect(result.edges.map(e => e.id)).toEqual(['ab']);
    expect(events.slice(0, 5)).toEqual(['delete:edges:ab', 'delete:nodes:b', 'delete:delete:b,ab', 'proposal:nodes', 'proposal:edges']);
    expect(events.filter(e => e.startsWith('commit')).length).toBeGreaterThan(0);
    expect(state.getSnapshot().edges.map(e => e.id)).toEqual(['bc']);
    state.destroy();
  });

  it('reports proposed for a controlled host that synchronizes asynchronously after deleteElements settles, and committed state follows the later sync', async () => {
    const state = createGraphState<Node, Edge>(graph(), { controlled: { nodes: true, edges: true }, onBeforeDelete: async () => { await tick(); return true; } });
    const queue: (() => void)[] = []; const order: string[] = [];
    state.subscribeProposals(event => {
      order.push(`proposal:${event.collection}`);
      queue.push(() => { const now = state.getSnapshot(); state.sync(event.collection === 'nodes' ? { ...now, nodes: apply(now.nodes, event.changes as GraphChange<Node>[]) } : { ...now, edges: apply(now.edges, event.changes as GraphChange<Edge>[]) }); order.push(`sync:${event.collection}`); });
    });
    const result = await state.deleteElements({ nodes: ['b'], edges: ['ab', 'bc'] });
    expect(result.status).toBe('proposed');
    expect(result.proposed.nodes.map(n => n.id)).toEqual(['b']);
    expect(state.getSnapshot()).toEqual(graph());
    for (const run of queue.splice(0)) { await tick(); run(); }
    expect(order).toEqual(['proposal:nodes', 'proposal:edges', 'sync:nodes', 'sync:edges']);
    expect(state.getSnapshot().nodes.map(n => n.id)).toEqual(['a', 'c']);
    expect(state.getSnapshot().edges).toEqual([]);
    state.destroy();
  });
});

describe('F03 asynchronous controlled sync interleavings', () => {
  it('keeps two deferred proposals independent when the host acknowledges them out of order, preserving unrelated data', async () => {
    const state = createGraphState<Node, Edge>(graph(), { controlled: { nodes: true } });
    const pending: GraphChange<Node>[][] = [];
    state.subscribeProposals(event => { if (event.collection === 'nodes') pending.push(event.changes as GraphChange<Node>[]); });
    state.updateNode('a', { data: { label: 'first' } });
    state.updateNode('c', { data: { label: 'second' } });
    expect(state.getSnapshot()).toEqual(graph());
    expect(pending.length).toBe(2);
    // Acknowledge the second proposal first, then the first, each against the latest host graph.
    await tick(); state.sync({ ...state.getSnapshot(), nodes: apply(state.getSnapshot().nodes, pending[1]!) });
    expect(state.getNode('c')?.data).toEqual({ label: 'second' });
    expect(state.getNode('a')?.data).toEqual({ keep: { deep: 1 } });
    await tick(); state.sync({ ...state.getSnapshot(), nodes: apply(state.getSnapshot().nodes, pending[0]!) });
    // updateNode is a shallow record merge like source updateNode({replace:false}); data is replaced, not deep-merged.
    expect(state.getNode('a')?.data).toEqual({ label: 'first' });
    expect(state.getNode('c')?.data).toEqual({ label: 'second' });
    expect(state.getSnapshot().edges).toEqual(graph().edges);
    state.destroy();
  });

  it('forwards a local commit made while a remote apply is pending and suppresses only the remote-only commit', async () => {
    const state = createGraphState<Node, Edge>(graph());
    const local: { includesRemote: boolean; ids: string[] }[] = [];
    const bridge = createWorkflowExternalState(state, { onLocalChange: (event, context) => local.push({ includesRemote: context.includesRemote, ids: event.after.nodes.map(n => n.id) }) });
    const remote = { ...graph(), nodes: [...graph().nodes, { id: 'remote' }] };
    // The transport delivers the remote snapshot only when the test releases it, so it is pending
    // while the local edit commits.
    let deliver!: () => void; let delivered = false;
    const transport = new Promise<void>(resolve => { deliver = resolve; }).then(() => { bridge.applyRemote(remote); delivered = true; });
    await tick();
    expect(delivered).toBe(false);
    state.updateNode('a', { data: { local: true } });
    // The local commit is forwarded at once, before the remote apply runs.
    expect(delivered).toBe(false);
    expect(local).toEqual([{ includesRemote: false, ids: ['a', 'b', 'c'] }]);
    expect(state.getNode('a')?.data).toEqual({ local: true });
    deliver(); await transport;
    expect(delivered).toBe(true);
    // The remote-only commit is suppressed; nothing further is forwarded.
    expect(local).toEqual([{ includesRemote: false, ids: ['a', 'b', 'c'] }]);
    expect(state.getNode('remote')).toBeDefined();
    // Remote snapshot was authoritative: the host must reconcile the overwritten local edit itself.
    expect(state.getNode('a')?.data).toEqual({ keep: { deep: 1 } });
    bridge.dispose();
    expect(() => bridge.applyRemote(graph())).toThrow('disposed');
    state.destroy();
  });
});
