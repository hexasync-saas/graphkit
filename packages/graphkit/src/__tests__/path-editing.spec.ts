import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { applyPathEdit, planDeleteIntermediateNode, planInsertExistingNodeOnEdge, planInsertNodeOnConnection, planInsertNodeOnEdge } from '../path-editing.js';

type Node = { id: string; data?: { value: number }; parentId?: string; deletable?: boolean };
type Edge = { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; data?: { value: number }; deletable?: boolean };
const graph = () => ({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', data: { value: 4 } }] });

describe('path editing transactions', () => {
  it('inserts an existing node while preserving node order, other edges and geometry', () => {
    const before = { nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'm', position: { x: 60, y: 10 }, data: { value: 9 } }, { id: 'b', position: { x: 100, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', controlPoints: [{ x: 20, y: 10 }, { x: 40, y: 10 }, { x: 80, y: 10 }] }, { id: 'other', source: 'm', target: 'a', sourceHandle: 'other', targetHandle: 'in', controlPoints: [] }] };
    const plan = planInsertExistingNodeOnEdge(before, { edgeId: 'ab', nodeId: 'm', outgoingEdgeId: 'mb', inputHandle: 'mi', outputHandle: 'mo' });
    expect(plan.after.nodes).toEqual(before.nodes);
    expect(plan.after.edges).toMatchObject([{ id: 'ab', source: 'a', sourceHandle: 'out', target: 'm', targetHandle: 'mi', controlPoints: [{ x: 20, y: 10 }, { x: 40, y: 10 }] }, { id: 'mb', source: 'm', sourceHandle: 'mo', target: 'b', targetHandle: 'in', controlPoints: [{ x: 80, y: 10 }] }, before.edges[1]]);
    const state = createGraphState(before);
    expect(applyPathEdit(state, plan, () => 'accept')).toBe('committed');
    expect(state.getSnapshot()).toEqual(plan.after);
    state.destroy();
  });
  it('rejects inserting a missing node or an endpoint and honors validation', () => {
    const before = graph();
    expect(() => planInsertExistingNodeOnEdge(before, { edgeId: 'ab', nodeId: 'missing', outgoingEdgeId: 'new' })).toThrow(/does not exist/);
    expect(() => planInsertExistingNodeOnEdge(before, { edgeId: 'ab', nodeId: 'a', outgoingEdgeId: 'new' })).toThrow(/endpoint/);
    const withNode = { ...before, nodes: [...before.nodes, { id: 'm' }] };
    expect(() => planInsertExistingNodeOnEdge(withNode, { edgeId: 'ab', nodeId: 'm', outgoingEdgeId: 'new', validate: () => false })).toThrow(/validation/);
  });
  it('splits an edge atomically, preserving old identity, handles, data and order', () => {
    const before = graph(); const seen: string[] = [];
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb', inputHandle: 'i', outputHandle: 'o', validate: (value) => { seen.push(`${value.source}-${value.target}`); return true; } });
    expect(seen).toEqual(['a-m', 'm-b']);
    expect(plan.after.edges).toEqual([{ ...before.edges[0], target: 'm', targetHandle: 'i' }, { ...before.edges[0], id: 'mb', source: 'm', sourceHandle: 'o' }]);
    expect(before.nodes).toHaveLength(2);
    const state = createGraphState(before); const commits: unknown[] = [];
    state.subscribeChanges((event) => commits.push(event));
    expect(applyPathEdit(state, plan, () => 'accept')).toBe('committed');
    expect(state.getSnapshot()).toEqual(plan.after); expect(commits).toHaveLength(1);
  });
  it('isolates copyable split metadata for each segment and factory argument', () => {
    class HostData { constructor(public value: string) {} }
    const opaque = new HostData('host'); const data: { value: string; self?: unknown; opaque: HostData } = { value: 'original', opaque }; data.self = data;
    const before = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', data }] };
    const options = { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' };
    const plan = planInsertNodeOnEdge(before, { ...options, makeSegments: (original, incoming, outgoing) => {
      incoming.data.value = 'incoming';
      expect(original.data.value).toBe('original'); expect(outgoing.data.value).toBe('original');
      expect(incoming.data.self).toBe(incoming.data); expect(outgoing.data.self).toBe(outgoing.data);
      expect(incoming.data.opaque).toBe(opaque); expect(outgoing.data.opaque).toBe(opaque);
      return { incoming, outgoing };
    } });
    expect(plan.after.edges.map(edge => edge.data.value)).toEqual(['incoming', 'original']);
    expect(before.edges[0]!.data.value).toBe('original'); expect(plan.before.edges[0]!.data.value).toBe('original');
    const standard = planInsertNodeOnEdge(before, options); standard.after.edges[0]!.data.value = 'changed';
    expect(standard.after.edges[1]!.data.value).toBe('original');
  });
  it('retains port sides only on the original endpoints and lets the host set new sides', () => {
    const before = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left', label: 'host label', selected: true }] };
    const options = { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' };
    const plan = planInsertNodeOnEdge(before, options);
    expect(plan.after.edges).toEqual([
      { id: 'ab', source: 'a', target: 'm', sourcePort: 'right', sourceHandle: null, targetHandle: null, label: 'host label', selected: true },
      { id: 'mb', source: 'm', target: 'b', targetPort: 'left', sourceHandle: null, targetHandle: null, label: 'host label', selected: true },
    ]);
    const custom = planInsertNodeOnEdge(before, { ...options, makeSegments: (_original, incoming, outgoing) => ({ incoming: { ...incoming, targetPort: 'top' }, outgoing: { ...outgoing, sourcePort: 'bottom' } }) });
    expect(custom.after.edges[0]).toMatchObject({ sourcePort: 'right', targetPort: 'top' });
    expect(custom.after.edges[1]).toMatchObject({ sourcePort: 'bottom', targetPort: 'left' });
    expect(before.edges[0]).toMatchObject({ sourcePort: 'right', targetPort: 'left' });
  });
  it('splits ordered control points at the segment nearest the inserted node', () => {
    const before = { nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 100, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 20, y: 10 }, { x: 40, y: 10 }, { x: 80, y: 10 }], data: { value: 7 } }] };
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm', position: { x: 60, y: 10 } }, outgoingEdgeId: 'mb' });
    expect(plan.after.edges[0]).toMatchObject({ controlPoints: [{ x: 20, y: 10 }, { x: 40, y: 10 }], data: { value: 7 } });
    expect(plan.after.edges[1]).toMatchObject({ controlPoints: [{ x: 80, y: 10 }], data: { value: 7 } });
    expect(before.edges[0]!.controlPoints).toHaveLength(3);
  });
  it('uses absolute centers for nodes nested in a group', () => {
    const before = { nodes: [{ id: 'g', position: { x: 100, y: 0 }, group: { expanded: true } }, { id: 'a', parentId: 'g', position: { x: 0, y: 0 } }, { id: 'b', parentId: 'g', position: { x: 100, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 120, y: 10 }, { x: 140, y: 10 }, { x: 180, y: 10 }] }] };
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm', parentId: 'g', position: { x: 60, y: 10 } }, outgoingEdgeId: 'mb' });
    expect(plan.after.edges.map(edge => edge.controlPoints.length)).toEqual([2, 1]);
  });
  it('uses the canvas default origin and measured ancestor size when splitting a nested drop', () => {
    const before = { nodes: [
      { id: 'a', position: { x: 200, y: 250 }, width: 20, height: 20 },
      { id: 'b', position: { x: 400, y: 250 }, width: 20, height: 20 },
      { id: 'g', position: { x: 300, y: 300 }, width: 100, height: 200, group: { expanded: true } },
      { id: 'm', parentId: 'g', position: { x: 20, y: 50 }, width: 20, height: 20 },
    ], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 250, y: 250 }] }] };
    const snapshot = structuredClone(before);
    const measured: string[] = [];
    const plan = planInsertExistingNodeOnEdge(before, { edgeId: 'ab', nodeId: 'm', outgoingEdgeId: 'mb', defaultOrigin: [.5, .5], measureNode: node => { measured.push(node.id); return node.id === 'g' ? { width: 200, height: 200 } : undefined; } });
    expect(measured).toEqual(['a', 'b', 'g', 'm']);
    expect(plan.after.edges.map(edge => edge.controlPoints)).toEqual([[], [{ x: 250, y: 250 }]]);
    expect(before).toEqual(snapshot);
    const state = createGraphState(before, { controlled: { nodes: true, edges: true } });
    expect(applyPathEdit(state, plan, () => 'reject')).toBe('cancelled');
    expect(applyPathEdit(state, plan, () => 'defer')).toBe('proposed');
    expect(state.getSnapshot()).toEqual(snapshot); state.destroy();
  });
  it('honors explicit origins and leaves manual split overrides independent of measurement', () => {
    const before = { nodes: [{ id: 'a', position: { x: 0, y: 0 }, width: 20, height: 20 }, { id: 'b', position: { x: 200, y: 0 }, width: 20, height: 20 }, { id: 'g', position: { x: 100, y: 0 }, width: 200, height: 20, origin: [0, 0] as const, group: { expanded: true } }, { id: 'm', parentId: 'g', position: { x: 20, y: 0 }, width: 20, height: 20 }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 50, y: 0 }] }] };
    const options = { edgeId: 'ab', nodeId: 'm', outgoingEdgeId: 'mb', defaultOrigin: [.5, .5] as const };
    expect(planInsertExistingNodeOnEdge(before, options).after.edges.map(edge => edge.controlPoints.length)).toEqual([1, 0]);
    const selected = planInsertExistingNodeOnEdge(before, { ...options, controlPointSplitIndex: 0, measureNode: () => { throw new Error('should not measure'); } });
    expect(selected.after.edges.map(edge => edge.controlPoints.length)).toEqual([0, 1]);
    expect(() => planInsertExistingNodeOnEdge(before, { ...options, measureNode: () => ({ width: NaN, height: 1 }) })).toThrow(/measured/);
  });
  it('preserves control points once when node geometry is unavailable', () => {
    const before = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 2, y: 3 }] }] };
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
    expect(plan.after.edges.map(edge => edge.controlPoints)).toEqual([[{ x: 2, y: 3 }], []]);
  });
  it('allows the host to choose the control-point split and rejects invalid indices', () => {
    const before = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 2, y: 3 }, { x: 5, y: 6 }] }] };
    const options = { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' };
    const plan = planInsertNodeOnEdge(before, { ...options, controlPointSplitIndex: 1 });
    expect(plan.after.edges.map(edge => edge.controlPoints)).toEqual([[{ x: 2, y: 3 }], [{ x: 5, y: 6 }]]);
    expect(() => planInsertNodeOnEdge(before, { ...options, controlPointSplitIndex: 3 })).toThrow(/index/i);
  });
  it('lets the host choose segment geometry and rejects changes to validated endpoints', () => {
    const before = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b', controlPoints: [{ x: 2, y: 3 }], data: 'original' }] };
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb', makeSegments: (_old, incoming, outgoing) => ({ incoming: { ...incoming, controlPoints: [] }, outgoing: { ...outgoing, controlPoints: [{ x: 9, y: 8 }], data: 'new' } }) });
    expect(plan.after.edges[0]!.controlPoints).toEqual([]); expect(plan.after.edges[1]).toMatchObject({ controlPoints: [{ x: 9, y: 8 }], data: 'new' });
    expect(() => planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb', makeSegments: (_old, incoming, outgoing) => ({ incoming: { ...incoming, target: 'b' }, outgoing: { ...outgoing } }) })).toThrow(/segment/);
    expect(before.edges[0]!.controlPoints).toEqual([{ x: 2, y: 3 }]);
  });
  it('never partially commits a mixed-owned graph when the host rejects or defers', () => {
    const before = graph(); const state = createGraphState(before, { controlled: { nodes: true, edges: false } });
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
    expect(applyPathEdit(state, plan, () => 'reject')).toBe('cancelled'); expect(state.getSnapshot()).toEqual(before);
    expect(applyPathEdit(state, plan, () => 'defer')).toBe('proposed'); expect(state.getSnapshot()).toEqual(before);
    expect(applyPathEdit(state, plan, () => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(plan.after);
  });
  it('rejects invalid or duplicate edits before changing state and isolates plan data', () => {
    const before = graph();
    expect(() => planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'ab' })).toThrow(/unique/);
    expect(() => planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb', validate: (value) => value.target !== 'b' })).toThrow(/validation/);
    const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
    plan.after.edges[0]!.data!.value = 9; expect(before.edges[0]!.data.value).toBe(4);
    const state = createGraphState(before);
    expect(() => applyPathEdit(state, plan, () => { state.addNode({ id: 'other' }); return 'accept'; })).toThrow(/during/);
    expect(state.getSnapshot().nodes.map((node) => node.id)).toEqual(['a', 'b', 'other']);
  });
  it('reconnects parallel paths with caller-selected identity and preserves endpoint handles', () => {
    const before: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }, { id: 'c' }], edges: [
      { id: 'am', source: 'a', target: 'm', sourceHandle: 'out', data: { value: 2 } },
      { id: 'mb', source: 'm', target: 'b', targetHandle: 'in' }, { id: 'mc', source: 'm', target: 'c' },
      { id: 'bc', source: 'b', target: 'c' }, { id: 'loop', source: 'm', target: 'm' },
    ] };
    const plan = planDeleteIntermediateNode(before, { nodeId: 'm', createEdge: (first, last, connection) => ({ ...first, ...connection, id: `${first.id}-${last.id}` }) });
    expect(plan.after.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    expect(plan.after.edges.map((edge) => edge.id)).toEqual(['am-mb', 'am-mc', 'bc']);
    expect(plan.after.edges[0]).toMatchObject({ source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in', data: { value: 2 } });
    expect(before.edges).toHaveLength(5);
  });
  it('isolates nested edge data for each reconnection factory call', () => {
    const before: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }, { id: 'c' }], edges: [
      { id: 'am', source: 'a', target: 'm', data: { value: 2 } },
      { id: 'mb', source: 'm', target: 'b' }, { id: 'mc', source: 'm', target: 'c' },
    ] };
    const seen: number[] = []; let previousData: { value: number } | undefined;
    const plan = planDeleteIntermediateNode(before, { nodeId: 'm', createEdge: (first, last, connection) => {
      if (previousData) previousData.value = 30;
      seen.push(first.data!.value); first.data!.value = connection.target === 'b' ? 10 : 20;
      previousData = first.data;
      return { ...first, ...connection, id: `${first.id}-${last.id}` };
    } });
    expect(seen).toEqual([2, 2]);
    expect(plan.after.edges.map(edge => edge.data?.value)).toEqual([10, 20]);
    expect(before.edges[0]!.data!.value).toBe(2);
  });
  it('inserts a node into an uncommitted connection as one transaction', () => {
    const before: { nodes: Node[]; edges: Edge[] } = graph(); const state = createGraphState(before, { controlled: { nodes: false, edges: true } });
    const plan = planInsertNodeOnConnection(before, { connection: { source: 'a', sourceHandle: 'port-a', target: 'b', targetHandle: 'port-b' }, node: { id: 'm' }, incoming: { id: 'am', source: '', target: '', data: { value: 1 } }, outgoing: { id: 'mb', source: '', target: '', data: { value: 2 } }, inputHandle: 'in', outputHandle: 'out' });
    expect(plan.after.edges.slice(1)).toMatchObject([{ id: 'am', source: 'a', sourceHandle: 'port-a', target: 'm', targetHandle: 'in', data: { value: 1 } }, { id: 'mb', source: 'm', sourceHandle: 'out', target: 'b', targetHandle: 'port-b', data: { value: 2 } }]);
    expect(applyPathEdit(state, plan, () => 'defer')).toBe('proposed'); expect(state.getSnapshot()).toEqual(before);
    expect(applyPathEdit(state, plan, () => 'accept')).toBe('committed'); expect(state.getSnapshot()).toEqual(plan.after);
  });
  it('splits a self-edge and retains parallel edges unchanged', () => {
    const before: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }], edges: [{ id: 'loop', source: 'a', target: 'a' }, { id: 'parallel', source: 'a', target: 'a' }] };
    const plan = planInsertNodeOnEdge(before, { edgeId: 'loop', node: { id: 'm' }, outgoingEdgeId: 'new' });
    expect(plan.after.edges.map(({ id, source, target }) => [id, source, target])).toEqual([['loop', 'a', 'm'], ['new', 'm', 'a'], ['parallel', 'a', 'a']]);
  });
  it('isolates host proposals, detects stale plans, and rejects duplicate reconnection IDs', () => {
    const before = graph(); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
    const state = createGraphState(before);
    expect(applyPathEdit(state, plan, (proposal) => { proposal.after.edges[0]!.data!.value = 99; return 'accept'; })).toBe('committed');
    expect(state.getSnapshot().edges[0]!.data!.value).toBe(4);
    expect(() => applyPathEdit(state, plan, () => 'accept')).toThrow(/before/);
    const many: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }, { id: 'c' }], edges: [
      { id: 'am', source: 'a', target: 'm' }, { id: 'mb', source: 'm', target: 'b' }, { id: 'mc', source: 'm', target: 'c' },
    ] };
    expect(() => planDeleteIntermediateNode(many, { nodeId: 'm', createEdge: (_, __, connection) => ({ id: 'duplicate', ...connection }) })).toThrow(/duplicate/);
    expect(many.edges.map((edge) => edge.id)).toEqual(['am', 'mb', 'mc']);
  });
  it('rejects invalid reconnections and protected nested data without partial edits', () => {
    const before: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }], edges: [{ id: 'am', source: 'a', target: 'm' }, { id: 'mb', source: 'm', target: 'b' }] };
    expect(() => planDeleteIntermediateNode(before, { nodeId: 'm', validate: () => false, createEdge: () => { throw new Error('not called'); } })).toThrow(/validation/);
    expect(() => planDeleteIntermediateNode({ ...before, nodes: [...before.nodes, { id: 'child', parentId: 'm' }] }, { nodeId: 'm', createEdge: () => before.edges[0]! })).toThrow(/nested/);
    expect(before.nodes).toHaveLength(3); expect(before.edges).toHaveLength(2);
  });
});

