import { expect, it, vi } from 'vitest';
import { createWorkflowRotatedRouteVisual } from './rotated-clearance.js';
import { geometryEntersObstacles, obstaclesFor, type RouteGeometry } from './geometry.js';
import { createObstacleIndex } from './obstacle-index.js';
import { createCustomRouteResolver } from './custom-route.js';
import { routeEdges, routeEdgesFromSnapshot } from './route-edges.js';
import { createWorkflowRouteCache } from './route-cache.js';
import type { Rect } from './types.js';
import * as router from './route-edges.js';

const box = { x: 80, y: 0, width: 100, height: 40 };
const source: Rect = { id: 'a', x: -100, y: 0, w: 30, h: 30 };
const target: Rect = { id: 'b', x: 300, y: 0, w: 30, h: 30 };
const edge = { id: 'e', source: 'a', target: 'b' };
const line = (x: number): RouteGeometry => ({ start: { x, y: -200 }, segments: [{ type: 'L', to: { x, y: 200 } }] });

it.each(['rect', 'diamond'] as const)('uses the same rotated %s clearance for broad and narrow phase', shape => {
  const visual = createWorkflowRotatedRouteVisual(box, 45, shape); const obstacle: Rect = { id: 'o', x: box.x, y: box.y, w: box.width, h: box.height, visual };
  const near = line(visual.clearance.bounds.x + 1); const far = line(visual.clearance.bounds.x - 1);
  const indexed = createObstacleIndex([source, obstacle, target])!;
  expect(indexed(near)).toContain(obstacle);
  expect(geometryEntersObstacles(near, obstaclesFor([obstacle], source, target))).toBe(visual.clearance.intersects(near));
  expect(geometryEntersObstacles(far, obstaclesFor([obstacle], source, target))).toBe(false);
  const routes = routeEdges([source, obstacle, target], [edge]); const route = routes.get('e')!;
  if (route.clear) expect(visual.clearance.intersects(route.geometry)).toBe(false);
  expect(routeEdgesFromSnapshot([source, obstacle, target], [edge])).toEqual(routes);
});

it('uses rotated narrow phase when checking authored control-point routes', () => {
  const visual = createWorkflowRotatedRouteVisual(box, 45, 'diamond'); const obstacle: Rect = { id: 'o', x: box.x, y: box.y, w: box.width, h: box.height, visual };
  const base = routeEdges([source, target], [edge]).get('e')!; const resolver = createCustomRouteResolver([source, obstacle, target]);
  const path = resolver(base, [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }], 'a', 'b');
  expect(path.clear).toBe(false); expect(visual.clearance.intersects(path.geometry)).toBe(true);
});

it('bypasses the core route cache for host visual predicates without a stable revision', () => {
  const spy = vi.spyOn(router, 'routeEdgesFromSnapshot'); const cache = createWorkflowRouteCache();
  const obstacle: Rect = { id: 'o', x: box.x, y: box.y, w: box.width, h: box.height, visual: createWorkflowRotatedRouteVisual(box, 45, 'rect') };
  try { cache.prepare([source, obstacle, target], [edge]).commit(); cache.prepare([source, obstacle, target], [edge]).commit(); expect(spy).toHaveBeenCalledTimes(2); }
  finally { spy.mockRestore(); }
});

it('reports conservative ellipse clearance while checking its own inset as a rotated ellipse', () => {
  const visual = createWorkflowRotatedRouteVisual(box, 45, 'ellipse'); expect(visual.clearanceExact).toBe(false);
  const center = box.x + box.width / 2; const throughBody = line(center);
  expect(visual.inner.intersects(throughBody)).toBe(true); expect(visual.clearance.intersects(throughBody)).toBe(true);
  const ellipse: Rect = { id: 'o', x: box.x, y: box.y, w: box.width, h: box.height, shape: 'ellipse', visual };
  expect(geometryEntersObstacles(throughBody, obstaclesFor([ellipse], source, target))).toBe(true);
  expect(geometryEntersObstacles(throughBody, obstaclesFor([ellipse], ellipse, target))).toBe(true);
});

it('retains conservative host-envelope protection around a rotated own endpoint', () => {
  const visual = createWorkflowRotatedRouteVisual(box, 45, 'rect');
  const endpoint: Rect = { id: 'a', x: box.x, y: box.y, w: box.width, h: box.height, envelope: { x: box.x - 30, y: box.y, w: box.width + 30, h: box.height }, visual };
  expect(geometryEntersObstacles(line(box.x - 15), obstaclesFor([endpoint], endpoint, target))).toBe(true);
});

it('can prove an ellipse AABB-corner path clear while retaining a conservative precision advisory', () => {
  const visual = createWorkflowRotatedRouteVisual(box, 45, 'ellipse'); const bounds = visual.clearance.bounds;
  const corner: RouteGeometry = { start: { x: bounds.x + 0.1, y: bounds.y + 0.1 }, segments: [{ type: 'L', to: { x: bounds.x + 0.1, y: bounds.y + 0.2 } }] };
  expect(visual.clearance.intersects(corner)).toBe(false); expect(visual.clearanceExact).toBe(false);
});

it('isolates host visual predicates from the route geometry and propagates failures', () => {
  const base = createWorkflowRotatedRouteVisual(box, 45, 'rect');
  const visual = { ...base, clearance: { ...base.clearance, intersects: (geometry: RouteGeometry) => { geometry.start.x = 9999; return false; } } };
  const obstacle: Rect = { id: 'o', x: box.x, y: box.y, w: box.width, h: box.height, visual };
  const path = line(box.x + box.width / 2); const before = path.start.x;
  expect(() => geometryEntersObstacles(path, obstaclesFor([obstacle], source, target))).toThrow(); expect(path.start.x).toBe(before);
});

it('uses explicit own-envelope regions instead of a conservative enclosing rectangle', () => {
  const base = createWorkflowRotatedRouteVisual(box, 45, 'rect');
  const extra = createWorkflowRotatedRouteVisual({ x: 50, y: 100, width: 8, height: 8 }, 0, 'rect');
  const endpoint: Rect = { id: 'a', x: box.x, y: box.y, w: box.width, h: box.height, envelope: { x: 50, y: 0, w: 130, h: 40 }, visual: { ...base, extras: [{ clearance: extra.clearance, own: extra.clearance, exact: true }] } };
  const other = { ...endpoint, id: 'o' };
  // The extra region includes an 8px routing margin: x=65 is still inside it.
  const gap = line(70); const throughExtra = line(54);
  expect(geometryEntersObstacles(gap, obstaclesFor([endpoint], endpoint, target))).toBe(false);
  expect(geometryEntersObstacles(line(65), obstaclesFor([endpoint], endpoint, target))).toBe(true);
  expect(geometryEntersObstacles(throughExtra, obstaclesFor([endpoint], endpoint, target))).toBe(true);
  expect(createObstacleIndex([other])!(throughExtra)).toContain(other);
});

it('retains a frame host envelope when a rotated visual region is supplied', async () => {
  const { resolveWorkflowRoutingGeometry } = await import('../routing-geometry.js');
  const visual = createWorkflowRotatedRouteVisual(box, 45, 'rect');
  const frame = resolveWorkflowRoutingGeometry({ id: 'frame', x: box.x, y: box.y, width: box.width, height: box.height, frame: true }, { outline: { x: 0, y: 0, width: box.width, height: box.height }, envelope: { x: -10, y: -5, width: box.width + 20, height: box.height + 10 }, visual });
  expect(frame.visual).toBe(visual); expect(frame.envelope).toEqual({ x: 70, y: -5, w: 120, h: 50 });
});
