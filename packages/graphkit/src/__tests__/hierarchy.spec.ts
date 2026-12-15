import { describe, expect, it } from 'vitest';
import { applyWorkflowChildRect, createWorkflowGroup, reparentWorkflowNodes, resolveWorkflowHierarchy, ungroupWorkflowNode, type WorkflowHierarchyNode } from '../hierarchy.js';

describe('workflow hierarchy', () => {
  it('keeps an ordinary parent’s child stationary when resizing its leading edge', () => {
    const graph = [{ id: 'parent', position: { x: 100, y: 50 }, width: 100, height: 80 }, { id: 'child', parentId: 'parent', position: { x: 30, y: 20 }, width: 20, height: 10 }];
    const policy = { parentPolicy: 'any-node' as const }; const before = resolveWorkflowHierarchy(graph, [], policy).rects.get('child');
    const after = applyWorkflowChildRect(graph, 'parent', { x: 90, y: 50, width: 110, height: 80 }, { ...policy, mode: 'resize', handle: 'w' });
    expect(resolveWorkflowHierarchy(after, [], policy).rects.get('child')).toEqual(before); expect(after[1]!.position.x).toBe(40);
  });
  it('optionally resolves ordinary parent nodes while preserving explicit group collapse', () => {
    const graph = [
      { id: 'leaf', parentId: 'plain', position: { x: 30, y: 20 }, width: 20, height: 10, origin: [0.5, 0.5] as const },
      { id: 'plain', parentId: 'group', position: { x: 10, y: 5 }, width: 80, height: 40 },
      { id: 'group', position: { x: 100, y: 50 }, width: 200, height: 100, group: { expanded: true } },
    ];
    const edges = [{ id: 'edge', source: 'plain', target: 'leaf' }];
    const strict = resolveWorkflowHierarchy(graph, edges);
    expect(strict.diagnostics).toContainEqual({ id: 'leaf', reason: 'non-group-parent' }); expect(strict.danglingEdgeIds).toEqual(['edge']);
    const open = resolveWorkflowHierarchy(graph, edges, { parentPolicy: 'any-node' });
    expect(open.invalidIds).toEqual([]); expect(open.rects.get('leaf')).toEqual({ x: 130, y: 70, width: 20, height: 10 });
    expect(open.visibleNodes.map(node => node.id)).toEqual(['group', 'plain', 'leaf']); expect(open.visibleEdges).toEqual(edges);
    const closed = resolveWorkflowHierarchy(graph.map(node => node.id === 'group' ? { ...node, group: { expanded: false } } : node), edges, { parentPolicy: 'any-node' });
    expect(closed.visibleNodes.map(node => node.id)).toEqual(['group']); expect(closed.visibleEdges).toEqual([]); expect(closed.invalidIds).toEqual([]);
    expect(graph[1]).not.toHaveProperty('group');
  });
  it('retains missing-parent and cycle diagnostics under the plain-parent policy', () => {
    const graph = [
      { id: 'missing', parentId: 'unknown', position: { x: 0, y: 0 } },
      { id: 'a', parentId: 'b', position: { x: 0, y: 0 } },
      { id: 'b', parentId: 'a', position: { x: 0, y: 0 } },
    ];
    const result = resolveWorkflowHierarchy(graph, [], { parentPolicy: 'any-node' });
    expect(result.diagnostics).toEqual([{ id: 'missing', reason: 'missing-parent' }, { id: 'a', reason: 'cycle' }, { id: 'b', reason: 'cycle' }]);
    expect(() => resolveWorkflowHierarchy([], [], { parentPolicy: 'wrong' as never })).toThrow(/parent policy/);
  });
  const nodes = [
    { id: 'g', position: { x: 100, y: 50 }, width: 200, height: 100, group: { expanded: true } },
    { id: 'child', parentId: 'g', position: { x: 30, y: 20 }, width: 20, height: 10, origin: [0.5, 0.5] as const },
    { id: 'other', position: { x: 300, y: 70 }, width: 20, height: 10 },
  ];
  it('resolves nested origins and preserves absolute position through reparent and ungroup', () => {
    const initial = resolveWorkflowHierarchy(nodes);
    expect(initial.rects.get('child')).toEqual({ x: 120, y: 65, width: 20, height: 10 });
    const moved = reparentWorkflowNodes(nodes, ['child'], undefined);
    expect(resolveWorkflowHierarchy(moved).rects.get('child')).toEqual(initial.rects.get('child'));
    const ungrouped = ungroupWorkflowNode(nodes, 'g');
    expect(ungrouped.map((node) => node.id)).toEqual(['child', 'other']);
    expect(resolveWorkflowHierarchy(ungrouped).rects.get('child')).toEqual(initial.rects.get('child'));
    expect(nodes[1]!.parentId).toBe('g');
  });
  it('creates a group and reparents members without mutating input', () => {
    const grouped = createWorkflowGroup(nodes, { id: 'new', position: { x: 5, y: 10 }, width: 400, height: 200, group: { expanded: true } }, ['g', 'other']);
    const before = resolveWorkflowHierarchy(nodes); const after = resolveWorkflowHierarchy(grouped);
    for (const node of nodes) expect(after.rects.get(node.id)).toEqual(before.rects.get(node.id));
    expect(grouped.find((node) => node.id === 'g')?.parentId).toBe('new');
  });
  it('separates collapsed descendants from invalid hierarchy and dangling edges', () => {
    const input = [
      { id: 'g', position: { x: 0, y: 0 }, group: { expanded: false } },
      { id: 'child', parentId: 'g', position: { x: 1, y: 1 } },
      { id: 'bad', parentId: 'missing', position: { x: 0, y: 0 } },
      { id: 'x', parentId: 'y', position: { x: 0, y: 0 }, group: { expanded: true } },
      { id: 'y', parentId: 'x', position: { x: 0, y: 0 }, group: { expanded: true } },
    ];
    const result = resolveWorkflowHierarchy(input, [{ id: 'hidden', source: 'g', target: 'child' }, { id: 'bad-edge', source: 'g', target: 'bad' }]);
    expect(result.visibleNodes.map((node) => node.id)).toEqual(['g']);
    expect(result.visibleEdges).toEqual([]);
    expect(result.invalidIds.sort()).toEqual(['bad', 'x', 'y']);
    expect(result.danglingEdgeIds).toEqual(['bad-edge']);
  });
  it('rejects cyclic reparent and missing or non-group targets without changing input', () => {
    const withNested = [...nodes, { id: 'nested', parentId: 'g', position: { x: 0, y: 0 }, group: { expanded: true } }];
    expect(() => reparentWorkflowNodes(withNested, ['g'], 'nested')).toThrow(/cycle/i);
    expect(() => reparentWorkflowNodes(nodes, ['child'], 'other')).toThrow(/group/i);
    expect(() => reparentWorkflowNodes(nodes, ['child'], 'absent')).toThrow(/group/i);
    expect(nodes[1]!.parentId).toBe('g');
  });
  it('keeps a selected descendant inside its selected parent and preserves nested origins', () => {
    const graph = [
      { id: 'outer', position: { x: 100, y: 100 }, width: 100, height: 100, origin: [0.5, 0.5] as const, group: { expanded: true } },
      { id: 'inner', parentId: 'outer', position: { x: 10, y: 20 }, width: 20, height: 20, group: { expanded: true } },
      { id: 'leaf', parentId: 'inner', position: { x: 5, y: 6 }, width: 8, height: 8, origin: [0.5, 0.5] as const },
      { id: 'target', position: { x: 300, y: 300 }, width: 30, height: 30, group: { expanded: true } },
    ];
    const before = resolveWorkflowHierarchy(graph); const moved = reparentWorkflowNodes(graph, ['inner', 'leaf'], 'target');
    expect(moved.find((node) => node.id === 'leaf')?.parentId).toBe('inner');
    expect(resolveWorkflowHierarchy(moved).rects.get('leaf')).toEqual(before.rects.get('leaf'));
  });
  it('reports non-group parents and propagates invalid geometry to descendants', () => {
    const graph = [
      { id: 'plain', position: { x: 0, y: 0 } },
      { id: 'bad-parent', parentId: 'plain', position: { x: 1, y: 1 } },
      { id: 'bad-size', position: { x: Number.NaN, y: 0 }, group: { expanded: true } },
      { id: 'child', parentId: 'bad-size', position: { x: 1, y: 1 } },
    ];
    const result = resolveWorkflowHierarchy(graph);
    expect(result.diagnostics).toEqual([{ id: 'bad-parent', reason: 'non-group-parent' }, { id: 'bad-size', reason: 'invalid-geometry' }, { id: 'child', reason: 'invalid-geometry' }]);
    expect(() => reparentWorkflowNodes(graph, ['plain'])).toThrow(/invalid hierarchy/i);
  });
  it('does not move a parent-constrained node when grouping cannot preserve its bounds', () => {
    const graph: WorkflowHierarchyNode[] = [
      { id: 'inside', position: { x: 10, y: 10 }, width: 5, height: 5, extent: 'parent' as const },
      { id: 'outside', position: { x: 90, y: 90 }, width: 5, height: 5, extent: 'parent' as const },
    ];
    const group = { id: 'g', position: { x: 0, y: 0 }, width: 50, height: 50, group: { expanded: true } };
    expect(() => createWorkflowGroup(graph, group, ['inside', 'outside'])).toThrow(/parent.*extent/i);
    expect(graph[0]!.position).toEqual({ x: 10, y: 10 }); expect(graph[1]!.position).toEqual({ x: 90, y: 90 });
    const allowed = createWorkflowGroup(graph, group, ['inside']);
    expect(resolveWorkflowHierarchy(allowed).rects.get('inside')).toEqual(resolveWorkflowHierarchy(graph).rects.get('inside'));
    const unknown = [{ id: 'g', position: { x: 0, y: 0 }, group: { expanded: true } }, { id: 'child', position: { x: 90, y: 90 }, width: 5, height: 5, extent: 'parent' as const }];
    expect(reparentWorkflowNodes(unknown, ['child'], 'g')[1]).toMatchObject({ parentId: 'g' });
  });
});
