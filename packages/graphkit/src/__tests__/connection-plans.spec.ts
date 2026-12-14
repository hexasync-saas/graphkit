import { describe, expect, it, vi } from 'vitest';
import { findProximityConnection, materializeConnectionPlan, planGhostCleanup, planGhostConnection, planMultiConnection, planReconnectDrop } from '../connection-plans.js';
import { createGraphState } from '../graph-state.js';
import { applyPathEdit } from '../path-editing.js';
import { createWorkflowHandleIndex } from '../handles.js';

const graph = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'existing', source: 'a', target: 'b', data: { keep: true } }] };
const edge = (connection: { source: string; target: string }, index: number) => ({ id: `e${index}`, source: connection.source, target: connection.target, data: { keep: true } });

describe('connection editing plans', () => {
  it('plans multiple validated connections together without mutating source graph', () => {
    const changes = planMultiConnection(graph, [{ source: 'a', target: 'c' }, { source: 'b', target: 'c' }], { createEdge: edge });
    expect(changes?.edges).toHaveLength(2);
    expect(changes?.edges?.map((item) => item.type)).toEqual(['add', 'add']);
    expect(graph.edges).toHaveLength(1);
  });
  it('cancels the whole multi plan on a rejected connection and rejects duplicate IDs', () => {
    expect(planMultiConnection(graph, [{ source: 'a', target: 'c' }, { source: 'b', target: 'c' }], { createEdge: edge, validate: (value) => value.source !== 'b' })).toBeNull();
    expect(() => planMultiConnection(graph, [{ source: 'a', target: 'c' }, { source: 'b', target: 'c' }], { createEdge: (value) => edge(value, 0) })).toThrow(/duplicate/i);
    expect(graph.edges).toHaveLength(1);
  });
  it('plans a ghost node and temporary edge only after validating both', () => {
    const node = { id: 'ghost', position: { x: 3, y: 4 } };
    const plan = planGhostConnection(graph, { node, connection: { source: 'a', target: 'ghost' }, createEdge: edge });
    expect(plan?.nodes?.[0]).toMatchObject({ type: 'add', item: { id: 'ghost' } });
    expect(plan?.edges?.[0]).toMatchObject({ type: 'add', item: { source: 'a', target: 'ghost' } });
    expect(planGhostConnection(graph, { node: { id: 'ghost' }, connection: { source: 'a', target: 'ghost' }, createEdge: edge, validate: () => false })).toBeNull();
  });
  it('deletes an existing reconnect edge only on an explicitly enabled empty drop', () => {
    expect(planReconnectDrop(graph, 'existing', 'empty', true)?.edges).toEqual([{ type: 'remove', id: 'existing' }]);
    for (const reason of ['cancelled', 'invalid-target', 'error'] as const) expect(planReconnectDrop(graph, 'existing', reason, true)).toBeNull();
    expect(planReconnectDrop(graph, 'existing', 'empty', false)).toBeNull();
    expect(planReconnectDrop(graph, 'missing', 'empty', true)).toBeNull();
    expect(planReconnectDrop({ ...graph, edges: [{ ...graph.edges[0]!, deletable: false }] }, 'existing', 'empty', true)).toBeNull();
  });
  it('rejects invalid ghost identity, connections and thrown validators without modifying graph', () => {
    expect(() => planGhostConnection(graph, { node: { id: 'a' }, connection: { source: 'b', target: 'a' }, createEdge: edge })).toThrow(/duplicate/i);
    expect(() => planGhostConnection(graph, { node: { id: 'ghost' }, connection: { source: 'ghost', target: 'ghost' }, createEdge: edge })).toThrow(/exactly one/i);
    expect(() => planMultiConnection(graph, [{ source: 'missing', target: 'c' }], { createEdge: edge })).toThrow(/endpoint/i);
    expect(() => planMultiConnection(graph, [{ source: 'a', target: 'c' }], { createEdge: edge, validate: () => { throw new Error('validator'); } })).toThrow('validator');
    expect(graph.edges).toHaveLength(1);
  });
  it('cleans only a confirmed ghost after all incident edges are detached', () => {
    const withGhost = { nodes: [...graph.nodes, { id: 'ghost', ghost: true }], edges: [...graph.edges, { id: 'temp', source: 'a', target: 'ghost', data: { keep: true } }, { id: 'other', source: 'b', target: 'ghost', data: { keep: true } }] };
    const isGhost = (node: { id: string; ghost?: boolean }) => node.ghost === true;
    expect(planGhostCleanup(withGhost, 'a', ['existing'], isGhost)).toBeNull();
    expect(planGhostCleanup(withGhost, 'ghost', ['temp'], isGhost)).toBeNull();
    expect(planGhostCleanup(withGhost, 'ghost', ['temp', 'other'], isGhost)?.nodes).toEqual([{ type: 'remove', id: 'ghost' }]);
  });
  it('materializes ghost changes for host-atomic acceptance and detects a stale graph', () => {
    const changes = planGhostConnection(graph, { node: { id: 'ghost' }, connection: { source: 'a', target: 'ghost' }, createEdge: edge })!;
    const plan = materializeConnectionPlan(graph, changes);
    const state = createGraphState(graph, { controlled: { nodes: true, edges: false } });
    expect(applyPathEdit(state, plan, () => 'defer')).toBe('proposed'); expect(state.getSnapshot()).toEqual(graph);
    expect(applyPathEdit(state, plan, () => 'reject')).toBe('cancelled'); expect(state.getSnapshot()).toEqual(graph);
    expect(applyPathEdit(state, plan, () => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(plan.after);
    expect(() => applyPathEdit(state, plan, () => 'accept')).toThrow(/changed before/);
  });
  it('rejects stale changes before materialization, including newly conflicting IDs', () => {
    const changes = planMultiConnection(graph, [{ source: 'a', target: 'c' }], { createEdge: edge })!;
    const changed = { ...graph, edges: [...graph.edges, { id: 'e0', source: 'b', target: 'c', data: { keep: true } }] };
    expect(() => materializeConnectionPlan(changed, changes)).toThrow(/changed before/);
    expect(graph.edges).toHaveLength(1);
  });
  it('detaches host-created ghost and edge data at plan time', () => {
    const node = { id: 'ghost', data: { label: 'original' } };
    const made = { id: 'temp', source: 'a', target: 'ghost', data: { keep: true } };
    const changes = planGhostConnection(graph, { node, connection: { source: 'a', target: 'ghost' }, createEdge: () => made })!;
    node.data.label = 'changed'; made.data.keep = false;
    const result = materializeConnectionPlan(graph, changes);
    expect(result.after.nodes.at(-1)).toMatchObject({ data: { label: 'original' } });
    expect(result.after.edges.at(-1)).toMatchObject({ data: { keep: true } });
  });
  it('finds the nearest node by absolute position and excludes hidden or disabled targets', () => {
    const spatial = [
      { id: 'a', x: 0, y: 0 }, { id: 'b', x: 50, y: 0, hidden: true },
      { id: 'c', x: 80, y: 0 }, { id: 'd', x: 20, y: 0, connectable: false },
    ];
    expect(findProximityConnection(spatial, [], 'a', 100)).toEqual({ source: 'a', target: 'c' });
    expect(findProximityConnection(spatial, [], 'a', 80)).toBeNull();
    expect(findProximityConnection(spatial, [{ source: 'a', target: 'c' }], 'a', 100)).toBeNull();
    expect(findProximityConnection(spatial, [], 'a', 100, () => false)).toBeNull();
  });
  it('chooses the nearest valid nonduplicate candidate instead of stopping at an ineligible node', () => {
    const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }, { id: 'c', x: 40, y: 0 }];
    expect(findProximityConnection(nodes, [{ source: 'a', target: 'b' }], 'a', 100)).toEqual({ source: 'a', target: 'c' });
    expect(findProximityConnection(nodes, [], 'a', 100, (value) => value.target !== 'b')).toEqual({ source: 'a', target: 'c' });
  });
});

