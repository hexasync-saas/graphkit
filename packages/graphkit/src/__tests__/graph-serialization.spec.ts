import { describe, expect, it } from 'vitest';
import { deserializeWorkflowGraph, serializeWorkflowGraph } from '../graph-serialization.js';
import type { WorkflowCanvasGraph } from '../canvas.js';
import { createGraphState } from '../graph-state.js';

const graph = {
  nodes: [
    { id: 'group', position: { x: -20, y: 30 }, data: { title: 'Đơn hàng', nested: [1, null, { active: true }] }, selected: true },
    { id: 'child', position: { x: 2, y: 4 }, parentId: 'group', hidden: true },
  ],
  edges: [{ id: 'edge', source: 'group', target: 'child', data: { label: 'Retry' } }],
};
const viewport = { x: 10, y: -5, zoom: 0.75 };

describe('workflow graph serialization', () => {
  it('round-trips nested graph data and viewport into an independent snapshot', () => {
    const restored = deserializeWorkflowGraph<typeof graph.nodes[number], typeof graph.edges[number]>(serializeWorkflowGraph(graph, viewport));
    expect(restored).toEqual({ version: 1, graph, viewport });
    restored.graph.nodes[0]!.position.x = 999;
    expect(graph.nodes[0]!.position.x).toBe(-20);
  });

  it('retains the exact v1 bytes for finite graph data', () => {
    expect(serializeWorkflowGraph(graph, viewport)).toBe(JSON.stringify({ version: 1, graph, viewport }));
  });

  it('round-trips unbounded extents in v2 without interpreting user data nulls', () => {
    const unbounded = { nodes: [{ id: 'n', position: { x: 1, y: 2 }, extent: [[-Infinity, 0], [Infinity, Infinity]], data: { value: null, extent: [[null]] } }], edges: [] };
    const encoded = serializeWorkflowGraph(unbounded, viewport);
    expect(JSON.parse(encoded)).toEqual({ version: 2, graph: { nodes: [{ ...unbounded.nodes[0], extent: [[null, 0], [null, null]] }], edges: [] }, viewport });
    expect(deserializeWorkflowGraph(encoded)).toEqual({ version: 2, graph: unbounded, viewport });
    expect(unbounded.nodes[0]!.extent).toEqual([[-Infinity, 0], [Infinity, Infinity]]);
  });

  it('rejects malformed v2 extents and non-finite values outside the extent contract', () => {
    const base = { version: 2, graph: { nodes: [{ id: 'n', position: { x: 0, y: 0 }, extent: [[null, 0], [null, 10]] }], edges: [] }, viewport };
    for (const extent of [[[null], [null, 10]], [[null, 0], [null, 10], [1, 2]], [[null, 20], [null, 10]], [[null, 'x'], [null, 10]], [[0, 0], [10, 10]]]) {
      expect(() => deserializeWorkflowGraph(JSON.stringify({ ...base, graph: { ...base.graph, nodes: [{ ...base.graph.nodes[0], extent }] } }))).toThrow();
    }
    for (const extent of [[[Infinity, 0], [Infinity, 10]], [[-Infinity, 0], [-Infinity, 10]], [[-Infinity, NaN], [Infinity, 10]], [[-Infinity, -0], [Infinity, 10]]]) {
      expect(() => serializeWorkflowGraph({ nodes: [{ id: 'n', position: { x: 0, y: 0 }, extent }], edges: [] }, viewport)).toThrow();
    }
    expect(() => serializeWorkflowGraph({ nodes: [{ id: 'n', position: { x: 0, y: 0 }, data: { extent: [[-Infinity, 0], [Infinity, 1]] } }], edges: [] }, viewport)).toThrow();
    expect(() => serializeWorkflowGraph({ nodes: [{ id: 'n', position: { x: Infinity, y: 0 } }], edges: [] }, viewport)).toThrow();
    expect(() => serializeWorkflowGraph(graph, { ...viewport, x: Infinity })).toThrow();
  });

  it('does not reinterpret null extent values in legacy v1 payloads', () => {
    const legacy = { version: 1, graph: { nodes: [{ id: 'n', position: { x: 0, y: 0 }, extent: [[null, 0], [null, 10]] }], edges: [] }, viewport };
    expect(deserializeWorkflowGraph(JSON.stringify(legacy))).toEqual(legacy);
  });

  it('accepts the readonly graph shape returned by a canvas snapshot', () => {
    const snapshot: WorkflowCanvasGraph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] };
    expect(deserializeWorkflowGraph(serializeWorkflowGraph(snapshot, viewport)).graph).toEqual(snapshot);
  });

  it('rejects values JSON would silently omit, coerce or transform', () => {
    const cycle: { self?: unknown } = {}; cycle.self = cycle;
    for (const data of [undefined, () => {}, Symbol('x'), 1n, NaN, Infinity, -0, new Date(), new Map(), cycle, [1, , 3]]) {
      expect(() => serializeWorkflowGraph({ ...graph, nodes: [{ id: 'x', position: { x: 0, y: 0 }, data }], edges: [] }, viewport)).toThrow();
    }
    const withAccessor = Object.defineProperty({}, 'value', { enumerable: true, get: () => 3 });
    expect(() => serializeWorkflowGraph({ ...graph, nodes: [{ id: 'x', position: { x: 0, y: 0 }, data: withAccessor }], edges: [] }, viewport)).toThrow('Non-JSON property');
  });

  it('round-trips missing endpoints while rejecting malformed IDs and invalid viewport', () => {
    expect(() => deserializeWorkflowGraph('{')).toThrow('Invalid workflow document JSON');
    const base = { version: 1, graph, viewport };
    for (const invalid of [
      { ...base, version: 2 },
      { ...base, graph: { ...graph, nodes: [graph.nodes[0], graph.nodes[0]] } },
      { ...base, graph: { ...graph, edges: [{ id: 'edge', source: 'group', target: '' }] } },
      { ...base, viewport: { ...viewport, zoom: 0 } },
    ]) expect(() => deserializeWorkflowGraph(JSON.stringify(invalid))).toThrow();
    const dangling = { ...graph, edges: [{ id: 'edge', source: 'group', target: 'missing', data: { label: 'kept' } }] };
    expect(deserializeWorkflowGraph(serializeWorkflowGraph(dangling, viewport)).graph).toEqual(dangling);
  });
});

