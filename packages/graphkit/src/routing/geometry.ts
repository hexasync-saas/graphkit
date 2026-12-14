import { routingWork } from './routing-work.js'
import { snapshotWorkflowEventData } from '../graph-value.js'
import type { Point, Rect, Side } from './types.js'
import {
  CONTROL_FACTOR,
  CONTROL_MAX,
  CONTROL_MIN,
  CURVE_SAMPLES,
  DRAWN_SAMPLE_SPACING,
  DRAWN_SAMPLES_MAX,
  END_INSET,
  OBSTACLE_MARGIN,
} from './constants.js'

export const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right']

const NORMAL: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/** One drawing command after the path's start point; `path` is built from these, so the two never disagree. */
export type PathSegment =
  | { type: 'L'; to: Point }
  | { type: 'Q'; control: Point; to: Point }
  | { type: 'C'; control1: Point; control2: Point; to: Point }

/** A route's drawn geometry: a start point and the segments that follow it. */
export interface RouteGeometry {
  start: Point
  segments: PathSegment[]
}

/** The point at fraction `f` along a side, measured left→right or top→bottom. */
export function pointOnSide(r: Rect, side: Side, f: number): Point {
  switch (side) {
    case 'top':
      return { x: r.x + r.w * f, y: r.y }
    case 'bottom':
      return { x: r.x + r.w * f, y: r.y + r.h }
    case 'left':
      return { x: r.x, y: r.y + r.h * f }
    case 'right':
      return { x: r.x + r.w, y: r.y + r.h * f }
  }
}

export function sideMid(r: Rect, side: Side): Point {
  return pointOnSide(r, side, 0.5)
}

export function outward(p: Point, side: Side, distance: number): Point {
  const n = NORMAL[side]
  return { x: p.x + n.x * distance, y: p.y + n.y * distance }
}

/** An open box a sample must stay out of. */
export interface Obstacle {
  x0: number
  y0: number
  x1: number
  y1: number
  /** Optional opt-in narrow-phase predicate; bounds remain conservative. */
  intersects?: (geometry: RouteGeometry) => boolean
}

/**
 * The obstacles for one edge: its own end boxes (the outlined ones) shrunk by the inset, plus the rest of each end's
 * envelope (`ownEnvelope`), and every other box's envelope grown by the margin.
 */
