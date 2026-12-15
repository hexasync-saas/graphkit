// Frozen on 2026-12-11: the obstacle-index module before story 9.5. Test support for exact comparison only; never edit it to match new behavior.
import { OBSTACLE_MARGIN } from '../../routing/constants.js'
import type { Point, Rect } from '../../routing/types.js'
import type { RouteGeometry } from '../../routing/geometry.js'

interface Bounds { x0: number; y0: number; x1: number; y1: number }
interface Entry extends Bounds { ordinal: number }
interface Tree extends Bounds { left?: Tree; right?: Tree; entries?: readonly Entry[] }

/**
 * Static conservative index for one immutable obstacle list and one routing pass.
 * Building costs O(N log N) time and O(N) memory and may cost more than a full
 * scan for a small graph or a single query. Queries visit up to O(N) tree nodes;
 * dense results use an O(N) scan to restore input order, without limiting input.
 */
function createIndex(boxes: readonly Rect[], ordinals: boolean): ((geometry: RouteGeometry) => readonly Rect[] | readonly number[] | undefined) | undefined {
  const entries: Entry[] = []
  for (let ordinal = 0; ordinal < boxes.length; ordinal++) {
    const box = boxes[ordinal]!; const envelope = box.envelope ?? box
    if (![box.x, box.y, box.w, box.h, envelope.x, envelope.y, envelope.w, envelope.h].every(Number.isFinite) || box.w < 0 || box.h < 0 || envelope.w < 0 || envelope.h < 0) return undefined
    const visual = box.visual?.clearance.bounds
    const bounds = { x0: Math.min(box.x - OBSTACLE_MARGIN, envelope.x - OBSTACLE_MARGIN, visual?.x ?? Infinity), y0: Math.min(box.y - OBSTACLE_MARGIN, envelope.y - OBSTACLE_MARGIN, visual?.y ?? Infinity), x1: Math.max(box.x + box.w + OBSTACLE_MARGIN, envelope.x + envelope.w + OBSTACLE_MARGIN, visual ? visual.x + visual.width : -Infinity), y1: Math.max(box.y + box.h + OBSTACLE_MARGIN, envelope.y + envelope.h + OBSTACLE_MARGIN, visual ? visual.y + visual.height : -Infinity) }
    for (const extra of box.visual?.extras ?? []) for (const region of [extra.clearance, extra.own]) {
      const item = region.bounds;
      if (!item || ![item.x, item.y, item.width, item.height, item.x + item.width, item.y + item.height].every(Number.isFinite) || item.width < 0 || item.height < 0) return undefined;
      bounds.x0 = Math.min(bounds.x0, item.x); bounds.y0 = Math.min(bounds.y0, item.y); bounds.x1 = Math.max(bounds.x1, item.x + item.width); bounds.y1 = Math.max(bounds.y1, item.y + item.height);
    }
    if (!Object.values(bounds).every(Number.isFinite)) return undefined
    entries.push({ ...bounds, ordinal })
  }
  // Sort once and split contiguous halves. Bounds can overlap: queries may visit
  // every branch, so there is no logarithmic query guarantee.
  entries.sort((a, b) => a.x0 - b.x0 || a.ordinal - b.ordinal)
  const build = (start: number, end: number): Tree | undefined => {
    if (start === end) return undefined
    if (end - start <= 8) {
      const items = entries.slice(start, end)
      return { x0: Math.min(...items.map(item => item.x0)), y0: Math.min(...items.map(item => item.y0)), x1: Math.max(...items.map(item => item.x1)), y1: Math.max(...items.map(item => item.y1)), entries: items }
    }
    const middle = start + Math.floor((end - start) / 2); const left = build(start, middle)!; const right = build(middle, end)!
    return { x0: Math.min(left.x0, right.x0), y0: Math.min(left.y0, right.y0), x1: Math.max(left.x1, right.x1), y1: Math.max(left.y1, right.y1), left, right }
  }
  const tree = build(0, entries.length)
  return geometry => {
    const points: Point[] = [geometry.start]
    for (const segment of geometry.segments) {
      if (segment.type === 'Q') points.push(segment.control)
      else if (segment.type === 'C') points.push(segment.control1, segment.control2)
      points.push(segment.to)
    }
    if (points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return ordinals ? undefined : boxes
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    for (const point of points) { x0 = Math.min(x0, point.x); y0 = Math.min(y0, point.y); x1 = Math.max(x1, point.x); y1 = Math.max(y1, point.y) }
    const intersects = (bounds: Bounds) => bounds.x0 <= x1 && bounds.x1 >= x0 && bounds.y0 <= y1 && bounds.y1 >= y0
    const result: number[] = []; const stack = tree ? [tree] : []
    while (stack.length) {
      const current = stack.pop()!; if (!intersects(current)) continue
      if (current.entries) { for (const entry of current.entries) if (intersects(entry)) result.push(entry.ordinal) }
      else { if (current.left) stack.push(current.left); if (current.right) stack.push(current.right) }
    }
    // A dense query is cheaper to restore in input order by one full scan.
    if (result.length * Math.log2(Math.max(1, result.length)) >= boxes.length) {
      const included = new Set(result)
      return ordinals ? boxes.flatMap((_box, ordinal) => included.has(ordinal) ? [ordinal] : []) : boxes.filter((_box, ordinal) => included.has(ordinal))
    }
    result.sort((a, b) => a - b)
    return ordinals ? result : result.map(ordinal => boxes[ordinal]!)
  }
}

/** Ordinals allow a trusted snapshot to reuse one index with substituted boxes. */
export function createObstacleOrdinalIndex(boxes: readonly Rect[]): ((geometry: RouteGeometry) => readonly number[] | undefined) | undefined {
  return createIndex(boxes, true) as ((geometry: RouteGeometry) => readonly number[] | undefined) | undefined
}

/** Conservative candidates in input order; undefined means callers must scan the full list. */
export function createObstacleIndex(boxes: readonly Rect[]): ((geometry: RouteGeometry) => readonly Rect[]) | undefined {
  return createIndex(boxes, false) as ((geometry: RouteGeometry) => readonly Rect[]) | undefined
}
