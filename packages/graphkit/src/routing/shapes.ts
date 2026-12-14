import type { NodeShape, Point, Rect, Side } from './types.js'
import { pointOnSide } from './geometry.js'

// Flowchart shapes (story 4.1, PRD §8 I1–I5): where an arrow may meet each side of a node's outline, and the outline
// itself. Every shape touches each box side at that side's midpoint (I2), so side choice and lanes, which read
// `sideMid`, are unchanged; only the spread along a side is. One endpoint on a hexagon's pointed side meets the tip;
// two or more spread along its two slanted edges (PRD §8 M1, story 4.4). Pure: no DOM.

/** Depth of a hexagon's left and right points, in px (I3). */
export const HEXAGON_POINT = 28
/** Width of a subroutine's side bands, in px (I5). */
export const SUBROUTINE_BAND = 11

/** Endpoints keep this far from where a flat stretch of a side ends (I2). */
const FLAT_MARGIN = 6
/** A curved end (a stadium's, a delay's right) spreads its endpoints over this middle fraction of the side (I2). */
const ARC_SPAN = 0.3
/**
 * A delay's right content padding: the end radius at I8's tallest card (116 / 2) plus 4. A constant, because padding
 * that followed the height would let the text width depend on the height the text wrapping decides (R2-Y-4).
 */
const DELAY_PADDING = 116 / 2 + 4

/** The end radius of a stadium or a delay; `spreadPoint` and `shapeOutline` both read it (R1-A-S2). */
const endRadius = (w: number, h: number) => Math.min(w, h) / 2

/** A hexagon's point depth in a box: never more than half the width. */
const hexagonPoint = (w: number, point = HEXAGON_POINT) => Math.min(point, w / 2)

/**
 * How far a left or right end reaches in from the box when that side is a point or an arc, so its corners are empty
 * (a hexagon's point depth, a stadium's or a delay's end radius); null when the side is straight. Self-loops read it.
 */
export function curvedEnd(r: Rect, side: 'left' | 'right'): number | null {
  switch (r.shape ?? 'rect') {
    case 'hexagon':
      return hexagonPoint(r.w)
    case 'stadium':
      return endRadius(r.w, r.h)
    case 'delay':
      return side === 'right' ? endRadius(r.w, r.h) : null
    default:
      return null
  }
}

/**
 * The stretch of a side where the outline lies on it, as px from the side's start (left or top), margins applied, and
 * whether the outline there is an arc an endpoint is moved in onto. A hexagon's pointed side spans the side minus the
 * flat-edge margin at each end, so its endpoints get a rectangle's heights and `spreadPoint` moves them in onto the
 * slants (PRD §8 M1).
 */
function stretchOf(shape: 'stadium' | 'hexagon' | 'delay', r: Rect, side: Side): { lo: number; hi: number; arc: boolean } {
  const horizontal = side === 'top' || side === 'bottom'
  const len = horizontal ? r.w : r.h
  const rad = endRadius(r.w, r.h)
  const arc = { lo: len / 2 - (ARC_SPAN * len) / 2, hi: len / 2 + (ARC_SPAN * len) / 2, arc: true }
  switch (shape) {
    case 'hexagon': {
      const p = hexagonPoint(r.w)
      return horizontal
        ? { lo: p + FLAT_MARGIN, hi: len - p - FLAT_MARGIN, arc: false }
        : { lo: FLAT_MARGIN, hi: len - FLAT_MARGIN, arc: false }
    }
    case 'stadium':
      return horizontal ? { lo: rad + FLAT_MARGIN, hi: len - rad - FLAT_MARGIN, arc: false } : arc
    case 'delay':
      // Flat up to the right end (its left side is a rectangle's, never asked here).
      return horizontal ? { lo: 0, hi: len - rad - FLAT_MARGIN, arc: false } : arc
  }
}

// Keep ordinary rounding while avoiding overflow or subnormal precision loss in the intermediate product.
function hexagonSlant(depth: number, distance: number, half: number): number {
  const product = depth * distance
  return Number.isFinite(depth) && Number.isFinite(distance) && Number.isFinite(half) && half > 0 &&
    (!Number.isFinite(product) || (Math.abs(product) < 2 ** -1022 && depth !== 0 && distance !== 0))
    ? depth * (distance / half)
    : product / half
}

