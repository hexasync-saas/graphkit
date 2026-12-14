import { geometryEntersHalfPlanes, type RouteGeometry } from './geometry.js';
import { createWorkflowRotatedGeometry, type WorkflowRotatedBox } from './rotated-geometry.js';
import type { Point, WorkflowRoutingVisual } from './types.js';
import { END_INSET, OBSTACLE_MARGIN } from './constants.js';
import { createWorkflowRotatedEllipseClearance } from './ellipse-clearance.js';

/** Orientation sign with per-axis scaling to avoid overflow in hull construction. */
function orientation(a: Point, b: Point, c: Point): number {
  const deltas = (first: number, second: number, origin: number): [number, number] => {
    const x = first - origin; const y = second - origin;
    if (Number.isFinite(x) && Number.isFinite(y)) { const scale = Math.max(Math.abs(x), Math.abs(y)); return scale ? [x / scale, y / scale] : [0, 0]; }
    const scale = Math.max(Math.abs(first), Math.abs(second), Math.abs(origin)); return [first / scale - origin / scale, second / scale - origin / scale];
  };
  const [bx, cx] = deltas(b.x, c.x, a.x); const [by, cy] = deltas(b.y, c.y, a.y);
  return bx * cy - by * cx;
}

/**
 * Exact convex polygon for a rotated rectangle/diamond Minkowski-summed with
 * a world-axis square. Margin is L-infinity in graph units, not Euclidean.
 * Predicates use open-interior semantics like the legacy router.
 */
export function createWorkflowRotatedPolygonClearance(box: WorkflowRotatedBox, angle: number, shape: 'rect' | 'diamond', margin: number) {
  if ((shape !== 'rect' && shape !== 'diamond') || !Number.isFinite(margin) || margin < 0) throw new TypeError('Invalid rotated polygon clearance.');
  const rotated = createWorkflowRotatedGeometry(box, angle, shape);
  const { width, height } = rotated.transform.box;
  const local = shape === 'rect' ? [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }] : [{ x: width / 2, y: 0 }, { x: width, y: height / 2 }, { x: width / 2, y: height }, { x: 0, y: height / 2 }];
  const candidates = local.flatMap(point => { const value = rotated.transform.toWorld(point); return [-margin, margin].flatMap(dx => [-margin, margin].map(dy => ({ x: value.x + dx, y: value.y + dy }))); });
  if (candidates.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new RangeError('Rotated clearance exceeds finite coordinates.');
  candidates.sort((a, b) => a.x < b.x ? -1 : a.x > b.x ? 1 : a.y < b.y ? -1 : a.y > b.y ? 1 : 0);
  const unique = candidates.filter((point, index) => !index || point.x !== candidates[index - 1]!.x || point.y !== candidates[index - 1]!.y);
  const half = (points: readonly Point[]) => { const result: Point[] = []; for (const point of points) { while (result.length > 1 && orientation(result[result.length - 2]!, result[result.length - 1]!, point) <= 0) result.pop(); result.push(point); } return result; };
  const lower = half(unique); const upper = half([...unique].reverse()); lower.pop(); upper.pop();
  const vertices = [...lower, ...upper];
  const xs = unique.map(point => point.x); const ys = unique.map(point => point.y); const x = Math.min(...xs); const y = Math.min(...ys);
  const bounds = Object.freeze({ x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y });
  if (![bounds.x, bounds.y, bounds.width, bounds.height, bounds.x + bounds.width, bounds.y + bounds.height].every(Number.isFinite)) throw new RangeError('Rotated clearance exceeds finite coordinates.');
  const planes = vertices.map((a, index) => {
    const b = vertices[(index + 1) % vertices.length]!; let dx = b.x - a.x; let dy = b.y - a.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) { const scale = Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)); dx = b.x / scale - a.x / scale; dy = b.y / scale - a.y / scale; }
    const magnitude = Math.max(Math.abs(dx), Math.abs(dy)); if (!magnitude) throw new RangeError('Degenerate rotated clearance edge.'); dx /= magnitude; dy /= magnitude;
    return (point: Point) => dx * (point.y - a.y) - dy * (point.x - a.x);
  });
  return {
    bounds,
    intersects(geometry: RouteGeometry): boolean {
      if (vertices.length < 3) return false;
      const points = [geometry.start, ...geometry.segments.flatMap(segment => segment.type === 'L' ? [segment.to] : segment.type === 'Q' ? [segment.control, segment.to] : [segment.control1, segment.control2, segment.to])];
      // Indeterminate affine arithmetic is conservatively blocked instead of a false clear.
      if (points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) || planes.some(plane => !Number.isFinite(plane(point))))) return true;
      return geometryEntersHalfPlanes(geometry, planes);
    },
  };
}


/** Prepare built-in route regions for an immutable geometry snapshot. */
export function createWorkflowRotatedRouteVisual(box: WorkflowRotatedBox, angle: number, shape: 'rect' | 'diamond' | 'ellipse'): WorkflowRoutingVisual {
  const inset = Math.min(END_INSET, box.width / 2, box.height / 2);
  const inner = { x: box.x + inset, y: box.y + inset, width: Math.max(0, box.width - 2 * inset), height: Math.max(0, box.height - 2 * inset) };
  const geometry = { box: { ...box }, angle, shape };
  if (shape !== 'ellipse') return { clearance: createWorkflowRotatedPolygonClearance(box, angle, shape, OBSTACLE_MARGIN), inner: createWorkflowRotatedPolygonClearance(inner, angle, shape, 0), geometry, clearanceExact: true };
  // The bounded predicate only declares clear after a conservative hull proof.
  // Its indeterminate numeric cases remain blocked and explicitly advisory.
  const clearance = createWorkflowRotatedEllipseClearance(box, angle, OBSTACLE_MARGIN);
  return { clearance, inner: createWorkflowRotatedGeometry(inner, angle, shape), geometry, clearanceExact: false };
}
