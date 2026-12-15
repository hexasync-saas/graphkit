import { expect, test, vi } from 'vitest'
import type { NodeShape, Point, Rect, Side } from './types.js'
import { drawnSampleCount, drawnSamples } from './geometry.js'
import {
  DRAWN_SAMPLE_SPACING,
  DRAWN_SAMPLES_MAX,
  END_INSET,
  LANE_BASE_OFFSET,
  LANE_SPACING,
  OBSTACLE_MARGIN,
  type PathSegment,
  type RoutableEdge,
  type Route,
  type RouteGeometry,
  routeEdges,
  sampleGeometry,
} from './index.js'
import { CORNERS, selfLoop } from './self-loops.js'
import { placeLanes } from './lanes.js'
import type * as Sides from './sides.js'
import { obstacleSets, routeEdgesFromSnapshot } from './route-edges.js'
import * as obstacleIndex from './obstacle-index.js'

test('public routing preserves accessor and Proxy inputs on the full-scan path', () => {
  const values: Rect[] = [{ id: 'a', x: 0, y: 0, w: 40, h: 40 }, { id: 'b', x: 180, y: 0, w: 40, h: 40 }, { id: 'obstacle', x: 90, y: 0, w: 20, h: 25 }]
  const reads: string[] = []
  const observed = values.map(value => new Proxy(value, { get(target, key, receiver) { if (typeof key === 'string') reads.push(`${target.id}.${key}`); return Reflect.get(target, key, receiver) } }))
  const edges: RoutableEdge[] = [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]
  const spy = vi.spyOn(obstacleIndex, 'createObstacleIndex')
  try {
    const route = routeEdges(observed, edges)
    expect(spy).not.toHaveBeenCalled()
    expect(reads).toContain('obstacle.envelope')
    expect([...route]).toEqual([...routeEdges(values, edges)])
  } finally { spy.mockRestore() }
})

test('resolves parallel, reversed and self edges within each routing graph without stale hierarchy', () => {
  const boxes: Rect[] = [
    { id: 'frame', x: 0, y: 0, w: 100, h: 100 },
    { id: 'nested', x: 10, y: 10, w: 60, h: 60, parent: 'frame' },
    { id: 'a\u0000b', x: 15, y: 15, w: 10, h: 10, parent: 'nested' },
    { id: 'a', x: 200, y: 0, w: 20, h: 20 },
    { id: 'b\u0000a', x: 250, y: 0, w: 20, h: 20 },
    { id: 'orphan', x: 300, y: 0, w: 20, h: 20, parent: 'missing' },
  ]
  const lookup = (items: Rect[]) => obstacleSets(items, new Map(items.map(box => [box.id, box])))
  const among = lookup(boxes)
  const parallel = among('a\u0000b', 'a')
  expect(parallel.container).toBeUndefined()
  expect(parallel.boxes.map(box => box.id)).toEqual(['a\u0000b', 'a', 'b\u0000a', 'orphan'])
  expect(among('a\u0000b', 'a').boxes).toEqual(parallel.boxes)
  expect(among('a', 'a\u0000b').boxes).toEqual(parallel.boxes)
  expect(among('a\u0000b', 'a\u0000b')).toMatchObject({ container: 'nested', boxes: [boxes[2]] })
  expect(among('a', 'b\u0000a').boxes.map(box => box.id)).toEqual(['frame', 'a', 'b\u0000a', 'orphan'])
  const relocated = boxes.map(box => box.id === 'a\u0000b' ? { ...box, parent: undefined, x: 400 } : box)
  expect(lookup(relocated)('a\u0000b', 'a').boxes.map(box => box.id)).toEqual(['frame', 'a\u0000b', 'a', 'b\u0000a', 'orphan'])
})

test('indexed routing preserves complete routes and input order against the full-scan path', async () => {
  const fullScan = routeEdges
    const cases: Array<{ boxes: Rect[]; edges: RoutableEdge[] }> = [
      {
        boxes: [
          { id: 'a', x: 0, y: 0, w: 100, h: 70, shape: 'diamond', envelope: { x: -10, y: -10, w: 120, h: 90 } },
          { id: 'b', x: 320, y: 100, w: 100, h: 70, shape: 'ellipse' },
          { id: 'middle', x: 170, y: 60, w: 40, h: 40 },
          { id: 'touching', x: 120, y: 70, w: 0, h: 20 },
          { id: 'far', x: -600, y: -500, w: 10, h: 10 },
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'parallel', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }, { id: 'back', source: 'b', target: 'a' }, { id: 'loop', source: 'a', target: 'a' }],
      },
      {
        boxes: [{ id: 'group', x: 0, y: 0, w: 250, h: 200 }, { id: 'a', parent: 'group', x: 20, y: 20, w: 50, h: 40 }, { id: 'inner', parent: 'group', x: 100, y: 20, w: 100, h: 100 }, { id: 'b', parent: 'inner', x: 120, y: 30, w: 40, h: 40 }, { id: 'external', x: 320, y: 0, w: 50, h: 40 }],
        edges: [{ id: 'nested', source: 'a', target: 'b' }, { id: 'out', source: 'b', target: 'external' }, { id: 'self', source: 'b', target: 'b' }],
      },
      {
        boxes: [{ id: 'a', x: 0, y: 0, w: 40, h: 40 }, { id: 'b', x: 300, y: 0, w: 40, h: 40 }, { id: 'huge', x: Number.MAX_VALUE, y: 0, w: Number.MAX_VALUE, h: 40 }],
        edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }],
      },
    ]
    let seed = 0x3257
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000 }
    for (let sample = 0; sample < 8; sample++) {
      const shapes: NodeShape[] = ['rect', 'diamond', 'ellipse', 'hexagon']
      const boxes: Rect[] = Array.from({ length: 7 }, (_, id) => ({ id: String(id), x: Math.floor(random() * 400) - 200, y: Math.floor(random() * 300) - 150, w: 20 + Math.floor(random() * 70), h: 20 + Math.floor(random() * 70), shape: shapes[Math.floor(random() * shapes.length)] }))
      const ports: Side[] = ['top', 'right', 'bottom', 'left']
      const edges: RoutableEdge[] = Array.from({ length: 9 }, (_, id) => ({ id: String(id), source: String(Math.floor(random() * boxes.length)), target: String(Math.floor(random() * boxes.length)), ...(id % 3 === 0 ? { sourcePort: ports[Math.floor(random() * ports.length)] } : {}), ...(id % 4 === 0 ? { targetPort: ports[Math.floor(random() * ports.length)] } : {}) }))
      cases.push({ boxes, edges })
    }
    for (const { boxes, edges } of cases) expect([...routeEdgesFromSnapshot(boxes, edges)]).toEqual([...fullScan(boxes, edges)])
})

test('does not report a long pinned curve clear when it crosses a small obstacle', () => {
  const boxes: Rect[] = [
    { id: 'a', x: 0, y: 0, w: 20, h: 20 },
    { id: 'b', x: 1_000_000, y: 0, w: 20, h: 20 },
    { id: 'obstacle', x: 500_035, y: 0, w: 2, h: 20 },
  ]
  const route = routeEdges(boxes, [{ id: 'long', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]).get('long')!
  expect(route.clear).toBe(false)
})

test('keeps explicit handle endpoints fixed through parallel spreading and applies side pins', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 80 }, { id: 'b', x: 300, y: 0, w: 100, h: 80 }]
  const sourceAnchor = { x: 104, y: 20, side: 'right' as const }
  const targetAnchor = { x: 296, y: 65, side: 'left' as const }
  const routes = routeEdges(boxes, [{ id: 'anchored', source: 'a', target: 'b', sourceAnchor, targetAnchor }, { id: 'floating', source: 'a', target: 'b' }])
  const anchored = routes.get('anchored')!
  expect(anchored.source).toEqual({ x: 104, y: 20 })
  expect(anchored.target).toEqual({ x: 296, y: 65 })
  expect(anchored.sourceSide).toBe('right')
  expect(anchored.targetSide).toBe('left')
  expect(anchored.geometry.start).toEqual(anchored.source)
  expect(anchored.geometry.segments.at(-1)?.to).toEqual(anchored.target)
  expect(routes.get('floating')?.source).not.toEqual(anchored.source)
})

test('uses actual handle coordinates for obstruction checks and rejects conflicting pins', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 300, y: 0, w: 100, h: 100 }, { id: 'wall', x: 180, y: -100, w: 40, h: 300 }]
  const sourceAnchor = { x: 100, y: 20, side: 'right' as const }
  const targetAnchor = { x: 300, y: 20, side: 'left' as const }
  const route = routeEdges(boxes, [{ id: 'edge', source: 'a', target: 'b', sourceAnchor, targetAnchor }]).get('edge')!
  expect(route.clear).toBe(false)
  expect(route.source).toEqual({ x: 100, y: 20 })
  expect(route.target).toEqual({ x: 300, y: 20 })
  expect(() => routeEdges(boxes, [{ id: 'edge', source: 'a', target: 'b', sourceAnchor, sourcePort: 'top' }])).toThrow(/conflicting anchor/)
  expect(() => routeEdges(boxes, [{ id: 'edge', source: 'a', target: 'b', sourceAnchor: { ...sourceAnchor, x: NaN } }])).toThrow(/anchor/)
})

