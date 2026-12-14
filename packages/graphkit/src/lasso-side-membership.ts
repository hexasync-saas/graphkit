import { lassoCross, lassoOnSegment, type WhiteboardPoint } from './whiteboard-geometry.js';

type Segment = readonly [WhiteboardPoint, WhiteboardPoint];

/** Internal preview batches over the same detached polygon as the y index. */
export function createIndexedLassoSideMembership(index: { segmentsForY(low: number, high: number): readonly Segment[] }) {
  return (points: readonly WhiteboardPoint[], segments: readonly Segment[], horizontal: boolean): boolean[] => {
    if (!points.length) return [];
    let low = Infinity; let high = -Infinity;
    for (const point of points) {
      // Keep the original path for non-finite midpoint arithmetic.
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return lassoSideMembership(points, segments, horizontal);
      low = Math.min(low, point.y); high = Math.max(high, point.y);
    }
    // A segment outside the query y range cannot contain a point and its
    // endpoints cannot straddle that point's ray. Query inclusively to keep
    // boundary contact, including negative zero and subnormal coordinates.
    return lassoSideMembership(points, index.segmentsForY(low, high), horizontal);
  };
}

/** Source even/odd predicate, used when numeric or axis assumptions do not hold. */
function sourceMembership(point: WhiteboardPoint, segments: readonly Segment[]): boolean {
  let inside = false;
  for (const [a, b] of segments) {
    if (lassoOnSegment(a, b, point)) return true;
    if ((a.y > point.y) !== (b.y > point.y) && (b.y > a.y ? lassoCross(a, b, point) > 0 : lassoCross(a, b, point) < 0)) inside = !inside;
  }
  return inside;
}

function lowerBound(low: number, high: number, condition: (index: number) => boolean): number {
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (condition(middle)) high = middle; else low = middle + 1;
  }
  return low;
}

/**
 * Exact source-predicate membership for midpoint queries on one axis-aligned
 * rectangle side, using an internal plain polygon snapshot. Finite-difference
 * segments contribute one crossing range and one boundary range, found by
 * binary search; segments without the finite certificate use the source
 * predicates for every point. Unordered/non-axis/non-finite queries also use
 * the source predicates. The returned array keeps the original point order.
 *
 * For M queries and P segments, the certified path costs O(P log M + M) time
 * and O(M) memory. If F segments need numeric fallback the cost is
 * O(P log M + F M + M); worst case remains O(P M). No input count is capped.
 */
export function lassoSideMembership(input: readonly WhiteboardPoint[], segments: readonly Segment[], horizontal: boolean): boolean[] {
  if (!input.length) return [];
  let ascending = true; let descending = true;
  const axis = horizontal ? 'x' : 'y'; const other = horizontal ? 'y' : 'x';
  const fixed = input[0]![other];
  for (let i = 0; i < input.length; i++) {
    const point = input[i]!;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point[other] !== fixed) return input.map(value => sourceMembership(value, segments));
    if (i) { const prior = input[i - 1]![axis]; ascending &&= prior <= point[axis]; descending &&= prior >= point[axis]; }
  }
  if (!ascending && !descending) return input.map(value => sourceMembership(value, segments));
  const reversed = !ascending && descending;
  const points = reversed ? [...input].reverse() : input;
  const count = points.length;
  const parity = Array<number>(count).fill(0); const boundary = Array<number>(count).fill(0);
  const flip = (low: number, high: number) => { if (low < high) { parity[low]! ^= 1; if (high < count) parity[high]! ^= 1; } };
  const mark = (low: number, high: number) => { if (low < high) { boundary[low]!++; if (high < count) boundary[high]!--; } };
  const coordinate = (index: number) => points[index]![axis];

  for (const [a, b] of segments) {
    const lowX = Math.min(a.x, b.x); const highX = Math.max(a.x, b.x);
    const lowY = Math.min(a.y, b.y); const highY = Math.max(a.y, b.y);
    const crossing = (index: number) => {
      const point = points[index]!;
      return (a.y > point.y) !== (b.y > point.y) && (b.y > a.y ? lassoCross(a, b, point) > 0 : lassoCross(a, b, point) < 0);
    };
    // Source `cross` normalizes by a query-dependent scale. On overflow that
    // branch can produce non-monotone predicates outside the segment bounds;
    // check each point with the original predicate instead of guessing.
    const start = points[0]!; const end = points[count - 1]!;
    const certified = [b.x - a.x, b.y - a.y, start.x - a.x, end.x - a.x, start.y - a.y, end.y - a.y].every(Number.isFinite);
    if (!certified) {
      for (let i = 0; i < count; i++) { if (lassoOnSegment(a, b, points[i]!)) mark(i, i + 1); if (crossing(i)) flip(i, i + 1); }
      continue;
    }

    if (horizontal) {
      // With finite differences and y in the segment's half-open span, the
      // normalized y components have the same sign and |cy| <= |by|. Between
      // x endpoints, the x scale is fixed; outside them, either the endpoint
      // difference dominates or the query difference dominates (normalizing
      // that component to +/-1). Rounded division/multiplication preserve the
      // ordering, so the source's strict crossing test is a prefix in x.
      if ((a.y > fixed) !== (b.y > fixed)) flip(0, lowerBound(0, count, i => !crossing(i)));
    } else if (a.y !== b.y) {
      const low = lowerBound(0, count, i => coordinate(i) >= lowY);
      const high = lowerBound(low, count, i => coordinate(i) >= highY);
      if (low < high) {
        const slope = Math.sign(b.x - a.x) * (b.y > a.y ? 1 : -1);
        if (slope === 0) { if (crossing(low)) flip(low, high); }
        else if (slope > 0) flip(lowerBound(low, high, crossing), high);
        else flip(low, lowerBound(low, high, i => !crossing(i)));
      }
    }

    if (horizontal ? fixed < lowY || fixed > highY : fixed < lowX || fixed > highX) continue;
    const minimum = horizontal ? lowX : lowY; const maximum = horizontal ? highX : highY;
    const low = lowerBound(0, count, i => coordinate(i) >= minimum);
    const high = lowerBound(low, count, i => coordinate(i) > maximum);
    if (low >= high) continue;
    // Inside both coordinate bounds, the source normalization scale is fixed
    // along this side; the rounded cross sign is monotone or constant.
    const sign = (index: number) => Math.sign(lassoCross(a, b, points[index]!));
    const direction = horizontal ? Math.sign(a.y - b.y) : Math.sign(b.x - a.x);
    if (direction === 0) { if (sign(low) === 0) mark(low, high); }
    else if (direction > 0) mark(lowerBound(low, high, i => sign(i) >= 0), lowerBound(low, high, i => sign(i) > 0));
    else mark(lowerBound(low, high, i => sign(i) <= 0), lowerBound(low, high, i => sign(i) < 0));
  }
  let odd = 0; let covered = 0;
  const result = points.map((_point, i) => { odd ^= parity[i]!; covered += boundary[i]!; return odd !== 0 || covered !== 0; });
  return reversed ? result.reverse() : result;
}
