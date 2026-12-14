import type { Point } from './types.js'
import { routingWork } from './routing-work.js'

/** Children per index node. */
const FANOUT = 8
/** Pieces a curve is cut into for a search. Each piece lies in the hull of its own control points. */
const CURVE_PIECES = 4
/** Beyond this magnitude a search uses plain bounds only, so rounding can never hide a box. */
const PRECISE_LIMIT = 2 ** 40
/** Relative allowance for rounding, far above the few units in the last place the searches and exact tests can lose. */
const ROUNDING = 1e-12

export interface BoxBounds { x0: number; y0: number; x1: number; y1: number }
/** Finite bounds, optionally narrowed to the strip `low <= nx * x + ny * y <= high`. */
interface Region extends BoxBounds { nx: number; ny: number; low: number; high: number }

const boundsOf = (points: readonly Point[]): BoxBounds => {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
  for (const point of points) { x0 = Math.min(x0, point.x); y0 = Math.min(y0, point.y); x1 = Math.max(x1, point.x); y1 = Math.max(y1, point.y) }
  return { x0, y0, x1, y1 }
}

/** The hull of `points` lies in this region: their bounds, cut to the strip along the line from first to last point. */
function regionOf(points: readonly Point[], clip: BoxBounds, allowance: number): Region {
  const bounds = boundsOf(points)
  const first = points[0]!; const last = points[points.length - 1]!
  const nx = first.y - last.y; const ny = last.x - first.x
  let low = Infinity; let high = -Infinity
  for (const point of points) { const value = nx * point.x + ny * point.y; low = Math.min(low, value); high = Math.max(high, value) }
  const rounding = (Math.abs(nx) + Math.abs(ny)) * allowance
  return {
    x0: Math.max(clip.x0, bounds.x0 - allowance), y0: Math.max(clip.y0, bounds.y0 - allowance),
    x1: Math.min(clip.x1, bounds.x1 + allowance), y1: Math.min(clip.y1, bounds.y1 + allowance),
    nx, ny, low: low - rounding, high: high + rounding,
  }
}

/** Cut a Bézier curve into pieces of equal parameter length by de Casteljau subdivision. */
function cut(points: readonly Point[], pieces: number): Point[][] {
  const result: Point[][] = []
  let rest = [...points]
  for (let left = pieces; left > 1; left--) {
    const t = 1 / left; const head = [rest[0]!]; const tail = [rest[rest.length - 1]!]
    for (let level = rest; level.length > 1;) {
      level = level.slice(1).map((point, i) => ({ x: level[i]!.x + (point.x - level[i]!.x) * t, y: level[i]!.y + (point.y - level[i]!.y) * t }))
      head.push(level[0]!); tail.push(level[level.length - 1]!)
    }
    result.push(head); rest = tail.reverse()
  }
  result.push(rest)
  return result
}

export interface BoxIndex {
  /** Every box whose closed bounds meet the bounds of `polygons`, in input order. */
  searchBounds(polygons: readonly (readonly Point[])[]): number[]
  /**
   * A subset of `searchBounds` that still has every box a drawn line or Bézier curve with these control points can
   * enter. The exact test stays with the caller.
   */
  searchPaths(polygons: readonly (readonly Point[])[]): number[]
}

/**
 * The index for "which boxes are near this?" over a fixed list of finite boxes: a packed R-tree, filled by
 * sort-tile-recursive packing. Building costs O(N log N) time and O(N) memory. A search reads few nodes when boxes
 * overlap little, and at most every node and box, about 8N/7, when they all overlap.
 */
