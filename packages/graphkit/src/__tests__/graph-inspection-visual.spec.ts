import { expect, it } from 'vitest';
import { getWorkflowVisualNodesBounds, getWorkflowVisualNodesIntersecting, isWorkflowVisualNodeIntersecting, type WorkflowVisualNodeGeometry } from '../graph-inspection.js';

it('queries rotated visual shapes rather than filling empty AABB corners', () => {
  const node: WorkflowVisualNodeGeometry = { id: 'a', box: { x: 0, y: 0, width: 100, height: 40 }, angle: 45, shape: 'ellipse' };
  const bounds = getWorkflowVisualNodesBounds([node]);
  const corner = { x: bounds.x + 0.1, y: bounds.y + 0.1, width: 1, height: 1 };
  expect(isWorkflowVisualNodeIntersecting(node, corner)).toBe(false);
  expect(isWorkflowVisualNodeIntersecting(node, { x: 49, y: 19, width: 2, height: 2 })).toBe(true);
  expect(getWorkflowVisualNodesIntersecting(corner, [node])).toEqual([]);
  expect(getWorkflowVisualNodesIntersecting({ x: 49, y: 19, width: 2, height: 2 }, [node])).toEqual([node]);
});

it('preserves either-direction containment semantics and rejects unsupported custom queries', () => {
  const node: WorkflowVisualNodeGeometry = { id: 'a', box: { x: 0, y: 0, width: 100, height: 40 }, angle: 90, shape: 'rect' };
  expect(getWorkflowVisualNodesBounds([node])).toEqual({ x: 30, y: -30, width: 40, height: 100 });
  expect(isWorkflowVisualNodeIntersecting(node, { x: 49, y: 19, width: 1, height: 1 }, false)).toBe(true);
  expect(isWorkflowVisualNodeIntersecting(node, { x: -50, y: -50, width: 200, height: 200 }, false)).toBe(true);
  const custom: WorkflowVisualNodeGeometry = { ...node, shape: { bounds: () => node.box, intersectsLocal: () => false } };
  expect(() => isWorkflowVisualNodeIntersecting(custom, node.box)).toThrow(/does not provide/);
});

it('uses custom region bounds and explicit query results without treating its bounding box as the shape', () => {
  const modes: string[] = []; const custom: WorkflowVisualNodeGeometry = { id: 'custom', box: { x: 10, y: 20, width: 100, height: 40 }, angle: 90, shape: {
    bounds: () => ({ x: 30, y: 10, width: 20, height: 30 }), intersectsLocal: () => false,
    intersectsRect: (area, mode, transform) => { modes.push(mode); expect(Object.isFrozen(area)).toBe(true); expect(transform.angle).toBe(90); return mode === 'partial' && area.x === 35; },
  } };
  expect(getWorkflowVisualNodesBounds([custom])).toEqual({ x: 30, y: 10, width: 20, height: 30 });
  expect(isWorkflowVisualNodeIntersecting(custom, { x: 31, y: 11, width: 2, height: 2 })).toBe(false);
  expect(modes).toEqual(['partial', 'shape-inside', 'rect-inside']); modes.length = 0;
  expect(getWorkflowVisualNodesIntersecting({ x: 35, y: 11, width: 2, height: 2 }, [custom])).toEqual([custom]);
  expect(modes).toEqual(['partial']);
});
