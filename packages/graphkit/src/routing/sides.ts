import type { Point, Rect, Side } from './types.js'
import { CURVE_SAMPLES, SAME_COLUMN_GAP, VERTICAL_DOMINANCE, VERTICAL_GAP_MIN } from './constants.js'
import { bezierAt, curvePoints, geometryEntersObstacles, type Obstacle, type RouteGeometry, SIDES, sideMid } from './geometry.js'
import { routingWork } from './routing-work.js'

export interface SidePair {
  source: Side
  target: Side
}

/**
 * The sides that face each other (condition 1), one rule in every direction, from the gaps between the two boxes:
 * - a vertical gap above `VERTICAL_GAP_MIN` and at least `VERTICAL_DOMINANCE` × the horizontal gap → the vertical
 *   sides: target below → source bottom, target top; target above → source top, target bottom;
 * - else a horizontal gap → the horizontal sides: target right → right/left; target left → left/right;
 * - else (the boxes overlap or nearly touch) → the vertical sides, by the order of their tops.
 * Only the boxes' current geometry decides: neither the layout direction nor the edge's family does.
 */
export function preferredSides(a: Rect, b: Rect): SidePair {
  const gapDown = b.y - (a.y + a.h)
  const gapUp = a.y - (b.y + b.h)
  const gapRight = b.x - (a.x + a.w)
  const gapLeft = a.x - (b.x + b.w)
  const gapX = Math.max(gapRight, gapLeft)
  if (gapDown > VERTICAL_GAP_MIN && gapDown >= gapX * VERTICAL_DOMINANCE) return { source: 'bottom', target: 'top' }
  if (gapUp > VERTICAL_GAP_MIN && gapUp >= gapX * VERTICAL_DOMINANCE) return { source: 'top', target: 'bottom' }
  if (gapRight > 0) return { source: 'right', target: 'left' }
  if (gapLeft > 0) return { source: 'left', target: 'right' }
  return b.y >= a.y ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

interface Candidate extends SidePair {
  geometry: RouteGeometry
  length: number
}

/** The curve between the two side midpoints (or measured anchors), with its sampled length. */
function candidate(a: Rect, b: Rect, pair: SidePair, sourceAnchor?: Point, targetAnchor?: Point): Candidate {
  const [p0, p1, p2, p3] = curvePoints(sourceAnchor ?? sideMid(a, pair.source), pair.source, targetAnchor ?? sideMid(b, pair.target), pair.target)
  let length = 0
  let prev = p0
  for (let i = 1; i <= CURVE_SAMPLES; i++) {
    const p = bezierAt(p0, p1, p2, p3, i / CURVE_SAMPLES)
    length += Math.hypot(p.x - prev.x, p.y - prev.y)
    prev = p
  }
  return { source: pair.source, target: pair.target, length, geometry: { start: p0, segments: [{ type: 'C', control1: p1, control2: p2, to: p3 }] } }
}

function isClear({ geometry }: Candidate, obstacles: readonly Obstacle[], queryObstacles?: (geometry: RouteGeometry) => readonly Obstacle[]): boolean {
  if (routingWork.current) routingWork.current.curvesTested++
  return !geometryEntersObstacles(geometry, queryObstacles?.(geometry) ?? obstacles)
}

/**
 * The curves the pins allow, shortest first and ties in `SIDES` order. A length that is not finite never counts as
 * shortest, so such a curve is left out.
 */
function byLength(a: Rect, b: Rect, sourcePort?: Side, targetPort?: Side, sourceAnchor?: Point, targetAnchor?: Point): Candidate[] {
  const result: Candidate[] = []
  for (const source of SIDES) {
    if (sourcePort !== undefined && source !== sourcePort) continue
    for (const target of SIDES) {
      if (targetPort !== undefined && target !== targetPort) continue
      const item = candidate(a, b, { source, target }, sourceAnchor, targetAnchor)
      if (item.length < Infinity) result.push(item)
    }
  }
  return result.sort((p, q) => p.length - q.length)
}

/**
 * The first clear one of `candidates`, which come shortest first: no longer one needs a test. `inOrder` tests every
 * candidate, in `SIDES` order, for boxes with a host predicate that can observe the tests.
 */
function firstClear(candidates: readonly Candidate[], obstacles: readonly Obstacle[], queryObstacles: ((geometry: RouteGeometry) => readonly Obstacle[]) | undefined, inOrder: boolean): Candidate | undefined {
  if (!inOrder) return candidates.find((item) => isClear(item, obstacles, queryObstacles))
  const place = (item: Candidate) => SIDES.indexOf(item.source) * SIDES.length + SIDES.indexOf(item.target)
  const clear = new Set([...candidates].sort((p, q) => place(p) - place(q)).filter((item) => isClear(item, obstacles, queryObstacles)))
  return candidates.find((item) => clear.has(item))
}

/** A curve's sides and whether its sampled curve between the side midpoints is clear of every obstacle. */
export interface CurveChoice extends SidePair {
  clear: boolean
}

/**
 * The curve's sides (conditions 1, 3), or `null` when the edge must take a lane: the facing sides when that curve is
 * clear and the pins allow it; else a lane for an unpinned loop-back — a target above in the same column whose direct
 * curve is blocked by the steps between them (§5.3); else the shortest clear allowed pair; else, when no allowed pair
 * is clear, the shortest allowed pair, not clear (§5.2, D5: only a loop-back takes a lane).
 */
export function chooseCurve(
  a: Rect,
  b: Rect,
  obstacles: readonly Obstacle[],
  sourcePort?: Side,
  targetPort?: Side,
  sourceAnchor?: Point,
  targetAnchor?: Point,
  queryObstacles?: (geometry: RouteGeometry) => readonly Obstacle[],
  inOrder = false,
): CurveChoice | null {
  const preferred = preferredSides(a, b)
  const allowed = (sourcePort === undefined || preferred.source === sourcePort) && (targetPort === undefined || preferred.target === targetPort)
  if (allowed) {
    const facing = candidate(a, b, preferred, sourceAnchor, targetAnchor)
    if (facing.length < Infinity && isClear(facing, obstacles, queryObstacles)) return { ...preferred, clear: true }
  }
  const gapUp = a.y - (b.y + b.h)
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const loopBack = gapUp > VERTICAL_GAP_MIN && gapX < SAME_COLUMN_GAP
  if (sourcePort === undefined && targetPort === undefined && loopBack) return null
  const candidates = byLength(a, b, sourcePort, targetPort, sourceAnchor, targetAnchor)
  // The facing sides were found blocked above.
  const open = inOrder ? candidates : candidates.filter((item) => !allowed || item.source !== preferred.source || item.target !== preferred.target)
  const found = firstClear(open, obstacles, queryObstacles, inOrder)
  if (found) return { source: found.source, target: found.target, clear: true }
  const shortest = candidates[0]
  return { source: shortest?.source ?? sourcePort ?? preferred.source, target: shortest?.target ?? targetPort ?? preferred.target, clear: false }
}

/**
 * The shortest clear curve over the 16 side pairs the pins allow (§5.2), or `null` when every one is blocked. With no
 * `obstacles`, the shortest allowed curve.
 */
export function shortestCurve(
  a: Rect,
  b: Rect,
  obstacles: readonly Obstacle[],
  sourcePort?: Side,
  targetPort?: Side,
  sourceAnchor?: Point,
  targetAnchor?: Point,
  queryObstacles?: (geometry: RouteGeometry) => readonly Obstacle[],
  inOrder = false,
): SidePair | null {
  const found = firstClear(byLength(a, b, sourcePort, targetPort, sourceAnchor, targetAnchor), obstacles, queryObstacles, inOrder)
  return found ? { source: found.source, target: found.target } : null
}