export function createBoxIndex(boxes: readonly BoxBounds[]): BoxIndex {
  const count = boxes.length
  const centre = (low: number, high: number) => low / 2 + high / 2
  const xs = boxes.map(box => centre(box.x0, box.x1)); const ys = boxes.map(box => centre(box.y0, box.y1))
  const order = boxes.map((_box, ordinal) => ordinal).sort((a, b) => xs[a]! - xs[b]! || a - b)
  const strip = FANOUT * Math.max(1, Math.ceil(Math.sqrt(count / FANOUT)))
  const packed: number[] = []
  for (let start = 0; start < count; start += strip) packed.push(...order.slice(start, start + strip).sort((a, b) => ys[a]! - ys[b]! || a - b))

  // levels[0] holds the boxes in packed order; each later level bounds FANOUT neighbours of the one before.
  const levels: Float64Array[] = [Float64Array.from(packed.flatMap(ordinal => { const box = boxes[ordinal]!; return [box.x0, box.y0, box.x1, box.y1] }))]
  while (levels[levels.length - 1]!.length > 4) {
    const below = levels[levels.length - 1]!; const size = Math.ceil(below.length / 4 / FANOUT); const level = new Float64Array(size * 4)
    for (let i = 0; i < size; i++) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
      for (let at = i * FANOUT * 4; at < Math.min(below.length, (i + 1) * FANOUT * 4); at += 4) { x0 = Math.min(x0, below[at]!); y0 = Math.min(y0, below[at + 1]!); x1 = Math.max(x1, below[at + 2]!); y1 = Math.max(y1, below[at + 3]!) }
      level.set([x0, y0, x1, y1], i * 4)
    }
    levels.push(level)
  }

  const meets = (level: Float64Array, at: number, region: Region): boolean => {
    const x0 = level[at]!; const y0 = level[at + 1]!; const x1 = level[at + 2]!; const y1 = level[at + 3]!
    if (!(x0 <= region.x1 && x1 >= region.x0 && y0 <= region.y1 && y1 >= region.y0)) return false
    const { nx, ny } = region
    if (nx === 0 && ny === 0) return true
    // The box's extremes across the strip. An overflow gives no comparison that can reject the box.
    const low = nx * (nx > 0 ? x0 : x1) + ny * (ny > 0 ? y0 : y1); const high = nx * (nx > 0 ? x1 : x0) + ny * (ny > 0 ? y1 : y0)
    const rounding = ROUNDING * (Math.abs(nx) * (Math.abs(x0) + Math.abs(x1)) + Math.abs(ny) * (Math.abs(y0) + Math.abs(y1)))
    return !(low - rounding > region.high || high + rounding < region.low)
  }
  /** Undefined once more than `limit` boxes are found. */
  const search = (regions: readonly Region[], limit = Infinity): number[] | undefined => {
    const found: number[] = []
    if (!count) return found
    // Nodes of the current level to read, as a stack of level and position.
    const depths = [levels.length - 1]; const indexes = [0]; let visited = 0
    while (depths.length && found.length <= limit) {
      const depth = depths.pop()!; const index = indexes.pop()!; const level = levels[depth]!
      visited++
      let met = false
      for (let i = 0; i < regions.length && !met; i++) met = meets(level, index * 4, regions[i]!)
      if (!met) continue
      if (depth === 0) { found.push(packed[index]!); continue }
      const end = Math.min(levels[depth - 1]!.length / 4, (index + 1) * FANOUT)
      for (let child = index * FANOUT; child < end; child++) { depths.push(depth - 1); indexes.push(child) }
    }
    if (routingWork.current) routingWork.current.boxesVisited += visited
    return found.length > limit ? undefined : found.sort((a, b) => a - b)
  }
  const plain = (bounds: BoxBounds): Region => ({ x0: bounds.x0, y0: bounds.y0, x1: bounds.x1, y1: bounds.y1, nx: 0, ny: 0, low: 0, high: 0 })
  return {
    searchBounds: (polygons) => search([plain(boundsOf(polygons.flat()))])!,
    searchPaths(polygons) {
      const all = boundsOf(polygons.flat())
      const magnitude = Math.max(Math.abs(all.x0), Math.abs(all.y0), Math.abs(all.x1), Math.abs(all.y1))
      if (!(magnitude <= PRECISE_LIMIT)) return search([plain(all)])!
      // Cutting a curve and searching its pieces costs more than the few exact tests it could save among so few boxes.
      const few = search([plain(all)], CURVE_PIECES)
      if (few) return few
      const allowance = magnitude * ROUNDING
      return search(polygons.flatMap(polygon => (polygon.length > 2 ? cut(polygon, CURVE_PIECES) : [polygon]).map(piece => regionOf(piece, all, allowance))))!
    },
  }
}
