import { describe, expect, it } from 'vitest';
import { applyWorkflowChildRect, reparentWorkflowNodes, resolveWorkflowHierarchy, type WorkflowHierarchyNode } from '../hierarchy.js';
import { createIndexedHierarchyMove } from '../indexed-hierarchy-move.js';
import { createGraphState } from '../graph-state.js';
import { changeWorkflowParent } from '../graph-reparent.js';

describe('node coordinate extents', () => {
  it('resolves root and parent-relative bounds using top-left geometry and origin without changing input', () => {
    const nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 100, y: 50 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'c', parentId: 'p', position: { x: 200, y: -20 }, width: 20, height: 10, origin: [0.5, 0.5], extent: [[10, 5], [80, 60]] },
      { id: 'r', position: { x: -100, y: 80 }, width: 20, height: 10, extent: [[0, -Infinity], [100, Infinity]] },
      { id: 'large', position: { x: 0, y: 0 }, width: 30, height: 10, extent: [[0, 0], [20, 20]] },
    ];
    const original = structuredClone(nodes); const result = resolveWorkflowHierarchy(nodes);
    expect(result.rects.get('c')).toEqual({ x: 160, y: 55, width: 20, height: 10 });
    expect(result.rects.get('r')).toEqual({ x: 0, y: 80, width: 20, height: 10 });
    expect(result.rects.get('large')?.x).toBe(-10);
    expect(nodes).toEqual(original);
  });
  it('marks malformed extents and descendants invalid', () => {
    const nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 0, y: 0 }, group: { expanded: true }, extent: [[10, 0], [0, 20]] },
      { id: 'child', parentId: 'p', position: { x: 0, y: 0 } },
      { id: 'nan', position: { x: 0, y: 0 }, extent: [[NaN, 0], [20, 20]] },
    ];
    expect(resolveWorkflowHierarchy(nodes).invalidIds.sort()).toEqual(['child', 'nan', 'p']);
    expect(() => createIndexedHierarchyMove(nodes).move('child', { x: 0, y: 0, width: 1, height: 1 })).toThrow(/invalid hierarchy/i);
  });
  it('keeps indexed and ordinary movement consistent for root and child extents', () => {
    let nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 100, y: 50 }, width: 100, height: 100, extent: [[0, 0], [300, 300]], group: { expanded: true } },
      { id: 'c', parentId: 'p', position: { x: 20, y: 20 }, width: 20, height: 10, extent: [[10, 5], [80, 60]] },
    ];
    const index = createIndexedHierarchyMove(nodes);
    for (const [id, target] of [['c', { x: 300, y: -20, width: 20, height: 10 }], ['p', { x: 500, y: 80, width: 100, height: 100 }]] as const) {
      nodes = applyWorkflowChildRect(nodes, id, target); index.move(id, target);
      expect(index.snapshot()).toEqual(nodes);
      for (const node of nodes) expect(index.bounds(node.id)).toEqual(resolveWorkflowHierarchy(nodes).rects.get(node.id));
    }
    expect(index.bounds('c')).toEqual({ x: 260, y: 85, width: 20, height: 10 });
  });
  it('rejects an expansion that cannot preserve a sibling with a local extent, atomically', () => {
    const nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 100, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'move', parentId: 'p', position: { x: 10, y: 10 }, width: 10, height: 10, expandParent: true },
      { id: 'sibling', parentId: 'p', position: { x: 80, y: 10 }, width: 10, height: 10, extent: [[0, 0], [100, 100]] },
    ];
    const target = { x: 70, y: 10, width: 10, height: 10 }; const index = createIndexedHierarchyMove(nodes);
    expect(() => applyWorkflowChildRect(nodes, 'move', target)).toThrow(/extent/i);
    expect(() => index.move('move', target)).toThrow(/extent/i);
    expect(index.snapshot()).toEqual(nodes);
  });
  it('constrains resize in parent coordinates and supports unbounded axes', () => {
    const nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 100, y: 50 }, width: 200, height: 150, group: { expanded: true } },
      { id: 'c', parentId: 'p', position: { x: 20, y: 20 }, width: 30, height: 20, extent: [[10, -Infinity], [80, Infinity]] },
    ];
    const resized = applyWorkflowChildRect(nodes, 'c', { x: 120, y: 70, width: 120, height: 70 }, { mode: 'resize', handle: 'se' });
    expect(resolveWorkflowHierarchy(resized).rects.get('c')).toEqual({ x: 120, y: 70, width: 60, height: 70 });
    const west = applyWorkflowChildRect(nodes, 'c', { x: 0, y: 70, width: 150, height: 20 }, { mode: 'resize', handle: 'w' });
    expect(resolveWorkflowHierarchy(west).rects.get('c')).toEqual({ x: 110, y: 70, width: 40, height: 20 });
  });
  it('preserves positions on valid reparent and rejects incompatible targets before any controlled proposal', () => {
    const nodes: WorkflowHierarchyNode[] = [
      { id: 'p', position: { x: 100, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'q', position: { x: 300, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'c', position: { x: 120, y: 20 }, width: 10, height: 10, extent: [[0, 0], [200, 100]] },
    ];
    const before = resolveWorkflowHierarchy(nodes).rects.get('c');
    const attached = reparentWorkflowNodes(nodes, ['c'], 'p');
    expect(resolveWorkflowHierarchy(attached).rects.get('c')).toEqual(before);
    expect(resolveWorkflowHierarchy(reparentWorkflowNodes(attached, ['c'])).rects.get('c')).toEqual(before);
    const state = createGraphState({ nodes, edges: [] }, { controlled: { nodes: true } }); let proposals = 0;
    state.subscribeProposals(() => proposals++);
    expect(() => changeWorkflowParent(state, 'c', 'q')).toThrow(/extent/i);
    expect(proposals).toBe(0); expect(state.getSnapshot().nodes).toEqual(nodes);
    expect(changeWorkflowParent(state, 'c', 'p')).toBe('proposed');
    expect(state.getNode('c')?.parentId).toBeUndefined(); state.destroy();
  });
});