test('remeasures one pinned endpoint while the opposite endpoint remains automatically routed', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 300, y: 0, w: 100, h: 100 }]
  const edge: RoutableEdge = { id: 'edge', source: 'a', target: 'b', sourceAnchor: { x: 100, y: 20, side: 'right' } }
  const first = routeEdges(boxes, [edge]).get('edge')!
  const second = routeEdges(boxes, [{ ...edge, sourceAnchor: { x: 100, y: 80, side: 'right' } }]).get('edge')!
  expect(first.source).toEqual({ x: 100, y: 20 })
  expect(second.source).toEqual({ x: 100, y: 80 })
  expect(first.path).not.toBe(second.path)
  expect(second.target.x).toBe(300)
})

test('draws self loops from their explicit endpoints, including one shared handle', () => {
  const box: Rect = { id: 'a', x: 0, y: 0, w: 100, h: 80 }
  const sourceAnchor = { x: 100, y: 20, side: 'right' as const }
  const targetAnchor = { x: 30, y: 0, side: 'top' as const }
  const routes = routeEdges([box], [
    { id: 'loop', source: 'a', target: 'a', sourceAnchor, targetAnchor },
    { id: 'same', source: 'a', target: 'a', sourceAnchor, targetAnchor: sourceAnchor },
  ])
  const loop = routes.get('loop')!
  expect(loop.source).toEqual({ x: 100, y: 20 })
  expect(loop.target).toEqual({ x: 30, y: 0 })
  expect(loop.geometry.segments.at(-1)?.to).toEqual(loop.target)
  const same = routes.get('same')!
  expect(same.source).toEqual(same.target)
  expect(new Set(sampleGeometry(same.geometry).map((p) => `${p.x}:${p.y}`)).size).toBeGreaterThan(2)
  expect(same.clear).toBe(true)
})

// Counts routing's own looks for a loop-back's fallback curve (`shortestCurve` called from route-edges); passthrough.
const sides = vi.hoisted(() => ({ shortest: 0 }))
vi.mock('./sides.js', async (importOriginal) => {
  const actual = await importOriginal<typeof Sides>()
  return {
    ...actual,
    shortestCurve: (...args: Parameters<typeof actual.shortestCurve>) => {
      sides.shortest++
      return actual.shortestCurve(...args)
    },
  }
})

// The DOM-free core lib declares no `console` or `performance`; Node provides them.
declare const console: { log: (...data: unknown[]) => void }
declare const performance: { now: () => number }

// Story 1.2 Tests table: one test per row. Boxes default to the fixture size, 248×84.
const W = 248
const H = 84
const box = (id: string, x: number, y: number, w = W, h = H): Rect => ({ id, x, y, w, h })

function route(rects: Rect[], pairs: [string, string][]): { edges: RoutableEdge[]; routes: Route[] } {
  const edges = pairs.map(([source, target], i) => ({ id: `${source}>${target}#${i}`, source, target }))
  const map = routeEdges(rects, edges)
  return { edges, routes: edges.map((e) => map.get(e.id)!) }
}

/** Independent of the implementation's check: samples (ends excluded) in another box's margin or an end's body. */
function blockedSamples(r: Route, rects: Rect[], e: RoutableEdge): Point[] {
  return sampleGeometry(r.geometry, 64)
    .slice(1, -1)
    .filter((p) =>
      rects.some((b) => {
        const m = b.id === e.source || b.id === e.target ? -END_INSET : OBSTACLE_MARGIN
        return p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m
      }),
    )
}

function onBorder(p: Point, r: Rect): boolean {
  const onVertical = (p.x === r.x || p.x === r.x + r.w) && p.y >= r.y && p.y <= r.y + r.h
  const onHorizontal = (p.y === r.y || p.y === r.y + r.h) && p.x >= r.x && p.x <= r.x + r.w
  return onVertical || onHorizontal
}