/**
 * Endpoint `i` of `k` on a side, with today's spread inset `lo` (story 1.2 condition 6), kept to the stretch of the side
 * where the outline lies on it and, on a curved end, moved in along the side's normal onto the curve (I2, R1-A-N5). On
 * a hexagon's left or right, one endpoint is the tip and two or more are moved in onto the slants at their heights
 * (PRD §8 M1); an odd count puts its middle one on the tip.
 */
export function spreadPoint(r: Rect, side: Side, i: number, k: number, lo: number): Point {
  const shape = r.shape ?? 'rect'
  if (shape === 'rect' || shape === 'subroutine' || (shape === 'delay' && side === 'left')) {
    // Today's point by today's call, so a rectangle's side is bit-identical (R1-A-S1).
    return pointOnSide(r, side, k === 1 ? 0.5 : lo + ((1 - 2 * lo) * i) / (k - 1))
  }
  const horizontal = side === 'top' || side === 'bottom'
  if (shape === 'diamond' || shape === 'ellipse') {
    if (r.w <= 0 || r.h <= 0) return pointOnSide(r, side, 0.5)
    const f = Math.max(0, Math.min(1, k === 1 ? 0.5 : lo + ((1 - 2 * lo) * i) / (k - 1)))
    const axis = 2 * f - 1
    const reach = shape === 'diamond' ? 1 - Math.abs(axis) : Math.sqrt(Math.max(0, 1 - axis * axis))
    return horizontal
      ? { x: r.x + r.w * f, y: r.y + (r.h / 2) * (1 + (side === 'top' ? -reach : reach)) }
      : { x: r.x + (r.w / 2) * (1 + (side === 'left' ? -reach : reach)), y: r.y + r.h * f }
  }
  const len = horizontal ? r.w : r.h
  const s = stretchOf(shape, r, side)
  const a = Math.max(len * lo, s.lo)
  const b = Math.min(len * (1 - lo), s.hi)
  // A box too narrow for its points or ends plus the margin: every endpoint at the side's midpoint, which is on every
  // outline (R1-A-S2, R1-A-N1). A hexagon 12 px high or less keeps every left/right endpoint on its tip this way, and a
  // 0-high one never reaches the division below (M1).
  if (a > b) return pointOnSide(r, side, 0.5)
  const numerator = (b - a) * i
  // Divide first only when the usual product overflows for a valid index.
  const offset = !Number.isFinite(numerator) && Number.isFinite(i) && Number.isFinite(k) && k > 1 && i >= 0 && i <= k - 1
    ? (b - a) * (i / (k - 1))
    : numerator / (k - 1)
  const at = k === 1 ? Math.min(Math.max(len / 2, a), b) : a + offset
  if (horizontal) return { x: r.x + at, y: side === 'top' ? r.y : r.y + r.h }
  const x = side === 'left' ? r.x : r.x + r.w
  if (shape === 'hexagon') {
    // In along the side's normal onto the slant at that height: 0 at mid-height (the tip, also k = 1), the point depth
    // `p` at the flat edges (M1).
    const inset = hexagonSlant(hexagonPoint(r.w), Math.abs(at - len / 2), len / 2)
    return { x: side === 'left' ? x + inset : x - inset, y: r.y + at }
  }
  if (!s.arc) return { x, y: r.y + at }
  // Onto the arc, along the side's normal. On a w < h end the two quarter arcs are joined by a straight stretch of
  // the box side, where nothing moves (R2-Y-3).
  const rad = endRadius(r.w, r.h)
  const dy = Math.max(0, Math.abs(at - len / 2) - (len / 2 - rad))
  const square = rad * rad
  // Retain the original arithmetic for normal squares. For underflow or
  // overflow, normalize by the radius and rationalize the subtraction so a
  // small arc inset is not lost to cancellation.
  const ratio = rad ? Math.min(1, dy / rad) : 0
  const inset = square >= 2 ** -1022 && Number.isFinite(square) && ratio >= 1e-4
    ? rad - Math.sqrt(Math.max(0, square - dy * dy))
    : Math.min(rad, dy) * ratio / (1 + Math.sqrt((1 - ratio) * (1 + ratio)))
  return { x: side === 'left' ? x + inset : x - inset, y: r.y + at }
}

/**
 * Whether `p` lies inside `r`'s hexagon outline by more than `inset`: measured vertically from the flat top and bottom
 * and horizontally from the slants at `p`'s height (*author's call*, pre-impl QA R1-4.4-5). The drawn check after
 * spreading judges a route's own hexagon end by it (PRD §8 M2); every other check keeps the box. Not a package export.
 */
