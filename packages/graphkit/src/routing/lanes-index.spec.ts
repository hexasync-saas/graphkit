import { expect, test } from 'vitest'
import { placeLanes, placeLanesFromSnapshot, type LaneSide } from './lanes.js'
import { createObstacleIndex } from './obstacle-index.js'
import type { Rect } from './types.js'

test('indexed bands and repeatedly pushed legs preserve lane placement, ties and spacing', () => {
  const boxes: Rect[] = [
    { id: 'a', x: 0, y: 0, w: 40, h: 30 },
    { id: 'b', x: 0, y: 260, w: 40, h: 30 },
    { id: 'c', x: 100, y: 50, w: 40, h: 30 },
    { id: 'd', x: 100, y: 180, w: 40, h: 30 },
    { id: 'right', x: 95, y: 90, w: 40, h: 35, envelope: { x: 80, y: 85, w: 70, h: 45 } },
    { id: 'left', x: -85, y: 120, w: 25, h: 35 },
    { id: 'touch', x: 40, y: 290, w: 20, h: 20 },
  ]
  const lanes = [
    { a: boxes[0]!, b: boxes[1]! },
    { a: boxes[2]!, b: boxes[3]!, laneSide: 'right' as const },
    { a: boxes[0]!, b: boxes[1]!, laneSide: 'right' as const },
    { a: boxes[1]!, b: boxes[0]!, laneSide: 'left' as const },
  ]
  const query = createObstacleIndex(boxes)!
  expect(placeLanesFromSnapshot(lanes, boxes, list => list === boxes ? query : undefined)).toEqual(placeLanes(lanes, boxes))
})

test('indexed lanes match full scans on bounded deterministic layouts and fallback lists', () => {
  let seed = 0x76ac
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000 }
  for (let sample = 0; sample < 8; sample++) {
    const boxes: Rect[] = Array.from({ length: 7 }, (_, id) => ({ id: String(id), x: Math.floor(random() * 300) - 150, y: Math.floor(random() * 300) - 150, w: Math.floor(random() * 50), h: Math.floor(random() * 50) }))
    const local = boxes.slice(0, 4)
    const lanes = Array.from({ length: 7 }, (_, id) => ({ a: boxes[Math.floor(random() * 4)]!, b: boxes[Math.floor(random() * 4)]!, ...(id % 2 ? { laneSide: (id % 4 === 1 ? 'left' : 'right') as LaneSide } : {}), ...(id % 3 === 0 ? { boxes: local } : {}) }))
    const query = createObstacleIndex(boxes)!
    expect(placeLanesFromSnapshot(lanes, boxes, list => list === boxes ? query : undefined)).toEqual(placeLanes(lanes, boxes))
  }
})

test('nonfinite and overflowing bounds use the original full-scan path', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 40, h: 30 }, { id: 'b', x: 0, y: 200, w: 40, h: 30 }, { id: 'overflow', x: Number.MAX_VALUE, y: 60, w: Number.MAX_VALUE, h: 30 }]
  const lanes = [{ a: boxes[0]!, b: boxes[1]!, laneSide: 'right' as const }]
  expect(createObstacleIndex(boxes)).toBeUndefined()
  expect(placeLanesFromSnapshot(lanes, boxes, () => undefined)).toEqual(placeLanes(lanes, boxes))
})

test('placed-lane indexing preserves insertion order and tolerance for equal and touching spans', () => {
  const positions = [0, 28 - 0.0000005, 28 + 0.0000005, -28, 56, -0, 83.999999, -56]
  const lanes = positions.map((x, index) => ({
    a: { id: `a${index}`, x, y: index % 2 ? -0 : 0, w: 40, h: 10 },
    b: { id: `b${index}`, x, y: index % 3 ? 200 : 100, w: 40, h: 10 },
    laneSide: 'right' as const,
  }))
  expect(placeLanesFromSnapshot(lanes, [], () => undefined)).toEqual(placeLanes(lanes, []))
})

test.each([{ x: 2 ** 60, side: 'right' as const }, { x: -(2 ** 60), side: 'left' as const }])('uses the next finite coordinate when spacing rounds away ($side)', ({ x, side }) => {
  const lanes = ['first', 'second', 'third'].map(id => ({ a: { id: `${id}-a`, x, y: 0, w: 0, h: 10 }, b: { id: `${id}-b`, x, y: 100, w: 0, h: 10 }, laneSide: side }))
  const routes = placeLanes(lanes, [])
  expect(routes.every(route => route.clear && Number.isFinite(route.x))).toBe(true)
  expect(Math.abs(routes[0]!.x - x)).toBeGreaterThanOrEqual(40)
  expect(side === 'right' ? routes[1]!.x > routes[0]!.x : routes[1]!.x < routes[0]!.x).toBe(true)
  expect(Math.abs(routes[1]!.x - routes[0]!.x)).toBeGreaterThanOrEqual(28 - 1e-6)
  expect(Math.abs(routes[2]!.x - routes[1]!.x)).toBeGreaterThanOrEqual(28 - 1e-6)
  expect(placeLanesFromSnapshot(lanes, [], () => undefined)).toEqual(routes)
})

test.each([{ x: Number.MAX_VALUE, side: 'right' as const }, { x: -Number.MAX_VALUE, side: 'left' as const }])('reports blocked when no further finite lane exists ($side)', ({ x, side }) => {
  const lanes = ['first', 'second'].map(id => ({ a: { id: `${id}-a`, x, y: 0, w: 0, h: 10 }, b: { id: `${id}-b`, x, y: 100, w: 0, h: 10 }, laneSide: side }))
  const routes = placeLanes(lanes, [])
  expect(routes).toEqual([{ side, x, clear: false }, { side, x, clear: false }])
  expect(placeLanesFromSnapshot(lanes, [], () => undefined)).toEqual(routes)
})

test('uses a finite endpoint as blocked fallback when the outer edge overflows', () => {
  const a = { id: 'a', x: Number.MAX_VALUE, y: 0, w: Number.MAX_VALUE, h: 10 }
  const b = { id: 'b', x: 0, y: 100, w: 40, h: 10 }
  const lanes = [{ a, b, laneSide: 'right' as const }]
  expect(placeLanes(lanes, [])).toEqual([{ side: 'right', x: 40, clear: false }])
  expect(placeLanesFromSnapshot(lanes, [], () => undefined)).toEqual(placeLanes(lanes, []))
})

test('spacing retains insertion order at the strict floating-point tolerance boundary', () => {
  const positions = { a: 27.9999985, b: 27.9999992, c: -27.9999985 }
  const build = (order: Array<keyof typeof positions>) => [
    ...order.map((id, index) => ({ a: { id: `${id}a`, x: positions[id] - 40, y: index * 20, w: 0, h: 0 }, b: { id: `${id}b`, x: positions[id] - 40, y: index * 20 + 10, w: 0, h: 0 }, laneSide: 'right' as const })),
    { a: { id: 'target-a', x: -40, y: -10, w: 0, h: 0 }, b: { id: 'target-b', x: -40, y: 70, w: 0, h: 0 }, laneSide: 'right' as const },
  ]
  const first = build(['a', 'b', 'c']); const second = build(['c', 'b', 'a'])
  expect(placeLanes(first, []).at(-1)!.x).toBeCloseTo(55.9999985, 9)
  expect(placeLanes(second, []).at(-1)!.x).toBeCloseTo(55.9999992, 9)
  expect(placeLanesFromSnapshot(first, [], () => undefined)).toEqual(placeLanes(first, []))
  expect(placeLanesFromSnapshot(second, [], () => undefined)).toEqual(placeLanes(second, []))
})
