import { describe, expect, it } from 'vitest';
import { applyWorkflowChildRect, resolveWorkflowHierarchy } from '../hierarchy.js';

describe('group aspect resize anchor', () => {
  it.each(['n', 'w'] as const)('uses the derived source anchor for child bounds on %s resize', handle => {
    const nodes = [
      { id: 'group', position: { x: 20, y: 30 }, width: 100, height: 50, group: { expanded: true } },
      { id: 'child', parentId: 'group', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' as const },
    ];
    const target = handle === 'n' ? { x: 60, y: 50, width: 60, height: 30 } : { x: 70, y: 55, width: 50, height: 25 };
    const result = applyWorkflowChildRect(nodes, 'group', target, { mode: 'resize', handle, keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' });
    const rects = resolveWorkflowHierarchy(result, []).rects;
    expect(rects.get('group')).toMatchObject({ x: 50, y: 45, width: 70, height: 35 });
    expect(rects.get('child')).toMatchObject({ x: 50, y: 50, width: 50, height: 20 });
  });
  it('preserves the legacy anchor behavior by default', () => {
    const nodes = [
      { id: 'group', position: { x: 20, y: 30 }, width: 100, height: 50, group: { expanded: true } },
      { id: 'child', parentId: 'group', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' as const },
    ];
    const result = applyWorkflowChildRect(nodes, 'group', { x: 20, y: 50, width: 60, height: 30 }, { mode: 'resize', handle: 'n', keepAspectRatio: true });
    expect(resolveWorkflowHierarchy(result, []).rects.get('group')).toMatchObject({ x: 20, y: 40, width: 80, height: 40 });
  });
  it('keeps child absolute geometry for a nested group with nonzero origin and tuple extent', () => {
    const nodes = [
      { id: 'outer', position: { x: 0, y: 0 }, width: 200, height: 150, group: { expanded: true } },
      { id: 'group', parentId: 'outer', position: { x: 70, y: 55 }, origin: [0.5, 0.5] as const, width: 100, height: 50, group: { expanded: true }, extent: [[0, 0], [200, 150]] as const },
      { id: 'child', parentId: 'group', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' as const },
    ];
    const result = applyWorkflowChildRect(nodes, 'group', { x: 60, y: 50, width: 60, height: 30 }, { mode: 'resize', handle: 'n', keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' });
    const rects = resolveWorkflowHierarchy(result, []).rects;
    expect(rects.get('group')).toMatchObject({ x: 50, y: 45, width: 70, height: 35 });
    expect(rects.get('child')).toMatchObject({ x: 50, y: 50, width: 50, height: 20 });
  });
});