function expectFinite(r: Route): void {
  expect(r.path).not.toMatch(/NaN|Infinity/)
  const points = [r.label, ...sampleGeometry(r.geometry)]
  expect(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
}

test('straight-down pair → bottom/top', () => {
  const { routes } = route([box('A', 0, 0), box('B', 0, 300)], [['A', 'B']])
  expect(routes[0]).toMatchObject({ kind: 'curve', sourceSide: 'bottom', targetSide: 'top' })
})

test('a box whose margin, not body, holds the preferred curve changes the route; the replacement clears margins and end bodies', () => {
  // The preferred bottom→top curve is the vertical x = 124; C starts half a margin to its right.
  const rects = [box('A', 0, 0), box('B', 0, 200), box('C', W / 2 + OBSTACLE_MARGIN / 2, 120, W, 40)]
  const { edges, routes } = route(rects, [['A', 'B']])
  const r = routes[0]!
  expect(r.kind === 'curve' && r.sourceSide === 'bottom' && r.targetSide === 'top').toBe(false)
  expect(blockedSamples(r, rects, edges[0]!)).toEqual([])
})

test('every endpoint lies on its own box border', () => {
  const rects = [box('A', 0, 0), box('B', 500, 300), box('C', 0, 500)]
  const byId = new Map(rects.map((r) => [r.id, r]))
  const { edges, routes } = route(rects, [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
    ['A', 'C'],
  ])
  routes.forEach((r, i) => {
    const e = edges[i]!
    expect(onBorder(r.source, byId.get(e.source)!)).toBe(true)
    expect(onBorder(r.target, byId.get(e.target)!)).toBe(true)
  })
})

// A loop-back: B above A in one column with a step S between them, so the direct top→bottom curve is blocked.
const loopColumn = () => [box('A', 0, 400), box('B', 0, 0), box('S', 0, 200)]

test('back-edge in one column with a box beside it → lane on the other side, both mirror arrangements', () => {
  const column = loopColumn()
  const boxOnRight = route([...column, box('X', 260, 200)], [['A', 'B']]).routes[0]!
  const boxOnLeft = route([...column, box('X', -260, 200)], [['A', 'B']]).routes[0]!
  expect(boxOnRight).toMatchObject({ kind: 'lane', sourceSide: 'left', targetSide: 'left', clear: true })
  expect(boxOnLeft).toMatchObject({ kind: 'lane', sourceSide: 'right', targetSide: 'right', clear: true })
})

test('a side clear without a push wins over a pushed side with a smaller detour (E1)', () => {
  // R widens the right band (detour 300, unpushed); L blocks the left base offset (push to detour 298).
  const R = box('R', 260, 200)
  const rects = [...loopColumn(), R, box('L', -290, 200)]
  const r = route(rects, [['A', 'B']]).routes[0]!
  expect(r).toMatchObject({ kind: 'lane', sourceSide: 'right', clear: true })
  expect(r.laneX).toBe(R.x + R.w + LANE_BASE_OFFSET)
})

test('nested, equal and partly overlapping lanes on one side are spaced outward in placement order', () => {
  // L in D's row blocks every left lane that touches D, so all four stay on the right. The steps s1–s3 block every
  // direct curve, so each edge loops back.
  const rects = [
    box('B', 0, 0), box('s1', 0, 150), box('D', 0, 300), box('s2', 0, 450), box('A', 0, 600), box('s3', 0, 750),
    box('C', 0, 900), box('L', -270, 300),
  ]
  const { routes } = route(rects, [
    ['D', 'B'],
    ['A', 'B'],
    ['A', 'B'],
    ['C', 'D'],
  ])
  expect(routes.map((r) => r.sourceSide)).toEqual(['right', 'right', 'right', 'right'])
  const base = W + LANE_BASE_OFFSET
  expect(routes.map((r) => r.laneX)).toEqual([0, 1, 2, 3].map((i) => base + i * LANE_SPACING))
})

test('R1-A-4 nest-into-box: shorter lane placed first, the longer one takes the free side', () => {
  // S blocks A→B's direct curve; X, in A→B's band beyond its base lane, blocks C→B's nested right lane.
  const rects = [box('B', 0, 0), box('S', 0, 200), box('A', 0, 400), box('C', 0, 600), box('X', 298, 250)]
  const { edges, routes } = route(rects, [
    ['A', 'B'],
    ['C', 'B'],
  ])
  expect(routes[0]).toMatchObject({ kind: 'lane', sourceSide: 'right', laneX: W + LANE_BASE_OFFSET })
  expect(routes[1]).toMatchObject({ kind: 'lane', sourceSide: 'left', laneX: -LANE_BASE_OFFSET })
  routes.forEach((r, i) => expect(blockedSamples(r, rects, edges[i]!)).toEqual([]))
})

test('a lane blocked on both sides at its base offset is pushed clear, and is not marked not clear', () => {
  const R = box('R', 292, 200)
  const L = box('L', -292, 200)
  const rects = [...loopColumn(), R, L]
  const { edges, routes } = route(rects, [['A', 'B']])
  const r = routes[0]!
  expect(r).toMatchObject({ kind: 'lane', clear: true })
  const pushedPast = r.sourceSide === 'right' ? r.laneX! >= R.x + R.w + OBSTACLE_MARGIN : r.laneX! <= L.x - OBSTACLE_MARGIN
  expect(pushedPast).toBe(true)
  expect(blockedSamples(r, rects, edges[0]!)).toEqual([])
})

test('no offset clears (R1-F-1): marked not clear, finite, and takes no position', () => {
  const X = box('X', 270, 400)
  const rects = [...loopColumn(), box('C', 0, 600), X, box('Y', -270, 400)]
  const { routes } = route(rects, [
    ['A', 'B'],
    ['C', 'B'],
  ])
  const [ab, cb] = routes as [Route, Route]
  expect(ab).toMatchObject({ kind: 'lane', clear: false })
  expectFinite(ab)
  expect(cb).toMatchObject({ kind: 'lane', sourceSide: 'right', clear: true, laneX: X.x + X.w + LANE_BASE_OFFSET })
})

test('3 arrows on one side → 3 distinct endpoints ordered by their other ends', () => {
  const A = box('A', 400, 0)
  // Input order differs from left-to-right order of the targets.
  const { routes } = route(
    [A, box('B1', 0, 300), box('B2', 400, 300), box('B3', 800, 300)],
    [
      ['A', 'B3'],
      ['A', 'B1'],
      ['A', 'B2'],
    ],
  )
  const [toB3, toB1, toB2] = routes as [Route, Route, Route]
  expect(routes.every((r) => r.sourceSide === 'bottom' && r.source.y === A.y + A.h)).toBe(true)
  expect(toB1.source.x).toBeLessThan(toB2.source.x)
  expect(toB2.source.x).toBeLessThan(toB3.source.x)
})

test('self-loop → non-empty path that leaves and re-enters the box', () => {
  const A = box('A', 0, 0)
  const r = route([A], [['A', 'A']]).routes[0]!
  expect(r.kind).toBe('self')
  expect(r.path).toMatch(/^M.+C/)
  expectFinite(r)
  expect(onBorder(r.source, A) && onBorder(r.target, A)).toBe(true)
  const outside = sampleGeometry(r.geometry).some((p) => p.x > A.x + A.w || p.y < A.y)
  expect(outside).toBe(true)
})

test('coincident boxes and a zero-size box get finite routes; an edge to a missing id gets none and does not throw', () => {
  const rects = [box('A', 0, 0), box('B', 0, 0), box('Z', 600, 0, 0, 0)]
  const edges = [
    { id: 'coincident', source: 'A', target: 'B' },
    { id: 'zero-size', source: 'A', target: 'Z' },
    { id: 'dangling', source: 'A', target: 'missing' },
  ]
  const routes = routeEdges(rects, edges)
  expectFinite(routes.get('coincident')!)
  expectFinite(routes.get('zero-size')!)
  expect(routes.has('dangling')).toBe(false)
})

test('E11: a far lane in another column does not push a lane outward (cross-column leap, R3-A-2)', () => {
  // Round-3 probe R3-P1 `cross-column leap`: under the superseded "beyond every overlapping lane" rule, Q→P was
  // pushed past F→E's lane in the right column and came out not clear on the left.
  // M and EF are steps that block the direct curves, so both edges loop back.
  const rects = [
    box('P', 0, 0), box('M', 0, 250), box('Q', 0, 500), box('E', 400, 100), box('EF', 400, 200, W, 60), box('F', 400, 300),
    box('G', 400, 500), box('Y', -270, 500),
  ]
  const { routes } = route(rects, [['F', 'E'], ['Q', 'P']])
  const qp = routes[1]!
  expect(qp.kind).toBe('lane')
  expect(qp.sourceSide).toBe('right')
  expect(qp.laneX).toBe(W + LANE_BASE_OFFSET)
  expect(qp.clear).toBe(true)
})

// Story 2.2 Tests: one test per condition 1–5, hand-built boxes. Each names, in its comment, the defect it catches.

const insideShrunk = (p: Point, r: Rect) =>
  p.x > r.x + END_INSET && p.x < r.x + r.w - END_INSET && p.y > r.y + END_INSET && p.y < r.y + r.h - END_INSET

// Catches: self-loop endpoints placed far from the corner (e.g. side midpoints as before, or spread along the side).
test('2.2 c1: a self-loop stays outside its own box at every corner, also with arrows on both sides of its corner (G9)', () => {
  const A = box('A', 0, 300)
  // P and P2 arrive on A's top side, R and R2 leave its right side: both sides of the top-right corner.
  const rects = [A, box('P', 0, 0), box('P2', -400, 0), box('R', 500, 300), box('R2', 600, 340)]
  const { routes } = route(rects, [
    ['P', 'A'],
    ['P2', 'A'],
    ['A', 'R'],
    ['A', 'R2'],
    ['A', 'A'],
  ])
  expect(routes.slice(0, 2).map((r) => r.targetSide)).toEqual(['top', 'top'])
  expect(routes.slice(2, 4).map((r) => r.sourceSide)).toEqual(['right', 'right'])
  const loop = routes[4]!
  expect(loop).toMatchObject({ kind: 'self', sourceSide: 'right', targetSide: 'top', clear: true })

  // 64 samples on a loop under 100 px long: well under 8 px apart.
  for (const g of [loop.geometry, ...CORNERS.map((c) => selfLoop(A, c).geometry)]) {
    expect(sampleGeometry(g, 64).slice(1, -1).filter((p) => insideShrunk(p, A))).toEqual([])
  }
})

// Catches: no corner fallback (always top-right); a different corner order; the label left at the top-right formula;
// an all-blocked loop keeping the last corner tried or marked clear; corners taken by earlier self-loops not counted.
test('2.2 c2: a blocked corner falls back in order; all blocked → not clear at top-right; two self-loops take distinct corners (G10, G5)', () => {
  const A = box('A', 0, 0)
  // A 40×40 box just off each corner, within the loop's reach.
  const TR = box('TR', A.x + A.w + 4, A.y - 44, 40, 40)
  const TL = box('TL', A.x - 44, A.y - 44, 40, 40)
  const BR = box('BR', A.x + A.w + 4, A.y + A.h + 4, 40, 40)
  const BL = box('BL', A.x - 44, A.y + A.h + 4, 40, 40)
  const loopWith = (blockers: Rect[]) => route([A, ...blockers], [['A', 'A']]).routes[0]!
  const sides = (r: Route) => [r.sourceSide, r.targetSide, r.clear]

  const topLeft = loopWith([TR])
  expect(sides(topLeft)).toEqual(['left', 'top', true])
  expect(topLeft.label.x < A.x && topLeft.label.y < A.y).toBe(true)
  expect(sides(loopWith([TR, TL]))).toEqual(['right', 'bottom', true])
  expect(sides(loopWith([TR, TL, BR]))).toEqual(['left', 'bottom', true])

  const blocked = loopWith([TR, TL, BR, BL])
  expect(blocked.clear).toBe(false)
  expect(blocked.geometry).toEqual(selfLoop(A, 'top-right').geometry)

  const two = route([A], [
    ['A', 'A'],
    ['A', 'A'],
  ]).routes
  expect(two.map(sides)).toEqual([
    ['right', 'top', true],
    ['left', 'top', true],
  ])
})

// Catches: a sample count from the segment's length or chord, or without the degree factor (P2: 12 px gaps); no floor
// of one sample; no cap (the 1e9 route allocates ~4e8 samples and stalls); the drawn check back on 32 samples per
// segment (the clip below goes unseen and the route stays clear).
test('2.2 c3: the drawn check samples at most 8 px apart within the cap, at least once per segment, and catches a clip the old 32 samples missed (G11)', () => {
  const g: RouteGeometry = {
    start: { x: 0, y: 0 },
    segments: [
      { type: 'C', control1: { x: 0, y: 0 }, control2: { x: 400, y: 0 }, to: { x: 400, y: 0 } }, // story 2.2 QA P2
      { type: 'Q', control: { x: 700, y: 0 }, to: { x: 700, y: 300 } },
      { type: 'L', to: { x: 700, y: 1300 } },
    ],
  }
  const samples = drawnSamples(g)
  const gaps = samples.slice(1).map((p, i) => Math.hypot(p.x - samples[i]!.x, p.y - samples[i]!.y))
  expect(Math.max(...gaps)).toBeLessThanOrEqual(DRAWN_SAMPLE_SPACING + 1e-9)
  const end = { x: 700, y: 1300 }
  expect(drawnSampleCount(end, { type: 'L', to: end })).toBe(1)

  const far = routeEdges([box('A', 0, 0), box('B', 1e9, 0)], [{ id: 'far', source: 'A', target: 'B' }]).get('far')!
  expect(far.kind).toBe('curve')
  expect(drawnSamples(far.geometry).length).toBeLessThanOrEqual(1 + DRAWN_SAMPLES_MAX * far.geometry.segments.length)

  // The preferred right→left curve, ~60 px between the old samples here, passes ~6 px into C's body.
  const C = box('C', 850, 208, 40, 40)
  const clipped = routeEdges([box('A', 0, 0), box('B', 2000, 600), C], [{ id: 'clipped', source: 'A', target: 'B', sourcePort: 'right', targetPort: 'left' }]).get('clipped')!
  const inC = (p: Point) => p.x > C.x && p.x < C.x + C.w && p.y > C.y && p.y < C.y + C.h
  expect(sampleGeometry(clipped.geometry, 1000).some(inC)).toBe(true)
  expect(clipped).toMatchObject({ kind: 'curve', sourceSide: 'right', targetSide: 'left', clear: false })
  const alternate = route([box('A', 0, 0), box('B', 2000, 600), C], [['A', 'B']]).routes[0]!
  expect(alternate.clear).toBe(true)
})

// Catches: non-finite boxes not filtered (edges to them get a non-finite route), or filtered as edge ends but still
// used as obstacles (the infinitely wide bystander turns A→B into a lane).
test('2.2 c4: an edge to a non-finite box gets no route and does not throw; a non-finite bystander changes nothing (G13)', () => {
  const A = box('A', 0, 0)
  const B = box('B', 0, 300)
  const bad = [
    box('X', Number.NaN, 0),
    box('W', 600, 0, Number.POSITIVE_INFINITY),
    box('V', 0, Number.NEGATIVE_INFINITY),
    box('U', 300, 300, W, Number.NaN),
  ]
  const toBad = bad.map((b) => ({ id: `A>${b.id}`, source: 'A', target: b.id }))
  const routes = routeEdges([A, B, ...bad], toBad)
  expect(toBad.filter((e) => routes.has(e.id))).toEqual([])

  const ab = [{ id: 'ab', source: 'A', target: 'B' }]
  const across = box('C', -1000, 150, Number.POSITIVE_INFINITY, 20)
  expect(routeEdges([A, B, across], ab).get('ab')).toEqual(routeEdges([A, B], ab).get('ab'))
})

// Catches: no re-placement after the drawn check (e1 stays at 370 and clear, e3 at 398); a single re-placement that is
// not repeated (e3 stays at 370); a marked lane placed again or moved (it would loop, or leave pastZ).
test('2.2 c5: a lane the drawn check marks not clear holds no position, also when a re-placed lane is marked in a later round (G12)', () => {
  // N2's three lanes to N0 leave its right side spread at y 362, 383, 404 (its middle is 383). Z's margin catches the
  // drawn corner of a lane at pastZ that leaves N2 at or above its middle; placement, between side midpoints, does not
  // see it. Y blocks every left lane (N0's left leg). e2 (shortest) sits at the base offset; e0 is pushed past Z.
  // Round 1 marks e0; e1 moves in from pastZ + spacing to pastZ and is marked in round 2; e3 moves in to pastZ, clear.
  const Z = box('Z', 321, 329, 13, 34)
  // S, a small step between N0 and N1 inside the column's band, blocks N1→N0's direct curve without touching a lane.
  const rects = [box('N0', 0, 0), box('N1', 0, 189), box('N2', 0, 341), box('Y', -270, 0), Z, box('S', 100, 120, 48, 30)]
  const { edges, routes } = route(rects, [
    ['N2', 'N0'],
    ['N2', 'N0'],
    ['N1', 'N0'],
    ['N2', 'N0'],
  ])
  const pastZ = Z.x + Z.w + OBSTACLE_MARGIN
  expect(routes.map((r) => [r.kind, r.sourceSide, r.laneX, r.clear])).toEqual([
    ['lane', 'right', pastZ, false],
    ['lane', 'right', pastZ, false],
    ['lane', 'right', W + LANE_BASE_OFFSET, true],
    ['lane', 'right', pastZ, true],
  ])
  expect(blockedSamples(routes[3]!, rects, edges[3]!)).toEqual([])
})

// Story 4.1 Tests: condition 7; story 4.4 Tests: conditions 6 and 7 (4.1's condition 6 as amended). The others are in
// shapes.test.ts. Each names, in its comment, the defect it catches.

/**
 * The owner's case (story 4.4 condition 6): `ROUTE` with two edges in from a column's upper two boxes and two out to its
 * lower two.
 */
function ownersCase(side: 'left' | 'right', shape: NodeShape): { rects: Rect[]; edges: RoutableEdge[] } {
  const x = side === 'right' ? 430 : -430
  const rects: Rect[] = [
    { id: 'ROUTE', x: 0, y: 150, w: 280, h: 84, shape },
    ...['U1', 'U2', 'L1', 'L2'].map((id, i): Rect => ({ id, x, y: i * 100, w: 280, h: 84 })),
  ]
  const pairs: [string, string][] = [
    ['U1', 'ROUTE'],
    ['U2', 'ROUTE'],
    ['ROUTE', 'L1'],
    ['ROUTE', 'L2'],
  ]
  return { rects, edges: pairs.map(([source, target]) => ({ id: `${source}>${target}`, source, target })) }
}

/** The control point a route leaves its source towards, and the one it enters its target from. */
function firstControl(g: RouteGeometry): Point {
  const s = g.segments[0]!
  return s.type === 'C' ? s.control1 : s.type === 'Q' ? s.control : s.to
}
function lastControl(g: RouteGeometry): Point {
  const s: PathSegment = g.segments[g.segments.length - 1]!
  if (s.type === 'C') return s.control2
  if (s.type === 'Q') return s.control
  return g.segments.length > 1 ? g.segments[g.segments.length - 2]!.to : g.start
}

// Catches: today's own-box drawn check kept (the probe: the two outer arrows become not clear); the exemption applied
// to the other end only; the endpoints not in the other ends' order (spread's sort or spreadPoint's index reversed);
// endpoints left on the tip. Condition 8: an arrow made to leave or enter along the slant's own normal instead of the
// side's (its adjacent control point off the endpoint's height).
test('4.4 c6: the owner’s four arrows on a hexagon’s pointed side are clear, on the slants, in order, horizontal', () => {
  for (const side of ['right', 'left'] as const) {
    const hexagon = ownersCase(side, 'hexagon')
    const rect = ownersCase(side, 'rect')
    const routes = routeEdges(hexagon.rects, hexagon.edges)
    const rectRoutes = routeEdges(rect.rects, rect.edges)
    const R = hexagon.rects[0]!
    const p = Math.min(28, R.w / 2)
    const cy = R.y + R.h / 2
    const ends: Point[] = []
    for (const e of hexagon.edges) {
      const at = `${side} ${e.id}`
      const r = routes.get(e.id)!
      const want = rectRoutes.get(e.id)!
      expect(r.clear, at).toBe(true)
      expect([r.kind, r.sourceSide, r.targetSide], at).toEqual([want.kind, want.sourceSide, want.targetSide])
      const fromRoute = e.source === 'ROUTE'
      const end = fromRoute ? r.source : r.target
      const endSide = fromRoute ? r.sourceSide : r.targetSide
      expect(endSide, at).toBe(side)
      // On the slant: x is the outline's at the endpoint's height.
      const depth = (p * Math.abs(end.y - cy)) / (R.h / 2)
      const slantX = side === 'right' ? R.x + R.w - depth : R.x + depth
      expect(Math.abs(end.x - slantX), `${at} on the slant`).toBeLessThanOrEqual(1e-9)
      // Condition 8: it leaves (enters) horizontally, along the side's outward normal.
      const c = fromRoute ? firstControl(r.geometry) : lastControl(r.geometry)
      expect(c.y, `${at} horizontal`).toBe(end.y)
      expect(side === 'right' ? c.x > end.x : c.x < end.x, `${at} outward`).toBe(true)
      ends.push(end)
    }
    // Edges are listed U1, U2, L1, L2: other ends' centres in increasing y, so the endpoints are too, and distinct.
    ends.slice(1).forEach((q, i) => expect(q.y, `${side} order`).toBeGreaterThan(ends[i]!.y))
  }
})

/** Inside the drawn outline of a stadium, hexagon or delay (an independent rule: the outline's own geometry). */
function insideOutline(r: Rect, p: Point): boolean {
  const x = p.x - r.x
  const y = p.y - r.y
  if (!(x > 0 && x < r.w && y > 0 && y < r.h)) return false
  const rad = Math.min(r.w, r.h) / 2
  const cy = r.h / 2
  if (r.shape === 'hexagon') {
    // Depth in from the box side: 0 at the tip (mid-height), the point depth at the flat edges (F-4.4-1).
    const inset = Math.min(28, r.w / 2) * (Math.abs(y - cy) / cy)
    return x > inset && x < r.w - inset
  }
  const inRightEnd = x > r.w - rad
  if (inRightEnd) return Math.hypot(x - (r.w - rad), Math.max(0, Math.abs(y - cy) - (cy - rad))) < rad
  if (r.shape === 'stadium' && x < rad) return Math.hypot(x - rad, Math.max(0, Math.abs(y - cy) - (cy - rad))) < rad
  return true
}

/** The flat stretch of a box's top or bottom, as [x0, x1]. */
function flatStretch(r: Rect): [number, number] {
  const rad = Math.min(r.w, r.h) / 2
  if (r.shape === 'hexagon') return [r.x + Math.min(28, r.w / 2), r.x + r.w - Math.min(28, r.w / 2)]
  if (r.shape === 'stadium') return [r.x + rad, r.x + r.w - rad]
  return [r.x, r.x + r.w - rad] // delay
}

const distanceToLoop = (p: Point, g: RouteGeometry) =>
  Math.min(...sampleGeometry(g, 400).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))

