import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { planWorkflowNodePositions, proposeWorkflowNodePositionPlan, type WorkflowPositionNode } from '../node-position-planner.js';

const nodes: WorkflowPositionNode[] = [
  { id: 'p', position: { x: 100, y: 100 }, positionAbsolute: { x: 100, y: 100 }, measured: { width: 100, height: 100 }, origin: [0.5, 0.5] },
  { id: 'a', parentId: 'p', expandParent: true, position: { x: 10, y: 10 }, positionAbsolute: { x: 110, y: 110 }, measured: { width: 10, height: 10 } },
  { id: 'b', parentId: 'p', expandParent: true, position: { x: 30, y: 30 }, positionAbsolute: { x: 130, y: 130 }, measured: { width: 10, height: 10 } },
  { id: 's', parentId: 'p', position: { x: 50, y: 50 }, positionAbsolute: { x: 150, y: 150 } },
];
const dragged = [
  { id: 'a', position: { x: -10, y: -5 }, positionAbsolute: { x: 89.6, y: 95.4 }, measured: { width: 10, height: 10 } },
  { id: 'b', position: { x: 110, y: 30 }, positionAbsolute: { x: 210, y: 130 }, measured: { width: 10, height: 10 } },
];
describe('node position planner', () => {
  it('expands a shared parent once, preserving sibling positions and source metadata', () => {
    const plan = planWorkflowNodePositions(nodes, dragged, true, true);
    expect(plan).toEqual([
      { type: 'position', id: 'a', dragging: true, positionAbsolute: { x: 89.6, y: 95.4 }, position: { x: 0, y: 0 } },
      { type: 'position', id: 'b', dragging: true, positionAbsolute: { x: 210, y: 130 }, position: { x: 110, y: 30 } },
      { type: 'position', id: 'p', position: { x: 105, y: 97.5 } },
      { type: 'position', id: 's', position: { x: 60, y: 55 } },
      { type: 'dimensions', id: 'p', setAttributes: true, dimensions: { width: 120, height: 105 } },
    ]);
  });
  it('reports dragging without changing position when unchanged', () => {
    const state = createGraphState({ nodes, edges: [] });
    const plan = planWorkflowNodePositions(nodes, dragged.slice(0, 1), false, false);
    expect(plan[0]).not.toHaveProperty('position');
    proposeWorkflowNodePositionPlan(state, plan);
    expect(state.getNode('a')).toMatchObject({ position: { x: 10, y: 10 }, dragging: false });
  });
  it('does not publish a rejected proposal', () => {
    const state = createGraphState({ nodes, edges: [] }, { onChange: () => false });
    proposeWorkflowNodePositionPlan(state, planWorkflowNodePositions(nodes, dragged, true, true));
    expect(state.getNode('a')?.position).toEqual({ x: 10, y: 10 });
    expect(state.getNode('p')?.width).toBeUndefined();
  });
  it('proposes all expansion changes atomically and preserves controlled state until sync', () => {
    const state = createGraphState({ nodes, edges: [] }, { controlled: { nodes: true } });
    const proposals: unknown[] = []; state.subscribeProposals(event => proposals.push(event));
    const plan = planWorkflowNodePositions(nodes, dragged, true, true);
    proposeWorkflowNodePositionPlan(state, plan);
    expect(proposals).toHaveLength(1);
    expect(state.getNode('p')?.width).toBeUndefined();
    const accepted = createGraphState({ nodes, edges: [] }); proposeWorkflowNodePositionPlan(accepted, plan);
    expect(accepted.getNode('p')).toMatchObject({ width: 120, height: 105, measured: { width: 120, height: 105 } });
    state.sync(accepted.getSnapshot()); expect(state.getNode('s')?.position).toEqual({ x: 60, y: 55 });
  });
});

