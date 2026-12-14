import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { copyWorkflowSelection, cutWorkflowSelection, pasteWorkflowSelection } from '../clipboard.js';
import { deserializeWorkflowGraph } from '../graph-serialization.js';
import { createWorkflowHistory } from '../history.js';

const graph = () => ({ nodes: [
  { id: 'group', position: { x: 100, y: 100 }, width: 200, height: 100, group: { expanded: true } },
  { id: 'a', parentId: 'group', position: { x: 40, y: 30 }, width: 20, height: 10, origin: [0.5, 0.5] as const, data: { label: 'A' } },
  { id: 'b', parentId: 'group', position: { x: 100, y: 30 }, width: 20, height: 10 },
  { id: 'external', position: { x: 500, y: 0 } },
], edges: [
  { id: 'one', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', controlPoints: [{ x: 170, y: 150 }], data: { semantic: 'failure' } },
  { id: 'parallel', source: 'a', target: 'b' }, { id: 'loop', source: 'a', target: 'a' }, { id: 'out', source: 'b', target: 'external' },
] });
const clipboard = () => { let text = ''; return { writeText: vi.fn(async (value: string) => { text = value; }), readText: vi.fn(async () => text) }; };
describe('workflow clipboard', () => {
  it('isolates the cut confirmation payload from the transaction snapshot', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    try {
      const outcome = await cutWorkflowSelection(state, storage, { nodeIds: ['a'], confirmDelete: removed => {
        removed.nodes[0]!.data!.label = 'Modified by host';
        removed.edges[0]!.data!.semantic = 'Modified by host';
        return true;
      }, request: () => 'accept' });
      expect(outcome).toBe('committed'); expect(state.getNode('a')).toBeUndefined();
      expect(state.getNode('b')).toBeDefined(); expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['out']);
    } finally { state.destroy(); }
  });
  it('records a mixed nested paste as one transaction and preserves it through rejected and deferred history operations', async () => {
    const base = graph(); const initial = { nodes: [...base.nodes,
      { id: 'inner', parentId: 'group', position: { x: 20, y: 10 }, width: 60, height: 40, group: { expanded: true } },
      { id: 'leaf', parentId: 'inner', position: { x: 5, y: 8 }, width: 10, height: 10 },
    ], edges: [...base.edges, { id: 'nested', source: 'leaf', target: 'a' }] };
    const state = createGraphState(initial); const history = createWorkflowHistory(state); const storage = clipboard();
    try {
      await copyWorkflowSelection(state, storage, { nodeIds: ['group'], edgeIds: ['out'] });
      const before = state.getSnapshot();
      history.begin();
      expect(await pasteWorkflowSelection(state, storage, { request: () => 'accept' })).toBe('committed');
      expect(history.commit()).toBe(true); const pasted = state.getSnapshot();
      expect(state.getNode('inner-copy')).toMatchObject({ parentId: 'group-copy' });
      expect(state.getNode('leaf-copy')).toMatchObject({ parentId: 'inner-copy' });
      expect(pasted.edges.find(edge => edge.id === 'nested-copy')).toMatchObject({ source: 'leaf-copy', target: 'a-copy' });
      expect(pasted.edges.find(edge => edge.id === 'out-copy')).toMatchObject({ source: 'b-copy', target: 'external' });
      expect(history.undo(() => 'reject')).toBe('cancelled'); expect(state.getSnapshot()).toEqual(pasted);
      let proposal!: { proposalId: symbol; after: typeof before };
      expect(history.undo(request => { proposal = request; return 'defer'; })).toBe('proposed');
      expect(state.getSnapshot()).toEqual(pasted);
      state.sync(proposal.after, { source: proposal.proposalId }); expect(state.getSnapshot()).toEqual(before);
      expect(history.redo(() => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(pasted);
    } finally { history.dispose(); state.destroy(); }
  });
  it('copies, pastes and cuts ordinary parent descendants only under the explicit policy', async () => {
    const state = createGraphState({ nodes: [
      { id: 'plain', position: { x: 100, y: 50 }, width: 80, height: 40 },
      { id: 'child', parentId: 'plain', position: { x: 10, y: 5 }, width: 20, height: 10 },
      { id: 'leaf', parentId: 'child', position: { x: 2, y: 3 } },
    ], edges: [{ id: 'edge', source: 'child', target: 'leaf' }] });
    const storage = clipboard(); const parentPolicy = 'any-node' as const;
    await copyWorkflowSelection(state, storage, { nodeIds: ['plain'], parentPolicy });
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes.map(node => node.id)).toEqual(['plain', 'child', 'leaf']);
    await expect(pasteWorkflowSelection(state, storage, { request: () => 'accept' })).rejects.toThrow(/invalid hierarchy/);
    expect(await pasteWorkflowSelection(state, storage, { parentPolicy, offset: { x: 20, y: 30 }, request: () => 'accept' })).toBe('committed');
    expect(state.getNode('plain-copy')?.position).toEqual({ x: 120, y: 80 });
    expect(state.getNode('child-copy')).toMatchObject({ parentId: 'plain-copy', position: { x: 10, y: 5 } });
    expect(state.getNode('leaf-copy')).toMatchObject({ parentId: 'child-copy', position: { x: 2, y: 3 } });
    const confirmDelete = vi.fn((_removed: { readonly nodes: readonly { id: string }[] }) => true);
    expect(await cutWorkflowSelection(state, storage, { nodeIds: ['plain'], parentPolicy, confirmDelete, request: () => 'accept' })).toBe('committed');
    expect(confirmDelete.mock.calls[0]![0].nodes.map(node => node.id)).toEqual(['plain', 'child', 'leaf']);
    expect(state.getNode('child')).toBeUndefined(); expect(state.getNode('child-copy')).toBeDefined(); state.destroy();
  });
  it('copies a nested selection, roots it absolutely and pastes with fresh IDs and internal edge geometry', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['a', 'b'] });
    const fragment = deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]);
    expect(fragment.graph.nodes[0]).toMatchObject({ id: 'a', position: { x: 140, y: 130 } });
    expect(fragment.graph.nodes[0]).not.toHaveProperty('parentId'); expect(fragment.graph.edges).toHaveLength(3);
    const result = await pasteWorkflowSelection(state, storage, { offset: { x: 25, y: 35 }, request: () => 'accept' });
    expect(result).toBe('committed'); const next = state.getSnapshot();
    expect(next.nodes.find((node) => node.id === 'a-copy')?.position).toEqual({ x: 165, y: 165 });
    expect(next.edges.find((edge) => edge.id === 'one-copy')).toMatchObject({ source: 'a-copy', target: 'b-copy', sourceHandle: 'out', targetHandle: 'in', controlPoints: [{ x: 195, y: 185 }] });
    expect(next.edges.find((edge) => edge.id === 'loop-copy')).toMatchObject({ source: 'a-copy', target: 'a-copy' });
    await pasteWorkflowSelection(state, storage, { request: () => 'accept' }); expect(state.getNode('a-copy-2')).toBeDefined(); state.destroy();
  });
  it('includes children of a copied group and preserves relative positions when pasted', async () => {
    const state = createGraphState(graph()); const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['group'] });
    await pasteWorkflowSelection(state, storage, { offset: { x: 10, y: 15 }, request: () => 'accept' });
    expect(state.getNode('group-copy')?.position).toEqual({ x: 110, y: 115 });
    expect(state.getNode('a-copy')).toMatchObject({ parentId: 'group-copy', position: { x: 40, y: 30 } }); state.destroy();
  });
  it('never confirms or deletes when clipboard writing fails, and honors rejection/defer', async () => {
    const state = createGraphState(graph()); const before = state.getSnapshot(); const confirmDelete = vi.fn(() => true); const request = vi.fn(() => 'accept' as const);
    await expect(cutWorkflowSelection(state, { writeText: async () => { throw new Error('write failed'); } }, { nodeIds: ['a'], confirmDelete, request })).rejects.toThrow('write failed');
    expect(confirmDelete).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before);
    const storage = clipboard(); expect(await cutWorkflowSelection(state, storage, { nodeIds: ['a'], confirmDelete: () => false, request })).toBe('cancelled');
    expect(await cutWorkflowSelection(state, storage, { nodeIds: ['a'], confirmDelete: () => true, request: () => 'defer' })).toBe('proposed'); expect(state.getSnapshot()).toEqual(before); state.destroy();
  });
  it('cuts atomically after confirmation and rejects stale graph updates during clipboard write', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    await expect(cutWorkflowSelection(state, { writeText: async () => { state.updateNode('external', { position: { x: 600, y: 0 } }); } }, { nodeIds: ['a'], confirmDelete: () => true, request: () => 'accept' })).rejects.toThrow(/changed before/);
    expect(state.getNode('a')).toBeDefined();
    expect(await cutWorkflowSelection(state, storage, { nodeIds: ['a'], confirmDelete: () => true, request: () => 'accept' })).toBe('committed');
    expect(state.getNode('a')).toBeUndefined(); expect(state.getSnapshot().edges.map((edge) => edge.id)).toEqual(['out']); state.destroy();
  });
  it('does not open a stale deletion confirmation after the graph changes or is destroyed during clipboard write', async () => {
    for (const change of ['update', 'restored', 'destroy'] as const) {
      const state = createGraphState(graph()); let finish!: () => void;
      const confirmDelete = vi.fn(() => true); const request = vi.fn(() => 'accept' as const);
      const pending = cutWorkflowSelection(state, { writeText: () => new Promise<void>(resolve => { finish = resolve; }) }, { nodeIds: ['a'], confirmDelete, request });
      if (change === 'destroy') state.destroy(); else {
        state.updateNode('external', { position: { x: 600, y: 0 } });
        if (change === 'restored') state.updateNode('external', { position: { x: 500, y: 0 } });
      }
      finish(); await expect(pending).rejects.toThrow(change === 'destroy' ? /destroyed/i : /changed before/i);
      expect(confirmDelete).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(state.getNode('a')).toBeDefined(); state.destroy();
    }
  });
  it('rejects unsupported metadata and malformed input without writes or mutations', async () => {
    const state = createGraphState({ nodes: [{ id: 'bad', position: { x: 0, y: 0 }, data: { fn: () => 1 } }], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await expect(copyWorkflowSelection(state, storage, { nodeIds: ['bad'] })).rejects.toThrow(/serializable/i); expect(storage.writeText).not.toHaveBeenCalled();
    await expect(pasteWorkflowSelection(state, { readText: async () => '{bad' }, { request: () => 'accept' })).rejects.toThrow(/JSON/); expect(state.getSnapshot().nodes).toHaveLength(1); state.destroy();
  });
  it.each(['reject', 'defer'] as const)('does not paste when controlled host chooses %s', async (decision) => {
    const state = createGraphState(graph()); const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['a', 'b'] }); const before = state.getSnapshot();
    expect(await pasteWorkflowSelection(state, storage, { request: () => decision })).toBe(decision === 'reject' ? 'cancelled' : 'proposed');
    expect(state.getSnapshot()).toEqual(before); state.destroy();
  });
  it('provides stable readonly ID snapshots to custom factories', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['a', 'b'] });
    const snapshots: ReadonlySet<string>[] = [];
    let savedIterator: Iterator<string> | undefined;
    const result = await pasteWorkflowSelection(state, storage, {
      createNodeId: (id, used) => {
        snapshots.push(used);
        expect(used.has(id)).toBe(true);
        for (const operation of ['add', 'delete', 'clear'] as const) {
          expect(() => (used as Set<string>)[operation]('injected')).toThrow(TypeError);
        }
        if (!savedIterator) savedIterator = used.values();
        const seen: string[] = []; const receiver = { tag: 'receiver' };
        used.forEach(function (this: typeof receiver, value, key, set) {
          expect(this).toBe(receiver); expect(key).toBe(value); expect(set).toBe(used); seen.push(value);
        }, receiver);
        expect(seen).toEqual([...used]);
        expect([...used.keys()]).toEqual([...used.values()]);
        expect([...used.entries()]).toEqual(seen.map(value => [value, value]));
        expect(used.size).toBe(seen.length);
        return `${id}-custom`;
      },
      request: () => 'accept',
    });
    expect(result).toBe('committed');
    expect(snapshots.length).toBeGreaterThan(1);
    expect(snapshots[0].has('a-custom')).toBe(false);
    expect(snapshots[1].has('a-custom')).toBe(true);
    expect([...snapshots[0]]).not.toContain('a-custom');
    expect(Array.from({ [Symbol.iterator]: () => savedIterator! })).toEqual([...snapshots[0]]);
    expect(snapshots[1].has('injected')).toBe(false);
    state.destroy();
  });
  it('rejects custom IDs colliding with an earlier allocation', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['a', 'b'] });
    const before = state.getSnapshot();
    await expect(pasteWorkflowSelection(state, storage, { createNodeId: () => 'same-new-id', request: () => 'accept' })).rejects.toThrow(/already exists/);
    expect(state.getSnapshot()).toEqual(before);
    state.destroy();
  });
  it('rejects colliding factory IDs and preserves newer state during a reentrant request', async () => {
    const state = createGraphState(graph()); const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    await expect(pasteWorkflowSelection(state, storage, { createNodeId: () => 'a', request: () => 'accept' })).rejects.toThrow(/already exists/);
    await expect(pasteWorkflowSelection(state, storage, { request: () => { state.updateNode('external', { position: { x: 700, y: 0 } }); return 'accept'; } })).rejects.toThrow(/changed during/);
    expect(state.getSnapshot().nodes).toHaveLength(4); expect(state.getNode('external')?.position.x).toBe(700); state.destroy();
  });
  it('uses measured ancestor dimensions only when needed for a detached child', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 0 }, origin: [0.5, 0] as const, group: { expanded: true } },
      { id: 'child', position: { x: 10, y: 0 }, parentId: 'parent' },
      { id: 'unrelated', position: { x: 0, y: 0 }, origin: [0.5, 0] as const, group: { expanded: true } },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await expect(copyWorkflowSelection(state, storage, { nodeIds: ['child'] })).rejects.toThrow(/Measured dimensions.*parent/);
    await copyWorkflowSelection(state, storage, { nodeIds: ['child'], measureNode: (node) => node.id === 'parent' ? { width: 80, height: 10 } : undefined });
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes[0]?.position).toEqual({ x: 70, y: 0 }); state.destroy();
  });

  it('copies edge-only selections, retaining endpoints, handles, waypoints, parallel edges and self loops', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: [], edgeIds: ['one', 'parallel', 'loop'] });
    const fragment = deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]); expect(fragment.graph.nodes).toEqual([]); expect(fragment.graph.edges.map((edge) => edge.id)).toEqual(['one', 'parallel', 'loop']);
    expect(await pasteWorkflowSelection(state, storage, { request: () => 'accept' })).toBe('committed');
    expect(state.getEdge('one-copy')).toMatchObject({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', controlPoints: [{ x: 170, y: 150 }], data: { semantic: 'failure' } });
    expect(state.getEdge('parallel-copy')).toMatchObject({ source: 'a', target: 'b' }); expect(state.getEdge('loop-copy')).toMatchObject({ source: 'a', target: 'a' });
    await pasteWorkflowSelection(state, storage, { request: () => 'accept' }); expect(state.getEdge('one-copy-2')).toBeDefined(); state.destroy();
  });
  it('remaps copied endpoints and keeps unselected endpoints and path geometry for mixed selections', async () => {
    const state = createGraphState(graph()); const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['b'], edgeIds: ['out'] });
    expect(await pasteWorkflowSelection(state, storage, { offset: { x: 11, y: 12 }, request: () => 'accept' })).toBe('committed');
    expect(state.getEdge('out-copy')).toMatchObject({ source: 'b-copy', target: 'external' }); expect(state.getNode('b-copy')?.position).toEqual({ x: 211, y: 142 }); state.destroy();
  });
  it('fails without mutations or host proposal when a referenced endpoint is missing', async () => {
    const source = createGraphState(graph()); const storage = clipboard(); await copyWorkflowSelection(source, storage, { nodeIds: [], edgeIds: ['one'] });
    const destination = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] as { id: string; source: string; target: string }[] }); const before = destination.getSnapshot(); const request = vi.fn(() => 'accept' as const);
    await expect(pasteWorkflowSelection(destination, storage, { request })).rejects.toThrow(/endpoint.*missing/i); expect(request).not.toHaveBeenCalled(); expect(destination.getSnapshot()).toEqual(before); source.destroy(); destination.destroy();
  });
  it('does not mistake a new copied node ID for an unresolved external endpoint', async () => {
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] as { id: string; source: string; target: string }[] });
    const fragment = { version: 1, graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [{ id: 'dangling', source: 'a', target: 'a-copy' }] }, viewport: { x: 0, y: 0, zoom: 1 } };
    const before = state.getSnapshot(); const request = vi.fn(() => 'accept' as const);
    await expect(pasteWorkflowSelection(state, { readText: async () => JSON.stringify(fragment) }, { request })).rejects.toThrow(/endpoint.*missing/i);
    expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before); state.destroy();
  });
  it.each(['reject', 'defer'] as const)('preserves edge-only cut for host %s', async (decision) => {
    const state = createGraphState(graph(), { controlled: { nodes: true, edges: false } }); const storage = clipboard(); const before = state.getSnapshot(); const confirm = vi.fn((_removed: { nodes: unknown[]; edges: unknown[] }) => true);
    expect(await cutWorkflowSelection(state, storage, { nodeIds: [], edgeIds: ['one', 'loop'], confirmDelete: confirm, request: () => decision })).toBe(decision === 'reject' ? 'cancelled' : 'proposed');
    expect(confirm.mock.calls[0]![0]).toMatchObject({ nodes: [], edges: [{ id: 'one' }, { id: 'loop' }] }); expect(state.getSnapshot()).toEqual(before); state.destroy();
  });
  it('cuts only explicitly selected edges after clipboard write and host confirmation', async () => {
    const state = createGraphState(graph()); const storage = clipboard();
    expect(await cutWorkflowSelection(state, storage, { nodeIds: [], edgeIds: ['one'], confirmDelete: () => true, request: () => 'accept' })).toBe('committed');
    expect(state.getSnapshot().nodes).toHaveLength(4); expect(state.getEdge('one')).toBeUndefined(); expect(state.getEdge('parallel')).toBeDefined();
    expect(await pasteWorkflowSelection(state, storage, { request: () => 'accept' })).toBe('committed'); expect(state.getEdge('one-copy')).toMatchObject({ source: 'a', target: 'b' }); state.destroy();
  });
  it('rejects malformed control points and overflowing paste offsets atomically', async () => {
    const state = createGraphState(graph()); const before = state.getSnapshot(); const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['a', 'b'] });
    const malformed = JSON.parse(storage.writeText.mock.calls[0]![0]); malformed.graph.edges[0].controlPoints = [{ x: 'invalid', y: 0 }];
    await expect(pasteWorkflowSelection(state, { readText: async () => JSON.stringify(malformed) }, { request: () => 'accept' })).rejects.toThrow(/control points/);
    const enormous = JSON.parse(storage.writeText.mock.calls[0]![0]); enormous.graph.nodes[0].position.x = Number.MAX_VALUE;
    await expect(pasteWorkflowSelection(state, { readText: async () => JSON.stringify(enormous) }, { offset: { x: Number.MAX_VALUE, y: 0 }, request: () => 'accept' })).rejects.toThrow(/finite/);
    expect(state.getSnapshot()).toEqual(before); state.destroy();
  });

});

