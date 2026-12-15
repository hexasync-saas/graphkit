import { expect, test } from 'vitest'
import type { NodeShape, Point, Rect, Side } from './types.js'
import { END_INSET, SPREAD_INSET, SPREAD_INSET_WIDE, SPREAD_WIDE_ABOVE } from './constants.js'
import { pointOnSide } from './geometry.js'
import { HEXAGON_POINT, insideHexagon, shapeBlockPadding, shapeOutline, shapePadding, spreadPoint, stadiumBlockPadding } from './shapes.js'

// Story 4.1 Tests: conditions 1–5, one test each. Each names, in its comment, the bad implementation it catches.
// Boxes sit off the origin so an offset forgotten in either function shows.

const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right']
const box = (shape: NodeShape | undefined, x: number, y: number, w: number, h: number): Rect => ({ id: 'n', x, y, w, h, shape })

/** Today's spread inset for k endpoints on a side (route-edges `spread`). */
const insetFor = (k: number) => (k > SPREAD_WIDE_ABOVE ? SPREAD_INSET_WIDE : SPREAD_INSET)

/** Every endpoint `spreadPoint` gives on a side for k = 1…6, as [k, points]. */
function spreadAll(r: Rect, side: Side): [number, Point[]][] {
  const out: [number, Point[]][] = []
  for (let k = 1; k <= 6; k++) out.push([k, Array.from({ length: k }, (_, i) => spreadPoint(r, side, i, k, insetFor(k)))])
  return out
}

// Catches: `spreadPoint` re-deriving today's arithmetic for a rectangle instead of calling `pointOnSide` (the spike's
// formula differs in 172 of 539 float cases, R1-A-S1); a subroutine or an absent shape given margins or kept off the
// rounded corners.
test('4.1 c1: a rect, a subroutine and an absent shape give exactly pointOnSide at today’s f', () => {
  for (const shape of ['rect', 'subroutine', undefined] as const) {
    for (const r of [box(shape, 13.37, 7.1, 248, 84), box(shape, -0.3, 1e-3, 280.5, 116.25), box(shape, 0.1, 0.2, 40, 84)]) {
      for (const side of SIDES) {
        for (let k = 1; k <= 6; k++) {
          const lo = insetFor(k)
          for (let i = 0; i < k; i++) {
            const want = pointOnSide(r, side, k === 1 ? 0.5 : lo + ((1 - 2 * lo) * i) / (k - 1))
            const got = spreadPoint(r, side, i, k, lo)
            expect(got.x).toBe(want.x)
            expect(got.y).toBe(want.y)
          }
        }
      }
    }
  }
})

// Catches: top/bottom endpoints reaching past the flat edge (a stretch without the point depth or the 6 px margin:
// k = 5, 6 reach x + 24.8); a collapsed stretch left empty, inverted or clamped to one end instead of the side's
// midpoint. Its left/right are story 4.4's (4.4 c1–c3 below).
test('4.1 c2: a hexagon spreads top/bottom along its flat edge and collapses to the midpoint', () => {
  const r = box('hexagon', 100, 50, 248, 84)
  for (const side of ['top', 'bottom'] as const) {
    const y = side === 'top' ? r.y : r.y + r.h
    for (const [k, points] of spreadAll(r, side)) {
      for (const p of points) {
        expect(p.y).toBe(y)
        expect(p.x).toBeGreaterThanOrEqual(r.x + HEXAGON_POINT + 6)
        expect(p.x).toBeLessThanOrEqual(r.x + r.w - HEXAGON_POINT - 6)
      }
      if (k > 1) points.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThan(points[i]!.x))
    }
  }
  const narrow = box('hexagon', 100, 50, 40, 84)
  for (const side of ['top', 'bottom'] as const) {
    const mid = { x: narrow.x + 20, y: side === 'top' ? narrow.y : narrow.y + narrow.h }
    for (const [, points] of spreadAll(narrow, side)) for (const p of points) expect(p).toEqual(mid)
  }
})

