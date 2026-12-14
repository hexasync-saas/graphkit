import { expect, test } from 'vitest'
import { createObstacleIndex } from './obstacle-index.js'
import type { Rect } from './types.js'

test('conservatively selects control-polygon and envelope candidates in input order', () => {
  const boxes: Rect[] = [
    { id: 'far', x: 1000, y: 1000, w: 10, h: 10 },
    { id: 'envelope', x: 300, y: 300, w: 20, h: 20, envelope: { x: 80, y: 40, w: 240, h: 280 } },
    { id: 'curve', x: 45, y: 75, w: 10, h: 10 },
  ]
  const query = createObstacleIndex(boxes)!
  const result = query({ start: { x: 0, y: 0 }, segments: [{ type: 'C', control1: { x: 0, y: 100 }, control2: { x: 100, y: 100 }, to: { x: 100, y: 0 } }] })
  expect(result.map(box => box.id)).toEqual(['envelope', 'curve'])
})

test('falls back for unindexable bounds or nonfinite geometry', () => {
  const boxes: Rect[] = [{ id: 'a', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', x: 100, y: 0, w: 10, h: 10 }]
  expect(createObstacleIndex([{ ...boxes[0]!, envelope: { x: 0, y: 0, w: -1, h: 5 } }])).toBeUndefined()
  expect(createObstacleIndex([{ ...boxes[0]!, envelope: { x: NaN, y: 0, w: 1, h: 5 } }])).toBeUndefined()
  expect(createObstacleIndex([{ ...boxes[0]!, x: Number.MAX_VALUE, w: Number.MAX_VALUE }])).toBeUndefined()
  expect(createObstacleIndex(boxes)!({ start: { x: Infinity, y: 0 }, segments: [] })).toBe(boxes)
})

test('keeps touching and negative-zero bounds as conservative candidates', () => {
  const boxes: Rect[] = [{ id: 'origin', x: -0, y: -0, w: 0, h: 0 }]
  const query = createObstacleIndex(boxes)!
  expect(query({ start: { x: -0, y: -0 }, segments: [{ type: 'L', to: { x: 0, y: 0 } }] })).toEqual(boxes)
})