describe('clipboard coordinate extents', () => {
  it('detaches a child with the canvas default origin and measured parent dimensions', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 100 }, group: { expanded: true } },
      { id: 'child', parentId: 'parent', position: { x: 50, y: 50 }, width: 20, height: 20 },
    ], edges: [] as { id: string; source: string; target: string }[] });
    const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['child'], defaultOrigin: [.5, .5], measureNode: () => ({ width: 200, height: 200 }) });
    const child = deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes[0]!;
    expect(child.position).toEqual({ x: 50, y: 50 });
    await pasteWorkflowSelection(state, storage, { request: () => 'accept' });
    expect(state.getNode('child-copy')?.position).toEqual({ x: 70, y: 70 });
    state.destroy();
  });
  it('uses explicit origins in mixed nested hierarchies and preserves controlled cut proposals', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 100 }, width: 200, height: 100, group: { expanded: true } },
      { id: 'middle', parentId: 'parent', position: { x: 60, y: 40 }, width: 40, height: 40, origin: [0, 0] as const, group: { expanded: true } },
      { id: 'child', parentId: 'middle', position: { x: 20, y: 10 }, width: 20, height: 20 },
    ], edges: [] as { id: string; source: string; target: string }[] }, { controlled: { nodes: true } });
    const storage = clipboard();
    const result = await cutWorkflowSelection(state, storage, { nodeIds: ['child'], defaultOrigin: [.5, .5], confirmDelete: () => true, request: () => 'accept', commitMode: 'controlled' });
    expect(result).toBe('proposed');
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes[0]!.position).toEqual({ x: 80, y: 100 });
    expect(state.getNode('child')).toBeDefined(); state.destroy();
  });
  it('prefers measured dimensions over graph dimensions in the detached ancestor chain', async () => {
    const state = createGraphState({ nodes: [
      { id: 'p', position: { x: 100, y: 0 }, width: 100, height: 100, origin: [.5, 0] as const, group: { expanded: true } },
      { id: 'c', parentId: 'p', position: { x: 30, y: 0 }, width: 20, height: 20, origin: [0, 0] as const },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['c'], measureNode: node => node.id === 'p' ? { width: 200, height: 100 } : undefined });
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes[0]!.position.x).toBe(30);
    expect(state.getNode('p')!.width).toBe(100); state.destroy();
  });
  it('records a supplied source default origin for copied descendants without changing the graph', async () => {
    const state = createGraphState({ nodes: [
      { id: 'p', position: { x: 100, y: 100 }, width: 200, height: 200, group: { expanded: true } },
      { id: 'c', parentId: 'p', position: { x: 50, y: 50 }, width: 20, height: 20 },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['p'], defaultOrigin: [.5, .5] });
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes).toMatchObject([{ origin: [.5, .5] }, { origin: [.5, .5] }]);
    expect(state.getNode('c')).not.toHaveProperty('origin'); state.destroy();
  });
  it('validates the configured default origin before writing', async () => {
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await expect(copyWorkflowSelection(state, storage, { nodeIds: ['a'], defaultOrigin: [NaN, 0] })).rejects.toThrow(/origin/);
    expect(storage.writeText).not.toHaveBeenCalled(); state.destroy();
  });
  it('converts a detached child extent to flow coordinates and translates it with the pasted root', async () => {
    const original = { nodes: [
      { id: 'parent', position: { x: 100, y: 200 }, width: 200, height: 120, group: { expanded: true } },
      { id: 'child', parentId: 'parent', position: { x: 20, y: 30 }, width: 10, height: 10, extent: [[0, 0], [80, 90]] as const, expandParent: false },
    ], edges: [] as { id: string; source: string; target: string }[] };
    const state = createGraphState(original); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['child'] });
    const document = deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]);
    expect(document.graph.nodes[0]).toMatchObject({ id: 'child', position: { x: 120, y: 230 }, extent: [[100, 200], [180, 290]], expandParent: false });
    expect(document.graph.nodes[0]).not.toHaveProperty('parentId');
    expect(await pasteWorkflowSelection(state, storage, { offset: { x: 7, y: -8 }, request: () => 'accept' })).toBe('committed');
    expect(state.getNode('child-copy')).toMatchObject({ position: { x: 127, y: 222 }, extent: [[107, 192], [187, 282]] });
    expect(state.getNode('child')).toMatchObject(original.nodes[1]!);
    expect(original.nodes[1]!.extent).toEqual([[0, 0], [80, 90]]); state.destroy();
  });

  it('moves only root extents when pasting a group and retains relative child extents', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 100 }, width: 80, height: 80, extent: [[0, 0], [500, 500]] as const, group: { expanded: true } },
      { id: 'child', parentId: 'parent', position: { x: 10, y: 10 }, width: 10, height: 10, extent: [[0, 0], [50, 50]] as const },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['parent'] });
    await pasteWorkflowSelection(state, storage, { offset: { x: 20, y: 30 }, request: () => 'accept' });
    expect(state.getNode('parent-copy')).toMatchObject({ position: { x: 120, y: 130 }, extent: [[20, 30], [520, 530]] });
    expect(state.getNode('child-copy')).toMatchObject({ parentId: 'parent-copy', position: { x: 10, y: 10 }, extent: [[0, 0], [50, 50]] });
    state.destroy();
  });

  it('retains existing parent-bound metadata when detaching a copied child', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 100, y: 100 }, width: 80, height: 80, group: { expanded: true } },
      { id: 'child', parentId: 'parent', position: { x: 10, y: 10 }, extent: 'parent' as const, expandParent: true },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard();
    await copyWorkflowSelection(state, storage, { nodeIds: ['child'] });
    expect(deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]).graph.nodes[0]).toMatchObject({ id: 'child', extent: 'parent', expandParent: true });
    state.destroy();
  });

  it('copies and pastes unbounded extents while translating finite bounds', async () => {
    const state = createGraphState({ nodes: [
      { id: 'parent', position: { x: 10, y: 10 }, group: { expanded: true } },
      { id: 'child', parentId: 'parent', position: { x: 1, y: 1 }, extent: [[-Infinity, 0], [Infinity, 100]] as const },
    ], edges: [] as { id: string; source: string; target: string }[] }); const storage = clipboard(); const before = state.getSnapshot();
    await copyWorkflowSelection(state, storage, { nodeIds: ['child'] });
    const document = deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]);
    expect(document.version).toBe(2);
    expect(document.graph.nodes[0]).toMatchObject({ extent: [[-Infinity, 10], [Infinity, 110]] });
    expect(state.getSnapshot()).toEqual(before);
    expect(await pasteWorkflowSelection(state, storage, { offset: { x: 5, y: 7 }, request: () => 'accept' })).toBe('committed');
    expect(state.getNode('child-copy')).toMatchObject({ extent: [[-Infinity, 17], [Infinity, 117]] });
    state.destroy();
  });

  it('rejects overflow in translated root extents before requesting a paste', async () => {
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 }, extent: [[0, 0], [Number.MAX_VALUE, 100]] as const }], edges: [] as { id: string; source: string; target: string }[] });
    const storage = clipboard(); const request = vi.fn(() => 'accept' as const); await copyWorkflowSelection(state, storage, { nodeIds: ['a'] }); const before = state.getSnapshot();
    await expect(pasteWorkflowSelection(state, storage, { offset: { x: Number.MAX_VALUE, y: 0 }, request })).rejects.toThrow(/extent.*finite/i);
    expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before); state.destroy();
  });

  it('returns a controlled proposal with translated extents without mutating the graph', async () => {
    const state = createGraphState({ nodes: [{ id: 'a', position: { x: 10, y: 10 }, width: 10, height: 10, extent: [[0, 0], [100, 100]] as const }], edges: [] as { id: string; source: string; target: string }[] }, { controlled: { nodes: true, edges: true } });
    const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['a'] }); const before = state.getSnapshot();
    const request = vi.fn((plan: { after: { nodes: readonly unknown[] } }) => { expect(plan.after.nodes[1]).toMatchObject({ position: { x: 15, y: 17 }, extent: [[5, 7], [105, 107]] }); return 'defer' as const; });
    expect(await pasteWorkflowSelection(state, storage, { offset: { x: 5, y: 7 }, request })).toBe('proposed');
    expect(state.getSnapshot()).toEqual(before); state.destroy();
  });
});