export function obstaclesFor(all: readonly Rect[], a: Rect, b: Rect): Obstacle[] {
  return all.flatMap((r) => {
    if (r.visual) {
      const region = r.id !== a.id && r.id !== b.id ? r.visual.clearance : r.visual.inner
      const box = region?.bounds
      if (!box || typeof region.intersects !== 'function' || ![box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(Number.isFinite) || box.width < 0 || box.height < 0) throw new TypeError('Invalid routing visual region.')
      const visual: Obstacle = { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height, intersects: geometry => { const result = region.intersects(snapshotWorkflowEventData(geometry)); if (typeof result !== 'boolean') throw new TypeError('Routing visual predicate must return a boolean.'); return result } }
      if (r.visual.extras) {
        const own = r.id === a.id || r.id === b.id;
        return [visual, ...r.visual.extras.map(extra => {
          const region = own ? extra.own : extra.clearance; const box = region?.bounds;
          if (!box || typeof region.intersects !== 'function' || ![box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(Number.isFinite) || box.width < 0 || box.height < 0) throw new TypeError('Invalid routing visual extra region.');
          return { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height, intersects: (geometry: RouteGeometry) => { const result = region.intersects(snapshotWorkflowEventData(geometry)); if (typeof result !== 'boolean') throw new TypeError('Routing visual predicate must return a boolean.'); return result; } };
        })];
      }
      if (r.id === a.id || r.id === b.id) return [visual, ...ownEnvelope(r)]
      // An explicit envelope may represent extra host visuals. Keep its old conservative protection.
      if (r.envelope) { const o = r.envelope; return [visual, { x0: o.x - OBSTACLE_MARGIN, y0: o.y - OBSTACLE_MARGIN, x1: o.x + o.w + OBSTACLE_MARGIN, y1: o.y + o.h + OBSTACLE_MARGIN }] }
      return [visual]
    }
    if (r.id !== a.id && r.id !== b.id) {
      const o = r.envelope ?? r
      return [{ x0: o.x - OBSTACLE_MARGIN, y0: o.y - OBSTACLE_MARGIN, x1: o.x + o.w + OBSTACLE_MARGIN, y1: o.y + o.h + OBSTACLE_MARGIN }]
    }
    return [{ x0: r.x + END_INSET, y0: r.y + END_INSET, x1: r.x + r.w - END_INSET, y1: r.y + r.h - END_INSET }, ...ownEnvelope(r)]
  })
}

/**
 * The part of an end's envelope beyond its outlined box (a collapsed group's gap and toggle beside its card), as
 * obstacles to the end's own edges: they attach to the outlined box and may not pass through the rest. Each strip
 * starts exactly at the box's side, so an attachment on that side is not inside it, and is grown by the margin on its
 * other sides, as any obstacle. None without an envelope.
 */
export function ownEnvelope(r: Rect): Obstacle[] {
  const e = r.envelope
  if (!e) return []
  const m = OBSTACLE_MARGIN
  const out: Obstacle[] = []
  if (e.x + e.w > r.x + r.w) out.push({ x0: r.x + r.w, y0: e.y - m, x1: e.x + e.w + m, y1: e.y + e.h + m })
  if (e.x < r.x) out.push({ x0: e.x - m, y0: e.y - m, x1: r.x, y1: e.y + e.h + m })
  if (e.y + e.h > r.y + r.h) out.push({ x0: e.x - m, y0: r.y + r.h, x1: e.x + e.w + m, y1: e.y + e.h + m })
  if (e.y < r.y) out.push({ x0: e.x - m, y0: e.y - m, x1: e.x + e.w + m, y1: r.y })
  return out
}

export function insideAny(p: Point, obstacles: readonly Obstacle[]): boolean {
  return obstacles.some((o) => p.x > o.x0 && p.x < o.x1 && p.y > o.y0 && p.y < o.y1 && (!o.intersects || o.intersects({ start: p, segments: [{ type: 'L', to: p }] })))
}

/** Evaluate a scalar Bézier without forming potentially overflowing polynomial coefficients. */
function scalarAt(points: readonly number[], t: number): number {
  const values = [...points]
  for (let length = values.length - 1; length > 0; length--) {
    for (let i = 0; i < length; i++) values[i] = values[i]! * (1 - t) + values[i + 1]! * t
  }
  return values[0]!
}

/** Split at derivative roots, so each interval is monotonic and contains at most one boundary crossing. */
function extrema(points: readonly number[]): number[] {
  if (points.length < 3) return []
  const scale = Math.max(...points.map(Math.abs)) || 1
  const values = points.map((value) => value / scale)
  if (values.length <= 4) {
    const d0 = values[1]! - values[0]!; const d1 = values[2]! - values[1]!
    if (values.length === 3) {
      const root = -d0 / (d1 - d0)
      return Number.isFinite(root) && root > 0 && root < 1 ? [root] : []
    }
    const d2 = values[3]! - values[2]!; const a = d0 - 2 * d1 + d2; const b = 2 * (d1 - d0); const c = d0
    if (a === 0) { const root = -c / b; return Number.isFinite(root) && root > 0 && root < 1 ? [root] : [] }
    const discriminant = b * b - 4 * a * c
    if (discriminant < 0) return []
    const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant))
    const roots = q === 0 ? [-b / (2 * a)] : [q / a, c / q]
    return roots.filter((root) => Number.isFinite(root) && root > 0 && root < 1).sort((x, y) => x - y)
  }
  const derivative = values.slice(1).map((value, index) => value - values[index]!)
  return crossings(derivative, 0).filter((root) => root > 0 && root < 1)
}

