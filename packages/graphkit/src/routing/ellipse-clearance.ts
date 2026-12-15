import { bezierScalarCrossings, evaluateBezierScalar, restrictBezierScalar, type RouteGeometry } from './geometry.js';
import { createWorkflowRotatedGeometry, type WorkflowRotatedBox } from './rotated-geometry.js';
import type { Point } from './types.js';

/** Bisection depth for numeric certification of one partition cell. */
const CERTIFY_DEPTH = 10;
export type WorkflowClearanceResult = 'blocked' | 'clear' | 'indeterminate';
/**
 * Ellipse Minkowski-summed with a world-axis square (L-infinity margin).
 * A finite degree-six boundary partition avoids unbounded subdivision. Near
 * numeric uncertainty the result is indeterminate, which callers must not
 * interpret as clear. This predicate does not handle arbitrary host paths.
 */
export function createWorkflowRotatedEllipseClearance(box: WorkflowRotatedBox, angle: number, margin: number) {
  if (!Number.isFinite(margin) || margin < 0) throw new TypeError('Invalid ellipse clearance.');
  const shape = createWorkflowRotatedGeometry(box, angle, 'ellipse'); const original = shape.bounds;
  // Expand the broad phase for rounding in transformed bounds and addition.
  const rounding = 32 * Number.EPSILON * Math.max(1, Math.abs(original.x), Math.abs(original.y), Math.abs(original.x + original.width), Math.abs(original.y + original.height), margin);
  const bounds = { x: original.x - margin - rounding, y: original.y - margin - rounding, width: original.width + 2 * margin + 2 * rounding, height: original.height + 2 * margin + 2 * rounding };
  if (![bounds.x, bounds.y, bounds.width, bounds.height, bounds.x + bounds.width, bounds.y + bounds.height].every(Number.isFinite)) throw new RangeError('Ellipse clearance exceeds finite coordinates.');
  const normalized = ((angle % 360) + 360) % 360; const exact = normalized % 90 === 0;
  const c = exact ? [1, 0, -1, 0][normalized / 90]! : Math.cos(normalized * Math.PI / 180);
  const s = exact ? [0, 1, 0, -1][normalized / 90]! : Math.sin(normalized * Math.PI / 180);
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2; const rx = box.width / 2; const ry = box.height / 2;
  const minimumRadius = Math.min(rx, ry); const xRatio = minimumRadius / rx; const yRatio = minimumRadius / ry;
  const qxx = (c * xRatio) ** 2 + (s * yRatio) ** 2; const qyy = (s * xRatio) ** 2 + (c * yRatio) ** 2; const qxy = c * s * (xRatio ** 2 - yRatio ** 2);
  const determinant = qxx * qyy - qxy * qxy; const condition = (qxx + qyy) ** 2 / determinant;
  const precision = 512 * Number.EPSILON * Math.max(1, condition);
  const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
  const distanceToBox = (lx: number, ux: number, ly: number, uy: number): number | undefined => {
    if (!(rx > 0 && ry > 0 && qxx > 0 && qyy > 0 && determinant > 0 && Number.isFinite(precision) && precision < 0.01)) return undefined;
    if (![lx, ux, ly, uy].every(Number.isFinite)) return undefined;
    if (lx <= 0 && ux >= 0 && ly <= 0 && uy >= 0) return 0;
    const candidates: Point[] = [];
    for (const x of [lx, ux]) { const y = -(qxy / qyy) * x; if (!Number.isFinite(y)) return undefined; candidates.push({ x, y: clamp(y, ly, uy) }); }
    for (const y of [ly, uy]) { const x = -(qxy / qxx) * y; if (!Number.isFinite(x)) return undefined; candidates.push({ x: clamp(x, lx, ux), y }); }
    let minimum = Infinity;
    for (const point of candidates) {
      const x = (c * point.x + s * point.y) / rx; const y = (-s * point.x + c * point.y) / ry;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
      minimum = Math.min(minimum, Math.hypot(x, y));
    }
    return Number.isFinite(minimum) ? minimum : undefined;
  };
  const distance = (point: Point) => distanceToBox(point.x - cx - margin, point.x - cx + margin, point.y - cy - margin, point.y - cy + margin);
  const choose = (n: number, k: number) => { let value = 1; for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i; return value; };
  const classify = (geometry: RouteGeometry): WorkflowClearanceResult => {
    if (!(rx > 0 && ry > 0 && qxx > 0 && qyy > 0) || !geometry || !Array.isArray(geometry.segments)) return 'indeterminate';
    let from = geometry.start; let uncertain = false;
    for (const segment of geometry.segments) {
      const points = segment.type === 'L' ? [from, segment.to] : segment.type === 'Q' ? [from, segment.control, segment.to] : [from, segment.control1, segment.control2, segment.to];
      if (points.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return 'indeterminate';
      const xs = points.map(point => point.x); const ys = points.map(point => point.y);
      // A disjoint control hull is a cheap proof even when the segment is far
      // outside the numeric range suitable for the narrow phase.
      if (Math.max(...xs) < bounds.x || Math.min(...xs) > bounds.x + bounds.width || Math.max(...ys) < bounds.y || Math.min(...ys) > bounds.y + bounds.height) { from = segment.to; continue; }
      // A fixed de Casteljau split yields two conservative control hulls.
      // Half-parameter arithmetic is exact; inflate the resulting bounds for
      // floating-point operations before using them as a separation proof.
      if (segment.type !== 'L') {
        const scale = Math.max(1, Math.abs(bounds.x), Math.abs(bounds.y), Math.abs(bounds.x + bounds.width), Math.abs(bounds.y + bounds.height), ...xs.map(Math.abs), ...ys.map(Math.abs));
        const error = 512 * Number.EPSILON * scale;
        const disjoint = (left: number, right: number) => {
          const x = restrictBezierScalar(xs, left, right); const y = restrictBezierScalar(ys, left, right);
          if (![...x, ...y, error].every(Number.isFinite)) return false;
          return Math.max(...x) < bounds.x - error || Math.min(...x) > bounds.x + bounds.width + error || Math.max(...y) < bounds.y - error || Math.min(...y) > bounds.y + bounds.height + error;
        };
        if (disjoint(0, 0.5) && disjoint(0.5, 1)) { from = segment.to; continue; }
      }
      // A Bézier lies in the convex hull of its control points. If that hull
      // is separated from the ellipse plus square by the endpoint normal,
      // the entire curve is clear; uncertain cases use the narrow phase.
      const dx = segment.to.x - from.x; const dy = segment.to.y - from.y; const length = Math.hypot(dx, dy);
      if (Number.isFinite(length) && length > 0) {
        const nx = -dy / length; const ny = dx / length;
        const projections = points.map(point => (point.x - cx) * nx + (point.y - cy) * ny);
        const support = Math.hypot(rx * (c * nx + s * ny), ry * (-s * nx + c * ny)) + margin * (Math.abs(nx) + Math.abs(ny));
        const scale = Math.max(1, Math.abs(cx), Math.abs(cy), ...xs.map(Math.abs), ...ys.map(Math.abs), rx, ry, margin);
        const error = 512 * Number.EPSILON * scale;
        if (projections.every(Number.isFinite) && Number.isFinite(support) && Number.isFinite(error) && (Math.min(...projections) > support + error || Math.max(...projections) < -support - error)) { from = segment.to; continue; }
      }
      const coordinateScale = Math.max(1, Math.abs(cx), Math.abs(cy), ...xs.map(Math.abs), ...ys.map(Math.abs));
      const relativeError = precision * (1 + coordinateScale / minimumRadius);
      if (!Number.isFinite(relativeError) || relativeError >= 0.01) return 'indeterminate';
      const cuts = [0, 1];
      for (const boundary of [original.x - margin, original.x + original.width + margin]) cuts.push(...bezierScalarCrossings(xs, boundary));
      for (const boundary of [original.y - margin, original.y + original.height + margin]) cuts.push(...bezierScalarCrossings(ys, boundary));
      const degree = points.length - 1;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const px = cx + sx * margin; const py = cy + sy * margin;
        const xx = points.map(point => (c * (point.x - px) + s * (point.y - py)) / rx);
        const yy = points.map(point => (-s * (point.x - px) + c * (point.y - py)) / ry);
        const scale = Math.max(1, ...xx.map(Math.abs), ...yy.map(Math.abs));
        if (!Number.isFinite(scale) || !xx.every(Number.isFinite) || !yy.every(Number.isFinite) || 1 / scale / scale === 0) return 'indeterminate';
        const nx = xx.map(value => value / scale); const ny = yy.map(value => value / scale);
        const coefficients = Array.from({ length: 2 * degree + 1 }, (_, k) => {
          let sum = 0; for (let i = Math.max(0, k - degree); i <= Math.min(degree, k); i++) { const j = k - i; sum += choose(degree, i) * choose(degree, j) / choose(2 * degree, k) * (nx[i]! * nx[j]! + ny[i]! * ny[j]!); }
          return 1 / scale / scale - sum;
        });
        if (!coefficients.every(Number.isFinite)) return 'indeterminate';
        cuts.push(...bezierScalarCrossings(coefficients, 0));
      }
      if (!cuts.every(Number.isFinite)) return 'indeterminate';
      cuts.sort((a, b) => a - b);
      for (let index = 1; index < cuts.length; index++) {
        const left = cuts[index - 1]!; const right = cuts[index]!; if (!(right > left)) continue;
        const t = left + (right - left) / 2; const value = distance({ x: evaluateBezierScalar(xs, t), y: evaluateBezierScalar(ys, t) });
        if (value === undefined) return 'indeterminate';
        const error = relativeError * Math.max(1, value);
        if (value < 1 - error) return 'blocked';
        // The cell sign is fixed by the partition; certify it numerically with
        // control-hull lower bounds. Loose hulls are refined by a fixed-depth
        // bisection (constant per segment) before reporting indeterminate.
        const certified = (lo: number, hi: number, depth: number): boolean => {
          const intervalX = restrictBezierScalar(xs, lo, hi); const intervalY = restrictBezierScalar(ys, lo, hi);
          const lower = distanceToBox(Math.min(...intervalX) - cx - margin, Math.max(...intervalX) - cx + margin, Math.min(...intervalY) - cy - margin, Math.max(...intervalY) - cy + margin);
          if (lower !== undefined && lower > 1 + relativeError * Math.max(1, lower)) return true;
          if (lower === undefined || depth >= CERTIFY_DEPTH) return false;
          const middle = lo + (hi - lo) / 2; if (!(middle > lo && middle < hi)) return false;
          return certified(lo, middle, depth + 1) && certified(middle, hi, depth + 1);
        };
        if (value <= 1 + error || !certified(left, right, 0)) uncertain = true;
      }
      from = segment.to;
    }
    return uncertain ? 'indeterminate' : 'clear';
  };
  return { bounds: Object.freeze(bounds), classify, intersects: (geometry: RouteGeometry) => classify(geometry) !== 'clear' };
}