export function insideHexagon(r: Rect, p: Point, inset: number): boolean {
  const y = p.y - r.y
  // Checked first, so a 0-high box never reaches the division below.
  if (!(y > inset && y < r.h - inset)) return false
  const half = r.h / 2
  const slant = hexagonSlant(hexagonPoint(r.w), Math.abs(y - half), half) + inset
  const x = p.x - r.x
  return x > slant && x < r.w - slant
}

/** A route's own nonrectangular end, inset from its actual outline rather than its empty box corners. */
export function insideOutline(r: Rect, p: Point, inset: number): boolean {
  if (r.shape === 'hexagon') return insideHexagon(r, p, inset)
  const rx = r.w / 2 - inset
  const ry = r.h / 2 - inset
  if (rx <= 0 || ry <= 0) return false
  const x = Math.abs(p.x - r.x - r.w / 2) / rx
  const y = Math.abs(p.y - r.y - r.h / 2) / ry
  return r.shape === 'diamond' ? x + y < 1 : r.shape === 'ellipse' ? x * x + y * y < 1 : x < 1 && y < 1
}

/** Preserve flow coordinates: any rounding becomes visible at a sufficiently high zoom. */
const n = (v: number) => v

function roundedRect(x: number, y: number, w: number, h: number, c: number): string {
  const x1 = x + w
  const y1 = y + h
  const arc = (ex: number, ey: number) => `A${n(c)},${n(c)} 0 0 1 ${n(ex)},${n(ey)}`
  return (
    `M${n(x + c)},${n(y)} H${n(x1 - c)} ${arc(x1, y + c)} V${n(y1 - c)} ${arc(x1 - c, y1)} ` +
    `H${n(x + c)} ${arc(x, y1 - c)} V${n(y + c)} ${arc(x + c, y)} Z`
  )
}

/**
 * The outline as SVG path data in the box (`x`, `y` its top-left), drawn on the box's edges. A rounded rectangle for
 * `rect` and `subroutine` (`cornerRadius`), the pill, the hexagon with `point`-deep points (a parameter so a small
 * glyph can draw a readable one, R1-A-B3), the D, a diamond through the four side midpoints, or a true ellipse.
 * A stadium's or delay's end is two quarter arcs of the end radius, joined by a straight segment when w < h, so
 * no arc is too small for its chord and enlarged out of the box (R2-Y-3).
 */
export function shapeOutline(
  shape: NodeShape | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  cornerRadius: number,
  point: number = HEXAGON_POINT,
): string {
  const rad = endRadius(w, h)
  switch (shape ?? 'rect') {
    case 'diamond':
      return (
        `M${n(x + w / 2)},${n(y)} L${n(x + w)},${n(y + h / 2)} ` +
        `L${n(x + w / 2)},${n(y + h)} L${n(x)},${n(y + h / 2)} Z`
      )
    case 'ellipse':
      if (w === 0 || h === 0) return `M${n(x)},${n(y)} L${n(x + w)},${n(y + h)} Z`
      return (
        `M${n(x + w / 2)},${n(y)} A${n(w / 2)},${n(h / 2)} 0 1 1 ${n(x + w / 2)},${n(y + h)} ` +
        `A${n(w / 2)},${n(h / 2)} 0 1 1 ${n(x + w / 2)},${n(y)} Z`
      )
    case 'stadium':
      // A rounded rectangle whose corners are the end radius.
      return roundedRect(x, y, w, h, rad)
    case 'hexagon': {
      const p = hexagonPoint(w, point)
      return (
        `M${n(x + p)},${n(y)} H${n(x + w - p)} L${n(x + w)},${n(y + h / 2)} L${n(x + w - p)},${n(y + h)} ` +
        `H${n(x + p)} L${n(x)},${n(y + h / 2)} Z`
      )
    }
    case 'delay': {
      const arc = (ex: number, ey: number) => `A${n(rad)},${n(rad)} 0 0 1 ${n(ex)},${n(ey)}`
      return (
        `M${n(x)},${n(y)} H${n(x + w - rad)} ${arc(x + w, y + rad)} V${n(y + h - rad)} ${arc(x + w - rad, y + h)} ` +
        `H${n(x)} Z`
      )
    }
    default:
      return roundedRect(x, y, w, h, Math.max(0, Math.min(cornerRadius, w / 2, h / 2)))
  }
}

/**
 * A subroutine's two `band`-wide side bands, following the outline's rounded corners, and the two divider lines
 * between them and the body, as path data; both empty for other shapes. `band` is a parameter so the minimap can draw
 * wider bands (R1-A-B3). A band narrower than the corner radius rounds its corners by its own width.
 */
