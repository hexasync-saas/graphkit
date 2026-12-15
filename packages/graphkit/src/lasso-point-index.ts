import { createLaneSpanIndex } from './routing/lane-span-index.js';
import { createLassoYIndex } from './lasso-y-index.js';
import { lassoCross, lassoOnSegment, type WhiteboardPoint } from './whiteboard-geometry.js';

/**
 * Internal even/odd point queries for a stable, finite polygon snapshot.
 * Construction costs O(P log P) time / O(P) memory; a query visits K edges
 * whose y intervals contain the point in O(log P + K), with worst-case K=P.
 * Ordering is irrelevant for the boolean boundary OR and crossing XOR.
 */
export function createLassoPointIndex(input: readonly WhiteboardPoint[]): { contains(point: Readonly<WhiteboardPoint>): boolean; segmentsForY(low: number, high: number): readonly (readonly [WhiteboardPoint, WhiteboardPoint])[] } {
  const polygon = input.map(value => {
    const point = { x: value.x, y: value.y };
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Whiteboard points must have finite coordinates.');
    return point;
  });
  const segments = polygon.map((b, i) => {
    const a = polygon[(i + polygon.length - 1) % polygon.length]!;
    return { low: Math.min(a.y, b.y), high: Math.max(a.y, b.y), value: { a, b } };
  });
  const tree = createLassoYIndex(segments);
  return {
    segmentsForY(low, high) {
      const result: Array<readonly [WhiteboardPoint, WhiteboardPoint]> = [];
      tree.query(low, high, ({ a, b }) => { result.push([a, b]); });
      return result;
    },
    contains(value) {
      const point = { x: value.x, y: value.y };
      if (polygon.length === 1) return point.x === polygon[0]!.x && point.y === polygon[0]!.y;
      // Non-finite queries cannot lie on a finite segment or cross its ray.
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      let inside = false; let boundary = false;
      tree.query(point.y, point.y, ({ a, b }) => {
        if (lassoOnSegment(a, b, point)) { boundary = true; return false; }
        if ((a.y > point.y) !== (b.y > point.y) && (b.y > a.y ? lassoCross(a, b, point) > 0 : lassoCross(a, b, point) < 0)) inside = !inside;
        return true;
      });
      return boundary || inside;
    },
  };
}

/** Incremental private snapshot: append O(log P), query O(log P + K), worst-case O(P). */
export function createIncrementalLassoPointIndex() {
  const intervals = createLaneSpanIndex();
  const segments = new Map<number, { a: WhiteboardPoint; b: WhiteboardPoint; low: number }>();
  let first: WhiteboardPoint | undefined; let last: WhiteboardPoint | undefined;
  let closing: number | undefined; let ordinal = 0; let count = 0;
  const add = (a: WhiteboardPoint, b: WhiteboardPoint) => {
    const low = Math.min(a.y, b.y); const high = Math.max(a.y, b.y); const id = ordinal++;
    segments.set(id, { a, b, low }); intervals.insert(low, high, id); return id;
  };
  const candidates = (low: number, high: number) => {
    const ids = intervals.overlapInclusive(low, high);
    return ids === undefined ? [...segments.values()] : ids.map(id => segments.get(id)!);
  };
  return {
    append(value: Readonly<WhiteboardPoint>): void {
      const point = { x: value.x, y: value.y };
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Whiteboard points must have finite coordinates.');
      if (closing !== undefined) { const old = segments.get(closing)!; intervals.remove(old.low, closing); segments.delete(closing); }
      if (last) add(last, point); else first = point;
      last = point; count++; closing = add(point, first!);
    },
    segmentsForY(low: number, high: number): readonly (readonly [WhiteboardPoint, WhiteboardPoint])[] {
      return candidates(low, high).map(({ a, b }) => [a, b] as const);
    },
    contains(value: Readonly<WhiteboardPoint>): boolean {
      const point = { x: value.x, y: value.y };
      if (count === 1) return point.x === first!.x && point.y === first!.y;
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      let inside = false;
      for (const { a, b } of candidates(point.y, point.y)) {
        if (lassoOnSegment(a, b, point)) return true;
        if ((a.y > point.y) !== (b.y > point.y) && (b.y > a.y ? lassoCross(a, b, point) > 0 : lassoCross(a, b, point) < 0)) inside = !inside;
      }
      return inside;
    },
  };
}
