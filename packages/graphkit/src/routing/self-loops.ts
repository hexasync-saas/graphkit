import type { Point, Rect, Side } from './types.js'
import { SELF_LOOP_CORNER_OFFSET, SELF_LOOP_LABEL, SELF_LOOP_REACH } from './constants.js'
import { bezierAt, outward, type PathSegment, type RouteGeometry } from './geometry.js'
import { curvedEnd, spreadPoint } from './shapes.js'

export type Corner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

/** The order a self-loop tries its box's corners in (G10); a self-loop with none clear keeps the first. */
export const CORNERS: readonly Corner[] = ['top-right', 'top-left', 'bottom-right', 'bottom-left']

/**
 * On a corner whose vertical side is a point or an arc, the loop's ends sit on the horizontal side's flat stretch, this
 * far in from where that stretch ends: the target nearer, the source further (story 4.1, I2, probe R2-Y).
 */
const FLAT_LOOP_TARGET = 6
const FLAT_LOOP_SOURCE = 38
/** That loop's label sits this far beyond its apex: within today's ~26 px from loop to label (R2-Y-7). */
const FLAT_LOOP_LABEL_GAP = 24

export interface SelfLoop {
  sourceSide: Side
  targetSide: Side
  source: Point
  target: Point
  geometry: RouteGeometry
  label: Point
}

/**
 * A self-loop at one corner of its box (G9): it leaves the corner's vertical side and re-enters its horizontal side,
 * both endpoints close to the corner so the loop stays outside the box. The label sits beyond the corner, past the loop.
 * On a corner whose vertical side is a point or an arc (a stadium's or a hexagon's ends, a delay's right end), whose
 * corner area is empty, both ends are on the horizontal side's flat stretch instead (story 4.1, I2), so the loop clears
 * the box at every I8 size (R2-Y-1) and no end floats beside the outline.
 */
export function selfLoop(r: Rect, corner: Corner, sourcePort?: Side, targetPort?: Side, sourceAnchor?: Point, targetAnchor?: Point): SelfLoop {
  const dx = corner.endsWith('right') ? 1 : -1
  const dy = corner.startsWith('bottom') ? 1 : -1
  const cx = dx > 0 ? r.x + r.w : r.x
  const cy = dy > 0 ? r.y + r.h : r.y
  const vertical: 'left' | 'right' = dx > 0 ? 'right' : 'left'
  const horizontal: Side = dy > 0 ? 'bottom' : 'top'
  if (sourcePort !== undefined || targetPort !== undefined || sourceAnchor || targetAnchor || r.shape === 'diamond' || r.shape === 'ellipse') {
    return outlineLoop(r, corner, sourcePort ?? vertical, targetPort ?? horizontal, sourceAnchor, targetAnchor)
  }
  const end = curvedEnd(r, vertical)
  if (end !== null) return flatLoop(r, cx, cy, dx, end, curvedEnd(r, dx > 0 ? 'left' : 'right') ?? 0, horizontal)
  // A small box keeps both endpoints on their sides.
  const d = Math.min(SELF_LOOP_CORNER_OFFSET, r.w / 2, r.h / 2)
  const sourceSide: Side = vertical
  const targetSide: Side = horizontal
  const source = { x: cx, y: cy - dy * d }
  const target = { x: cx - dx * d, y: cy }
  const geometry: RouteGeometry = {
    start: source,
    segments: [
      {
        type: 'C',
        control1: outward(source, sourceSide, SELF_LOOP_REACH),
        control2: outward(target, targetSide, SELF_LOOP_REACH),
        to: target,
      },
    ],
  }
  const reach = SELF_LOOP_REACH * SELF_LOOP_LABEL
  return { sourceSide, targetSide, source, target, geometry, label: { x: cx + dx * reach, y: cy + dy * reach } }
}

/**
 * The loop of a corner whose vertical side is a point or an arc: both ends on `side`, `end` px in from the corner being
 * where its flat stretch starts and `other` px in from the far corner where it ends. A short flat stretch keeps both
 * ends on it.
 */