it('composes snap, constraint and alignment before planning recursive expansion in one proposal', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const hierarchy = [
    { id: 'outer', position: { x: 200, y: 100 }, width: 180, height: 140, group: { expanded: true } },
    { id: 'inner', parentId: 'outer', position: { x: 60, y: 60 }, origin: [0.5, 0.5] as const, width: 120, height: 100, expandParent: true, group: { expanded: true } },
    { id: 'a', parentId: 'inner', position: { x: 20, y: 25 }, width: 25, height: 20, expandParent: true },
    { id: 'b', parentId: 'inner', position: { x: 55, y: 25 }, width: 25, height: 20, expandParent: true },
    { id: 's', parentId: 'inner', position: { x: 90, y: 50 }, width: 25, height: 20 },
  ];
  const calls: string[] = [];
  const plan = planWorkflowHierarchyMovement(hierarchy, ['a', 'b'], { x: -47, y: 0 }, {
    snap: delta => { calls.push('snap'); return { ...delta, x: -50 }; },
    constrain: delta => { calls.push('constrain'); return delta; },
    align: delta => { calls.push('align'); return delta; },
  });
  expect(calls).toEqual(['snap', 'constrain', 'align', 'constrain']);
  const state = createGraphState({ nodes: hierarchy, edges: [] });
  state.proposeChanges({ nodes: plan.changes });
  const { resolveWorkflowHierarchy } = await import('../hierarchy.js');
  const before = resolveWorkflowHierarchy(hierarchy).rects; const after = resolveWorkflowHierarchy(state.getSnapshot().nodes).rects;
  expect(after.get('a')!.x).toBe(before.get('a')!.x - 50);
  expect(after.get('b')!.x).toBe(before.get('b')!.x - 50);
  expect(after.get('s')!.x).toBe(before.get('s')!.x);
  expect(after.get('outer')!.x).toBe(after.get('inner')!.x);
});

it('matches one-level source geometry when expanding to the right', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const source: WorkflowPositionNode[] = [
    { id: 'p', position: { x: 0, y: 0 }, positionAbsolute: { x: 0, y: 0 }, measured: { width: 100, height: 100 } },
    { id: 'c', parentId: 'p', expandParent: true, position: { x: 80, y: 20 }, positionAbsolute: { x: 80, y: 20 }, measured: { width: 20, height: 20 } },
  ];
  const graph = [
    { id: 'p', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true } },
    { id: 'c', parentId: 'p', expandParent: true, position: { x: 80, y: 20 }, width: 20, height: 20 },
  ];
  const state = createGraphState({ nodes: graph, edges: [] });
  const sourceState = createGraphState({ nodes: source, edges: [] });
  state.proposeChanges({ nodes: planWorkflowHierarchyMovement(graph, ['c'], { x: 20, y: 0 }).changes });
  proposeWorkflowNodePositionPlan(sourceState, planWorkflowNodePositions(source, [{ id: 'c', position: { x: 100, y: 20 }, positionAbsolute: { x: 100, y: 20 }, measured: { width: 20, height: 20 } }], true, false));
  expect(state.getNode('c')?.position).toEqual(sourceState.getNode('c')?.position);
  expect(state.getNode('p')?.width).toBe(sourceState.getNode('p')?.width);
});

it('rejects invalid deltas and selected descendant duplication', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const graph = [{ id: 'p', position: { x: 0, y: 0 }, group: { expanded: true } }, { id: 'c', parentId: 'p', position: { x: 0, y: 0 } }];
  expect(() => planWorkflowHierarchyMovement(graph, ['c'], { x: 0, y: 0 }, { align: () => ({ x: Infinity, y: 0 }) })).toThrow('finite');
  expect(() => planWorkflowHierarchyMovement(graph, ['p', 'c'], { x: 1, y: 0 })).toThrow('selected descendants');
});

it('constrains again after alignment and leaves inputs untouched', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const graph = [{ id: 'a', position: { x: 0, y: 0 }, width: 20, height: 20 }];
  const delta = { x: 18, y: 0 };
  const plan = planWorkflowHierarchyMovement(graph, ['a'], delta, {
    snap: value => ({ x: Math.round(value.x / 10) * 10, y: value.y }),
    constrain: value => ({ x: Math.min(value.x, 25), y: value.y }),
    align: value => ({ x: value.x + 10, y: value.y }),
  });
  expect(plan.delta).toEqual({ x: 25, y: 0 });
  expect(plan.changes).toEqual([{ type: 'update', id: 'a', patch: { position: { x: 25, y: 0 } } }]);
  expect(delta).toEqual({ x: 18, y: 0 }); expect(graph[0]?.position.x).toBe(0);
});

