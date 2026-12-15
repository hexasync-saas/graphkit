import { lassoCross, lassoRectCorners, validateWhiteboardRect, type WhiteboardPoint, type WhiteboardRect } from './whiteboard-geometry.js';
import { createLassoYIndex } from './lasso-y-index.js';

type Endpoint = { value: number; point: WhiteboardPoint };
type Group = { a: WhiteboardPoint; b: WhiteboardPoint; useX: boolean; endpoints: Endpoint[] };
type Segment = { group: Group; first: Endpoint; second: Endpoint };
type Interval = readonly [WhiteboardPoint, WhiteboardPoint];

/**
 * Incrementally maintain the odd-covered boundary of a lasso for full-mode
 * rectangle checks. This is only the parity-boundary portion of full lasso
 * containment; corner and rectangle-edge midpoint checks remain necessary.
 *
 * Each append removes the previous closing segment and appends two segments.
 * The closing segment is last, so removing it preserves the original ordered
 * `groups.find` representatives, including finite-precision asymmetry. Stable
 * insertion preserves the source sort order for equal endpoint values.
 *
 * Append takes O(P) worst-case time, including array insertion/removal and
 * group lookup. Intervals rebuild at most once per prefix in O(P). The first
 * rectangle check scans them; later checks build a y index once in O(P log P)
 * and visit O(log P + K) indexed intervals per query,
 * where K can be P. State uses O(P) memory. There is
 * no restriction on the number of nodes or points. These costs do not include
 * the other full-containment checks.
 */
export function createLassoFullBoundary(): {
  append(point: Readonly<WhiteboardPoint>): void;
  intersectsInterior(rect: Readonly<WhiteboardRect>): boolean;
} {
  const groups: Group[] = [];
  let first: WhiteboardPoint | undefined;
  let last: WhiteboardPoint | undefined;
  let count = 0;
  let closing: Segment | undefined;
  let intervals: Interval[] | undefined;
  let intervalIndex: ReturnType<typeof createLassoYIndex<Interval>> | undefined;
  let scannedPrefix = false;

  const insert = (group: Group, endpoint: Endpoint) => {
    let low = 0; let high = group.endpoints.length;
    // Insert after equal coordinates, matching the stable source Array.sort.
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (group.endpoints[middle]!.value <= endpoint.value) low = middle + 1;
      else high = middle;
    }
    group.endpoints.splice(low, 0, endpoint);
  };
  const addSegment = (a: WhiteboardPoint, b: WhiteboardPoint): Segment | undefined => {
    if (a.x === b.x && a.y === b.y) return undefined;
    let group = groups.find(item => lassoCross(item.a, item.b, a) === 0 && lassoCross(item.a, item.b, b) === 0);
    if (!group) { group = { a, b, useX: a.x !== b.x, endpoints: [] }; groups.push(group); }
    const first = { value: group.useX ? a.x : a.y, point: a };
    const second = { value: group.useX ? b.x : b.y, point: b };
    insert(group, first); insert(group, second);
    return { group, first, second };
  };
  const removeClosing = (segment: Segment | undefined) => {
    if (!segment) return;
    const { group, first, second } = segment;
    group.endpoints.splice(group.endpoints.indexOf(first), 1);
    group.endpoints.splice(group.endpoints.indexOf(second), 1);
    // A group first created by the closing segment is the final group, as no
    // later source segment exists. Existing groups retain their representative.
    if (!group.endpoints.length) groups.pop();
  };
  const getIntervals = (): readonly Interval[] => {
    if (intervals) return intervals;
    const current: Interval[] = [];
    for (const group of groups) {
      let odd = false; let previous: WhiteboardPoint | undefined;
      for (let i = 0; i < group.endpoints.length;) {
        const endpoint = group.endpoints[i]!;
        if (odd && previous) current.push([previous, endpoint.point]);
        let end = i + 1;
        while (end < group.endpoints.length && group.endpoints[end]!.value === endpoint.value) end++;
        if ((end - i) % 2) odd = !odd;
        previous = endpoint.point; i = end;
      }
    }
    intervals = current;
    return current;
  };
  return {
    append(value) {
      const point = { x: value.x, y: value.y };
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Whiteboard points must have finite coordinates.');
      intervals = undefined; intervalIndex = undefined; scannedPrefix = false;
      if (!count) { first = point; last = point; count = 1; return; }
      if (count > 1) removeClosing(closing);
      addSegment(last!, point);
      closing = addSegment(point, first!);
      last = point; count++;
    },
    intersectsInterior(value) {
      const rect = { x: value.x, y: value.y, width: value.width, height: value.height };
      validateWhiteboardRect(rect);
      if (rect.width === 0 || rect.height === 0) return false;
      const right = rect.x + rect.width; const bottom = rect.y + rect.height; const corners = lassoRectCorners(rect);
      const current = getIntervals();
      const crosses = ([a, b]: Interval) => {
        if (Math.max(a.x, b.x) <= rect.x || Math.min(a.x, b.x) >= right || Math.max(a.y, b.y) <= rect.y || Math.min(a.y, b.y) >= bottom) return false;
        let positive = false; let negative = false;
        for (const corner of corners) { const side = lassoCross(a, b, corner); positive ||= side > 0; negative ||= side < 0; }
        return positive && negative;
      };
      if (!scannedPrefix) { scannedPrefix = true; return current.some(crosses); }
      intervalIndex ??= createLassoYIndex(current.map(value => ({ low: Math.min(value[0].y, value[1].y), high: Math.max(value[0].y, value[1].y), value })));
      let hit = false;
      intervalIndex.query(rect.y, bottom, value => { if (crosses(value)) { hit = true; return false; } return true; });
      return hit;
    },
  };
}
