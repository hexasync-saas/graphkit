import { expect, it } from 'vitest';
import { geometryEntersObstacles, obstaclesFor } from './geometry.js';
import { routeEdges } from './route-edges.js';
import type { Rect } from './types.js';

// Differential counterexample against workflow-canvas 1374069 (`core/routing`): the source checks clearance on
// 32 samples and reports its left→right curve clear although it clips n0's 8px margin box near t≈0.65.
// Vanilla checks clearance exactly and must neither report that curve clear nor return a clipping route as clear.
it('does not accept the source sampled-clearance false clear past a margin corner', () => {
  const rects: Rect[] = [{ id: 'n0', x: 307, y: 62, w: 162, h: 89 }, { id: 'n1', x: 156, y: 113, w: 70, h: 64, shape: 'diamond' }, { id: 'n2', x: 574, y: 273, w: 149, h: 60 }];
  const edges = [{ id: 'e0', source: 'n1', target: 'n1', label: 'L0' }, { id: 'e1', source: 'n2', target: 'n1', label: 'L1' }, { id: 'p', source: 'n1', target: 'n1', label: 'L0' }];
  const sourceCurve = { start: { x: 574, y: 303 }, segments: [{ type: 'C' as const, control1: { x: 421.1246259203268, y: 303 }, control2: { x: 378.8753740796732, y: 145 }, to: { x: 226, y: 145 } }] };
  const others = obstaclesFor([rects[0]!], rects[2]!, rects[1]!);
  expect(geometryEntersObstacles(sourceCurve, others)).toBe(true);
  const route = routeEdges(rects, edges).get('e1')!;
  expect(route.path).not.toBe('M574,303 C421.1246259203268,303 378.8753740796732,145 226,145');
  if (route.clear) expect(geometryEntersObstacles(route.geometry, others)).toBe(false);
});
