import { describe, expect, it } from 'vitest';
import { getConnectedEdges, getIncomers, getOutgoers, getSelectedNodes, getSelectedEdges, getVisibleNodes, getVisibleEdges, getNodeConnections, getNodeRect, getNodesBounds, getIntersectingNodes, isNodeIntersecting, getNodesInRect, getNodesInside, isEdgeInViewport, getViewportForBounds, getWorkflowInternalNode, isNode, isEdge, isInternalNode } from '../graph-inspection.js';
import { createGraphState } from '../graph-state.js';
import { createWorkflowHandleIndex } from '../handles.js';
import { resolveWorkflowHierarchy } from '../hierarchy.js';

const nodes = [
  { id: 'a', position: { x: -10, y: 0 }, width: 20, height: 10, selected: true },
  { id: 'b', position: { x: 10, y: 5 }, width: 10, height: 10 },
  { id: 'c', position: { x: 100, y: 100 }, width: 10, height: 10, hidden: true },
];
const edges = [
  { id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', selected: true },
  { id: 'ab2', source: 'a', target: 'b' },
  { id: 'aa', source: 'a', target: 'a', sourceHandle: 'out' },
  { id: 'bc', source: 'b', target: 'c' },
  { id: 'hidden', source: 'a', target: 'b', hidden: true },
];

describe('graph inspection', () => {
  it('returns connected edges and unique directed neighbors in input order, including loops and parallel edges', () => {
    expect(getConnectedEdges([{ id: 'a' }], edges).map((edge) => edge.id)).toEqual(['ab', 'ab2', 'aa', 'hidden']);
    expect(getIncomers({ id: 'a' }, nodes, edges).map((node) => node.id)).toEqual(['a']);
    expect(getOutgoers({ id: 'a' }, nodes, edges).map((node) => node.id)).toEqual(['a', 'b']);
    expect(getOutgoers({ id: '' }, nodes, edges)).toEqual([]);
    expect(getConnectedEdges([], edges)).toEqual([]);
  });
  it('filters selection, hidden flags and endpoint existence without mutating the graph', () => {
    expect(getSelectedNodes(nodes).map((node) => node.id)).toEqual(['a']);
    expect(getSelectedEdges(edges).map((edge) => edge.id)).toEqual(['ab']);
    expect(getVisibleNodes(nodes).map((node) => node.id)).toEqual(['a', 'b']);
    expect(getVisibleEdges(nodes, [...edges, { id: 'dangling', source: 'a', target: 'missing' }]).map((edge) => edge.id)).toEqual(['ab', 'ab2', 'aa']);
    expect(nodes[0]?.selected).toBe(true);
  });
  it('filters source and target handles, preserves parallel edges, and returns a loop once', () => {
    expect(getNodeConnections(edges, { nodeId: 'a', type: 'source', handleId: 'out' }).map((edge) => edge.edgeId)).toEqual(['ab', 'aa']);
    expect(getNodeConnections(edges, { nodeId: 'a', type: 'source', handleId: null }).map((edge) => edge.edgeId)).toEqual(['ab', 'ab2', 'aa', 'hidden']);
    expect(getNodeConnections(edges, { nodeId: 'a', type: 'target' }).map((edge) => edge.edgeId)).toEqual(['aa']);
    expect(getNodeConnections(edges, { nodeId: 'a', handleId: 'not-used' }).filter((edge) => edge.edgeId === 'aa')).toHaveLength(1);
    expect(getNodeConnections(edges, { nodeId: 'a' })[1]).toEqual({ edgeId: 'ab2', source: 'a', target: 'b', sourceHandle: null, targetHandle: null });
  });
  it('computes bounds using measured dimensions, origin and explicit nested absolute position', () => {
    expect(getNodesBounds([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(getNodesBounds(nodes.slice(0, 2))).toEqual({ x: -10, y: 0, width: 30, height: 15 });
    expect(getNodeRect({ id: 'x', position: { x: 20, y: 30 }, width: 100, height: 100, measured: { width: 10, height: 20 }, origin: [0.5, 0.5] })).toEqual({ x: 15, y: 20, width: 10, height: 20 });
    const nested = { id: 'nested', parentId: 'p', position: { x: 1, y: 2 }, width: 10, height: 20 };
    expect(() => getNodeRect(nested)).toThrow(/absolute position/i);
    expect(getNodeRect({ ...nested, positionAbsolute: { x: 41, y: 52 } })).toEqual({ x: 41, y: 52, width: 10, height: 20 });
    expect(() => getNodeRect({ ...nested, parentId: undefined, width: -1 })).toThrow(/geometry/i);
  });
  it('distinguishes overlap, containment and touching; excludes the queried node and hidden viewport items', () => {
    const a = nodes[0]!;
    expect(isNodeIntersecting(a, { x: 9, y: 1, width: 5, height: 5 })).toBe(true);
    expect(isNodeIntersecting(a, { x: 9, y: 1, width: 5, height: 5 }, false)).toBe(false);
    expect(isNodeIntersecting(a, { x: 10, y: 1, width: 5, height: 5 })).toBe(false);
    expect(isNodeIntersecting(a, { x: -9, y: 1, width: 5, height: 5 }, false)).toBe(true);
    expect(getIntersectingNodes(a, nodes).map((node) => node.id)).toEqual([]);
    expect(getIntersectingNodes({ ...a, id: 'missing' }, nodes)).toEqual([]);
    expect(getIntersectingNodes({ x: 5, y: 2, width: 10, height: 10 }, nodes).map((node) => node.id)).toEqual(['a', 'b']);
    expect(getNodesInRect(nodes, { x: -10, y: 0, width: 200, height: 200 }).map((node) => node.id)).toEqual(['a', 'b']);
    expect(() => getNodesInRect(nodes, { x: NaN, y: 0, width: 1, height: 1 })).toThrow(/rectangle/i);
  });
  it('uses actual containment for fractional overlap in full intersection checks', () => {
    const node = { id: 'x', position: { x: 0, y: 0 }, width: 10, height: 10 };
    expect(isNodeIntersecting(node, { x: 0.005, y: 0, width: 10, height: 10 }, false)).toBe(false);
  });
  it('queries a transformed screen pane and keeps unresolved or dragging nodes available', () => {
    const source = [
      { id: 'inside', position: { x: 10, y: 10 }, width: 10, height: 10, handleBoundsResolved: true },
      { id: 'partial', position: { x: 45, y: 20 }, width: 10, height: 10, handleBoundsResolved: true },
      { id: 'outside', position: { x: 70, y: 20 }, width: 10, height: 10, handleBoundsResolved: true },
      { id: 'unresolved', position: { x: 1000, y: 1000 }, width: 10, height: 10 },
      { id: 'dragging', position: { x: 1000, y: 1000 }, width: 10, height: 10, handleBoundsResolved: true, dragging: true },
      { id: 'locked', position: { x: 10, y: 10 }, width: 10, height: 10, handleBoundsResolved: true, selectable: false },
      { id: 'hidden', position: { x: 10, y: 10 }, width: 10, height: 10, hidden: true },
      { id: 'nested', parentId: 'group', position: { x: 1000, y: 1000 }, positionAbsolute: { x: 15, y: 15 }, width: 5, height: 5, handleBoundsResolved: true },
    ];
    const pane = { x: 20, y: 40, width: 100, height: 100 }; const transform = { x: 20, y: 40, zoom: 2 };
    expect(getNodesInside(source, pane, transform).map(node => node.id)).toEqual(['inside', 'unresolved', 'dragging', 'locked', 'nested']);
    expect(getNodesInside(source, pane, transform, { partially: true, excludeNonSelectable: true }).map(node => node.id)).toEqual(['inside', 'partial', 'unresolved', 'dragging', 'nested']);
    expect(getNodesInside(source, pane, transform)[0]).toBe(source[0]);
    expect(() => getNodesInside(source, pane, { ...transform, zoom: 0 })).toThrow(/transform/i);
    expect(() => getNodesInside(source, { ...pane, width: -1 }, transform)).toThrow(/pane/i);
    expect(() => getNodesInside(source, pane, { x: -Number.MAX_VALUE, y: 0, zoom: Number.MIN_VALUE })).toThrow(/range/i);
  });
  it('requires containment for zero-area and fractional viewport geometry', () => {
    const source = [
      { id: 'zero', position: { x: 500, y: 500 }, width: 0, height: 0, handleBoundsResolved: true },
      { id: 'rounded', position: { x: 0.005, y: 0 }, width: 10, height: 10, handleBoundsResolved: true },
      { id: 'hidden-drag', position: { x: 500, y: 500 }, width: 10, height: 10, hidden: true, dragging: true },
    ];
    expect(getNodesInside(source, { x: 0, y: 0, width: 10, height: 10 }).map(node => node.id)).toEqual([]);
  });
  it('offers Vue Flow viewport overlap semantics while retaining geometric defaults', () => {
    const pane = { x: 0, y: 0, width: 10, height: 10 };
    const nodes = [
      { id: 'zero', position: { x: 500, y: 500 }, width: 0, height: 0, handleBoundsResolved: true },
      { id: 'rounded', position: { x: 0.005, y: 0 }, width: 10, height: 10, handleBoundsResolved: true },
      { id: 'hidden', position: { x: 500, y: 500 }, width: 0, height: 0, hidden: true, handleBoundsResolved: true },
      { id: 'locked', position: { x: 500, y: 500 }, width: 0, height: 0, selectable: false, handleBoundsResolved: true },
    ];
    expect(getNodesInside(nodes, pane).map(node => node.id)).toEqual([]);
    expect(getNodesInside(nodes, pane, undefined, { mode: 'vue-flow', excludeNonSelectable: true }).map(node => node.id)).toEqual(['zero', 'rounded']);
  });
  it('classifies node and edge shapes using source structural predicates', () => {
    expect(isNode({ id: 'n', position: { x: 0, y: 0 } })).toBe(true);
    expect(isNode({ id: 'n', position: {}, source: 'n' })).toBe(false);
    expect(isNode({ id: 'n', position: {}, target: 'n' })).toBe(false);
    expect(isEdge({ id: 'e', source: 'n', target: 'n' })).toBe(true);
    expect(isEdge({ id: 'e', source: 'n' })).toBe(false);
    expect(isNode(null)).toBe(false); expect(isEdge('edge')).toBe(false);
    // The reference checks property presence; this is not graph-data validation.
    expect(isNode({ id: null, position: null })).toBe(true);
    expect(isEdge({ id: 1, source: null, target: null })).toBe(true);
  });
  it('queries current absolute geometry and resolved handle bounds without exposing the handle index', () => {
    const state = createGraphState({ nodes: [{ id: 'group', position: { x: 100, y: 30 }, width: 100, height: 100, group: { expanded: true } }, { id: 'child', parentId: 'group', position: { x: 20, y: 10 }, width: 40, height: 20, data: { value: 7 } }], edges: [] });
    const index = createWorkflowHandleIndex(); let resolved = false; let measured: { width?: number; height?: number } = {};
    const host = {
      getNode: (id: string) => state.getNode(id),
      getGeometry: (id: string) => { const rect = resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get(id); return rect && { positionAbsolute: { x: rect.x, y: rect.y }, measured }; },
      getHandleBounds: (id: string) => resolved ? index.list(id) : undefined,
    };
    expect(getWorkflowInternalNode('missing', host)).toBeUndefined();
    const unmeasured = getWorkflowInternalNode('child', host)!;
    expect(unmeasured.id).toBe('child'); expect(isInternalNode(unmeasured)).toBe(true);
    expect(unmeasured.internals).toEqual({ positionAbsolute: { x: 120, y: 40 } }); expect(unmeasured.measured).toEqual({});
    index.updateNode('child', [{ nodeId: 'child', id: 'out', type: 'source', side: 'right', x: 155, y: 45, width: 5, height: 5 }]); resolved = true; measured = { width: 40, height: 20 };
    const current = getWorkflowInternalNode('child', host)!;
    expect(current.measured).toEqual({ width: 40, height: 20 }); expect(current.internals.handleBounds?.source[0]?.id).toBe('out'); expect(current.internals.handleBounds?.target).toEqual([]);
    current.internals.positionAbsolute.x = -1; current.measured.width = 999; (current.internals.handleBounds!.source[0]! as { x: number }).x = -1;
    expect(getWorkflowInternalNode('child', host)).toMatchObject({ measured: { width: 40 }, internals: { positionAbsolute: { x: 120 }, handleBounds: { source: [{ x: 155 }] } } });
    index.updateNode('child', []); expect(getWorkflowInternalNode('child', host)!.internals.handleBounds).toEqual({ source: [], target: [] });
    state.removeNode('child'); expect(getWorkflowInternalNode('child', host)).toBeUndefined(); state.destroy();
  });
  it('reports unavailable or invalid host measurements instead of inventing bounds', () => {
    const node = { id: 'a' }; const getNode = () => node;
    expect(() => getWorkflowInternalNode('other', { getNode, getGeometry: () => undefined })).toThrow(/mismatched/i);
    expect(() => getWorkflowInternalNode('a', { getNode, getGeometry: () => undefined })).toThrow(/unavailable/i);
    expect(() => getWorkflowInternalNode('a', { getNode, getGeometry: () => ({ positionAbsolute: { x: NaN, y: 0 } }) })).toThrow(/geometry/i);
    expect(() => getWorkflowInternalNode('a', { getNode, getGeometry: () => ({ positionAbsolute: { x: 0, y: 0 } }), getHandleBounds: () => [{ nodeId: 'other', id: null, type: 'source', side: 'right', x: 0, y: 0, width: 1, height: 1 }] })).toThrow(/handle/i);
  });
  it('fits bounds with symmetric, asymmetric and percentage padding and zoom limits', () => {
    const bounds = { x: 0, y: 0, width: 100, height: 100 };
    expect(getViewportForBounds(bounds, 400, 200, 0, Infinity, 20)).toEqual({ x: 120, y: 20, zoom: 1.6 });
    expect(getViewportForBounds(bounds, 400, 200, 0, Infinity, '10%')).toEqual({ x: 120, y: 20, zoom: 1.6 });
    expect(getViewportForBounds(bounds, 400, 200, 0, Infinity, { left: '180px' })).toEqual({ x: 180, y: 0, zoom: 2 });
    expect(getViewportForBounds({ ...bounds, x: -50, y: 10 }, 400, 200, 0.5, 1)).toEqual({ x: 200, y: 40, zoom: 1 });
    expect(getViewportForBounds({ x: 2, y: 3, width: 0, height: 0 }, 100, 100, 0, 2)).toEqual({ x: 46, y: 44, zoom: 2 });
    expect(() => getViewportForBounds({ ...bounds, width: -1 }, 400, 200)).toThrow(/bounds/i);
    expect(() => getViewportForBounds(bounds, 400, 200, 2, 1)).toThrow(/zoom/i);
    expect(() => getViewportForBounds(bounds, 400, 200, 0, Infinity, 'junk' as '10px')).toThrow(/padding/i);
    expect(() => getViewportForBounds(bounds, 400, 200, 0, Infinity, 100)).toThrow(/drawable/i);
    expect(() => getViewportForBounds({ x: 0, y: 0, width: 0, height: 0 }, 100, 100)).toThrow(/zoom/i);
  });
});

it('recognizes internal node shape without treating the guard as validation', async () => {
  const { isInternalNode } = await import('../graph-inspection.js');
  expect(isInternalNode({ id: 'a', internals: {} })).toBe(true); expect(isInternalNode({ id: null, internals: null })).toBe(true);
  expect(isInternalNode({ id: 'a', internals: {}, source: 'a' })).toBe(false); expect(isInternalNode({ id: 'a' })).toBe(false); expect(isInternalNode(null)).toBe(false);
});

it('resolves partial node and ID geometry against host internal snapshots including nested nodes', async () => {
  const { getWorkflowNodesBounds, getWorkflowIntersectingNodes, isWorkflowNodeIntersecting } = await import('../graph-inspection.js');
  const cyclic: { self?: unknown } = {}; cyclic.self = cyclic;
  const parent = { userNode: { id: 'p', position: { x: 10, y: 20 }, width: 100, height: 100, data: cyclic }, measured: { width: 100, height: 100 }, internals: { positionAbsolute: { x: 10, y: 20 } } };
  const child = { userNode: { id: 'c', parentId: 'p', position: { x: 1, y: 2 }, width: 20, height: 20, data: cyclic }, measured: { width: 10, height: 10 }, internals: { positionAbsolute: { x: 30, y: 40 } } };
  const far = { userNode: { id: 'far', position: { x: 500, y: 500 }, width: 2, height: 2, data: cyclic }, measured: {}, internals: { positionAbsolute: { x: 500, y: 500 } } };
  const values = [parent, child, far]; const lookup = { getInternalNode: (id: string) => values.find(node => node.userNode.id === id), getInternalNodes: () => values };
  expect(getWorkflowNodesBounds(['missing', { id: 'c' }, 'p'], lookup)).toEqual({ x: 10, y: 20, width: 100, height: 100 });
  expect(getWorkflowNodesBounds(['missing'], lookup)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  expect(getWorkflowIntersectingNodes({ id: 'c' }, lookup)).toEqual([parent]);
  expect(getWorkflowIntersectingNodes({ x: 30, y: 40, width: 10, height: 10 }, lookup)).toEqual([parent, child]);
  expect(getWorkflowIntersectingNodes('missing', lookup)).toEqual([]); expect(isWorkflowNodeIntersecting('missing', { x: 0, y: 0, width: 1, height: 1 }, lookup)).toBe(false);
  expect(isWorkflowNodeIntersecting('c', { x: 35, y: 45, width: 10, height: 10 }, lookup)).toBe(true);
  expect(isWorkflowNodeIntersecting('c', { x: 35, y: 45, width: 10, height: 10 }, lookup, false)).toBe(false);
  expect(parent.userNode.data.self).toBe(cyclic);
});

it('matches source edge visibility using endpoint bounds and viewport transform', () => {
  const source = { id: 'a', position: { x: -20, y: 4 }, width: 5, height: 5 };
  const target = { id: 'b', position: { x: 30, y: 4 }, width: 5, height: 5 };
  const pane = { x: 0, y: 0, width: 20, height: 20 };
  expect(isEdgeInViewport(source, target, pane)).toBe(true);
  expect(isEdgeInViewport(source, target, pane, { x: 0, y: -40, zoom: 2 })).toBe(false);
  const point = { id: 'p', position: { x: 2, y: 2 }, width: 0, height: 0 };
  expect(isEdgeInViewport(point, point, pane)).toBe(true);
  expect(isEdgeInViewport({ ...point, position: { x: 20, y: 2 } }, { ...point, position: { x: 20, y: 2 } }, pane)).toBe(false);
  const nested = { id: 'nested', position: { x: -1000, y: -1000 }, parentId: 'parent', positionAbsolute: { x: 2, y: 2 }, measured: { width: 2, height: 2 } };
  expect(isEdgeInViewport(nested, nested, pane)).toBe(true);
  expect(() => isEdgeInViewport(nested, target, pane, { x: 0, y: 0, zoom: 0 })).toThrow(/transform/i);
  expect(() => isEdgeInViewport({ ...nested, positionAbsolute: undefined }, target, pane)).toThrow(/absolute/i);
  expect(() => isEdgeInViewport(source, target, pane, { x: -Number.MAX_VALUE, y: 0, zoom: Number.MIN_VALUE })).toThrow(/range/i);
});

it('uses geometric containment for fractional and zero-area rectangles', () => {
  const small = { id: 'small', position: { x: 0, y: 0 }, width: 1, height: 1, handleBoundsResolved: true };
  const clip = { x: 0, y: 0, width: 0.1, height: 0.1 };
  expect(getNodesInRect([small], clip, false)).toEqual([]);
  expect(getNodesInRect([small], clip, true)).toEqual([small]);
  expect(getNodesInside([small], clip)).toEqual([]);
  expect(getNodesInside([small], clip, undefined, { partially: true })).toEqual([small]);
  expect(isNodeIntersecting(small, clip, false)).toBe(true); // the clip itself is contained
  expect(isNodeIntersecting(small, { x: 0.95, y: 0.95, width: 0.1, height: 0.1 }, false)).toBe(false);
  const point = { id: 'point', position: { x: 1, y: 1 }, width: 0, height: 0, handleBoundsResolved: true };
  expect(getNodesInRect([point], { x: 0, y: 0, width: 1, height: 1 })).toEqual([point]);
  expect(getNodesInRect([point], { x: 2, y: 2, width: 1, height: 1 })).toEqual([]);
  expect(getNodesInside([point], { x: 2, y: 2, width: 1, height: 1 })).toEqual([]);
  expect(isNodeIntersecting(point, { x: 0, y: 0, width: 1, height: 1 }, false)).toBe(true);
  expect(isNodeIntersecting(point, { x: 2, y: 2, width: 1, height: 1 }, true)).toBe(false);
});

it('combines host rectangles and boxes in constant space, including the empty-box sentinel', async () => {
  const { getBoundsOfRects, getBoundsOfBoxes } = await import('../graph-inspection.js');
  const a = { x: -10, y: 20, width: 15, height: 10 }; const b = { x: 2, y: -5, width: 18, height: 7 };
  expect(getBoundsOfRects(a, b)).toEqual({ x: -10, y: -5, width: 30, height: 35 });
  expect(a).toEqual({ x: -10, y: 20, width: 15, height: 10 });
  expect(getBoundsOfBoxes({ x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }, { x: -10, y: 20, x2: 5, y2: 30 })).toEqual({ x: -10, y: 20, x2: 5, y2: 30 });
  expect(getBoundsOfRects({ x: 3, y: 2, width: 0, height: 0 }, { x: 3, y: 2, width: 0, height: 0 })).toEqual({ x: 3, y: 2, width: 0, height: 0 });
});

it('offers source-rounded overlap without changing geometric intersection defaults', async () => {
  const { getWorkflowIntersectingNodes, isWorkflowNodeIntersecting } = await import('../graph-inspection.js');
  const node = { userNode: { id: 'a', position: { x: 0, y: 0 }, width: 1, height: 1 }, measured: { width: 1, height: 1 }, internals: { positionAbsolute: { x: 0, y: 0 } } };
  const lookup = { getInternalNode: (id: string) => id === 'a' ? node : undefined, getInternalNodes: () => [node] };
  const partial = { x: .5, y: 0, width: 1, height: 1 };
  expect(isWorkflowNodeIntersecting('a', partial, lookup, false)).toBe(false);
  expect(isWorkflowNodeIntersecting('a', partial, lookup, false, 'vue-flow')).toBe(true);
  expect(getWorkflowIntersectingNodes(partial, lookup, false, 'vue-flow')).toEqual([node]);
  const distantPoint = { x: 100, y: 100, width: 0, height: 0 };
  expect(isWorkflowNodeIntersecting('a', distantPoint, lookup, false)).toBe(false);
  expect(isWorkflowNodeIntersecting('a', distantPoint, lookup, false, 'vue-flow')).toBe(true);
});