// Catches: an arc point left on the box side (not moved in onto the curve); one moved along the curve's normal or by
// the wrong radius; left/right spread over the whole side instead of its middle 30 %; top/bottom endpoints reaching
// the end arcs or the last 6 px of the flat edge.
test('4.1 c3: a stadium keeps top/bottom on the flat edge and left/right on the end arc, within its middle 30 %', () => {
  for (const r of [box('stadium', 100, 50, 248, 84), box('stadium', 100, 50, 112, 42)]) {
    const rad = Math.min(r.w, r.h) / 2
    for (const side of ['top', 'bottom'] as const) {
      for (const [, points] of spreadAll(r, side)) {
        for (const p of points) {
          expect(p.y).toBe(side === 'top' ? r.y : r.y + r.h)
          expect(p.x).toBeGreaterThanOrEqual(r.x + rad + 6)
          expect(p.x).toBeLessThanOrEqual(r.x + r.w - rad - 6)
        }
      }
    }
    for (const side of ['left', 'right'] as const) {
      const centre = { x: side === 'left' ? r.x + rad : r.x + r.w - rad, y: r.y + r.h / 2 }
      for (const [, points] of spreadAll(r, side)) {
        for (const p of points) {
          expect(Math.abs(Math.hypot(p.x - centre.x, p.y - centre.y) - rad)).toBeLessThanOrEqual(0.01)
          expect(Math.abs(p.y - centre.y)).toBeLessThanOrEqual(0.15 * r.h + 1e-9)
        }
      }
    }
  }
})

// Catches: a delay treated as symmetric (its left side curved, or its top/bottom kept 6 px off the left corner too);
// its right end not moved onto the arc; top/bottom endpoints spread onto the right end.
test('4.1 c4: a delay is a stadium on the right, a rectangle on the left, and flat up to its right end', () => {
  const r = box('delay', 100, 50, 248, 84)
  const rad = 42
  const centre = { x: r.x + r.w - rad, y: r.y + r.h / 2 }
  for (const [, points] of spreadAll(r, 'right')) {
    for (const p of points) {
      expect(Math.abs(Math.hypot(p.x - centre.x, p.y - centre.y) - rad)).toBeLessThanOrEqual(0.01)
      expect(Math.abs(p.y - centre.y)).toBeLessThanOrEqual(0.15 * r.h + 1e-9)
    }
  }
  for (const [k, points] of spreadAll(r, 'left')) {
    const lo = insetFor(k)
    points.forEach((p, i) => expect(p).toEqual(pointOnSide(r, 'left', k === 1 ? 0.5 : lo + ((1 - 2 * lo) * i) / (k - 1))))
  }
  for (const side of ['top', 'bottom'] as const) {
    for (const [, points] of spreadAll(r, side)) for (const p of points) expect(p.x).toBeLessThanOrEqual(r.x + r.w - rad - 6)
  }
})

// An outline as straight lines and arcs, read from `shapeOutline`'s path data (absolute M, H, V, L, A, Z only).
type Segment = { from: Point; to: Point; arc?: { r: number; ry: number; large: boolean; sweep: boolean } }

function segmentsOf(d: string): Segment[] {
  const tokens = d.match(/[MHVLAZ]|-?\d*\.?\d+(?:e-?\d+)?/g)!
  const out: Segment[] = []
  let at = 0
  const num = () => Number(tokens[at++])
  let cur: Point = { x: 0, y: 0 }
  let start = cur
  while (at < tokens.length) {
    const cmd = tokens[at++]
    let to: Point
    if (cmd === 'M') {
      cur = start = { x: num(), y: num() }
      continue
    } else if (cmd === 'H') to = { x: num(), y: cur.y }
    else if (cmd === 'V') to = { x: cur.x, y: num() }
    else if (cmd === 'L') to = { x: num(), y: num() }
    else if (cmd === 'Z') to = start
    else if (cmd === 'A') {
      const r = num()
      const ry = num()
      num() // x-axis rotation
      const large = num() === 1
      const sweep = num() === 1
      to = { x: num(), y: num() }
      out.push({ from: cur, to, arc: { r, ry, large, sweep } })
      cur = to
      continue
    } else throw new Error(`unexpected path command ${cmd}`)
    out.push({ from: cur, to })
    cur = to
  }
  return out
}