// Catches: a self-loop leaving a hexagon from its slanted edge or a stadium from its arc (today's corner loop: its
// source floats in the empty corner); the "leave the side's middle" loop (samples inside a 280×116 delay and stadium);
// a self-loop on a curved end marked not clear, or a corner order changed for it; its label left at today's corner
// anchor, beyond 26 px of the reshaped loop; a delay's straight left corners, a rect or a subroutine losing today's loop.
test('4.1 c7: a self-loop on a pointed or curved end stays on the flat edge, clear of the box and the outline, at every corner', () => {
  const sizes: [NodeShape, number, number][] = [
    ['stadium', 112, 42],
    ['stadium', 280, 42],
    ...[84, 100, 116].flatMap((h): [NodeShape, number, number][] => [
      ['hexagon', 280, h],
      ['delay', 280, h],
    ]),
  ]
  for (const [shape, w, h] of sizes) {
    const A: Rect = { id: 'A', x: 100, y: 50, w, h, shape }
    // Four self-loops on one box take the four corners in today's order, each clear by the routing's own check.
    const four = route([A], [['A', 'A'], ['A', 'A'], ['A', 'A'], ['A', 'A']]).routes
    four.forEach((r, i) => {
      const corner = CORNERS[i]!
      const loop = selfLoop(A, corner)
      expect(r, `${shape} ${w}x${h} ${corner}`).toMatchObject({ kind: 'self', clear: true, source: loop.source, target: loop.target })
      const samples = sampleGeometry(loop.geometry, 400).slice(1, -1)
      expect(samples.filter((p) => insideShrunk(p, A))).toEqual([])
      if (shape === 'delay' && corner.endsWith('left')) {
        expect(loop).toEqual(selfLoop({ ...A, shape: 'rect' }, corner))
        return
      }
      expect(samples.filter((p) => insideOutline(A, p))).toEqual([])
      const side = corner.startsWith('top') ? 'top' : 'bottom'
      const y = side === 'top' ? A.y : A.y + A.h
      const [x0, x1] = flatStretch(A)
      expect([loop.sourceSide, loop.targetSide]).toEqual([side, side])
      for (const p of [loop.source, loop.target]) {
        expect(p.y).toBe(y)
        expect(p.x).toBeGreaterThanOrEqual(x0)
        expect(p.x).toBeLessThanOrEqual(x1)
      }
      expect(distanceToLoop(loop.label, loop.geometry)).toBeLessThanOrEqual(26)
    })
    // One self-loop takes the corner today's order picks first.
    expect(route([A], [['A', 'A']]).routes[0]!.source).toEqual(selfLoop(A, CORNERS[0]!).source)
  }

  // A rect and a subroutine keep today's loop: right/top, 16 px from the top-right corner.
  for (const shape of ['rect', 'subroutine'] as const) {
    const R: Rect = { id: 'R', x: 100, y: 50, w: 280, h: 84, shape }
    expect(selfLoop(R, 'top-right')).toMatchObject({
      sourceSide: 'right',
      targetSide: 'top',
      source: { x: 380, y: 66 },
      target: { x: 364, y: 50 },
    })
    expect(selfLoop(R, 'bottom-left')).toMatchObject({
      sourceSide: 'left',
      targetSide: 'bottom',
      source: { x: 100, y: 118 },
      target: { x: 116, y: 134 },
    })
  }
})

