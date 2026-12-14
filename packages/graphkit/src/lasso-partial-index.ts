import { createLassoYIndex } from './lasso-y-index.js';
import { lassoCross, lassoIntersects, lassoOnSegment, lassoRectCorners, validateWhiteboardRect, type WhiteboardPoint, type WhiteboardRect } from './whiteboard-geometry.js';

/** One stable graph-space rectangle; IDs must be unique within the index. */
export interface PartialLassoTarget { readonly id: string; readonly rect: Readonly<WhiteboardRect> }
export interface PartialLassoDelta { readonly added: readonly string[]; readonly removed: readonly string[] }
interface Entry { id: string; rect: WhiteboardRect; corners: WhiteboardPoint[]; low: number; high: number; order: number; boundary: number[]; parity: boolean[]; vertices: number; edges: number; hit: boolean }
/**
 * Partial-mode lasso membership, updated as each point arrives.
 * Adding a point replaces the old closing edge with two edges. For each
 * candidate rectangle, boundary contacts, even/odd ray crossings, vertices
 * inside the rectangle, and edge intersections are maintained independently.
 *
 * Construction takes O(N log N) time and O(N) memory. Each append reports K
 * candidates in O(log N + K) per affected edge and updates them in O(K), plus
 * O(K log K) to return changes in target order; worst-case K = N. The helper
 * stores no stroke history. Reading all selected IDs scans N targets. Full-mode
 * containment is deliberately not implemented here.
 */
export function createPartialLassoIndex(targets: readonly PartialLassoTarget[]): { append(point: Readonly<WhiteboardPoint>): PartialLassoDelta; getSelectedIds(): string[] } {
  const ids = new Set<string>();
  const entries: Entry[] = targets.map((target, order) => {
    if (typeof target.id !== 'string' || ids.has(target.id)) throw new TypeError('Partial lasso target IDs must be unique strings.');
    ids.add(target.id);
    const rect = { x: target.rect.x, y: target.rect.y, width: target.rect.width, height: target.rect.height };
    validateWhiteboardRect(rect);
    return { id: target.id, rect, corners: lassoRectCorners(rect), low: rect.y, high: rect.y + rect.height, order, boundary: [0, 0, 0, 0], parity: [false, false, false, false], vertices: 0, edges: 0, hit: false };
  });
  const tree = createLassoYIndex(entries.map(entry => ({ low: entry.low, high: entry.high, value: entry })));
  let first: WhiteboardPoint | undefined; let last: WhiteboardPoint | undefined; let count = 0;
  const segment = (entry: Entry, a: WhiteboardPoint, b: WhiteboardPoint, direction: 1 | -1) => {
    for (let i = 0; i < 4; i++) {
      const corner = entry.corners[i]!;
      if (lassoOnSegment(a, b, corner)) entry.boundary[i]! += direction;
      if ((a.y > corner.y) !== (b.y > corner.y) && (b.y > a.y ? lassoCross(a, b, corner) > 0 : lassoCross(a, b, corner) < 0)) entry.parity[i] = !entry.parity[i];
      if (lassoIntersects(a, b, corner, entry.corners[(i + 1) % 4]!)) entry.edges += direction;
    }
  };
  return {
    append(value) {
      const point = { x: value.x, y: value.y };
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Whiteboard points must have finite coordinates.');
      const candidates = new Set<Entry>();
      // Every corner ray crossing, boundary contact, segment intersection, or
      // contained new vertex requires overlapping y intervals. Do not prune by
      // x: the shared finite-precision orientation predicate, not an idealized
      // line equation, defines the existing lasso semantics.
      const consider = (a: WhiteboardPoint, b: WhiteboardPoint) => tree.query(Math.min(a.y, b.y), Math.max(a.y, b.y), entry => { candidates.add(entry); });
      if (count === 0) consider(point, point);
      else if (count === 1) { consider(first!, point); }
      else { consider(last!, first!); consider(last!, point); consider(point, first!); }
      const added: Entry[] = []; const removed: Entry[] = [];
      for (const entry of candidates) {
        const r = entry.rect;
        if (point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height) entry.vertices++;
        if (count === 1) { segment(entry, first!, point, 1); segment(entry, point, first!, 1); }
        else if (count > 1) { segment(entry, last!, first!, -1); segment(entry, last!, point, 1); segment(entry, point, first!, 1); }
        const next = entry.vertices > 0 || (count > 0 && (entry.edges > 0 || entry.corners.some((_corner, i) => entry.boundary[i]! > 0 || entry.parity[i])));
        if (next !== entry.hit) { entry.hit = next; (next ? added : removed).push(entry); }
      }
      if (count === 0) first = point;
      last = point; count++;
      added.sort((a, b) => a.order - b.order); removed.sort((a, b) => a.order - b.order);
      return { added: added.map(entry => entry.id), removed: removed.map(entry => entry.id) };
    },
    getSelectedIds() { return entries.filter(entry => entry.hit).map(entry => entry.id); },
  };
}
