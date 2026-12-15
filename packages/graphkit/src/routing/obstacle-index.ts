import { OBSTACLE_MARGIN } from './constants.js'
import { createBoxIndex, type BoxBounds } from './box-index.js'
import type { Point, Rect } from './types.js'
import type { RouteGeometry } from './geometry.js'

/**
 * Candidates for a drawn geometry. `whole` asks for every box that meets the bounds of the complete geometry, for
 * callers that use the geometry as an area instead of a line.
 */
type ObstacleQuery<T> = (geometry: RouteGeometry, whole?: boolean) => T

/** The bounds a box takes as an obstacle, with its margin; undefined when they cannot be indexed. */
export function obstacleBounds(box: Rect): BoxBounds | undefined {
  const envelope = box.envelope ?? box
  if (![box.x, box.y, box.w, box.h, envelope.x, envelope.y, envelope.w, envelope.h].every(Number.isFinite) || box.w < 0 || box.h < 0 || envelope.w < 0 || envelope.h < 0) return undefined
  const visual = box.visual?.clearance.bounds
  const bounds = { x0: Math.min(box.x - OBSTACLE_MARGIN, envelope.x - OBSTACLE_MARGIN, visual?.x ?? Infinity), y0: Math.min(box.y - OBSTACLE_MARGIN, envelope.y - OBSTACLE_MARGIN, visual?.y ?? Infinity), x1: Math.max(box.x + box.w + OBSTACLE_MARGIN, envelope.x + envelope.w + OBSTACLE_MARGIN, visual ? visual.x + visual.width : -Infinity), y1: Math.max(box.y + box.h + OBSTACLE_MARGIN, envelope.y + envelope.h + OBSTACLE_MARGIN, visual ? visual.y + visual.height : -Infinity) }
  for (const extra of box.visual?.extras ?? []) for (const region of [extra.clearance, extra.own]) {
    const item = region.bounds;
    if (!item || ![item.x, item.y, item.width, item.height, item.x + item.width, item.y + item.height].every(Number.isFinite) || item.width < 0 || item.height < 0) return undefined;
    bounds.x0 = Math.min(bounds.x0, item.x); bounds.y0 = Math.min(bounds.y0, item.y); bounds.x1 = Math.max(bounds.x1, item.x + item.width); bounds.y1 = Math.max(bounds.y1, item.y + item.height);
  }
  return Object.values(bounds).every(Number.isFinite) ? bounds : undefined
}

/**
 * Static conservative index for one immutable obstacle list and one routing pass; `createBoxIndex` states its cost.
 * Searches return candidates in input order and never limit the input.
 */
function createIndex(boxes: readonly Rect[], precise: boolean): ObstacleQuery<readonly number[] | undefined> | undefined {
  const entries: BoxBounds[] = []
  for (const box of boxes) {
    const bounds = obstacleBounds(box)
    if (!bounds) return undefined
    entries.push(bounds)
  }
  const index = createBoxIndex(entries)
  // A host's visual predicate may answer for its whole bounds, so those lists keep the wider search.
  const paths = precise && !boxes.some(box => box.visual)
  return (geometry, whole = false) => {
    const polygons: Point[][] = []
    let from = geometry.start
    for (const segment of geometry.segments) {
      polygons.push(segment.type === 'L' ? [from, segment.to] : segment.type === 'Q' ? [from, segment.control, segment.to] : [from, segment.control1, segment.control2, segment.to])
      from = segment.to
    }
    if (!polygons.length) polygons.push([from])
    if (polygons.some(polygon => polygon.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y)))) return undefined
    return paths && !whole ? index.searchPaths(polygons) : index.searchBounds(polygons)
  }
}

/**
 * Ordinals allow a trusted snapshot to reuse one index with substituted boxes. By default a search covers the bounds
 * of the complete geometry; `precise` narrows it to boxes the drawn line can enter.
 */
export function createObstacleOrdinalIndex(boxes: readonly Rect[], precise = false): ObstacleQuery<readonly number[] | undefined> | undefined {
  return createIndex(boxes, precise)
}

/** Conservative candidates in input order; undefined means callers must scan the full list. */
export function createObstacleIndex(boxes: readonly Rect[]): ((geometry: RouteGeometry) => readonly Rect[]) | undefined {
  const query = createIndex(boxes, false)
  return query && (geometry => query(geometry)?.map(ordinal => boxes[ordinal]!) ?? boxes)
}
