// Frozen on 2026-12-11: the sides module before story 9.5. Test support for exact comparison only; never edit it to match new behavior.
import type { Point, Rect, Side } from '../../routing/types.js'
import { CURVE_SAMPLES, SAME_COLUMN_GAP, VERTICAL_DOMINANCE, VERTICAL_GAP_MIN } from '../../routing/constants.js'
import { bezierAt, curvePoints, geometryEntersObstacles, type Obstacle, type RouteGeometry, SIDES, sideMid } from '../../routing/geometry.js'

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

/** Length of the curve between the two side midpoints, or Infinity when a sample other than its ends is blocked. */
function curveCost(a: Rect, b: Rect, pair: SidePair, obstacles: readonly Obstacle[], sourceAnchor?: Point, targetAnchor?: Point, queryObstacles?: (geometry: RouteGeometry) => readonly Obstacle[]): number {
  const [p0, p1, p2, p3] = curvePoints(sourceAnchor ?? sideMid(a, pair.source), pair.source, targetAnchor ?? sideMid(b, pair.target), pair.target)
  const geometry: RouteGeometry = { start: p0, segments: [{ type: 'C', control1: p1, control2: p2, to: p3 }] }
  if (geometryEntersObstacles(geometry, queryObstacles?.(geometry) ?? obstacles)) return Infinity
  let length = 0
  let prev = p0
  for (let i = 1; i <= CURVE_SAMPLES; i++) {
    const p = bezierAt(p0, p1, p2, p3, i / CURVE_SAMPLES)
    length += Math.hypot(p.x - prev.x, p.y - prev.y)
    prev = p
  }
  return length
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
): CurveChoice | null {
  const preferred = preferredSides(a, b)
  if (
    (sourcePort === undefined || preferred.source === sourcePort) &&
    (targetPort === undefined || preferred.target === targetPort) &&
    curveCost(a, b, preferred, obstacles, sourceAnchor, targetAnchor, queryObstacles) < Infinity
  ) return { ...preferred, clear: true }
  const gapUp = a.y - (b.y + b.h)
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const loopBack = gapUp > VERTICAL_GAP_MIN && gapX < SAME_COLUMN_GAP
  if (sourcePort === undefined && targetPort === undefined && loopBack) return null
  const clear = shortestCurve(a, b, obstacles, sourcePort, targetPort, sourceAnchor, targetAnchor, queryObstacles)
  if (clear) return { ...clear, clear: true }
  const shortest = shortestCurve(a, b, [], sourcePort, targetPort, sourceAnchor, targetAnchor) ?? {
    source: sourcePort ?? preferred.source,
    target: targetPort ?? preferred.target,
  }
  return { ...shortest, clear: false }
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
): SidePair | null {
  let best: SidePair | null = null
  let bestCost = Infinity
  for (const source of SIDES) {
    if (sourcePort !== undefined && source !== sourcePort) continue
    for (const target of SIDES) {
      if (targetPort !== undefined && target !== targetPort) continue
      const cost = curveCost(a, b, { source, target }, obstacles, sourceAnchor, targetAnchor, queryObstacles)
      if (cost < bestCost) {
        best = { source, target }
        bestCost = cost
      }
    }
  }
  return best
}