it('keeps recursive expansion and sibling geometry for permutations of multiple dragged siblings', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const { resolveWorkflowHierarchy } = await import('../hierarchy.js');
  const graph = [
    { id: 'outer', position: { x: 200, y: 100 }, width: 180, height: 140, group: { expanded: true } },
    { id: 'inner', parentId: 'outer', position: { x: 60, y: 60 }, origin: [0.5, 0.5] as const, width: 120, height: 100, expandParent: true, group: { expanded: true } },
    { id: 'a', parentId: 'inner', position: { x: 20, y: 25 }, width: 25, height: 20, expandParent: true },
    { id: 'b', parentId: 'inner', position: { x: 55, y: 25 }, width: 25, height: 20, expandParent: true },
    { id: 's', parentId: 'inner', position: { x: 90, y: 50 }, width: 25, height: 20 },
  ];
  const snapshots = [['a', 'b'], ['b', 'a']].map(ids => {
    const state = createGraphState({ nodes: graph, edges: [] });
    state.proposeChanges({ nodes: planWorkflowHierarchyMovement(graph, ids, { x: -50, y: 0 }).changes });
    return state.getSnapshot().nodes;
  });
  expect(snapshots[0]).toEqual(snapshots[1]);
  const before = resolveWorkflowHierarchy(graph).rects; const after = resolveWorkflowHierarchy(snapshots[0]!).rects;
  expect(after.get('a')!.x).toBe(before.get('a')!.x - 50); expect(after.get('b')!.x).toBe(before.get('b')!.x - 50);
  expect(after.get('s')!.x).toBe(before.get('s')!.x); expect(after.get('inner')!.x).toBe(after.get('outer')!.x);
});

it('preserves current ordering when an expanding sibling changes another sibling extent', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const { resolveWorkflowHierarchy } = await import('../hierarchy.js');
  const graph = [
    { id: 'p', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true } },
    { id: 'a', parentId: 'p', position: { x: 10, y: 10 }, width: 10, height: 10, expandParent: true },
    { id: 'b', parentId: 'p', position: { x: 0, y: 30 }, width: 10, height: 10, extent: 'parent' as const },
  ];
  const position = (ids: string[]) => {
    const state = createGraphState({ nodes: graph, edges: [] }); state.proposeChanges({ nodes: planWorkflowHierarchyMovement(graph, ids, { x: -20, y: 0 }).changes });
    return resolveWorkflowHierarchy(state.getSnapshot().nodes).rects.get('b')!.x;
  };
  expect(position(['a', 'b'])).toBe(-10);
  expect(position(['b', 'a'])).toBe(0);
});

it('matches ordered hierarchy baseline for nested, mixed extent and expanding sibling permutations', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const { applyWorkflowChildRect, resolveWorkflowHierarchy } = await import('../hierarchy.js');
  const graph = [
    { id: 'outer', position: { x: 120.25, y: 80.5 }, width: 200, height: 170, group: { expanded: true } },
    { id: 'inner', parentId: 'outer', position: { x: 70, y: 70 }, width: 140, height: 120, origin: [0.5, 0.5] as const, expandParent: true, group: { expanded: true } },
    { id: 'a', parentId: 'inner', position: { x: 15, y: 20 }, width: 20, height: 20, expandParent: true },
    { id: 'b', parentId: 'inner', position: { x: 0, y: 40 }, width: 20, height: 20, extent: 'parent' as const },
    { id: 'c', parentId: 'inner', position: { x: 80, y: 30 }, width: 15, height: 15, origin: [0.5, 0.5] as const, expandParent: true },
    { id: 's', parentId: 'inner', position: { x: 100, y: 60 }, width: 20, height: 20 },
  ];
  for (const ids of [['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'a', 'c'], ['a', 'c', 'b']]) {
    for (const delta of [{ x: -30.25, y: -12.5 }, { x: 90.5, y: 50.25 }]) {
      const originalRects = resolveWorkflowHierarchy(graph).rects;
      let expected = graph;
      for (const id of ids) {
        const rect = originalRects.get(id)!;
        expected = applyWorkflowChildRect(expected, id, { ...rect, x: rect.x + delta.x, y: rect.y + delta.y });
      }
      const state = createGraphState({ nodes: graph, edges: [] });
      state.proposeChanges({ nodes: planWorkflowHierarchyMovement(graph, ids, delta).changes });
      expect(state.getSnapshot().nodes, `${ids.join(',')} ${JSON.stringify(delta)}`).toEqual(expected);
    }
  }
});

it('keeps inputs untouched and propagates an invalid intermediate hierarchy before publishing', async () => {
  const { planWorkflowHierarchyMovement } = await import('../node-position-planner.js');
  const graph = [
    { id: 'p', position: { x: 0, y: 0 }, width: 10, height: 10, expandParent: true, group: { expanded: true } },
    { id: 'child', parentId: 'p', position: { x: 1.7e308, y: 0 }, width: 1, height: 1 },
    { id: 'q', position: { x: 0, y: 40 }, width: 10, height: 10, expandParent: true },
  ];
  const original = structuredClone(graph);
  expect(() => planWorkflowHierarchyMovement(graph, ['p', 'q'], { x: 1e308, y: 0 })).toThrow('invalid hierarchy');
  expect(graph).toEqual(original);
});