it('rejects a stale extent paste and preserves the host update', async () => {
  const state = createGraphState({ nodes: [{ id: 'a', position: { x: 10, y: 10 }, extent: [[0, 0], [100, 100]] as const }], edges: [] as { id: string; source: string; target: string }[] });
  const storage = clipboard(); await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
  await expect(pasteWorkflowSelection(state, storage, { request: () => { state.updateNode('a', { position: { x: 30, y: 10 } }); return 'accept'; } })).rejects.toThrow(/changed during/i);
  expect(state.getNode('a')?.position).toEqual({ x: 30, y: 10 }); expect(state.getNode('a-copy')).toBeUndefined(); state.destroy();
});

it.each([true,false])('rejects a stale cut after async confirmation, including a restored graph (revision available: %s)', async withRevision => {
  const state=createGraphState(graph()); const exposed=withRevision?state:{...state,getRevision:undefined}; const storage=clipboard(); let finish!: (value:boolean)=>void;
  const confirmation=vi.fn(()=>new Promise<boolean>(resolve=>{finish=resolve;})); const request=vi.fn(()=> 'accept' as const);
  const pending=cutWorkflowSelection(exposed,storage,{nodeIds:['a'],confirmDelete:confirmation,request});
  await vi.waitFor(()=>expect(confirmation).toHaveBeenCalledOnce()); const before=state.getNode('a')!;
  state.updateNode('a',{position:{x:before.position.x+1,y:before.position.y}});state.updateNode('a',{position:before.position});finish(true);
  await expect(pending).rejects.toThrow(/changed during cut confirmation/);expect(state.getNode('a')).toBeDefined();expect(request).not.toHaveBeenCalled();expect(await storage.readText()).not.toBe('');state.destroy();
});