/** Points along an axis-aligned SVG elliptical arc, using normalized endpoint-to-centre conversion. */
function arcPoints(s: Segment, n = 2000): Point[] {
  const { r, ry, large, sweep } = s.arc!
  if (r === 0 || ry === 0) return [s.from, s.to]
  const half = Math.hypot((s.to.x - s.from.x) / r, (s.to.y - s.from.y) / ry) / 2
  if (half === 0) return [s.from]
  const u = { x: (s.to.x - s.from.x) / (2 * r * half), y: (s.to.y - s.from.y) / (2 * ry * half) }
  const h = Math.sqrt(Math.max(0, 1 - half * half)) * (large !== sweep ? 1 : -1)
  const c = { x: (s.from.x + s.to.x) / (2 * r) - u.y * h, y: (s.from.y + s.to.y) / (2 * ry) + u.x * h }
  const a0 = Math.atan2(s.from.y / ry - c.y, s.from.x / r - c.x)
  let delta = Math.atan2(s.to.y / ry - c.y, s.to.x / r - c.x) - a0
  if (sweep && delta < 0) delta += 2 * Math.PI
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  const rr = Math.max(1, half)
  return Array.from({ length: n + 1 }, (_, i) => ({ x: r * (c.x + rr * Math.cos(a0 + (delta * i) / n)), y: ry * (c.y + rr * Math.sin(a0 + (delta * i) / n)) }))
}

function distanceToSegment(p: Point, s: Segment): number {
  if (s.arc && s.arc.r > 0 && s.arc.ry > 0) return Math.min(...arcPoints(s).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
  const dx = s.to.x - s.from.x
  const dy = s.to.y - s.from.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - s.from.x) * dx + (p.y - s.from.y) * dy) / len2))
  return Math.hypot(p.x - (s.from.x + t * dx), p.y - (s.from.y + t * dy))
}

// Catches: `spreadPoint` and `shapeOutline` disagreeing on the hexagon's point depth or the end radius; a stadium or
// delay radius taken as h / 2 on a box narrower than it is tall (its arcs leave the box, or are too small for their
// chord and enlarged by the browser); a w < h end drawn as one arc, so endpoints on its straight stretch miss it.
test('4.1 c5: every spread endpoint of a stadium, hexagon and delay lies on its outline, also when w < h', () => {
  const sizes: [number, number][] = [
    [280, 84],
    [280, 116],
    [112, 42],
    [40, 84],
    [60, 120],
  ]
  for (const shape of ['stadium', 'hexagon', 'delay'] as const) {
    for (const [w, h] of sizes) {
      const r = box(shape, 100, 50, w, h)
      const segments = segmentsOf(shapeOutline(shape, r.x, r.y, w, h, 8))
      // The outline is well formed: inside its box, every arc of the end radius and no smaller than its chord needs.
      for (const s of segments) {
        for (const p of [s.from, s.to]) {
          expect(p.x).toBeGreaterThanOrEqual(r.x - 0.01)
          expect(p.x).toBeLessThanOrEqual(r.x + w + 0.01)
          expect(p.y).toBeGreaterThanOrEqual(r.y - 0.01)
          expect(p.y).toBeLessThanOrEqual(r.y + h + 0.01)
        }
        if (s.arc) {
          expect(Math.abs(s.arc.r - Math.min(w, h) / 2)).toBeLessThanOrEqual(0.01)
          expect(Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y)).toBeLessThanOrEqual(2 * s.arc.r + 0.01)
        }
      }
      for (const side of SIDES) {
        for (const [k, points] of spreadAll(r, side)) {
          for (const p of points) {
            const d = Math.min(...segments.map((s) => distanceToSegment(p, s)))
            expect(d, `${shape} ${w}x${h} ${side} k=${k} (${p.x}, ${p.y})`).toBeLessThanOrEqual(0.5)
          }
        }
      }
    }
  }
})

// Story 4.4 Tests: conditions 1–3 (one test) and 5. Each names, in its comment, the bad implementation it catches.

/** A hexagon's tip on `left` or `right`. */
const tipOf = (r: Rect, side: 'left' | 'right'): Point => ({ x: side === 'left' ? r.x : r.x + r.w, y: r.y + r.h / 2 })

