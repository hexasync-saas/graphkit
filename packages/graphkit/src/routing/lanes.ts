import type { Point, Rect } from './types.js'
import { LANE_BAND_REACH, LANE_BASE_OFFSET, LANE_SPACING } from './constants.js'
import { type Obstacle, type RouteGeometry, obstaclesFor, sideMid } from './geometry.js'
import { createLaneGapIndex } from './lane-gap-index.js'
import { createLaneSpacingSearch } from './lane-spacing-index.js'
import { routingWork } from './routing-work.js'

export type LaneSide = 'left' | 'right'

export interface LanePlacement {
  side: LaneSide
  /** x of the vertical leg. */
  x: number
  /** false when no offset clears on either side (condition 12, decision A). */
  clear: boolean
}

// Absorbs float rounding in `px ± LANE_SPACING` so a lane placed exactly one spacing away counts as spaced.
const SPACING_TOLERANCE = 1e-6

/** The next representable finite coordinate in the requested direction. */
function adjacentFinite(value: number, direction: 1 | -1): number | undefined {
  if (!Number.isFinite(value)) return undefined
  if (value === 0) return direction === 1 ? Number.MIN_VALUE : -Number.MIN_VALUE
  const bytes = new DataView(new ArrayBuffer(8))
  bytes.setFloat64(0, value, false)
  const bits = bytes.getBigUint64(0, false)
  bytes.setBigUint64(0, (value > 0) === (direction > 0) ? bits + 1n : bits - 1n, false)
  const result = bytes.getFloat64(0, false)
  return Number.isFinite(result) ? result : undefined
}

/** Preserve a minimum outward offset even when floating-point addition rounds down. */
function minimumOffset(value: number, distance: number, direction: 1 | -1): number | undefined {
  if (!Number.isFinite(value)) return undefined
  let result = value + direction * distance
  if (!Number.isFinite(result)) return undefined
  while (Math.abs(result - value) < distance) {
    const next = adjacentFinite(result, direction)
    if (next === undefined) return undefined
    result = next
  }
  return result
}

interface Placed {
  side: LaneSide
  x: number
  y0: number
  y1: number
}

interface SideResult {
  side: LaneSide
  /** Outer edge of the two end boxes on this side; a detour is measured from here (condition 4). */
  outer: number
  /** Starting offset: base offset moved clear of overlapping placed lanes (condition 12, E11). */
  start: number
  /** Final offset after any push, or null when no offset clears. */
  x: number | null
}

/** Vertical span of a lane: top of its upper end box to the bottom of its lower one (condition 12). */
function spanOf(a: Rect, b: Rect): [number, number] {
  return [Math.min(a.y, b.y), Math.max(a.y + a.h, b.y + b.h)]
}

function crossesHorizontal(y: number, xa: number, xb: number, o: Obstacle): boolean {
  return o.y0 < y && y < o.y1 && Math.min(xa, xb) < o.x1 && Math.max(xa, xb) > o.x0 && (!o.intersects || o.intersects({ start: { x: xa, y }, segments: [{ type: 'L', to: { x: xb, y } }] }))
}

function crossesVertical(x: number, ya: number, yb: number, o: Obstacle): boolean {
  return o.x0 < x && x < o.x1 && Math.min(ya, yb) < o.y1 && Math.max(ya, yb) > o.y0 && (!o.intersects || o.intersects({ start: { x, y: ya }, segments: [{ type: 'L', to: { x, y: yb } }] }))
}

/** Conservative candidates for a path, or with `whole` for the bounds of the complete geometry. */
type QueryObstacles = (geometry: RouteGeometry, whole?: boolean) => readonly Rect[]
/** Placed lanes per side, by outward position: x on the right, -x on the left. */
type GapIndexes = Record<LaneSide, ReturnType<typeof createLaneGapIndex>>

