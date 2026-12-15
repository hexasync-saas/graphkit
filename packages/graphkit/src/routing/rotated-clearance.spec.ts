import { expect, it } from 'vitest';
import { createWorkflowRotatedGeometry } from './rotated-geometry.js';
import { createWorkflowRotatedPolygonClearance } from './rotated-clearance.js';
import type { RouteGeometry } from './geometry.js';

const box = { x: 0, y: 0, width: 100, height: 40 };
const line = (x: number, from: number, to: number): RouteGeometry => ({ start: { x, y: from }, segments: [{ type: 'L', to: { x, y: to } }] });

it.each(['rect', 'diamond'] as const)('matches %s outline without margin, including rotated curves', kind => {
  const shape = createWorkflowRotatedGeometry(box, 45, kind); const clearance = createWorkflowRotatedPolygonClearance(box, 45, kind, 0);
  const geometries: RouteGeometry[] = [line(50, -100, 100), line(-100, -100, 100), { start: { x: -20, y: 20 }, segments: [{ type: 'Q', control: { x: 50, y: -40 }, to: { x: 120, y: 20 } }] }];
  for (const geometry of geometries) expect(clearance.intersects(geometry)).toBe(shape.intersects(geometry));
  expect(clearance.bounds.width).toBeCloseTo(shape.bounds.width); expect(clearance.bounds.height).toBeCloseTo(shape.bounds.height);
});

it.each(['rect', 'diamond'] as const)('uses world-axis square margin for %s and excludes boundary tangency', kind => {
  const shape = createWorkflowRotatedGeometry(box, 45, kind); const margin = createWorkflowRotatedPolygonClearance(box, 45, kind, 5);
  expect(margin.bounds.x).toBeCloseTo(shape.bounds.x - 5); expect(margin.bounds.width).toBeCloseTo(shape.bounds.width + 10);
  expect(margin.intersects(line(shape.bounds.x - 4, -200, 200))).toBe(true);
  expect(margin.intersects(line(shape.bounds.x - 6, -200, 200))).toBe(false);
  expect(margin.intersects(line(margin.bounds.x, -200, 200))).toBe(false);
});

it('handles degenerate shapes and rejects invalid or overflowing clearance', () => {
  const point = { x: 0, y: 0, width: 0, height: 0 };
  expect(createWorkflowRotatedPolygonClearance(point, 30, 'rect', 0).intersects(line(0, -1, 1))).toBe(false);
  expect(createWorkflowRotatedPolygonClearance(point, 30, 'rect', 1).intersects(line(0, -2, 2))).toBe(true);
  expect(() => createWorkflowRotatedPolygonClearance(box, 0, 'rect', -1)).toThrow();
  expect(() => createWorkflowRotatedPolygonClearance({ x: Number.MAX_VALUE, y: 0, width: 0, height: 0 }, 0, 'rect', Number.MAX_VALUE)).toThrow();
});