// Catches: every endpoint left at the tip (today's bug); endpoints spread down the box side but not moved in onto the
// slant (floating in the empty corner); the slant depth taken as HEXAGON_POINT instead of min(28, w / 2) (the 40 × 84
// box); x moved the wrong way (out of the box); the order inverted (the lower slant taking the upper ends, so arrows
// cross at the node); a single arrow moved off the tip; no corner margin (the 280 × 42 box, k > 4: 0.1 · 42 = 4.2 < 6);
// a 0-high box dividing by zero.
test('4.4 c1–c3: a hexagon’s pointed side: one endpoint on the tip, more along the slants, a short box collapses', () => {
  const sizes: [number, number][] = [
    [248, 84],
    [280, 84],
    [280, 100],
    [280, 116],
    [280, 42],
    [40, 84],
  ]
  for (const [w, h] of sizes) {
    const r = box('hexagon', 100.5, 50.25, w, h)
    const p = Math.min(28, w / 2)
    const cy = r.y + h / 2
    for (const side of ['left', 'right'] as const) {
      const tip = tipOf(r, side)
      const depth = (y: number) => (p * Math.abs(y - cy)) / (h / 2)
      const slantX = (y: number) => (side === 'left' ? r.x + depth(y) : r.x + r.w - depth(y))
      for (const [k, points] of spreadAll(r, side)) {
        const at = `${w}x${h} ${side} k=${k}`
        // Condition 1: one arrow keeps the tip, exactly.
        if (k === 1) {
          expect(points[0], at).toEqual(tip)
          continue
        }
        // Condition 2.
        const m = Math.max(insetFor(k) * h, 6)
        points.forEach((q, i) => {
          expect(Math.abs(q.x - slantX(q.y)), `${at} i=${i} on the slant`).toBeLessThanOrEqual(1e-9)
          expect(q.y, `${at} i=${i} 6 px from the top`).toBeGreaterThanOrEqual(r.y + 6)
          expect(q.y, `${at} i=${i} 6 px from the bottom`).toBeLessThanOrEqual(r.y + h - 6)
          const want = r.y + m + ((h - 2 * m) * i) / (k - 1)
          expect(Math.abs(q.y - want), `${at} i=${i} evenly spaced`).toBeLessThanOrEqual(1e-9)
          if (i > 0) expect(q.y, `${at} i=${i} below i=${i - 1}`).toBeGreaterThan(points[i - 1]!.y)
        })
        if (k % 2 === 1) {
          const mid = points[(k - 1) / 2]!
          expect(Math.abs(mid.x - tip.x), `${at} middle on the tip`).toBeLessThanOrEqual(1e-9)
          expect(Math.abs(mid.y - tip.y), `${at} middle on the tip`).toBeLessThanOrEqual(1e-9)
        }
      }
    }
  }
  // Condition 3: 12 px high or less has no stretch; every endpoint is the side's midpoint, finite also at 0 high.
  for (const h of [10, 0]) {
    const r = box('hexagon', 100.5, 50.25, 280, h)
    for (const side of ['left', 'right'] as const) {
      for (const [k, points] of spreadAll(r, side)) {
        for (const q of points) {
          expect(Number.isFinite(q.x) && Number.isFinite(q.y), `280x${h} ${side} k=${k} finite`).toBe(true)
          expect(q, `280x${h} ${side} k=${k}`).toEqual(tipOf(r, side))
        }
      }
    }
  }
})

// Catches: the slant inset inverted (p · (1 − |y − cy| / cy), deepest at mid-height, F-4.4-1's defect: a point 12 px
// into the corner counts as inside, one 5 px in from the tip as outside); the box used instead of the outline (the corner point inside); no inset (the points 3 px inside
// the slant or below the top edge counted as entering).
test('4.4 c5: insideHexagon judges by the outline, inset horizontally from the slants, vertically from the flat edges', () => {
  const r = box('hexagon', 100, 50, 280, 84)
  const inside = (x: number, y: number) => insideHexagon(r, { x: r.x + x, y: r.y + y }, END_INSET)
  expect(inside(140, 42)).toBe(true) // the centre
  expect(inside(280 - 6, 10)).toBe(false) // an empty corner: inside the box, outside the outline
  // Where the inverted inset (deepest at mid-height) and the outline disagree most: deeper into the corner, and by the
  // tip. Condition 5's own points sit where the two agree or both say outside; the 12 px and 5 px points below catch
  // the inversion, the 3 px one a missing inset at the tip (P-4.4-2).
  expect(inside(280 - 12, 10)).toBe(false) // the outline is 21.33 px in at y = 10; the inverted one 6.67
  expect(inside(280 - 3, 42)).toBe(false) // 3 px in from the tip
  expect(inside(280 - 5, 42)).toBe(true) // 5 px in from the tip; the inverted one is 28 px in there
  // The right slant at mid-height of its upper half (y = 21) is at x = 280 − 28 · 21 / 42 = 266.
  expect(inside(266 - 3, 21)).toBe(false)
  expect(inside(266 - 5, 21)).toBe(true)
  // Below the top edge, horizontally in the middle.
  expect(inside(140, 3)).toBe(false)
  expect(inside(140, 5)).toBe(true)
})