function laneOnSide(a: Rect, b: Rect, side: LaneSide, all: readonly Rect[], placed: readonly Placed[], query?: QueryObstacles, gaps?: GapIndexes): SideResult {
  const sign = side === 'right' ? 1 : -1
  const [y0, y1] = spanOf(a, b)
  const outer = side === 'right' ? Math.max(a.x + a.w, b.x + b.w) : Math.min(a.x, b.x)

  // Band extent, as the prototype's sideLane: other boxes (their envelopes) overlapping the span that start near the
  // outer edge.
  let extent = outer
  // Only a box that reaches past the outer edge can move the extent, so the search covers the band itself. The index
  // is a conservative candidate source; the original predicates decide membership.
  const bound = side === 'right' ? outer + LANE_BAND_REACH : outer - LANE_BAND_REACH
  const band = query?.({ start: { x: outer, y: y0 }, segments: [{ type: 'L', to: { x: bound, y: y1 } }] }, true) ?? all
  for (const other of band) {
    if (other.id === a.id || other.id === b.id) continue
    const r = other.envelope ?? other
    if (!(r.y < y1 && r.y + r.h > y0)) continue
    if (side === 'right' && r.x < outer + LANE_BAND_REACH) extent = Math.max(extent, r.x + r.w)
    if (side === 'left' && r.x + r.w > outer - LANE_BAND_REACH) extent = Math.min(extent, r.x)
  }

  // E11: keep one spacing from every overlapping placed lane on this side, moving only outward.
  // The neighbour snapshot is fixed for this side, including all later
  // obstacle pushes, so one lazily built index can serve every spacing check.
  let neighbours: number[] | undefined
  let search: ReturnType<typeof createLaneSpacingSearch> | undefined
  const spaced = (x: number): number | undefined => {
    const pushing = gaps?.[side].pushingLane(sign * x, y0, y1)
    return pushing === undefined ? scanned(x) : pushing === null ? x : sign * pushing + sign * LANE_SPACING
  }
  const scanned = (x: number): number | undefined => {
    if (!Number.isFinite(x)) return undefined
    neighbours ??= placed.filter((p) => p.side === side && p.y0 < y1 && p.y1 > y0).map((p) => p.x)
    if (routingWork.current) routingWork.current.lanesVisited += placed.length
    const near = neighbours
    let moved = true; let pass = 0
    while (moved) {
      moved = false; let cursor = 0
      while (cursor < near.length) {
        const index = search ? search(x, cursor) : (() => { for (let i = cursor; i < near.length; i++) if (Math.abs(x - near[i]!) < LANE_SPACING - SPACING_TOLERANCE) return i; return -1 })()
        if (index < 0) break
        cursor = index + 1
        const px = near[index]!
        {
          let next = px + sign * LANE_SPACING
          // A numeric spacing step can round back to x. Advance to the next
          // representable coordinate; never claim a colliding lane is clear.
          if (!Number.isFinite(next) || (sign > 0 ? next <= x : next >= x)) {
            let adjacent = adjacentFinite(x, sign)
            if (adjacent === undefined) return undefined
            while (Math.abs(adjacent - px) < LANE_SPACING - SPACING_TOLERANCE) {
              adjacent = adjacentFinite(adjacent, sign)
              if (adjacent === undefined) return undefined
            }
            next = adjacent
          }
          x = next; moved = true
          // The common one-pass case stays a linear scan. Build only after a
          // collision in the second pass proves repeated scanning is needed.
          if (pass > 0 && !search) search = createLaneSpacingSearch(near, LANE_SPACING - SPACING_TOLERANCE)
        }
      }
      pass++
    }
    return x
  }

  const s: Point = sideMid(a, side)
  const t: Point = sideMid(b, side)
  const obstacles = query ? undefined : obstaclesFor(all, a, b)
  const preferredStart = minimumOffset(extent, LANE_BASE_OFFSET, sign)
  if (preferredStart === undefined) return { side, outer, start: [outer, s.x, t.x].find(Number.isFinite) ?? outer, x: null }
  const start = spaced(preferredStart)
  if (start === undefined) return { side, outer, start: preferredStart, x: null }
  let x = start
  for (;;) {
    // Include both horizontal legs and the vertical leg; x can change after
    // each push, so query again rather than reusing the previous bounds.
    const candidates = obstacles ?? obstaclesFor(query!({ start: s, segments: [{ type: 'L', to: { x, y: s.y } }, { type: 'L', to: { x, y: t.y } }, { type: 'L', to: t }] }), a, b)
    // R2-A-5: a blocked horizontal leg stays blocked at every larger offset, so the push ends here.
    if (candidates.some((o) => crossesHorizontal(s.y, s.x, x, o) || crossesHorizontal(t.y, t.x, x, o))) {
      return { side, outer, start, x: null }
    }
    // Jump straight past every box the vertical leg is in; no offset in between can be clear. The push also
    // keeps the spacing, so a pushed lane cannot land on a placed one (condition 5).
    let past = x
    for (const o of candidates) {
      if (crossesVertical(x, s.y, t.y, o)) past = side === 'right' ? Math.max(past, o.x1) : Math.min(past, o.x0)
    }
    const next = spaced(past)
    if (next === undefined) return { side, outer, start, x: null }
    if (next === x) return { side, outer, start, x }
    x = next
  }
}

