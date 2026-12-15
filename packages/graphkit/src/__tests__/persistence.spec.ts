import { describe, expect, it } from 'vitest';
import { createWorkflowPersistence } from '../persistence.js';

const state = { positions: [{ id: 'a', x: -15, y: 42 }, { id: 'b', x: 5, y: 9 }], viewport: { x: 8, y: -20, zoom: 0.5 } };

describe('host-owned workflow persistence', () => {
  it('round-trips the full graph, nested group state and viewport through the same host', async () => {
    let stored: string | null = null;
    const store = createWorkflowPersistence({ load: () => stored, save: (value) => { stored = value; } });
    const graph = { nodes: [{ id: 'g', position: { x: 10, y: 20 }, group: { expanded: false } }, { id: 'n', parentId: 'g', position: { x: 2, y: 3 }, data: { keep: true } }], edges: [] };
    await store.saveGraph(graph, state.viewport);
    const restored = await store.restoreGraph<typeof graph.nodes[number]>();
    expect(restored).toEqual({ version: 1, graph, viewport: state.viewport });
    restored!.graph.nodes[0]!.position.x = 999;
    expect((await store.restoreGraph<typeof graph.nodes[number]>())!.graph.nodes[0]!.position.x).toBe(10);
  });
  it('persists and restores unbounded node extents without changing data nulls', async () => {
    let stored: string | null = null;
    const store = createWorkflowPersistence({ load: () => stored, save: (value) => { stored = value; } });
    const graph = { nodes: [{ id: 'n', position: { x: 0, y: 0 }, extent: [[-Infinity, 0], [Infinity, 100]], data: { value: null } }], edges: [] };
    await store.saveGraph(graph, state.viewport);
    expect(JSON.parse(stored!).version).toBe(2);
    expect(await store.restoreGraph()).toEqual({ version: 2, graph, viewport: state.viewport });
  });
  it('orders graph saves with presentation saves and reset and reports host failures', async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const writes: (string | null)[] = []; const failure = new Error('offline'); let failing = false;
    const store = createWorkflowPersistence({ load: () => null, save: async (value) => { if (failing) throw failure; if (value !== null && !writes.length) await wait; writes.push(value); } });
    const first = store.saveGraph({ nodes: [], edges: [] }, state.viewport);
    const second = store.save(state); const last = store.reset(); release();
    await Promise.all([first, second, last]);
    expect(writes.map((value) => value === null ? null : Object.keys(JSON.parse(value)))).toEqual([['version', 'graph', 'viewport'], ['version', 'positions', 'viewport'], null]);
    failing = true; await expect(store.saveGraph({ nodes: [], edges: [] }, state.viewport)).rejects.toBe(failure);
  });
  it('rejects malformed graph documents and non-JSON metadata without writing', async () => {
    let stored: string | null = JSON.stringify({ version: 2, graph: { nodes: [], edges: [] }, viewport: state.viewport });
    let writes = 0;
    const store = createWorkflowPersistence({ load: () => stored, save: () => { writes++; } });
    await expect(store.restoreGraph()).rejects.toThrow();
    await expect(store.saveGraph({ nodes: [{ id: 'n', position: { x: 0, y: 0 }, callback: () => {} }], edges: [] }, state.viewport)).rejects.toThrow(/serializable/i);
    expect(writes).toBe(0);
    stored = null;
    await expect(store.restoreGraph()).resolves.toBeNull();
  });
  it('round-trips positions and viewport through JSON without exposing mutable references', async () => {
    let stored: string | null = null;
    const store = createWorkflowPersistence({ load: () => stored, save: (value) => { stored = value; } });
    await store.save(state);
    const restored = await store.restore();
    expect(restored).toEqual(state);
    restored!.positions[0]!.x = 100;
    expect(await store.restore()).toEqual(state);
    await store.reset();
    expect(stored).toBeNull();
    expect(await store.restore()).toBeNull();
  });

  it('rejects malformed documents without reporting success', async () => {
    for (const value of ['{', '{}', JSON.stringify({ version: 1, ...state, viewport: { x: 0, y: 0, zoom: 0 } }), JSON.stringify({ version: 1, ...state, positions: [{ id: 'a', x: 1, y: 2 }, { id: 'a', x: 2, y: 3 }] })]) {
      const store = createWorkflowPersistence({ load: () => value, save: () => {} });
      await expect(store.restore()).rejects.toThrow();
    }
    const store = createWorkflowPersistence({ load: () => null, save: () => {} });
    await expect(store.save({ ...state, viewport: { ...state.viewport, zoom: NaN } })).rejects.toThrow();
  });

  it('propagates host load, save and reset failures, and works again after failure', async () => {
    const failure = new Error('disk offline');
    let fail = true;
    const store = createWorkflowPersistence({ load: () => { if (fail) throw failure; return null; }, save: () => { if (fail) throw failure; } });
    await expect(store.restore()).rejects.toBe(failure);
    await expect(store.save(state)).rejects.toBe(failure);
    await expect(store.reset()).rejects.toBe(failure);
    fail = false;
    await expect(store.save(state)).resolves.toBeUndefined();
  });

  it('orders concurrent writes so an older slow save cannot overwrite a later reset', async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const writes: (string | null)[] = [];
    const store = createWorkflowPersistence({ load: () => null, save: async (value) => { if (value !== null) await wait; writes.push(value); } });
    const first = store.save(state);
    const second = store.reset();
    release();
    await Promise.all([first, second]);
    expect(writes).toHaveLength(2);
    expect(writes[1]).toBeNull();
  });
});