function crossings(points: readonly number[], boundary: number): number[] {
  const partitions = [0, ...extrema(points), 1]
  const roots: number[] = []
  for (let i = 1; i < partitions.length; i++) {
    let left = partitions[i - 1]!; let right = partitions[i]!
    let leftValue = scalarAt(points, left); const rightValue = scalarAt(points, right)
    if (leftValue === boundary) roots.push(left)
    if (rightValue === boundary) roots.push(right)
    if (!((leftValue < boundary && rightValue > boundary) || (leftValue > boundary && rightValue < boundary))) continue
    while (true) {
      const middle = left + (right - left) / 2
      if (middle === left || middle === right) break
      const value = scalarAt(points, middle)
      if (value === boundary) { left = middle; right = middle; break }
      if ((leftValue < boundary) === (value < boundary)) { left = middle; leftValue = value } else right = middle
    }
    roots.push(left + (right - left) / 2)
  }
  return roots
}

/** Exact Bézier restriction in parameter space via de Casteljau subdivision. */
function restrict(points: readonly number[], start: number, end: number): number[] {
  const split = (input: readonly number[], t: number): [number[], number[]] => {
    const level = [...input]; const left = [level[0]!]; const right = [level[level.length - 1]!]
    for (let length = level.length - 1; length > 0; length--) {
      for (let i = 0; i < length; i++) level[i] = level[i]! * (1 - t) + level[i + 1]! * t
      left.push(level[0]!); right.push(level[length - 1]!)
    }
    return [left, right.reverse()]
  }
  if (start === 0 && end === 1) return [...points]
  const left = split(points, end)[0]
  return start === 0 ? left : split(left, start / end)[1]
}

/** True when any line, quadratic or cubic segment enters an obstacle's open interior. */
export function geometryEntersObstacles(geometry: RouteGeometry, obstacles: readonly Obstacle[]): boolean {
  if (routingWork.current) routingWork.current.exactTests += obstacles.length
  let from = geometry.start
  for (const segment of geometry.segments) {
    const polygon = segment.type === 'L' ? [from, segment.to] : segment.type === 'Q' ? [from, segment.control, segment.to] : [from, segment.control1, segment.control2, segment.to]
    const xs = polygon.map((point) => point.x); const ys = polygon.map((point) => point.y)
    const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys)
    for (const obstacle of obstacles) {
      if (obstacle.x0 >= obstacle.x1 || obstacle.y0 >= obstacle.y1 || maxX <= obstacle.x0 || minX >= obstacle.x1 || maxY <= obstacle.y0 || minY >= obstacle.y1) continue
      if (obstacle.intersects) { if (obstacle.intersects({ start: from, segments: [segment] })) return true; continue }
      const cuts = [0, 1, ...crossings(xs, obstacle.x0), ...crossings(xs, obstacle.x1), ...crossings(ys, obstacle.y0), ...crossings(ys, obstacle.y1)].sort((a, b) => a - b)
      for (let i = 1; i < cuts.length; i++) {
        if (cuts[i] === cuts[i - 1]) continue
        const t = cuts[i - 1]! + (cuts[i]! - cuts[i - 1]!) / 2
        const x = scalarAt(xs, t); const y = scalarAt(ys, t)
        if (x > obstacle.x0 && x < obstacle.x1 && y > obstacle.y0 && y < obstacle.y1) return true
      }
    }
    from = segment.to
  }
  return false
}

