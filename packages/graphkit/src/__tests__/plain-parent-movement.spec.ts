import { expect, it } from 'vitest';
import { createIndexedHierarchySession } from '../indexed-hierarchy-session.js';
import { planWorkflowHierarchyMovement } from '../node-position-planner.js';
import { resolveWorkflowHierarchy } from '../hierarchy.js';

it('moves and resizes ordinary parent subflows without changing child absolute geometry on parent resize', () => {
  const graph = [
    { id: 'parent', position: { x: 100, y: 50 }, width: 100, height: 80 },
    { id: 'child', parentId: 'parent', position: { x: 30, y: 20 }, width: 20, height: 10, extent: 'parent' as const },
  ];
  const options = { parentPolicy: 'any-node' as const };
  expect(() => planWorkflowHierarchyMovement(graph, ['child'], { x: 5, y: 0 })).toThrow(/invalid hierarchy/);
  const plan = planWorkflowHierarchyMovement(graph, ['child'], { x: 5, y: 0 }, options);
  expect(plan.changes).toContainEqual(expect.objectContaining({ id: 'child' }));
  const session = createIndexedHierarchySession(graph, options);
  const before = session.bounds('child');
  session.resize('parent', { x: 90, y: 50, width: 110, height: 80 }, { handle: 'w' });
  expect(session.bounds('child')).toEqual(before);
  expect(resolveWorkflowHierarchy(session.snapshot(), [], options).invalidIds).toEqual([]);
});
