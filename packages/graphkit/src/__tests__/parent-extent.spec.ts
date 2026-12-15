import { describe, expect, it } from 'vitest';
import { applyWorkflowChildRect, resolveWorkflowHierarchy } from '../hierarchy.js';

describe('parent extent and expansion', () => {
  it('keeps children and grandchildren absolute when resizing a group from its top left', () => {
    const nodes = [
      { id: 'outer', position: { x: 100, y: 100 }, width: 100, height: 100, origin: [0.5, 0.5] as const, group: { expanded: true } },
      { id: 'inner', parentId: 'outer', position: { x: 30, y: 30 }, width: 20, height: 20, origin: [0.5, 0.5] as const, group: { expanded: true } },
      { id: 'leaf', parentId: 'inner', position: { x: 7, y: 9 }, width: 4, height: 4 },
      { id: 'sibling', parentId: 'outer', position: { x: 70, y: 70 }, width: 10, height: 10 },
    ];
    const before = resolveWorkflowHierarchy(nodes);
    const changed = applyWorkflowChildRect(nodes, 'outer', { x: 20, y: 30, width: 130, height: 120 }, { mode: 'resize', handle: 'nw' });
    const after = resolveWorkflowHierarchy(changed);
    for (const id of ['inner', 'leaf', 'sibling']) expect(after.rects.get(id)).toEqual(before.rects.get(id));
    expect(after.rects.get('outer')).toEqual({ x: 20, y: 30, width: 130, height: 120 });
    expect(nodes[0]!.position).toEqual({ x: 100, y: 100 });
  });
  it('moves group descendants normally when changing position without resize', () => {
    const nodes = [
      { id: 'g', position: { x: 0, y: 0 }, width: 20, height: 20, group: { expanded: true } },
      { id: 'child', parentId: 'g', position: { x: 5, y: 5 }, width: 5, height: 5 },
    ];
    const changed = applyWorkflowChildRect(nodes, 'g', { x: 10, y: 20, width: 20, height: 20 });
    expect(resolveWorkflowHierarchy(changed).rects.get('child')).toEqual({ x: 15, y: 25, width: 5, height: 5 });
  });
  it('does not resize a group past a child constrained to its parent', () => {
    const nodes = [
      { id: 'g', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'child', parentId: 'g', position: { x: 60, y: 50 }, width: 20, height: 20, extent: 'parent' as const },
    ];
    const changed = applyWorkflowChildRect(nodes, 'g', { x: 0, y: 0, width: 20, height: 20 }, { mode: 'resize', handle: 'se' });
    expect(resolveWorkflowHierarchy(changed).rects.get('g')).toEqual({ x: 0, y: 0, width: 80, height: 70 });
    expect(resolveWorkflowHierarchy(changed).rects.get('child')).toEqual({ x: 60, y: 50, width: 20, height: 20 });
    const northwest = applyWorkflowChildRect(nodes, 'g', { x: 90, y: 90, width: 10, height: 10 }, { mode: 'resize', handle: 'nw' });
    expect(resolveWorkflowHierarchy(northwest).rects.get('g')).toEqual({ x: 60, y: 50, width: 40, height: 50 });
    expect(resolveWorkflowHierarchy(northwest).rects.get('child')).toEqual({ x: 60, y: 50, width: 20, height: 20 });
  });
  it('expands left and top, preserves siblings and respects parent origin', () => {
    const nodes = [
      { id: 'g', position: { x: 150, y: 100 }, width: 100, height: 100, origin: [0.5, 0.5] as const, group: { expanded: true } },
      { id: 'a', parentId: 'g', position: { x: 10, y: 10 }, width: 20, height: 20, expandParent: true },
      { id: 'b', parentId: 'g', position: { x: 50, y: 50 }, width: 20, height: 20 },
    ];
    const before = resolveWorkflowHierarchy(nodes);
    const changed = applyWorkflowChildRect(nodes, 'a', { x: 80, y: 30, width: 20, height: 20 });
    const after = resolveWorkflowHierarchy(changed);
    expect(after.rects.get('g')).toEqual({ x: 80, y: 30, width: 120, height: 120 });
    expect(after.rects.get('a')).toEqual({ x: 80, y: 30, width: 20, height: 20 });
    expect(after.rects.get('b')).toEqual(before.rects.get('b'));
    expect(nodes[0]!.position).toEqual({ x: 150, y: 100 });
  });
  it('clamps a child to its parent extent', () => {
    const nodes = [
      { id: 'g', position: { x: 100, y: 100 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'a', parentId: 'g', position: { x: 0, y: 0 }, width: 20, height: 20, extent: 'parent' as const },
    ];
    const changed = applyWorkflowChildRect(nodes, 'a', { x: 300, y: 70, width: 20, height: 20 });
    expect(resolveWorkflowHierarchy(changed).rects.get('a')).toEqual({ x: 180, y: 100, width: 20, height: 20 });
    expect(resolveWorkflowHierarchy(applyWorkflowChildRect(nodes, 'a', { x: 100, y: 100, width: 101, height: 20 })).rects.get('a')?.x).toBe(99);
    expect(nodes[1]!.position).toEqual({ x: 0, y: 0 });
  });
  it('clamps the resized edge to the parent while keeping the opposite edge anchored', () => {
    const nodes = [
      { id: 'g', position: { x: 100, y: 100 }, width: 100, height: 80, group: { expanded: true } },
      { id: 'a', parentId: 'g', position: { x: 20, y: 20 }, width: 20, height: 20, extent: 'parent' as const },
    ];
    const east = applyWorkflowChildRect(nodes, 'a', { x: 120, y: 120, width: 200, height: 20 }, { mode: 'resize', handle: 'e' });
    expect(resolveWorkflowHierarchy(east).rects.get('a')).toEqual({ x: 120, y: 120, width: 80, height: 20 });
    const west = applyWorkflowChildRect(nodes, 'a', { x: 10, y: 120, width: 130, height: 20 }, { mode: 'resize', handle: 'w' });
    expect(resolveWorkflowHierarchy(west).rects.get('a')).toEqual({ x: 100, y: 120, width: 40, height: 20 });
  });
  it('limits a child resize before expanding a parent constrained by its ancestor', () => {
    const nodes = [
      { id: 'outer', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'inner', parentId: 'outer', position: { x: 20, y: 20 }, width: 40, height: 40, extent: 'parent' as const, group: { expanded: true } },
      { id: 'child', parentId: 'inner', position: { x: 10, y: 10 }, width: 20, height: 20, expandParent: true },
    ];
    const changed = applyWorkflowChildRect(nodes, 'child', { x: 30, y: 30, width: 200, height: 20 }, { mode: 'resize', handle: 'e' });
    const actual = resolveWorkflowHierarchy(changed);
    expect(actual.rects.get('child')).toEqual({ x: 30, y: 30, width: 70, height: 20 });
    expect(actual.rects.get('inner')).toEqual({ x: 20, y: 20, width: 80, height: 40 });
  });
  it('keeps aspect ratio when a parent extent clamps resize', () => {
    const nodes = [
      { id: 'g', position: { x: 0, y: 0 }, width: 100, height: 60, group: { expanded: true } },
      { id: 'a', parentId: 'g', position: { x: 20, y: 10 }, width: 40, height: 20, extent: 'parent' as const },
    ];
    const changed = applyWorkflowChildRect(nodes, 'a', { x: 20, y: 10, width: 200, height: 100 }, { mode: 'resize', handle: 'se', keepAspectRatio: true });
    expect(resolveWorkflowHierarchy(changed).rects.get('a')).toEqual({ x: 20, y: 10, width: 80, height: 40 });
  });
  it('propagates expansion to ancestors that opt in without moving other branches', () => {
    const nodes = [
      { id: 'outer', position: { x: 0, y: 0 }, width: 100, height: 100, group: { expanded: true } },
      { id: 'inner', parentId: 'outer', position: { x: 20, y: 20 }, width: 40, height: 40, expandParent: true, group: { expanded: true } },
      { id: 'child', parentId: 'inner', position: { x: 5, y: 5 }, width: 10, height: 10, expandParent: true },
      { id: 'sibling', parentId: 'outer', position: { x: 70, y: 70 }, width: 10, height: 10 },
    ];
    const before = resolveWorkflowHierarchy(nodes); const changed = applyWorkflowChildRect(nodes, 'child', { x: -10, y: -5, width: 10, height: 10 });
    const after = resolveWorkflowHierarchy(changed);
    expect(after.rects.get('outer')).toEqual({ x: -10, y: -5, width: 110, height: 105 });
    expect(after.rects.get('sibling')).toEqual(before.rects.get('sibling'));
    expect(after.rects.get('child')).toEqual({ x: -10, y: -5, width: 10, height: 10 });
  });
});
