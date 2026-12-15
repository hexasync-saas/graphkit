import { dyadicIntegers } from '../whiteboard-exact-arithmetic.js';
import { pathOf, type Obstacle, type RouteGeometry } from './geometry.js';
import type { Point, Rect } from './types.js';
import { endpointOutlineClearance, obstacleSets, type Route } from './route-edges.js';

/** Test a segment against an open obstacle interior, including long segments between samples. */
function intersects(a: Point, b: Point, obstacle: Obstacle): boolean {
  let lo = 0; let hi = 1;
  // Read both axes before testing either one, matching the original evaluation
  // order even when a caller supplies observable coordinate getters.
  const xStart = a.x, xEnd = b.x, xDelta = xEnd - a.x, xMin = obstacle.x0, xMax = obstacle.x1;
  const yStart = a.y, yEnd = b.y, yDelta = yEnd - a.y, yMin = obstacle.y0, yMax = obstacle.y1;
  const fallback = () => {
    if (![xStart,xEnd,yStart,yEnd,xMin,xMax,yMin,yMax].every(Number.isFinite) || xMin >= xMax || yMin >= yMax) return false;
    const inside = (x: number, y: number) => x > xMin && x < xMax && y > yMin && y < yMax;
    if (inside(xStart,yStart) || inside(xEnd,yEnd)) return !obstacle.intersects || obstacle.intersects({ start: a, segments: [{ type: 'L', to: b }] });
    if (Math.max(xStart,xEnd) <= xMin || Math.min(xStart,xEnd) >= xMax || Math.max(yStart,yEnd) <= yMin || Math.min(yStart,yEnd) >= yMax) return false;
    // Work in a common dyadic integer scale: normalizing huge endpoints to
    // floating-point units can collapse distinct obstacle corners onto the line.
    const [ax, bx, ay, by, left, right, top, bottom] = dyadicIntegers([xStart, xEnd, yStart, yEnd, xMin, xMax, yMin, yMax]) as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
    const dx = bx - ax; const dy = by - ay;
    let positive = false; let negative = false;
    for (const [x, y] of [[left, top], [right, top], [right, bottom], [left, bottom]] as const) {
      const side = dx * (y - ay) - dy * (x - ax);
      positive ||= side > 0n; negative ||= side < 0n;
    }
    return positive && negative && (!obstacle.intersects || obstacle.intersects({ start: a, segments: [{ type: 'L', to: b }] }));
  };
  if (Math.abs(xDelta) === Infinity || Math.abs(yDelta) === Infinity) return fallback();
  if (xDelta === 0) { if (xStart <= xMin || xStart >= xMax) return false; }
  else {
    const first = (xMin - xStart) / xDelta; const last = (xMax - xStart) / xDelta;
    lo = Math.max(lo, Math.min(first, last)); hi = Math.min(hi, Math.max(first, last));
    if (lo >= hi) return lo === hi || first === last ? fallback() : false;
  }
  if (yDelta === 0) { if (yStart <= yMin || yStart >= yMax) return false; }
  else {
    const first = (yMin - yStart) / yDelta; const last = (yMax - yStart) / yDelta;
    lo = Math.max(lo, Math.min(first, last)); hi = Math.min(hi, Math.max(first, last));
    if (lo >= hi) return lo === hi || first === last ? fallback() : false;
  }
  return lo < hi && hi > 0 && lo < 1 && (!obstacle.intersects || obstacle.intersects({ start: a, segments: [{ type: 'L', to: b }] }));
}

/** Prepare hierarchy and sibling indexes once for a rendering pass. */
export function createCustomRouteResolver(rects: readonly Rect[]) {
  const byId = new Map(rects.map((rect) => [rect.id, rect]));
  const among = obstacleSets(rects, byId);
  const none = { obstacles: [] as Obstacle[], entersOutline: () => false };
  const cache = new Map<string, ReturnType<typeof endpointOutlineClearance>>();
  return (base: Route, points: readonly Point[], source: string, target: string): Route => {
    const key = JSON.stringify([source, target]); let clearance = cache.get(key);
    if (!clearance) {
      const a = byId.get(source); const b = byId.get(target);
      // The edge's own hexagon, diamond or ellipse ends use the router's outline-aware clearance.
      clearance = a && b ? endpointOutlineClearance(among(source, target).boxes, a, b) : none;
      cache.set(key, clearance);
    }
    return customRoute(base, points, clearance);
  };
}

/** Preserve authored waypoints while using the router's actual, dynamically measured endpoints. */
export function routeThroughControlPoints(base: Route, points: readonly Point[], rects: readonly Rect[], source: string, target: string): Route {
  return createCustomRouteResolver(rects)(base, points, source, target);
}

function customRoute(base: Route, points: readonly Point[], { obstacles, entersOutline }: { obstacles: readonly Obstacle[]; entersOutline: (g: RouteGeometry) => boolean }): Route {
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new TypeError('Edge control points must have finite coordinates.');
  if (!points.length) return base;
  const vertices = [base.source, ...points, base.target];
  const ends = vertices.slice(1);
  const geometry: RouteGeometry = { start: { ...base.source }, segments: ends.map((to) => ({ type: 'L', to: { ...to } })) };
  const clear = !ends.some((point, index) => obstacles.some((obstacle) => intersects(vertices[index]!, point, obstacle))) && !entersOutline(geometry);
  let lengths = ends.map((point, index) => Math.hypot(point.x - vertices[index]!.x, point.y - vertices[index]!.y));
  let distance = lengths.reduce((sum, length) => sum + length, 0) / 2;
  const scaled = distance === Infinity;
  if (scaled) {
    let scale = 0; for (const point of vertices) scale = Math.max(scale, Math.abs(point.x), Math.abs(point.y));
    if (Number.isFinite(scale) && scale > 0) { lengths = ends.map((point, index) => Math.hypot(point.x / scale - vertices[index]!.x / scale, point.y / scale - vertices[index]!.y / scale)); distance = lengths.reduce((sum, length) => sum + length, 0) / 2; }
  }
  let label = { ...vertices[0]! };
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!; if (distance <= length || index === lengths.length - 1) {
      const from = vertices[index]!; const to = vertices[index + 1]!; const fraction = length ? Math.min(1, distance / length) : 0;
      label = scaled ? { x: from.x * (1 - fraction) + to.x * fraction, y: from.y * (1 - fraction) + to.y * fraction } : { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction }; break;
    } distance -= length;
  }
  return { ...base, path: pathOf(geometry), geometry, label, clear, laneX: null };
}