const PORTS: readonly Side[] = ['top', 'bottom', 'left', 'right']

/** The first/last drawn tangent, not merely route metadata, must leave through the requested side. */
function expectPortExit(route: Route, port: Side, end: 'source' | 'target'): void {
  const segments = route.geometry.segments
  const segment = end === 'source' ? segments[0]! : segments[segments.length - 1]!
  const point = route[end]
  const control =
    segment.type === 'C'
      ? end === 'source' ? segment.control1 : segment.control2
      : segment.type === 'Q'
        ? segment.control
        : end === 'source' ? segment.to : segments[segments.length - 2]?.to ?? route.geometry.start
  if (port === 'top' || port === 'bottom') {
    expect(control.x).toBeCloseTo(point.x, 8)
    expect((control.y - point.y) * (port === 'top' ? -1 : 1)).toBeGreaterThan(0)
  } else {
    expect(control.y).toBeCloseTo(point.y, 8)
    expect((control.x - point.x) * (port === 'left' ? -1 : 1)).toBeGreaterThan(0)
  }
}

test('hard endpoint pins constrain both ends, including one-sided pin requests', () => {
  const rects = [box('A', 100, 50), box('B', 600, 450)]
  for (const sourcePort of [...PORTS, undefined]) {
    for (const targetPort of [...PORTS, undefined]) {
      const edge: RoutableEdge = { id: 'pinned', source: 'A', target: 'B', sourcePort, targetPort }
      const result = routeEdges(rects, [edge]).get(edge.id)!
      if (sourcePort !== undefined) {
        expect(result.sourceSide).toBe(sourcePort)
        expectPortExit(result, sourcePort, 'source')
      }
      if (targetPort !== undefined) {
        expect(result.targetSide).toBe(targetPort)
        expectPortExit(result, targetPort, 'target')
      }
      expect(onBorder(result.source, rects[0]!)).toBe(true)
      expect(onBorder(result.target, rects[1]!)).toBe(true)
      expectFinite(result)
      if (result.clear) expect(blockedSamples(result, rects, edge)).toEqual([])
    }
  }
})

test.each([
  ['right', 300],
  ['left', -200],
] as const)('a blocked %s-pinned revisit uses a clear lane without switching sides', (side, obstacleX) => {
  const rects = [box('A', 0, 400), box('B', 0, 0), box('X', obstacleX, 200, 100, 84)]
  const edge: RoutableEdge = { id: 'revisit', source: 'A', target: 'B', sourcePort: side, targetPort: side }
  const result = routeEdges(rects, [edge]).get(edge.id)!
  expect(result).toMatchObject({ kind: 'lane', sourceSide: side, targetSide: side, clear: true })
  expect(blockedSamples(result, rects, edge)).toEqual([])
})

test('a blocked pinned route remains present and blocked instead of escaping through another side', () => {
  const rects = [...loopColumn(), box('X', W + 22, 400)]
  const edge: RoutableEdge = { id: 'blocked', source: 'A', target: 'B', sourcePort: 'right', targetPort: 'right' }
  expect(routeEdges(rects, [edge]).get(edge.id)).toMatchObject({ sourceSide: 'right', targetSide: 'right', clear: false })
  expect(routeEdges(rects, [{ id: 'free', source: 'A', target: 'B' }]).get('free')).toMatchObject({
    sourceSide: 'left',
    targetSide: 'left',
    clear: true,
  })
})

test('a wall blocking a vertical pair does not silently turn pinned ports into lateral ports', () => {
  const rects = [box('A', 0, 0), box('B', 0, 300), box('wall', -1000, 120, 2000, 40)]
  const edge: RoutableEdge = { id: 'vertical', source: 'A', target: 'B', sourcePort: 'bottom', targetPort: 'top' }
  const result = routeEdges(rects, [edge]).get(edge.id)!
  expect(result).toMatchObject({ kind: 'curve', sourceSide: 'bottom', targetSide: 'top', clear: false })
  expectFinite(result)
})

test.each(['rect', 'diamond', 'ellipse'] as const)('%s self-loops preserve all pinned side pairs outside the filled contour', (shape) => {
  const r: Rect = { id: 'loop', x: 100, y: 50, w: 280, h: 160, shape }
  for (const sourcePort of PORTS) {
    for (const targetPort of PORTS) {
      const edge: RoutableEdge = { id: 'self', source: r.id, target: r.id, sourcePort, targetPort }
      const result = routeEdges([r], [edge]).get(edge.id)!
      expect(result).toMatchObject({ kind: 'self', sourceSide: sourcePort, targetSide: targetPort, clear: true })
      expect(result.source).not.toEqual(result.target)
      expectFinite(result)
      expectPortExit(result, sourcePort, 'source')
      expectPortExit(result, targetPort, 'target')
      for (const p of sampleGeometry(result.geometry, 100).slice(1, -1)) {
        const x = Math.abs((p.x - r.x - r.w / 2) / (r.w / 2))
        const y = Math.abs((p.y - r.y - r.h / 2) / (r.h / 2))
        const outside = shape === 'diamond' ? x + y : shape === 'ellipse' ? x * x + y * y : Math.max(x, y)
        expect(outside).toBeGreaterThanOrEqual(1 - 1e-9)
      }
      expect(result.label.x < r.x || result.label.x > r.x + r.w || result.label.y < r.y || result.label.y > r.y + r.h).toBe(true)
    }
  }
})