export function shapeBands(
  shape: NodeShape | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  cornerRadius: number,
  band: number = SUBROUTINE_BAND,
): { bands: string; dividers: string } {
  if (shape !== 'subroutine') return { bands: '', dividers: '' }
  const b = Math.min(band, w / 2)
  const c = Math.max(0, Math.min(cornerRadius, w / 2, h / 2, b))
  const x1 = x + w
  const y1 = y + h
  const arc = (sweep: 0 | 1, ex: number, ey: number) => `A${n(c)},${n(c)} 0 0 ${sweep} ${n(ex)},${n(ey)}`
  const left =
    `M${n(x + b)},${n(y)} H${n(x + c)} ${arc(0, x, y + c)} V${n(y1 - c)} ${arc(0, x + c, y1)} H${n(x + b)} Z`
  const right =
    `M${n(x1 - b)},${n(y)} H${n(x1 - c)} ${arc(1, x1, y + c)} V${n(y1 - c)} ${arc(1, x1 - c, y1)} H${n(x1 - b)} Z`
  return {
    bands: `${left} ${right}`,
    dividers: `M${n(x + b)},${n(y)} V${n(y1)} M${n(x1 - b)},${n(y)} V${n(y1)}`,
  }
}

/** The horizontal content padding `[left, right]` that keeps a card's rows inside its outline (R1-A-S6, I4, I5). */
export function shapePadding(shape: NodeShape | undefined, w: number, _h: number): [number, number] {
  switch (shape ?? 'rect') {
    case 'diamond': {
      const p = Math.min(w / 2, w / 4 + 4)
      return [p, p]
    }
    case 'ellipse': {
      const p = Math.min(w / 2, (w * (1 - Math.SQRT1_2)) / 2 + 4)
      return [p, p]
    }
    case 'hexagon': {
      const p = hexagonPoint(w) + 4
      return [p, p]
    }
    case 'subroutine':
      return [SUBROUTINE_BAND + 10, SUBROUTINE_BAND + 10]
    case 'stadium':
      return [18, 18]
    case 'delay':
      return [12, DELAY_PADDING]
    default:
      return [12, 12]
  }
}

/** Per-edge vertical inset from measured content height; base card padding is added by the renderer separately. */
export function shapeBlockPadding(shape: NodeShape | undefined, contentHeight: number): number {
  if (shape === 'diamond') return contentHeight / 2
  if (shape === 'ellipse') return (contentHeight * (Math.SQRT2 - 1)) / 2
  return 0
}

/**
 * The `[top, bottom]` padding a stadium card needs, beyond its own, to keep a centred content box inside the rounded
 * ends. The ends are arcs of radius min(width, height) / 2, so the space they take at the content's side edge depends
 * on the final height; this solves that height directly instead of measuring and padding again. `side` is the smaller
 * distance from the content to the outline's left or right, `top`/`bottom` the insets the card already has and
 * `minHeight` the height it never goes below. Content low enough to fit beside the ends needs no padding.
 */
export function stadiumBlockPadding(width: number, contentHeight: number, side: number, top: number, bottom: number, minHeight = 0): [number, number] {
  if (![width, contentHeight, side, top, bottom, minHeight].every(Number.isFinite) || contentHeight <= 0 || side <= 0 || side >= width / 2) return [0, 0]
  // The height an arc of radius r takes at `side`.
  const arc = (r: number) => (r <= side ? 0 : r - Math.sqrt(side * (2 * r - side)))
  const larger = Math.max(top, bottom)
  const smaller = Math.min(top, bottom)
  // Equal insets first: half the content reaches the arc, (r - side)² + (content / 2)² = r².
  let radius = contentHeight / 2 <= side ? contentHeight / 2 : (contentHeight * contentHeight / 4 + side * side) / (2 * side)
  if (radius - contentHeight / 2 < larger) {
    // The larger inset already clears the arc, so only the other one is solved; then neither.
    const fixed = contentHeight + larger
    radius = fixed / 2 <= side ? fixed / 2 : fixed + side - Math.sqrt(2 * fixed * side)
    if (2 * radius - fixed < smaller) radius = (fixed + smaller) / 2
  }
  const needed = arc(Math.min(width / 2, Math.max(radius, minHeight / 2)))
  return [Math.max(0, needed - top), Math.max(0, needed - bottom)]
}