it('reports graph changes during commit instead of returning false success', () => {
  const before = graph(); const state = createGraphState(before); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
  state.subscribeChanges(event => { if (event.origin === 'sync') state.addNode({ id: 'external' }); });
  expect(() => applyPathEdit(state, plan, () => 'accept')).toThrow(/during path edit commit/);
  expect(state.getNode('external')).toBeDefined(); state.destroy();
});
it('detects a decision callback that changes and restores the graph', () => {
  const before = graph(); const state = createGraphState(before); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
  expect(() => applyPathEdit(state, plan, () => { state.addNode({ id: 'external' }); state.sync(before); return 'accept'; })).toThrow(/during path edit/);
  expect(state.getSnapshot()).toEqual(before); state.destroy();
});
it('detects a plan getter that changes and restores the graph while the plan is copied', () => {
  const state = createGraphState({ nodes: [{ id: 'a', data: { value: 1 } }, { id: 'b', data: { value: 0 } }], edges: [] as Edge[] });
  const before = state.getSnapshot(); const after = state.getSnapshot(); after.nodes[0]!.data.value = 10;
  let armed = true; let requests = 0;
  Object.defineProperty(before.nodes[0]!.data, 'value', { enumerable: true, get() {
    if (armed) { armed = false; state.updateNode('b', { data: { value: 99 } }); state.updateNode('b', { data: { value: 0 } }); }
    return 1;
  } });
  try {
    expect(() => applyPathEdit(state, { before, after }, () => { requests++; return 'accept'; })).toThrow(/changed before path edit/);
    expect(requests).toBe(0); expect(state.getNode('a')?.data.value).toBe(1); expect(state.getNode('b')?.data.value).toBe(0);
  } finally { state.destroy(); }
});
it('accepts a plan getter whose controlled proposal does not change the graph revision', () => {
  const state = createGraphState({ nodes: [{ id: 'a', data: { value: 1 } }, { id: 'b', data: { value: 0 } }], edges: [] as Edge[] }, { controlled: { nodes: true } });
  const before = state.getSnapshot(); const after = state.getSnapshot(); after.nodes[0]!.data.value = 10; let armed = true;
  Object.defineProperty(before.nodes[0]!.data, 'value', { enumerable: true, get() {
    if (armed) { armed = false; state.updateNode('b', { data: { value: 0 } }); }
    return 1;
  } });
  try { expect(applyPathEdit(state, { before, after }, () => 'accept')).toBe('committed'); expect(state.getNode('a')?.data.value).toBe(10); }
  finally { state.destroy(); }
});
it('propagates observer failure without reporting a committed outcome', () => {
  const before = graph(); const state = createGraphState(before); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
  const failure = new Error('observer failed'); state.subscribeChanges(() => { throw failure; });
  expect(() => applyPathEdit(state, plan, () => 'accept')).toThrow(failure); expect(state.getSnapshot()).toEqual(plan.after); state.destroy();
});
it('preserves the request error and a throwing unsubscribe, including undefined', () => {
  const before = graph(); const state = createGraphState(before); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
  const failure = new Error('request failed'); const host = { ...state, subscribeChanges(listener: Parameters<typeof state.subscribeChanges>[0]) { const unsubscribe = state.subscribeChanges(listener); return () => { unsubscribe(); throw undefined; }; } };
  try {
    let result: unknown; try { applyPathEdit(host, plan, () => { throw failure; }); } catch (error) { result = error; }
    expect(result).toBeInstanceOf(AggregateError); expect((result as AggregateError).errors).toEqual([failure, undefined]); expect(state.getSnapshot()).toEqual(before);
  } finally { state.destroy(); }
});
it('detects an interfering host commit without an optional revision method', () => {
  const before = graph(); const state = createGraphState(before); const plan = planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb' });
  state.subscribeChanges(event => { if (event.origin === 'sync') state.addNode({ id: 'external' }); });
  const hostState = { ...state, getRevision: undefined }; expect(() => applyPathEdit(hostState, plan, () => 'accept')).toThrow(/during path edit commit/); state.destroy();
});