/** A convex region is the intersection of strict positive linear half-planes. */
export function geometryEntersHalfPlanes(geometry: RouteGeometry, planes: readonly ((point: Point) => number)[]): boolean {
  let from = geometry.start
  for (const segment of geometry.segments) {
    const polygon = segment.type === 'L' ? [from, segment.to] : segment.type === 'Q' ? [from, segment.control, segment.to] : [from, segment.control1, segment.control2, segment.to]
    const values = planes.map((plane) => polygon.map(plane))
    if (values.some((plane) => plane.every((value) => value <= 0))) { from = segment.to; continue }
    // Extreme finite coordinates can overflow a half-plane calculation; do not declare it clear.
    if (values.some((plane) => plane.some((value) => !Number.isFinite(value)))) return true
    const cuts = [0, 1, ...values.flatMap((plane) => crossings(plane, 0))].sort((a, b) => a - b)
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i] === cuts[i - 1]) continue
      const t = cuts[i - 1]! + (cuts[i]! - cuts[i - 1]!) / 2
      if (values.every((plane) => scalarAt(plane, t) > 0)) return true
    }
    from = segment.to
  }
  return false
}

/** True when the geometry enters an open ellipse; squared Bézier coordinates form a degree-six Bernstein polynomial. */
export function geometryEntersEllipse(geometry: RouteGeometry, center: Point, rx: number, ry: number): boolean {
  if (!(rx > 0 && ry > 0)) return false
  let from = geometry.start
  for (const segment of geometry.segments) {
    const polygon = segment.type === 'L' ? [from, segment.to] : segment.type === 'Q' ? [from, segment.control, segment.to] : [from, segment.control1, segment.control2, segment.to]
    const xs = polygon.map((point) => point.x); const ys = polygon.map((point) => point.y)
    const left = center.x - rx; const right = center.x + rx; const top = center.y - ry; const bottom = center.y + ry
    const inside = (t: number) => {
      const x = (scalarAt(xs, t) - center.x) / rx; const y = (scalarAt(ys, t) - center.y) / ry
      return x * x + y * y < 1
    }
    // If radius is smaller than the center's floating-point spacing, both represented bounds coincide.
    // A crossing of the center with the other coordinate strictly inside is still an intersection.
    if (left === right && crossings(xs, center.x).some((t) => scalarAt(ys, t) > top && scalarAt(ys, t) < bottom)) return true
    if (top === bottom && crossings(ys, center.y).some((t) => scalarAt(xs, t) > left && scalarAt(xs, t) < right)) return true
    const bounds = [0, 1, ...crossings(xs, left), ...crossings(xs, right), ...crossings(ys, top), ...crossings(ys, bottom)].sort((a, b) => a - b)
    // A crossing may collapse to one representable parameter for a tiny ellipse on a very long segment.
    if (bounds.some(inside)) return true
    const degree = polygon.length - 1; const choose = (n: number, k: number) => {
      let result = 1
      for (let i = 1; i <= k; i++) result = result * (n - i + 1) / i
      return result
    }
    for (let interval = 1; interval < bounds.length; interval++) {
      const start = bounds[interval - 1]!; const end = bounds[interval]!
      if (start === end) continue
      const middle = start + (end - start) / 2
      const mx = scalarAt(xs, middle); const my = scalarAt(ys, middle)
      if (!(mx > left && mx < right && my > top && my < bottom)) continue
      const localX = restrict(xs, start, end).map((value) => (value - center.x) / rx)
      const localY = restrict(ys, start, end).map((value) => (value - center.y) / ry)
      const scale = Math.max(1, ...localX.map(Math.abs), ...localY.map(Math.abs))
      // Overflow in normalized control points makes the exact sign indeterminate; do not report a clear route.
      if (!Number.isFinite(scale)) return true
      const normalizedX = localX.map((value) => value / scale); const normalizedY = localY.map((value) => value / scale)
      const coefficients = Array.from({ length: 2 * degree + 1 }, (_, k) => {
        let sum = 0
        for (let i = Math.max(0, k - degree); i <= Math.min(degree, k); i++) {
          const j = k - i; const weight = choose(degree, i) * choose(degree, j) / choose(2 * degree, k)
          sum += weight * (normalizedX[i]! * normalizedX[j]! + normalizedY[i]! * normalizedY[j]!)
        }
        return 1 / scale / scale - sum
      })
      if (!coefficients.some((value) => value > 0)) continue
      const cuts = [0, 1, ...crossings(coefficients, 0)].sort((a, b) => a - b)
      for (let i = 1; i < cuts.length; i++) {
        if (cuts[i] === cuts[i - 1]) continue
        const t = cuts[i - 1]! + (cuts[i]! - cuts[i - 1]!) / 2
        const x = scalarAt(localX, t); const y = scalarAt(localY, t)
        if (x * x + y * y < 1) return true
      }
    }
    from = segment.to
  }
  return false
}