it.each(['false',0,null,{},undefined])('rejects nonboolean confirmation %j without deleting after clipboard write', async value => {
  const state=createGraphState(graph());const storage=clipboard();const request=vi.fn(()=> 'accept' as const);
  await expect(cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>Promise.resolve(value as boolean),request})).rejects.toThrow(/must return a boolean/);
  expect(state.getNode('a')).toBeDefined();expect(await storage.readText()).not.toBe('');expect(request).not.toHaveBeenCalled();state.destroy();
});

it('propagates aborted or failed confirmation without deleting or rolling back clipboard', async () => {
  for (const failure of [new DOMException('aborted','AbortError'),new Error('confirmation failed')]) {
    const state=createGraphState(graph());const storage=clipboard();const request=vi.fn(()=> 'accept' as const);
    await expect(cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>Promise.reject(failure),request})).rejects.toBe(failure);
    expect(state.getNode('a')).toBeDefined();expect(await storage.readText()).not.toBe('');expect(request).not.toHaveBeenCalled();state.destroy();
  }
});

it.each(['cancel','invalid','success'] as const)('unsubscribes cut change tracking after %s', async outcome => {
  const state=createGraphState(graph());const storage=clipboard();const subscribe=state.subscribeChanges.bind(state);const unsubscriptions: ReturnType<typeof vi.fn>[]=[];
  vi.spyOn(state,'subscribeChanges').mockImplementation(listener=>{const stop=subscribe(listener);const tracked=vi.fn(stop);unsubscriptions.push(tracked);return tracked;});
  const confirmation=()=>outcome==='invalid'?('false' as unknown as boolean):outcome==='success';
  const pending=cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:confirmation,request:()=> 'accept'});
  if(outcome==='invalid') await expect(pending).rejects.toThrow(/boolean/);else expect(await pending).toBe(outcome==='success'?'committed':'cancelled');
  expect(unsubscriptions.length).toBeGreaterThan(0);for(const stop of unsubscriptions) expect(stop).toHaveBeenCalledOnce();state.destroy();
});