it.each([false, true])('preserves a host sync during the pre-commit snapshot (controlled=%s)', controlled => {
  class HostData {} let armed = false;
  type Positioned = { id: string; position: { x: number; y: number }; data?: unknown };
  let state: ReturnType<typeof createGraphState<Positioned, Edge>>;
  const data = new Proxy(new HostData(), { getPrototypeOf(target) {
    if (armed) { armed = false; const current = state.getSnapshot(); current.nodes[1]!.position.x = 99; state.sync(current); }
    return Reflect.getPrototypeOf(target);
  } });
  state = createGraphState<Positioned, Edge>({ nodes: [{ id: 'a', position: { x: 0, y: 0 }, data }, { id: 'b', position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: controlled } });
  const before = state.getSnapshot(); const after = state.getSnapshot(); after.nodes[0]!.position.x = 10;
  try {
    expect(() => applyPathEdit(state, { before, after }, () => { armed = true; return 'accept'; })).toThrow(/changed during path edit/);
    expect(state.getNode('a')?.position.x).toBe(0); expect(state.getNode('b')?.position.x).toBe(99);
  } finally { state.destroy(); }
});

it('does not call the host request if copying its proposal changes the graph', () => {
  class HostData {} let armed = false;
  type Positioned = { id: string; position: { x: number; y: number }; data?: unknown };
  let state: ReturnType<typeof createGraphState<Positioned, Edge>>;
  const data = new Proxy(new HostData(), { getPrototypeOf(target) {
    if (armed) { armed = false; state.updateNode('b', { position: { x: 99, y: 0 } }); }
    return Reflect.getPrototypeOf(target);
  } });
  state = createGraphState<Positioned, Edge>({ nodes: [{ id: 'a', position: { x: 0, y: 0 }, data }, { id: 'b', position: { x: 0, y: 0 } }], edges: [] });
  const before = state.getSnapshot(); const after = state.getSnapshot(); after.nodes[0]!.position.x = 10;
  const original = state.getSnapshot.bind(state); let once = true; let requests = 0;
  state.getSnapshot = () => { const snapshot = original(); if (once) { once = false; armed = true; } return snapshot; };
  try {
    expect(() => applyPathEdit(state, { before, after }, () => { requests++; return 'accept'; })).toThrow(/changed during path edit/);
    expect(requests).toBe(0); expect(state.getNode('a')?.position.x).toBe(0); expect(state.getNode('b')?.position.x).toBe(99);
  } finally { state.destroy(); }
});

it('reports reentrant post-commit snapshot changes while keeping both committed updates', () => {
  const state = createGraphState({ nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 0, y: 0 } }], edges: [] });
  const before = state.getSnapshot(); const after = state.getSnapshot(); after.nodes[0]!.position.x = 10;
  const original = state.getSnapshot.bind(state); let armed = false;
  state.getSnapshot = () => { const snapshot = original(); if (armed && state.getNode('a')?.position.x === 10) { armed = false; state.updateNode('b', { position: { x: 99, y: 0 } }); } return snapshot; };
  try {
    expect(() => applyPathEdit(state, { before, after }, () => { armed = true; return 'accept'; })).toThrow(/changed during path edit commit/);
    expect(state.getNode('a')?.position.x).toBe(10); expect(state.getNode('b')?.position.x).toBe(99);
  } finally { state.destroy(); }
});