test.each(['diamond', 'ellipse'] as const)('%s branch ports spread on the real outline, not its rectangular bounds', (shape) => {
  const source: Rect = { id: 'source', x: 100, y: 50, w: 280, h: 160, shape }
  const targets = [-100, 100, 300, 500].map((y, i) => box(`target-${i}`, 700, y))
  const edges: RoutableEdge[] = targets.map((target) => ({
    id: target.id,
    source: source.id,
    target: target.id,
    sourcePort: 'right',
    targetPort: 'left',
  }))
  const routes = routeEdges([source, ...targets], edges)
  const anchors = edges.map((edge) => routes.get(edge.id)!.source)
  expect(new Set(anchors.map((p) => p.y)).size).toBe(edges.length)
  for (const edge of edges) {
    const result = routes.get(edge.id)!
    const p = result.source
    const x = (p.x - source.x - source.w / 2) / (source.w / 2)
    const y = (p.y - source.y - source.h / 2) / (source.h / 2)
    expect(shape === 'diamond' ? Math.abs(x) + Math.abs(y) : x * x + y * y).toBeCloseTo(1, 8)
    expect(p.x).toBeLessThan(source.x + source.w)
    expect(result).toMatchObject({ sourceSide: 'right', targetSide: 'left', clear: true })
  }
})

// Groups: a frame is one box to the edges beside it and no obstacle to the edges inside it (story: worker sub-graphs).
test('grouped boxes: an edge is routed among its container’s children only', () => {
  const F: Rect = { id: 'F', x: 0, y: 0, w: 400, h: 700 }
  const a: Rect = { ...box('a', 40, 140), parent: 'F' }
  const b: Rect = { ...box('b', 40, 500), parent: 'F' }
  const ab = [{ id: 'ab', source: 'a', target: 'b' }]
  // Inside the frame: the frame that holds both ends is no obstacle, so the route is the one without it.
  const inside = routeEdges([F, a, b], ab).get('ab')!
  expect(inside.clear).toBe(true)
  expect(inside).toEqual(routeEdges([box('a', 40, 140), box('b', 40, 500)], ab).get('ab'))
  // A sibling between them still blocks the straight route.
  const c: Rect = { ...box('c', 40, 320), parent: 'F' }
  expect(routeEdges([F, a, b, c], ab).get('ab')).not.toEqual(inside)

  // Beside the frame: the children are not obstacles of a top-level edge; the frame itself is.
  const L = box('L', -500, 300)
  const R = box('R', 700, 300)
  const lr = [{ id: 'lr', source: 'L', target: 'R' }]
  const across = routeEdges([L, R, F, a, b, c], lr).get('lr')!
  expect(across).toEqual(routeEdges([L, R, F], lr).get('lr'))
  expect(across).not.toEqual(routeEdges([L, R], lr).get('lr'))

  // Out of the frame: the frame holding the source is no obstacle of its own child's edge to a top-level box.
  const T = box('T', 40, 900)
  const out = [{ id: 'out', source: 'b', target: 'T' }]
  expect(routeEdges([F, a, b, T], out).get('out')).toEqual(routeEdges([box('b', 40, 500), T], out).get('out'))
})

// Facing sides from current geometry (targets dragged above their focus). Each names, in its
// comment, the defect it catches.

/** Pairs of routes whose drawn geometries properly cross; shared endpoints do not count. */
function crossings(routes: readonly Route[]): number {
  const lines = routes.map((r) => sampleGeometry(r.geometry, 48))
  const orient = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  const cross = (p1: Point, p2: Point, q1: Point, q2: Point) =>
    orient(p1, p2, q1) * orient(p1, p2, q2) < 0 && orient(q1, q2, p1) * orient(q1, q2, p2) < 0
  let count = 0
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!
      const b = lines[j]!
      let hit = false
      for (let s = 1; s < a.length && !hit; s++) {
        for (let t = 1; t < b.length && !hit; t++) hit = cross(a[s - 1]!, a[s]!, b[t - 1]!, b[t]!)
      }
      if (hit) count++
    }
  }
  return count
}

// Catches: a target above its source classified as a back edge by y alone, so the edge leaves the focus sideways and
// runs up a lane (the reported screenshot), or enters the target from its side; same-side endpoints out of order.
test('a focus with 4 targets above it routes all 4 top → bottom as clear curves with 0 crossings', () => {
  const focus = box('F', 600, 400)
  const targets = [0, 300, 600, 900].map((x, i) => box(`T${i}`, x, 100))
  const rects = [focus, ...targets]
  // Input order differs from left-to-right order of the targets.
  const { edges, routes } = route(rects, [['F', 'T2'], ['F', 'T0'], ['F', 'T3'], ['F', 'T1']])
  for (const [i, r] of routes.entries()) {
    expect(r).toMatchObject({ kind: 'curve', sourceSide: 'top', targetSide: 'bottom', clear: true, laneX: null })
    expect(blockedSamples(r, rects, edges[i]!)).toEqual([])
  }
  expect(crossings(routes)).toBe(0)
  const byTarget = edges.map((e, i) => [e.target, routes[i]!.source.x] as const).sort((p, q) => p[0].localeCompare(q[0]))
  expect(byTarget.map(([, x]) => x)).toEqual([...byTarget.map(([, x]) => x)].sort((p, q) => p - q))
})

// A reported screenshot geometry: 170×60 cards, a source and a sink beside the focus, and a
// relation between two of the targets. Catches: the focus's edges drawn as lanes over the source and sink.
test('the reported geometry: no lanes, every route clear of other cards, facing sides, 0 crossings', () => {
  const card = (id: string, x: number, y: number) => box(id, x, y, 170, 60)
  const rects = [
    card('focus', 650, 570),
    card('customerDetails', 280, 380),
    card('salesOrder', 490, 260),
    card('customer', 820, 265),
    card('salesVoucher', 1045, 375),
    card('source', 345, 565),
    card('sink', 960, 582),
  ]
  const targets = ['customerDetails', 'salesOrder', 'customer', 'salesVoucher']
  const { edges, routes } = route(rects, [...targets.map((t): [string, string] => ['focus', t]), ['customer', 'salesOrder']])
  for (const [i, r] of routes.entries()) {
    expect(r.kind).toBe('curve')
    expect(r.clear).toBe(true)
    expect(blockedSamples(r, rects, edges[i]!)).toEqual([])
  }
  const focusRoutes = routes.slice(0, 4)
  expect(focusRoutes.map((r) => [r.sourceSide, r.targetSide])).toEqual(targets.map(() => ['top', 'bottom']))
  expect(routes[4]).toMatchObject({ sourceSide: 'left', targetSide: 'right' })
  expect(crossings(focusRoutes)).toBe(0)
  expect(crossings(routes)).toBe(0)
})

// Catches: two edges between one pair drawn on one line (their endpoints not spread apart).
test('parallel edges between one pair are offset, not stacked on one line', () => {
  const rects = [box('A', 0, 0, 170, 60), box('B', 400, 0, 170, 60)]
  const { routes } = route(rects, [['A', 'B'], ['B', 'A']])
  const [ab, ba] = routes as [Route, Route]
  expect([ab.sourceSide, ba.targetSide]).toEqual(['right', 'right'])
  expect(Math.abs(ab.source.y - ba.target.y)).toBeGreaterThanOrEqual(20)
  expect(crossings(routes)).toBe(0)
})

// Catches: horizontal neighbours given vertical sides, or a fixed side per family.
test('targets to the left or right use the left or right sides', () => {
  const rects = [box('F', 400, 300), box('L', 0, 280), box('R', 800, 320)]
  const { routes } = route(rects, [['F', 'L'], ['F', 'R']])
  expect(routes[0]).toMatchObject({ kind: 'curve', sourceSide: 'left', targetSide: 'right', clear: true })
  expect(routes[1]).toMatchObject({ kind: 'curve', sourceSide: 'right', targetSide: 'left', clear: true })
})