function flatLoop(r: Rect, cx: number, cy: number, dx: number, end: number, other: number, side: Side): SelfLoop {
  const far = r.w - other
  const source = { x: cx - dx * Math.min(end + FLAT_LOOP_SOURCE, far), y: cy }
  const target = { x: cx - dx * Math.min(end + FLAT_LOOP_TARGET, far), y: cy }
  const control1 = outward(source, side, SELF_LOOP_REACH)
  const control2 = outward(target, side, SELF_LOOP_REACH)
  const geometry: RouteGeometry = { start: source, segments: [{ type: 'C', control1, control2, to: target }] }
  const label = outward(bezierAt(source, control1, control2, target, 0.5), side, FLAT_LOOP_LABEL_GAP)
  return { sourceSide: side, targetSide: side, source, target, geometry, label }
}

const CLOCKWISE: readonly Side[] = ['top', 'right', 'bottom', 'left']

function loopExit(r: Rect, p: Point, side: Side, reach: number): Point {
  switch (side) {
    case 'top': return { x: p.x, y: r.y - reach }
    case 'bottom': return { x: p.x, y: r.y + r.h + reach }
    case 'left': return { x: r.x - reach, y: p.y }
    case 'right': return { x: r.x + r.w + reach, y: p.y }
  }
}

/** Pinned loops follow the outside perimeter, even when their sides oppose or have no flat outline stretch. */
function outlineLoop(r: Rect, corner: Corner, sourceSide: Side, targetSide: Side, sourceAnchor?: Point, targetAnchor?: Point): SelfLoop {
  const ordinal = CORNERS.indexOf(corner)
  const reach = SELF_LOOP_REACH + ordinal * SELF_LOOP_CORNER_OFFSET
  const length = sourceSide === 'top' || sourceSide === 'bottom' ? r.w : r.h
  const lo = length > 0 ? 0.5 - Math.min(SELF_LOOP_CORNER_OFFSET, length / 4) / length : 0.5
  const source = sourceAnchor ?? spreadPoint(r, sourceSide, 0, sourceSide === targetSide ? 2 : 1, lo)
  const target = targetAnchor ?? spreadPoint(r, targetSide, 1, sourceSide === targetSide ? 2 : 1, lo)
  const from = loopExit(r, source, sourceSide, reach)
  const to = loopExit(r, target, targetSide, reach)
  const segments: PathSegment[] = [{ type: 'L', to: from }]
  if (sourceSide === targetSide && source.x === target.x && source.y === target.y) {
    const lateral = corner.endsWith('right') ? reach : -reach
    const offset = sourceSide === 'top' || sourceSide === 'bottom' ? { x: from.x + lateral, y: from.y } : { x: from.x, y: from.y + lateral }
    segments.push({ type: 'L', to: offset }, { type: 'L', to: outward(offset, sourceSide, reach) }, { type: 'L', to: outward(to, targetSide, reach) }, { type: 'L', to }, { type: 'L', to: target })
    return { sourceSide, targetSide, source, target, geometry: { start: source, segments }, label: outward(offset, sourceSide, SELF_LOOP_REACH * SELF_LOOP_LABEL) }
  }
  const clockwise = corner === 'bottom-right' || corner === 'top-left'
  let side = CLOCKWISE.indexOf(sourceSide)
  const end = CLOCKWISE.indexOf(targetSide)
  while (side !== end) {
    const next = (side + (clockwise ? 1 : 3)) % 4
    const horizontal = CLOCKWISE[side] === 'top' || CLOCKWISE[side] === 'bottom' ? CLOCKWISE[side] : CLOCKWISE[next]
    const vertical = CLOCKWISE[side] === 'left' || CLOCKWISE[side] === 'right' ? CLOCKWISE[side] : CLOCKWISE[next]
    segments.push({
      type: 'L',
      to: { x: vertical === 'right' ? r.x + r.w + reach : r.x - reach, y: horizontal === 'bottom' ? r.y + r.h + reach : r.y - reach },
    })
    side = next
  }
  segments.push({ type: 'L', to }, { type: 'L', to: target })
  return {
    sourceSide, targetSide, source, target,
    geometry: { start: source, segments },
    label: outward({
      x: (from.x + segments[1]!.to.x) / 2,
      y: (from.y + segments[1]!.to.y) / 2,
    }, sourceSide, SELF_LOOP_REACH * SELF_LOOP_LABEL),
  }
}