it('optionally skips rejected middle-node reconnections and exposes each skipped connection', () => {
  const before: { nodes: Node[]; edges: Edge[] } = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'am', source: 'a', target: 'm', sourceHandle: 'out' }, { id: 'mb', source: 'm', target: 'b', targetHandle: 'in' }, { id: 'mc', source: 'm', target: 'c' }] };
  const created: string[] = []; const options = { nodeId: 'm', validate: (value: { target: string }) => value.target !== 'c', createEdge: (_first: Readonly<Edge>, _last: Readonly<Edge>, connection: { source: string; target: string; sourceHandle: string | null; targetHandle: string | null }) => { created.push(connection.target); return { id: `new-${connection.target}`, ...connection }; } };
  expect(() => planDeleteIntermediateNode(before, options)).toThrow(/validation/); created.length = 0;
  const plan = planDeleteIntermediateNode(before, { ...options, invalidConnectionPolicy: 'skip' }); expect(created).toEqual(['b']); expect(plan.after.nodes.map(node => node.id)).toEqual(['a', 'b', 'c']); expect(plan.after.edges.map(edge => edge.id)).toEqual(['new-b']); expect(plan.skippedConnections).toEqual([{ source: 'a', sourceHandle: 'out', target: 'c', targetHandle: null }]);
  const none = planDeleteIntermediateNode(before, { ...options, validate: () => false, invalidConnectionPolicy: 'skip' }); expect(none.after.edges).toEqual([]); expect(none.skippedConnections).toHaveLength(2); expect(before.edges).toHaveLength(3);
  expect(() => planDeleteIntermediateNode(before, { ...options, invalidConnectionPolicy: 'other' as never })).toThrow(TypeError);
});

