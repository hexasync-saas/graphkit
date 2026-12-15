import { describe, expect, it } from 'vitest';
import { CURVE_SAMPLES } from './constants.js';
import { bezierAt, curvePoints, drawnSamples, geometryEntersObstacles, insideAny, type Obstacle, obstaclesFor, type RouteGeometry, sideMid } from './geometry.js';
import { routeEdges } from './route-edges.js';
import type { Rect, Side } from './types.js';

// Story 6.3 F19 differential classes against workflow-canvas 1374069 `core/routing`. Every difference the random
// differential found disappears when the source's two sampled clearance predicates (`curveCost`: 32 Bézier samples;
// `drawnEntersAfterSpreading`: `drawnSamples`) are replaced by exact predicates. The source's own contract for
// `Route.clear` is "drawn geometry ... enters a box" (decision A), so a sampled miss is a source defect.
// Each case below fixes one mechanism: the sampled predicate misses an entry that the exact predicate finds.

/** The source's candidate check in `sides.ts curveCost`: interior samples of the midpoint-anchored curve. */
function sourceCandidateBlocked(a: Rect, as: Side, b: Rect, bs: Side, obstacles: readonly Obstacle[]): boolean {
  const [p0, p1, p2, p3] = curvePoints(sideMid(a, as), as, sideMid(b, bs), bs);
  for (let i = 1; i < CURVE_SAMPLES; i++) if (insideAny(bezierAt(p0, p1, p2, p3, i / CURVE_SAMPLES), obstacles)) return true;
  return false;
}
const candidate = (a: Rect, as: Side, b: Rect, bs: Side): RouteGeometry => {
  const [p0, p1, p2, p3] = curvePoints(sideMid(a, as), as, sideMid(b, bs), bs);
  return { start: p0, segments: [{ type: 'C', control1: p1, control2: p2, to: p3 }] };
};
/** The source's drawn check for other boxes in `route-edges.ts drawnEntersAfterSpreading`. */
const sourceDrawnEnters = (g: RouteGeometry, obstacles: readonly Obstacle[]) => drawnSamples(g).slice(1, -1).some((p) => insideAny(p, obstacles));
const byId = (rects: readonly Rect[], id: string) => rects.find((r) => r.id === id)!;
const others = (rects: readonly Rect[], a: Rect, b: Rect) => obstaclesFor(rects.filter((r) => r !== a && r !== b), a, b);