it('honors delete hook transformations and copies every actually proposed node and edge', async () => {
  const nodes=[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:100,y:0}},{id:'c',position:{x:200,y:0}}];const edges=[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}];
  const hook=vi.fn(()=>({nodes:[nodes[1]!],edges:[edges[0]!,edges[1]!]}));const state=createGraphState({nodes,edges},{onBeforeDelete:hook});const storage=clipboard();const confirm=vi.fn((_selection: {nodes:typeof nodes;edges:typeof edges})=>true);
  expect(await cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:confirm,request:()=> 'accept'})).toBe('committed');
  const doc=deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]);expect(doc.graph.nodes.map(n=>n.id)).toEqual(['b']);expect(doc.graph.edges.map(e=>e.id)).toEqual(['ab','bc']);
  expect(confirm.mock.calls[0]![0]).toMatchObject({nodes:[{id:'b'}],edges:[{id:'ab'},{id:'bc'}]});expect(hook).toHaveBeenCalledOnce();expect(state.getNode('a')).toBeDefined();expect(state.getNode('b')).toBeUndefined();
  expect(await pasteWorkflowSelection(state,storage,{request:()=> 'accept'})).toBe('committed');expect(state.getEdge('ab-copy')).toMatchObject({source:'a',target:'b-copy'});expect(state.getEdge('bc-copy')).toMatchObject({source:'b-copy',target:'c'});state.destroy();
});