it('rejects asynchronous validation in insert and reconnection plans without changing the graph', () => {
  const invalid = (() => Promise.resolve(false)) as never; const before = graph(); const original = structuredClone(before);
  expect(() => planInsertNodeOnEdge(before, { edgeId: 'ab', node: { id: 'm' }, outgoingEdgeId: 'mb', validate: invalid })).toThrow(/validator.*boolean/i);
  const inputGraph: { nodes: Node[]; edges: Edge[] } = before;
  expect(() => planInsertNodeOnConnection(inputGraph, { connection: { source: 'a', target: 'b', sourceHandle: null, targetHandle: null }, node: { id: 'm' }, incoming: { id: 'am', source: 'a', target: 'm' }, outgoing: { id: 'mb', source: 'm', target: 'b' }, validate: invalid })).toThrow(/validator.*boolean/i);
  const linked = { nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }], edges: [{ id: 'am', source: 'a', target: 'm' }, { id: 'mb', source: 'm', target: 'b' }] };
  expect(() => planDeleteIntermediateNode(linked, { nodeId: 'm', invalidConnectionPolicy: 'skip', validate: invalid, createEdge: (_a, _b, connection) => ({ id: 'new', source: connection.source, target: connection.target }) })).toThrow(/validator.*boolean/i);
  expect(before).toEqual(original);
});