/**
 * Places every lane of one routing pass (conditions 4, 5, 12; PRD §5.3, D1, D2, E1, E11): shortest span first,
 * ties in input order; a placed lane never moves; a not-clear lane takes no position. Result is in input order. Each
 * lane is routed among its own `boxes` when it has them (an edge with an end inside a frame), else among `all`; every
 * lane keeps its spacing from every other lane placed in the same call, whatever boxes it was routed among.
 */
export function placeLanes(
  lanes: readonly { a: Rect; b: Rect; laneSide?: LaneSide; boxes?: readonly Rect[] }[],
  all: readonly Rect[],
): LanePlacement[] {
  return placeLanesCore(lanes, all)
}

/** Internal only: queries must use immutable plain rect and envelope snapshots for this pass. */
export function placeLanesFromSnapshot(
  lanes: readonly { a: Rect; b: Rect; laneSide?: LaneSide; boxes?: readonly Rect[] }[],
  all: readonly Rect[],
  queryFor: (boxes: readonly Rect[]) => QueryObstacles | undefined,
): LanePlacement[] {
  return placeLanesCore(lanes, all, queryFor)
}

function placeLanesCore(
  lanes: readonly { a: Rect; b: Rect; laneSide?: LaneSide; boxes?: readonly Rect[] }[],
  all: readonly Rect[],
  queryFor?: (boxes: readonly Rect[]) => QueryObstacles | undefined,
): LanePlacement[] {
  const result: LanePlacement[] = new Array(lanes.length)
  const length = (i: number) => {
    const lane = lanes[i]!
    const [y0, y1] = spanOf(lane.a, lane.b)
    return y1 - y0
  }
  // Snapshot lanes own immutable plain geometry. Compute their span once;
  // public callers retain comparator reads for host-provided getters/proxies.
  const lengths = queryFor ? lanes.map((_, index) => length(index)) : undefined
  const order = lanes.map((_, i) => i).sort((i, j) => (lengths ? lengths[i]! : length(i)) - (lengths ? lengths[j]! : length(j)) || i - j)
  const placed: Placed[] = []
  // Public callers retain the original scan. The snapshot path owns every
  // placed record and rebuilds this index for each placement pass.
  const gaps: GapIndexes | undefined = queryFor ? { left: createLaneGapIndex(LANE_SPACING, SPACING_TOLERANCE), right: createLaneGapIndex(LANE_SPACING, SPACING_TOLERANCE) } : undefined
  if (routingWork.current) routingWork.current.lanesPlaced += lanes.length

  for (const i of order) {
    const { a, b, laneSide, boxes = all } = lanes[i]!
    const query = queryFor?.(boxes)
    // A pinned lateral lane never probes the other side. Unpinned ties still prefer right.
    const sides = laneSide
      ? [laneOnSide(a, b, laneSide, boxes, placed, query, gaps)]
      : (['right', 'left'] as const).map((side) => laneOnSide(a, b, side, boxes, placed, query, gaps))
    const detour = (r: SideResult, x: number) => Math.abs(x - r.outer)

    const clear = sides.filter((r): r is SideResult & { x: number } => r.x !== null)
    clear.sort((p, q) => Number(p.x !== p.start) - Number(q.x !== q.start) || detour(p, p.x) - detour(q, q.x))
    const chosen = clear[0]
    if (chosen) {
      result[i] = { side: chosen.side, x: chosen.x, clear: true }
      const [y0, y1] = spanOf(a, b)
      placed.push({ side: chosen.side, x: chosen.x, y0, y1 })
      gaps?.[chosen.side].insert(chosen.side === 'right' ? chosen.x : -chosen.x, y0, y1)
    } else {
      // Not clear: the unpushed lane at its starting offset on the side with the smaller detour (R2-A-6).
      const fallback = [...sides].sort((p, q) => detour(p, p.start) - detour(q, q.start))[0]!
      result[i] = { side: fallback.side, x: fallback.start, clear: false }
    }
  }
  return result
}