it('rejects protected or excluded incident edges before writing the clipboard', async () => {
  const initial={nodes:[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:1,y:0}}],edges:[{id:'e',source:'a',target:'b'}]};
  for(const kind of ['protected','hook'] as const){const storage=clipboard();const state=createGraphState(initial,kind==='protected'?{defaultEdgeDeletable:()=>false}:{onBeforeDelete:()=>({nodes:[initial.nodes[0]!],edges:[]})});
    await expect(cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).rejects.toThrow(/incident edge/);expect(storage.writeText).not.toHaveBeenCalled();expect(state.getNode('a')).toBeDefined();expect(state.getEdge('e')).toBeDefined();state.destroy();}
});

it('vetoes before clipboard write and reports missing safe preparation explicitly', async () => {
  const veto=createGraphState(graph(),{onBeforeDelete:()=>false});const storage=clipboard();expect(await cutWorkflowSelection(veto,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).toBe('cancelled');expect(storage.writeText).not.toHaveBeenCalled();veto.destroy();
  const state=createGraphState(graph());const host={...state,prepareDeletion:undefined};await expect(cutWorkflowSelection(host,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).rejects.toThrow(/prepared deletion/);expect(storage.writeText).not.toHaveBeenCalled();state.destroy();
});

it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('cuts safely under independent ownership %o', async controlled => {
  const nodes=[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:1,y:0}},{id:'c',position:{x:2,y:0}}];const edges=[{id:'ab',source:'a',target:'b'}];
  const state=createGraphState({nodes,edges},{controlled});const storage=clipboard();const proposals=vi.fn(),events=vi.fn();state.subscribeProposals(proposals);state.subscribeDeletion(events);
  const result=await cutWorkflowSelection(state,storage,{nodeIds:['a','c'],commitMode:'controlled',confirmDelete:()=>true,request:()=> 'accept'});
  expect(result).toBe(controlled.nodes&&controlled.edges?'proposed':controlled.nodes||controlled.edges?'partial':'committed');
  expect(state.getNode('a')!==undefined||state.getEdge('ab')===undefined).toBe(true);expect(proposals).toHaveBeenCalled();expect(events).toHaveBeenCalled();
  const doc=deserializeWorkflowGraph(storage.writeText.mock.calls[0]![0]);expect(doc.graph.nodes.map(n=>n.id)).toEqual(['a','c']);expect(doc.graph.edges.map(e=>e.id)).toEqual(['ab']);state.destroy();
});