test.each(['diamond', 'ellipse'] as const)('%s anchors meet its actual drawn contour at every side and spread count', (shape) => {
  for (const [w, h] of [[280, 160], [120, 120], [40, 120], [160, 40], [0, 84], [84, 0]]) {
    const r = box(shape, 13.37, -7.25, w!, h!)
    const segments = segmentsOf(shapeOutline(shape, r.x, r.y, r.w, r.h, 8))
    if (r.w > 0 && r.h > 0) {
      for (const segment of segments) {
        for (const p of segment.arc ? arcPoints(segment, 20) : [segment.from, segment.to]) {
          const x = Math.abs((p.x - r.x - r.w / 2) / (r.w / 2))
          const y = Math.abs((p.y - r.y - r.h / 2) / (r.h / 2))
          expect(shape === 'diamond' ? x + y : x * x + y * y).toBeCloseTo(1, 3)
        }
      }
    }
    for (const side of SIDES) {
      for (const [, points] of spreadAll(r, side)) {
        for (const p of points) {
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
          expect(Math.min(...segments.map((s) => distanceToSegment(p, s)))).toBeLessThanOrEqual(0.5)
          if (side === 'top') expect(p.y).toBeLessThanOrEqual(r.y + r.h / 2)
          if (side === 'bottom') expect(p.y).toBeGreaterThanOrEqual(r.y + r.h / 2)
          if (side === 'left') expect(p.x).toBeLessThanOrEqual(r.x + r.w / 2)
          if (side === 'right') expect(p.x).toBeGreaterThanOrEqual(r.x + r.w / 2)
        }
      }
    }
  }
})

test.each(['diamond', 'ellipse'] as const)('%s content insets keep the rich rectangular body inside the contour', (shape) => {
  const w = 280
  for (const contentHeight of [16, 64, 112]) {
    const h = contentHeight + 2 * shapeBlockPadding(shape, contentHeight)
    const [left, right] = shapePadding(shape, w, h)
    for (const x of [left, w - right]) {
      for (const y of [(h - contentHeight) / 2, (h + contentHeight) / 2]) {
        const nx = Math.abs((x - w / 2) / (w / 2))
        const ny = Math.abs((y - h / 2) / (h / 2))
        expect(shape === 'diamond' ? nx + ny : nx * nx + ny * ny).toBeLessThanOrEqual(1)
      }
    }
  }
  for (const width of [0, 1, 8]) {
    const padding = shapePadding(shape, width, 84)
    expect(padding.every((p) => p >= 0 && p <= width / 2)).toBe(true)
  }
})

test('ordinary shapes need no additional vertical content inset', () => {
  for (const shape of [undefined, 'rect', 'stadium', 'hexagon', 'delay', 'subroutine'] as const) {
    expect(shapeBlockPadding(shape, 112)).toBe(0)
  }
})
test.each(['stadium','delay'] as const)('keeps %s arc endpoints on the ellipse at extreme finite scales', shape => {
  for (const dimension of [1e-200,1e-160,1e200]) {
    const rect=box(shape,0,0,dimension,dimension);
    for (const index of [0,1]) {
      const p=spreadPoint(rect,'right',index,2,.1);
      expect(Number.isFinite(p.x)&&Number.isFinite(p.y)).toBe(true);
      const x=p.x/dimension-.5,y=p.y/dimension-.5;
      expect(x*x+y*y).toBeCloseTo(.25,12);
    }
  }
});


test.each(['stadium', 'delay'] as const)('%s handles interpolation overflow and small arc insets', shape => {
  const huge = box(shape, 0, 0, 1e308, 1e308)
  const point = spreadPoint(huge, 'right', 6, 20, 0.1)
  expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
  const x = point.x / 1e308 - 0.5
  const y = point.y / 1e308 - 0.5
  expect(x * x + y * y).toBeCloseTo(0.25, 12)
  // The left curved end of a stadium exposes the inset directly.
  if (shape === 'stadium') {
    const small = spreadPoint(box(shape, 0, 0, 1, 1), 'left', 5e9, 1e10, 0.1)
    const dy = Math.abs(small.y - 0.5)
    const ratio = dy / 0.5
    const expected = dy * ratio / (1 + Math.sqrt((1 - ratio) * (1 + ratio)))
    expect(expected).toBeGreaterThan(0)
    expect(small.x / expected).toBeCloseTo(1, 12)
  }
})