// Catches: sides fixed at layout time. The drag pass routes only the edges attached to the moving node against every
// box (jump-state's incremental routing), so that subset is what is routed here after the move.
test('after a drag the routes update to the sides facing the new positions', () => {
  const targets = [box('T0', 0, 400), box('T1', 300, 400), box('T2', 600, 400)]
  const before = [box('F', 300, 100), ...targets, box('other', 1200, 100)]
  const pairs: [string, string][] = [['F', 'T0'], ['F', 'T1'], ['F', 'T2'], ['T0', 'other']]
  const laidOutRoutes = route(before, pairs).routes
  expect(laidOutRoutes.slice(0, 3).map((r) => r.sourceSide)).toEqual(['bottom', 'bottom', 'bottom'])
  // F dragged below its targets.
  const after = before.map((r) => (r.id === 'F' ? { ...r, y: 700 } : r))
  const { edges } = route(after, pairs)
  const attached = edges.filter((e) => e.source === 'F' || e.target === 'F')
  const dragged = routeEdges(after, attached)
  expect(attached.map((e) => dragged.get(e.id)).map((r) => [r!.sourceSide, r!.targetSide])).toEqual([
    ['top', 'bottom'],
    ['top', 'bottom'],
    ['top', 'bottom'],
  ])
  expect(crossings(attached.map((e) => dragged.get(e.id)!))).toBe(0)
  // Dragged beside them: the horizontal sides.
  const beside = before.map((r) => (r.id === 'F' ? { ...r, x: 1000, y: 400 } : r))
  expect(routeEdges(beside, attached).get(attached[2]!.id)).toMatchObject({ sourceSide: 'left', targetSide: 'right' })
})

// Catches: a first render that routes by the layout direction instead of the restored (saved) positions.
test('same-side attachments ordered by the other ends prevent crossings, at the source and at the target', () => {
  const rects = [box('F', 600, 400), ...[0, 300, 600, 900].map((x, i) => box(`T${i}`, x, 0))]
  // Reversed input order: in input order the four arrows would cross pairwise.
  const out = route(rects, [['F', 'T3'], ['F', 'T2'], ['F', 'T1'], ['F', 'T0']]).routes
  expect(crossings(out)).toBe(0)
  const xs = out.map((r) => r.source.x)
  expect(xs).toEqual([...xs].sort((p, q) => q - p))
  // The mirror: four sources below one target share its bottom side.
  const sink = [box('S', 600, 0), ...[0, 300, 600, 900].map((x, i) => box(`U${i}`, x, 400))]
  const into = route(sink, [['U3', 'S'], ['U0', 'S'], ['U2', 'S'], ['U1', 'S']]).routes
  expect(into.every((r) => r.targetSide === 'bottom')).toBe(true)
  expect(crossings(into)).toBe(0)
})

// Catches: a direct top → bottom curve that cuts through the frame's other children, or leaves the frame.
test('in a frame, targets above take facing sides and the routes stay inside the frame', () => {
  const F: Rect = { id: 'frame', x: 0, y: 0, w: 1300, h: 600 }
  const inner = [box('f', 600, 400), box('t0', 100, 100), box('t1', 950, 100)].map((r): Rect => ({ ...r, parent: 'frame' }))
  const edges = [{ id: 'a', source: 'f', target: 't0' }, { id: 'b', source: 'f', target: 't1' }]
  const routed = routeEdges([F, ...inner], edges)
  for (const e of edges) {
    const r = routed.get(e.id)!
    expect(r).toMatchObject({ kind: 'curve', sourceSide: 'top', targetSide: 'bottom', clear: true })
    expect(sampleGeometry(r.geometry, 64).every((p) => p.x > F.x && p.x < F.x + F.w && p.y > F.y && p.y < F.y + F.h)).toBe(true)
  }
})

// Catches: an envelope ignored (other edges drawn through a collapsed group's toggle), or used for the box's own ends.
test("an envelope keeps other edges out; the box's own edges attach to its outlined box", () => {
  // G: a 100×40 card at x −200 … −100 whose envelope reaches x 200, across A → B's straight path at x 124.
  const card = { x: -200, y: 200, w: 100, h: 40 }
  const G: Rect = { id: 'G', ...card, envelope: { ...card, w: 400 } }
  const rects = [box('A', 0, 0), box('B', 0, 400), G, box('T', -300, 600)]
  const edges = [{ id: 'ab', source: 'A', target: 'B' }, { id: 'gt', source: 'G', target: 'T', sourcePort: 'bottom' as const }]
  const bare = routeEdges(rects.map(({ envelope: _, ...r }) => r), edges).get('ab')!
  expect(bare).toMatchObject({ kind: 'curve', sourceSide: 'bottom', targetSide: 'top', clear: true })
  const routed = routeEdges(rects, edges)
  const ab = routed.get('ab')!
  const e = G.envelope!
  const inEnvelope = sampleGeometry(ab.geometry, 64).some(
    (p) => p.x > e.x - OBSTACLE_MARGIN && p.x < e.x + e.w + OBSTACLE_MARGIN && p.y > e.y - OBSTACLE_MARGIN && p.y < e.y + e.h + OBSTACLE_MARGIN,
  )
  expect(ab.clear && inEnvelope).toBe(false)
  expect(ab.path).not.toBe(bare.path)
  // The card's bottom centre, not the envelope's (x 0).
  expect(routed.get('gt')!.source).toEqual({ x: -150, y: 240 })
})

// Catches: a box's own envelope ignored for its own edges, so a collapsed group's arrow is drawn through its toggle.
test.each(['rect', 'diamond', 'stadium'] as const)(
  "a %s collapsed group's own arrows keep out of its toggle; pinned through it, they are not clear",
  (shape) => {
    // G: a 280×84 card whose envelope adds the 6 px gap and the 24 px toggle on its right; T beside it on the right.
    const card = { x: 0, y: 0, w: 280, h: 84 }
    const G: Rect = { id: 'G', ...card, shape, envelope: { ...card, w: 310 } }
    const T = box('T', 400, 0)
    const throughToggle = (r: Route) => sampleGeometry(r.geometry, 64).some((p) => p.x > 280 && p.x < 310 && p.y > 0 && p.y < 84)
    const edges = [{ id: 'gt', source: 'G', target: 'T' }, { id: 'tg', source: 'T', target: 'G' }]
    // Without the envelope, the arrows take the facing sides straight across where the toggle is.
    const bare = routeEdges([{ id: 'G', ...card, shape }, T], edges)
    expect(throughToggle(bare.get('gt')!)).toBe(true)
    const routed = routeEdges([G, T], edges)
    for (const id of ['gt', 'tg']) {
      const r = routed.get(id)!
      expect(r.clear).toBe(true)
      expect(throughToggle(r)).toBe(false)
    }
    // Pinned to the card's right side, the arrow cannot avoid the toggle: drawn, but not clear.
    const pinned = routeEdges([G, T], [{ id: 'gt', source: 'G', target: 'T', sourcePort: 'right' as const }]).get('gt')!
    expect(pinned.clear).toBe(false)
  },
)

// Catches: a lane's band extent read from a neighbour's outlined box instead of its envelope.
test("a lane clears a neighbour's envelope, not only its outlined box", () => {
  const card = { x: 260, y: 200, w: 60, h: 40 }
  const G: Rect = { id: 'G', ...card, envelope: { ...card, w: 120 } }
  const lane = { a: box('A', 0, 0), b: box('B', 0, 400), laneSide: 'right' as const }
  expect(placeLanes([lane], [lane.a, lane.b, { id: 'G', ...card }])[0]).toEqual({ side: 'right', x: 320 + LANE_BASE_OFFSET, clear: true })
  expect(placeLanes([lane], [lane.a, lane.b, G])[0]).toEqual({ side: 'right', x: 380 + LANE_BASE_OFFSET, clear: true })
})

// Catches: an unclearable loop-back lane drawn over other boxes while a clear curve exists.
test('a loop-back no lane offset clears takes a clear curve instead of a lane over other boxes', () => {
  // A small step S blocks the direct curve, so A→B loops back; walls in A's row block both lanes' horizontal legs. A
  // curve from A's top round S into a side of B is clear.
  const rects = [box('A', 0, 400), box('B', 0, 0), box('S', 100, 200, 48, 30), box('WL', -270, 400), box('WR', 270, 400)]
  // The premise: no lane offset clears on either side.
  expect(placeLanes([{ a: rects[0]!, b: rects[1]! }], rects)[0]!.clear).toBe(false)
  const { edges, routes } = route(rects, [['A', 'B']])
  const r = routes[0]!
  expect(r.kind).toBe('curve')
  expect(r.clear).toBe(true)
  expect([r.sourceSide, r.targetSide]).not.toEqual(['top', 'bottom'])
  expect(blockedSamples(r, rects, edges[0]!)).toEqual([])
})