it('rejects a legacy prepared adapter without incident-edge protection before writing', async () => {
  const state=createGraphState(graph());const storage=clipboard();
  const host={...state,prepareDeletion:()=>({selection:{nodes:[state.getNode('a')!],edges:[]},commit:()=>({nodes:[],edges:[],proposed:{nodes:[],edges:[]},status:'cancelled' as const})})};
  await expect(cutWorkflowSelection(host,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).rejects.toThrow(/incident-edge protection/);
  expect(storage.writeText).not.toHaveBeenCalled();expect(state.getNode('a')).toBeDefined();state.destroy();
});

it('rejects a transformed parent-only cut that would leave a child orphaned', async () => {
  const nodes=[{id:'parent',position:{x:0,y:0},group:{expanded:true}},{id:'child',parentId:'parent',position:{x:1,y:1}}];const storage=clipboard();
  const state=createGraphState({nodes,edges:[] as {id:string;source:string;target:string}[]},{onBeforeDelete:()=>({nodes:[nodes[0]!],edges:[]})});
  await expect(cutWorkflowSelection(state,storage,{nodeIds:['parent'],confirmDelete:()=>true,request:()=> 'accept'})).rejects.toThrow(/child remains/);
  expect(storage.writeText).not.toHaveBeenCalled();expect(state.getNode('parent')).toBeDefined();expect(state.getNode('child')).toBeDefined();state.destroy();
});

it('copies a cut incident edge and reports when the destination lacks its external endpoint', async () => {
  const nodes=[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:100,y:0}}];const edges=[{id:'ab',source:'a',target:'b'}];const storage=clipboard();const source=createGraphState({nodes,edges});
  expect(await cutWorkflowSelection(source,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).toBe('committed');
  const fragment=deserializeWorkflowGraph(await storage.readText());expect(fragment.graph.nodes.map(n=>n.id)).toEqual(['a']);expect(fragment.graph.edges.map(e=>e.id)).toEqual(['ab']);
  const other=createGraphState({nodes:[] as typeof nodes,edges:[] as typeof edges});await expect(pasteWorkflowSelection(other,storage,{request:()=> 'accept'})).rejects.toThrow(/endpoint is missing/);
  expect(other.getSnapshot().nodes).toEqual([]);expect(await pasteWorkflowSelection(source,storage,{request:()=> 'accept'})).toBe('committed');expect(source.getEdge('ab-copy')).toMatchObject({source:'a-copy',target:'b'});source.destroy();other.destroy();
});

it('orders hook, clipboard, confirmation, request and deletion events without a second hook', async () => {
  const order:string[]=[];const state=createGraphState(graph(),{onBeforeDelete:async selected=>{order.push('hook');return selected;},onChange:()=>{order.push('onChange');}});
  state.subscribeDeletion(event=>order.push(event.type));state.subscribeProposals(()=>order.push('proposal'));state.subscribeChanges(()=>order.push('change'));
  const result=await cutWorkflowSelection(state,{writeText:async()=>{order.push('write');}},{nodeIds:['a'],confirmDelete:()=>{order.push('confirm');return true;},request:()=>{order.push('request');return 'accept';}});
  expect(result).toBe('committed');expect(order).toEqual(['hook','write','confirm','request','onChange','edges','nodes','delete','proposal','proposal','change']);state.destroy();
});

it('rejects a hook that tries to add a protected node to the prepared cut before clipboard write', async()=>{
  const nodes=[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:1,y:0},deletable:false}];const state=createGraphState({nodes,edges:[] as {id:string;source:string;target:string}[]},{onBeforeDelete:()=>({nodes:[nodes[1]!],edges:[]})});const storage=clipboard();
  await expect(cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'})).rejects.toThrow(/protected node/);expect(storage.writeText).not.toHaveBeenCalled();expect(state.getNode('b')).toBeDefined();state.destroy();
});

it('never writes clipboard if async delete policy becomes stale or rejects', async()=>{
  for(const mode of ['stale','reject'] as const){let resolve!: (value:boolean)=>void;let reject!: (error:unknown)=>void;const hook=vi.fn(()=>new Promise<boolean>((yes,no)=>{resolve=yes;reject=no;}));const state=createGraphState(graph(),{onBeforeDelete:hook});const storage=clipboard();
    const pending=cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'});expect(hook).toHaveBeenCalledOnce();
    if(mode==='stale'){const original=state.getNode('a')!;state.updateNode('a',{position:{x:9,y:9}});state.updateNode('a',{position:original.position});resolve(true);}else reject(new Error('policy failed'));
    await expect(pending).rejects.toThrow(mode==='stale'?/changed while deletion was pending/:/policy failed/);expect(storage.writeText).not.toHaveBeenCalled();expect(state.getNode('a')).toBeDefined();state.destroy();
  }
});