it('allows the host to opt into proximity parallel edges and validate explicit handles in the transaction', () => {
  const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 5, y: 0 }, { id: 'hidden', x: 1, y: 0, hidden: true }];
  const edges = [{ id: 'first', source: 'a', target: 'b', sourceHandle: 'one', targetHandle: 'one' }];
  expect(findProximityConnection(nodes, edges, 'a', 10)).toBeNull();
  const validate = vi.fn(() => true); const connection = findProximityConnection(nodes, edges, 'a', 10, validate, { allowParallelEdges: true });
  expect(connection).toEqual({ source: 'a', target: 'b' }); expect(validate).toHaveBeenCalledWith(connection);
  const withHandles = { ...connection!, sourceHandle: 'two', targetHandle: 'two' };
  const planned = planMultiConnection({ nodes: [{ id: 'a' }, { id: 'b' }], edges }, [withHandles], { validate: item => item.sourceHandle === 'two', createEdge: item => ({ id: 'second', ...item }) });
  expect(planned?.edges).toMatchObject([{ type: 'add', item: { id: 'second', sourceHandle: 'two', targetHandle: 'two' } }]);
  expect(findProximityConnection(nodes, edges, 'a', 10, () => false, { allowParallelEdges: true })).toBeNull();
  expect(() => findProximityConnection(nodes, edges, 'a', 10, undefined, { allowParallelEdges: 'yes' } as never)).toThrow(TypeError);
});