describe('exact clearance where the source samples (F19 differential classes)', () => {
  it('rejects a preferred curve candidate that only the 32-sample candidate check accepts', () => {
    const rects: Rect[] = [{ id: 'n0', x: 586, y: 376, w: 79, h: 94 }, { id: 'n1', x: 585, y: 57, w: 98, h: 100, shape: 'subroutine' }, { id: 'n2', x: 194, y: 175, w: 120, h: 92, shape: 'ellipse' }, { id: 'n3', x: 44, y: 310, w: 69, h: 70, shape: 'hexagon' }, { id: 'n4', x: 163, y: 8, w: 148, h: 93, shape: 'diamond' }, { id: 'n5', x: 321, y: 174, w: 121, h: 61, shape: 'hexagon' }];
    const edges = [{ id: 'e0', source: 'n4', target: 'n4' }, { id: 'e1', source: 'n2', target: 'n1' }, { id: 'e2', source: 'n0', target: 'n2' }];
    const a = byId(rects, 'n2'); const b = byId(rects, 'n1'); const obstacles = obstaclesFor(rects, a, b);
    // Source picks top→bottom: its samples miss the entry; the exact predicate finds it.
    expect(sourceCandidateBlocked(a, 'top', b, 'bottom', obstacles)).toBe(false);
    expect(geometryEntersObstacles(candidate(a, 'top', b, 'bottom'), obstacles)).toBe(true);
    const route = routeEdges(rects, edges).get('e1')!;
    expect([route.sourceSide, route.targetSide, route.clear]).toEqual(['bottom', 'bottom', true]);
    expect(geometryEntersObstacles(route.geometry, others(rects, a, b))).toBe(false);
  });

  it('does not report clear a curve whose drawn geometry enters an overlapping box between drawn samples', () => {
    const rects: Rect[] = [{ id: 'n0', x: 121, y: 245, w: 151, h: 40, shape: 'subroutine' }, { id: 'n1', x: 415, y: 92, w: 88, h: 92, shape: 'ellipse' }, { id: 'n2', x: 625, y: 243, w: 176, h: 46, shape: 'subroutine' }, { id: 'n3', x: 172, y: 257, w: 140, h: 93, shape: 'diamond' }, { id: 'n4', x: 510, y: 199, w: 179, h: 62, shape: 'ellipse' }];
    const edges = [{ id: 'e0', source: 'n4', target: 'n4' }, { id: 'e1', source: 'n1', target: 'n3' }, { id: 'e2', source: 'n0', target: 'n3' }, { id: 'r2', source: 'n3', target: 'n0' }, { id: 'e3', source: 'n0', target: 'n0' }, { id: 'e4', source: 'n1', target: 'n3' }, { id: 'd4', source: 'n1', target: 'n3' }, { id: 'e5', source: 'n3', target: 'n4' }];
    const route = routeEdges(rects, edges).get('e1')!;
    // Same path as the source, which reports it clear.
    expect(route.path).toBe('M437,177.83716857408416 C437,253.82494447592043 352.98777590183624,280.25 277,280.25');
    const obstacles = others(rects, byId(rects, 'n1'), byId(rects, 'n3'));
    expect(sourceDrawnEnters(route.geometry, obstacles)).toBe(false);
    expect(geometryEntersObstacles(route.geometry, obstacles)).toBe(true);
    expect(route.clear).toBe(false);
  });

  it('does not take a self-loop corner whose loop enters a box between drawn samples', () => {
    const rects: Rect[] = [{ id: 'n0', x: 46, y: 16, w: 141, h: 68, shape: 'hexagon' }, { id: 'n1', x: 274, y: 243, w: 158, h: 50, shape: 'ellipse' }, { id: 'n2', x: 278, y: 259, w: 175, h: 51, shape: 'subroutine' }, { id: 'n3', x: 232, y: 101, w: 108, h: 47, shape: 'hexagon' }];
    const edges = [{ id: 'e0', source: 'n1', target: 'n0' }, { id: 'e1', source: 'n1', target: 'n1' }, { id: 'd1', source: 'n1', target: 'n1' }, { id: 'e2', source: 'n3', target: 'n0' }, { id: 'e3', source: 'n3', target: 'n0' }, { id: 'e4', source: 'n2', target: 'n2' }, { id: 'd4', source: 'n2', target: 'n2' }, { id: 'e5', source: 'n1', target: 'n0' }];
    // The source's first-corner loop: sampled clear, exactly entering n3's margin box.
    const sourceLoop: RouteGeometry = { start: { x: 274, y: 268 }, segments: [{ type: 'L', to: { x: 212, y: 268 } }, { type: 'L', to: { x: 212, y: 181 } }, { type: 'L', to: { x: 353, y: 181 } }, { type: 'L', to: { x: 353, y: 243 } }] };
    const n1 = byId(rects, 'n1'); const obstacles = others(rects, n1, n1);
    expect(sourceDrawnEnters(sourceLoop, obstacles)).toBe(false);
    expect(geometryEntersObstacles(sourceLoop, obstacles)).toBe(true);
    const route = routeEdges(rects, edges).get('e1')!;
    expect(route.path).not.toBe('M274,268 L212,268 L212,181 L353,181 L353,243');
    // No corner loop clears n3 here: the chosen loop is reported not clear, and that flag agrees with the exact
    // predicate. The clear=true side of the same agreement is covered by the first and last cases.
    expect(route.clear).toBe(false);
    expect(geometryEntersObstacles(route.geometry, obstacles)).toBe(true);
  });

  it('falls back to a lane when the only sampled-clear curve enters a nested overlapping box', () => {
    const rects: Rect[] = [{ id: 'n0', x: 294, y: 50, w: 68, h: 41, shape: 'diamond' }, { id: 'n1', x: 401, y: 157, w: 180, h: 91, shape: 'diamond' }, { id: 'n2', x: 276, y: 46, w: 148, h: 52, shape: 'hexagon' }];
    const edges = [{ id: 'e0', source: 'n0', target: 'n0' }, { id: 'e1', source: 'n1', target: 'n2' }, { id: 'e2', source: 'n0', target: 'n0' }, { id: 'r2', source: 'n0', target: 'n0' }, { id: 'e3', source: 'n2', target: 'n2' }, { id: 'e4', source: 'n2', target: 'n2' }];
    const a = byId(rects, 'n1'); const b = byId(rects, 'n2'); const obstacles = obstaclesFor(rects, a, b);
    expect(sourceCandidateBlocked(a, 'top', b, 'bottom', obstacles)).toBe(false);
    expect(geometryEntersObstacles(candidate(a, 'top', b, 'bottom'), obstacles)).toBe(true);
    const route = routeEdges(rects, edges).get('e1')!;
    expect([route.kind, route.clear]).toEqual(['lane', true]);
    expect(geometryEntersObstacles(route.geometry, others(rects, a, b))).toBe(false);
  });
});