it.each([{nodes:false,edges:false},{nodes:true,edges:false},{nodes:false,edges:true},{nodes:true,edges:true}])('preserves explicit accept-to-sync cut semantics for ownership %o',async controlled=>{
  const nodes=[{id:'a',position:{x:0,y:0}},{id:'b',position:{x:1,y:0}}];const edges=[{id:'ab',source:'a',target:'b'}];
  const state=createGraphState({nodes,edges},{controlled});const storage=clipboard();const changes=vi.fn(),proposals=vi.fn();state.subscribeChanges(changes);state.subscribeProposals(proposals);
  const result=await cutWorkflowSelection(state,storage,{nodeIds:['a'],confirmDelete:()=>true,request:()=> 'accept'});
  expect(result).toBe('committed');expect(state.getNode('a')).toBeUndefined();expect(state.getEdge('ab')).toBeUndefined();expect(changes).toHaveBeenCalledOnce();expect(proposals).toHaveBeenCalled();state.destroy();
});

it.each([false, true])('awaits asynchronous paste validation and rejects stale changes, controlled=%s', async controlled => {
  const state = createGraphState(graph(), { controlled: { nodes: controlled, edges: controlled } }); const storage = clipboard();
  let release!: () => void; const wait = new Promise<void>(resolve => { release = resolve; }); const started = vi.fn(); const request = vi.fn(() => 'accept' as const);
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    const pending = pasteWorkflowSelection(state, storage, { validate: async () => { started(); await wait; }, request });
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce()); expect(request).not.toHaveBeenCalled();
    const before = state.getSnapshot(); const changed = { ...before, nodes: before.nodes.map(node => node.id === 'external' ? { ...node, position: { x: 700, y: 0 } } : node) };
    state.sync(changed); state.sync(before); release();
    await expect(pending).rejects.toThrow(/changed.*validat/i); expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before);
  } finally { state.destroy(); }
});

it('propagates asynchronous paste validation failure and does not request or commit', async () => {
  const state = createGraphState(graph()); const storage = clipboard(); const failure = new Error('invalid destination'); const request = vi.fn(() => 'accept' as const);
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] }); const before = state.getSnapshot();
    await expect(pasteWorkflowSelection(state, storage, { validate: async () => { throw failure; }, request })).rejects.toBe(failure);
    expect(request).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before);
  } finally { state.destroy(); }
});

it('does not delay the request after synchronous paste validation', async () => {
  const state = createGraphState(graph()); const storage = clipboard(); const events: string[] = [];
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    await pasteWorkflowSelection(state, storage, { validate: () => { events.push('validate'); queueMicrotask(() => events.push('microtask')); }, request: () => { events.push('request'); return 'reject'; } });
    expect(events).toEqual(['validate', 'request', 'microtask']);
  } finally { state.destroy(); }
});

it('commits a validated paste only after the asynchronous validator resolves', async () => {
  const state = createGraphState(graph()); const storage = clipboard(); let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; }); const started = vi.fn(); const request = vi.fn(() => 'accept' as const);
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    const pending = pasteWorkflowSelection(state, storage, { validate: async () => { started(); await wait; }, request });
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce()); expect(request).not.toHaveBeenCalled(); expect(state.getNode('a-copy')).toBeUndefined();
    release(); expect(await pending).toBe('committed'); expect(request).toHaveBeenCalledOnce(); expect(state.getNode('a-copy')).toBeDefined();
  } finally { state.destroy(); }
});

it('detects a reverted async-validation change when host state has no revision token', async () => {
  const state = createGraphState(graph()); const host = { ...state, getRevision: undefined }; const storage = clipboard(); let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; }); const started = vi.fn(); const request = vi.fn(() => 'accept' as const);
  try {
    await copyWorkflowSelection(host, storage, { nodeIds: ['a'] });
    const pending = pasteWorkflowSelection(host, storage, { validate: async () => { started(); await wait; }, request });
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce()); const before = state.getSnapshot();
    state.sync({ ...before, nodes: before.nodes.map(node => node.id === 'external' ? { ...node, position: { x: 700, y: 0 } } : node) }); state.sync(before); release();
    await expect(pending).rejects.toThrow(/changed.*validat/i); expect(request).not.toHaveBeenCalled();
  } finally { state.destroy(); }
});

it('preserves both a validation failure and host unsubscribe failure', async () => {
  const state = createGraphState(graph()); const storage = clipboard();
  const failure = new Error('validation failed'); const cleanup = new Error('unsubscribe failed');
  const host = { ...state, subscribeChanges: (listener: Parameters<typeof state.subscribeChanges>[0]) => {
    const unsubscribe = state.subscribeChanges(listener); return () => { unsubscribe(); throw cleanup; };
  } };
  try {
    await copyWorkflowSelection(host, storage, { nodeIds: ['a'] });
    await expect(pasteWorkflowSelection(host, storage, { validate: async () => { throw failure; }, request: () => 'accept' })).rejects.toMatchObject({ errors: [failure, cleanup] });
  } finally { state.destroy(); }
});

it('reads an asynchronous validator thenable once and waits for its resolution', async () => {
  const state = createGraphState(graph()); const storage = clipboard(); let reads = 0; let release!: () => void; const request = vi.fn(() => 'accept' as const);
  const thenable = Object.defineProperty({}, 'then', { get() { reads++; return reads === 1 ? (resolve: () => void) => { release = resolve; } : undefined; } });
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    const pending = pasteWorkflowSelection(state, storage, { validate: (() => thenable) as never, request });
    await vi.waitFor(() => expect(release).toBeTypeOf('function')); expect(request).not.toHaveBeenCalled();
    release(); expect(await pending).toBe('committed'); expect(reads).toBe(1);
  } finally { state.destroy(); }
});


it('keeps accepting synchronous void callbacks that return an ignored value', async () => {
  const state = createGraphState(graph()); const storage = clipboard();
  try {
    await copyWorkflowSelection(state, storage, { nodeIds: ['a'] });
    expect(await pasteWorkflowSelection(state, storage, { validate: plan => { const id: string = plan.after.nodes[0]!.id; expect(id).toBeTruthy(); return 1; }, request: () => 'reject' })).toBe('cancelled');
  } finally { state.destroy(); }
});