it('round-trips a mixed multigraph with v2 extents while keeping in-memory host values distinct from JSON', () => {
  const callback = () => 'host-only';
  const mixed = { nodes: [
    { id: 'a', position: { x: 1, y: 2 }, extent: [[-Infinity, -10], [Infinity, 100]], data: { label: 'A', nested: [null, { note: 'kept' }] } },
    { id: 'b', position: { x: 3, y: 4 }, data: { label: 'B', nested: [] } },
    { id: 'isolated', position: { x: 5, y: 6 }, data: { label: 'C', nested: [] } },
  ], edges: [
    { id: 'parallel-2', source: 'a', target: 'b', data: { branch: 2 } },
    { id: 'loop', source: 'a', target: 'a', data: { branch: 0 } },
    { id: 'back', source: 'b', target: 'a', data: { branch: 1 } },
    { id: 'parallel-1', source: 'a', target: 'b', data: { branch: 3 } },
  ] };
  const state = createGraphState({ ...mixed, nodes: mixed.nodes.map(node => ({ ...node, callback })) });
  try {
    const snapshot = state.getSnapshot(); expect(snapshot.nodes[0]!.callback).toBe(callback);
    expect(() => serializeWorkflowGraph(snapshot, viewport)).toThrow(/serializable/i);
    const jsonGraph = { nodes: snapshot.nodes.map(({ callback: _callback, ...node }) => node), edges: snapshot.edges };
    const restored = deserializeWorkflowGraph(serializeWorkflowGraph(jsonGraph, viewport));
    expect(restored.version).toBe(2); expect(restored.graph).toEqual(mixed);
    expect(restored.graph.edges.map(edge => edge.id)).toEqual(['parallel-2', 'loop', 'back', 'parallel-1']);
    restored.graph.nodes[0]!.position.x = 999; expect(state.getSnapshot().nodes[0]!.position.x).toBe(1);
  } finally { state.destroy(); }
});