/** Cubic control points that leave `s` and enter `t` along their sides' outward normals (PRD §5.1). */
export function curvePoints(s: Point, sSide: Side, t: Point, tSide: Side): [Point, Point, Point, Point] {
  const c = Math.min(CONTROL_MAX, Math.max(CONTROL_MIN, Math.hypot(t.x - s.x, t.y - s.y) * CONTROL_FACTOR))
  return [s, outward(s, sSide, c), outward(t, tSide, c), t]
}

export function bezierAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y }
}

function quadAt(p0: Point, c: Point, p1: Point, t: number): Point {
  const u = 1 - t
  return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y }
}

function pointAt(from: Point, seg: PathSegment, t: number): Point {
  if (seg.type === 'L') return { x: from.x + (seg.to.x - from.x) * t, y: from.y + (seg.to.y - from.y) * t }
  if (seg.type === 'Q') return quadAt(from, seg.control, seg.to, t)
  return bezierAt(from, seg.control1, seg.control2, seg.to, t)
}

function sample(g: RouteGeometry, count: (from: Point, seg: PathSegment) => number): Point[] {
  const points = [g.start]
  let from = g.start
  for (const seg of g.segments) {
    const n = count(from, seg)
    for (let i = 1; i <= n; i++) points.push(pointAt(from, seg, i / n))
    from = seg.to
  }
  return points
}

/** Points along the drawn geometry: its start, then `perSegment` points per segment, each ending on its end point. */
export function sampleGeometry(g: RouteGeometry, perSegment: number = CURVE_SAMPLES): Point[] {
  return sample(g, () => perSegment)
}

/**
 * The drawn check's sample count for one segment (G11). A degree-k Bézier moves at most k × its longest
 * control-polygon leg per unit of parameter, so ⌈k · leg / spacing⌉ even steps keep consecutive samples within the
 * spacing; a count from the segment's length does not (story 2.2 QA P2: 12 px gaps). At least 1, at most the cap.
 */
export function drawnSampleCount(from: Point, seg: PathSegment): number {
  const polygon =
    seg.type === 'L' ? [from, seg.to] : seg.type === 'Q' ? [from, seg.control, seg.to] : [from, seg.control1, seg.control2, seg.to]
  let longest = 0
  for (let i = 1; i < polygon.length; i++) {
    longest = Math.max(longest, Math.hypot(polygon[i]!.x - polygon[i - 1]!.x, polygon[i]!.y - polygon[i - 1]!.y))
  }
  const degree = polygon.length - 1
  return Math.min(DRAWN_SAMPLES_MAX, Math.max(1, Math.ceil((degree * longest) / DRAWN_SAMPLE_SPACING)))
}

/** Points along the drawn geometry for the drawn check: its start, then `drawnSampleCount` points per segment. */
export function drawnSamples(g: RouteGeometry): Point[] {
  return sample(g, drawnSampleCount)
}

const pt = (p: Point) => `${p.x},${p.y}`

export function pathOf(g: RouteGeometry): string {
  let d = `M${pt(g.start)}`
  for (const seg of g.segments) {
    if (seg.type === 'L') d += ` L${pt(seg.to)}`
    else if (seg.type === 'Q') d += ` Q${pt(seg.control)} ${pt(seg.to)}`
    else d += ` C${pt(seg.control1)} ${pt(seg.control2)} ${pt(seg.to)}`
  }
  return d
}

/** @internal Polynomial helpers shared by bounded geometry predicates. */
export { scalarAt as evaluateBezierScalar, crossings as bezierScalarCrossings, restrict as restrictBezierScalar }