test('shape path rounding does not overflow finite large coordinates', () => {
  for (const shape of ['rect', 'stadium', 'delay', 'hexagon', 'ellipse', 'diamond', 'subroutine'] as const) {
    const path = shapeOutline(shape, 0, 0, 1e307, 1e307, 8)
    expect(path).not.toMatch(/Infinity|NaN/)
  }
})

test('hexagon slant calculations remain finite at extreme scales', () => {
  const rect = box('hexagon', 0, 0, 1e308, 1e308)
  const point = spreadPoint(rect, 'left', 0, 2, 0.1)
  expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
  expect(point.x).toBeCloseTo(22.4, 10)
  expect(insideHexagon(rect, { x: 5e307, y: 4e307 }, 0)).toBe(true)
  expect(insideHexagon(rect, { x: 1, y: 4e307 }, 0)).toBe(false)
})

test('hexagon containment retains precision when the intermediate product is subnormal', () => {
  const rect = box('hexagon', 0, 0, 2e-200, 2e-123)
  const y = 13e-124
  expect(insideHexagon(rect, { x: 4e-201, y }, 0)).toBe(true)
  expect(insideHexagon(rect, { x: 2e-201, y }, 0)).toBe(false)
})

test('shape paths retain subpixel geometry for arbitrary viewport zoom', () => {
  expect(shapeOutline('diamond', 0, 0, 0.004, 0.004, 0))
    .toBe('M0.002,0 L0.004,0.002 L0.002,0.004 L0,0.002 Z')
  expect(shapeOutline('diamond', 0, 0, 10.004, 10.004, 0))
    .toContain('10.004')
})

test('stadium block padding keeps a centred content box inside the rounded ends', () => {
  const corner = (w: number, h: number, x: number, y: number) => { const r = Math.min(w, h) / 2; const dx = Math.max(0, r - x); const dy = Math.max(0, r - y); return dx === 0 || dy === 0 || Math.hypot(dx, dy) <= r + 1e-6 }
  for (const w of [60, 112, 150, 240, 480]) for (const content of [1, 16, 40, 53, 90, 160, 400]) for (const side of [4, 18, 26, 40]) for (const [top, bottom] of [[0, 0], [8, 8], [20, 4], [0, 40], [60, 8]] as const) for (const floor of [0, 48, 300]) {
    if (side >= w / 2) { expect(stadiumBlockPadding(w, content, side, top, bottom, floor)).toEqual([0, 0]); continue }
    const [above, below] = stadiumBlockPadding(w, content, side, top, bottom, floor)
    expect(above).toBeGreaterThanOrEqual(0); expect(below).toBeGreaterThanOrEqual(0)
    const natural = content + top + above + bottom + below; const h = Math.max(natural, floor); const slack = (h - natural) / 2
    expect(corner(w, h, side, top + above + slack), `${w}/${content}/${side}/${top}/${bottom}/${floor} top`).toBe(true)
    expect(corner(w, h, side, bottom + below + slack), `${w}/${content}/${side}/${top}/${bottom}/${floor} bottom`).toBe(true)
  }
})

test('stadium block padding is zero for a short title and minimal for a long one', () => {
  expect(stadiumBlockPadding(240, 24, 26, 8, 8, 48)).toEqual([0, 0])
  expect(stadiumBlockPadding(240, 52, 26, 8, 8, 48)).toEqual([0, 0])
  const [above, below] = stadiumBlockPadding(240, 100, 26, 8, 8, 48)
  expect(above).toBeCloseTo((50 - 26) ** 2 / 52 - 8); expect(below).toBe(above)
  // A card taller than wide has caps of fixed radius, so the padding stops growing.
  expect(stadiumBlockPadding(150, 400, 26, 8, 8, 48)).toEqual(stadiumBlockPadding(150, 900, 26, 8, 8, 48))
  expect(stadiumBlockPadding(Number.NaN, 100, 26, 8, 8)).toEqual([0, 0])
})