// Catches: a lane the drawn check marks not clear kept as a not-clear lane though a clear curve exists (only a lane
// placement found unclearable took the curve).
test('a loop-back lane the drawn check marks not clear takes a clear curve instead', () => {
  // A→B loops back over S; WL in A's row blocks every left lane. B→C leaves B's right side too, so the lane's end on B
  // is spread below B's middle (y 63); Z sits just below the middle: clear of the placement's leg at y 42, not of the
  // drawn leg at y 63.
  const Z = box('Z', 256, 52, 20, 20)
  const rects = [box('A', 0, 400), box('B', 0, 0), box('S', 100, 200, 48, 30), box('C', 600, 0), Z, box('WL', -270, 400)]
  // The premise: placement alone finds a clear lane right of Z.
  expect(placeLanes([{ a: rects[0]!, b: rects[1]! }], rects)[0]).toEqual({ side: 'right', x: Z.x + Z.w + LANE_BASE_OFFSET, clear: true })
  const { edges, routes } = route(rects, [['A', 'B'], ['B', 'C']])
  const r = routes[0]!
  expect(r.kind).toBe('curve')
  expect(r.clear).toBe(true)
  expect(blockedSamples(r, rects, edges[0]!)).toEqual([])
  expect(routes[1]!.clear).toBe(true)
})

// Catches: the fallback curve looked for again in every placement round for a lane that has none.
test('a not-clear loop-back lane looks for its clear curve once, however many placement rounds run', () => {
  // 2.2 c5's three rounds (two lanes marked by the drawn check), and far right two loop-backs P→Q that no lane offset
  // and no curve clears: R blocks every curve between the rows, walls in P's row every lane's horizontal leg.
  const Z = box('Z', 321, 329, 13, 34)
  const rects = [box('N0', 0, 0), box('N1', 0, 189), box('N2', 0, 341), box('Y', -270, 0), Z, box('S', 100, 120, 48, 30)]
  for (const [n, x] of [[1, 3000], [2, 6000]] as const) {
    rects.push(box(`P${n}`, x, 400), box(`Q${n}`, x, 0), box(`R${n}`, x - 400, 200, 1050, 30))
    rects.push(box(`WL${n}`, x - 270, 400), box(`WR${n}`, x + 270, 400))
  }
  sides.shortest = 0
  const { routes } = route(rects, [['N2', 'N0'], ['N2', 'N0'], ['N1', 'N0'], ['N2', 'N0'], ['P1', 'Q1'], ['P2', 'Q2']])
  expect(routes.map((r) => [r.kind, r.clear])).toEqual([
    ['lane', false], ['lane', false], ['lane', true], ['lane', true], ['lane', false], ['lane', false],
  ])
  // One look per not-clear lane: e0, e1 (each marked once by the drawn check) and the two P→Q lanes (not clear in all
  // three rounds), where looking again every round would take 3 per P→Q lane.
  expect(sides.shortest).toBe(4)
})

// Catches: lanes whose ends sit inside frames each placed alone (every such edge has its own obstacle list), so two
// lanes beside one column take the same offset and are drawn on top of each other.
test('two loop-back lanes with ends inside frames are placed together, one lane spacing apart', () => {
  // Frames B (above) and A (below) hold b1, b2 and a1, a2; M between them blocks the direct curves; WL beside A blocks
  // every left lane.
  const child = (id: string, parent: string, x: number, y: number): Rect => ({ id, x, y, w: 120, h: 60, parent })
  const rects: Rect[] = [
    box('B', 0, 0, 300, 200), box('M', 0, 250, 300, 100), box('A', 0, 400, 300, 200), box('WL', -270, 400, W, 200),
    child('b1', 'B', 20, 20), child('b2', 'B', 20, 110), child('a1', 'A', 20, 420), child('a2', 'A', 20, 510),
  ]
  const { routes } = route(rects, [['a1', 'b1'], ['a2', 'b2']])
  expect(routes.map((r) => [r.kind, r.sourceSide, r.clear])).toEqual([['lane', 'right', true], ['lane', 'right', true]])
  // Both start past M (the band) by the base offset; the second keeps a lane spacing from the first.
  expect(routes[0]!.laneX).toBe(300 + LANE_BASE_OFFSET)
  expect(routes[1]!.laneX).toBe(300 + LANE_BASE_OFFSET + LANE_SPACING)
})

// Catches (D5): an unpinned edge that is no loop-back taking a lane when no curve is clear.
test('an unpinned edge that is no loop-back keeps its shortest curve, not clear, when no curve is clear', () => {
  // B is right of A; a wall W between them, tall enough that every curve between the two boxes crosses it.
  const rects = [box('A', 0, 0), box('B', 600, 0), box('W', 400, -1000, 40, 2084)]
  const r = route(rects, [['A', 'B']]).routes[0]!
  expect(r.kind).toBe('curve')
  expect(r.clear).toBe(false)
  expect(r.laneX).toBeNull()
  // The shortest curve: the facing sides.
  expect([r.sourceSide, r.targetSide]).toEqual(['right', 'left'])
})

// Measured, not asserted against a wall-clock budget (testing policy): a 500-edge graph, a single node moved, the drag
// pass routing only that node's edges against every box versus a full routing.

test('nested stand-in indexed routes match full scans with parallel edges, duplicate holders and overflow fallback', () => {
  const boxes: Rect[] = [
    { id: 'group', x: 0, y: 0, w: 120, h: 120 },
    { id: 'group', x: 0, y: 0, w: 120, h: 120 },
    { id: 'nested', parent: 'group', x: 10, y: 10, w: 90, h: 90 },
    { id: 'child', parent: 'nested', x: 20, y: 25, w: 20, h: 20 },
    { id: 'other-group', x: 240, y: 0, w: 120, h: 120 },
    { id: 'other-child', parent: 'other-group', x: 260, y: 25, w: 20, h: 20 },
    { id: 'obstacle', x: 170, y: 30, w: 10, h: 30 },
    { id: 'distant', x: 600, y: 600, w: 20, h: 20 },
  ]
  const edges: RoutableEdge[] = [
    { id: 'a', source: 'child', target: 'other-child' },
    { id: 'b', source: 'child', target: 'other-child', sourcePort: 'right', targetPort: 'left' },
    { id: 'c', source: 'other-child', target: 'child' },
    { id: 'd', source: 'child', target: 'child' },
    { id: 'lane', source: 'child', target: 'other-child', sourcePort: 'left', targetPort: 'left' },
  ]
  const spy = vi.spyOn(obstacleIndex, 'createObstacleOrdinalIndex')
  try {
    expect([...routeEdgesFromSnapshot(boxes, edges)]).toEqual([...routeEdges(boxes, edges)])
    const topLevel = spy.mock.calls.filter(([list]) => list.map(box => box.id).join(',') === 'group,group,other-group,obstacle,distant')
    expect(topLevel).toHaveLength(1)
    const invalid = [...boxes, { id: 'overflow', x: Number.MAX_VALUE, y: 0, w: Number.MAX_VALUE, h: 20 }]
    expect([...routeEdgesFromSnapshot(invalid, edges)]).toEqual([...routeEdges(invalid, edges)])
  } finally { spy.mockRestore() }
})

test('snapshot stand-ins materialize only when the base index cannot safely answer', () => {
  const boxes: Rect[] = [
    { id: 'frame', x: 0, y: 0, w: 100, h: 100 },
    { id: 'child', parent: 'frame', x: 15, y: 15, w: 20, h: 20 },
    { id: 'end', x: 220, y: 15, w: 20, h: 20 },
  ]
  const edges: RoutableEdge[] = [{ id: 'first', source: 'child', target: 'end' }, { id: 'second', source: 'child', target: 'end', sourcePort: 'left', targetPort: 'left' }]
  const original = obstacleIndex.createObstacleOrdinalIndex
  let materializations = 0
  const spy = vi.spyOn(obstacleIndex, 'createObstacleOrdinalIndex').mockImplementation(list => {
    if (list.some(box => box.id === 'frame')) {
      Object.defineProperty(list, 'map', { configurable: true, value: function (...args: Parameters<typeof Array.prototype.map>) { materializations++; return Array.prototype.map.apply(this, args) } })
    }
    return original(list)
  })
  try {
    expect([...routeEdgesFromSnapshot(boxes, edges)]).toEqual([...routeEdges(boxes, edges)])
    expect(materializations).toBe(0)
    const invalid = [...boxes, { id: 'overflow', x: Number.MAX_VALUE, y: 0, w: Number.MAX_VALUE, h: 20 }]
    expect([...routeEdgesFromSnapshot(invalid, edges)]).toEqual([...routeEdges(invalid, edges)])
    expect(materializations).toBe(1)
  } finally { spy.mockRestore() }
})
test('routes parallel edges from a large finite stadium without nonfinite endpoints',()=>{
 const routes=routeEdges([{id:'a',x:0,y:0,w:1e200,h:1e200,shape:'stadium'},{id:'b',x:2e200,y:0,w:1e200,h:1e200}],[{id:'e1',source:'a',target:'b',sourcePort:'right',targetPort:'left'},{id:'e2',source:'a',target:'b',sourcePort:'right',targetPort:'left'}]);
 expect(routes.size).toBe(2);for(const route of routes.values()){expect([route.source.x,route.source.y,route.target.x,route.target.y].every(Number.isFinite)).toBe(true);const x=route.source.x/1e200-.5,y=route.source.y/1e200-.5;expect(x*x+y*y).toBeCloseTo(.25,12);}
});