it('normalizes empty handles to the default before validation, creation and edge publication', () => {
  const validate = vi.fn(() => true); const createEdge = vi.fn((connection: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }) => ({ id: 'fresh', ...connection, sourceHandle: '', targetHandle: '', data: { keep: true } }));
  const plan = planMultiConnection(graph, [{ source: 'a', target: 'c', sourceHandle: '', targetHandle: '' }], { validate, createEdge });
  expect(validate).toHaveBeenCalledWith({ source: 'a', target: 'c', sourceHandle: null, targetHandle: null }); expect(createEdge.mock.calls[0]![0]).toMatchObject({ sourceHandle: null, targetHandle: null });
  expect(plan?.edges).toMatchObject([{ type: 'add', item: { sourceHandle: null, targetHandle: null } }]);
  const lookup = createWorkflowHandleIndex(); lookup.updateNode('a', [{ nodeId: 'a', id: null, type: 'source', side: 'right', x: 100, y: 20, width: 10, height: 10 }]);
  const item = plan!.edges![0]!; if (item.type !== 'add') throw new Error('Expected an added edge'); expect(lookup.get('a', 'source', (item.item as typeof item.item & { sourceHandle: string | null }).sourceHandle)).toMatchObject({ id: null, x: 100 });
  const explicit = vi.fn((connection: { source: string; target: string }) => ({ id: 'other', ...connection, data: { keep: true } }));
  planMultiConnection(graph, [{ source: 'a', target: 'c' }], { createEdge: explicit }); expect(explicit.mock.calls[0]![0]).toEqual({ source: 'a', target: 'c' });
});

it('never treats an asynchronous validator as an approved proximity or multi-connection', () => {
  const invalid = (() => Promise.resolve(false)) as never; const factory = vi.fn(edge);
  expect(() => findProximityConnection([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }], [], 'a', 100, invalid)).toThrow(/validator.*boolean/i);
  expect(() => planMultiConnection(graph, [{ source: 'a', target: 'c' }], { createEdge: factory, validate: invalid })).toThrow(/validator.*boolean/i);
  expect(factory).not.toHaveBeenCalled();
});
