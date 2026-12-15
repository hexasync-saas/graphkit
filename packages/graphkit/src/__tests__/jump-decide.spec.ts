import { describe, expect, test } from 'vitest'
import type { Rect } from '../routing/types.js'
import { decideClearness, decideJumps, gapBetween } from '../jump-links.js'
import { routeEdges } from '../routing/index.js'

const box = (id: string, x: number, y: number): Rect => ({ id, x, y, w: 100, h: 100 })

describe('gapBetween', () => {
  test('overlapping → 0, touching → 0, 30 px across and 40 px down → 50', () => {
    const a = box('a', 0, 0)
    expect(gapBetween(a, box('b', 50, 50))).toBe(0)
    expect(gapBetween(a, box('b', 100, 0))).toBe(0)
    expect(gapBetween(a, box('b', 130, 140))).toBe(50)
  })
})

describe('decideJumps', () => {
  const threshold = 100
  const edge = { id: 'a->b', source: 'a', target: 'b' }
  // Box b sits `gap` px to the right of box a.
  const rectsAt = (gap: number) => [box('a', 0, 0), box('b', 100 + gap, 0)]

  test('hysteresis sequence', () => {
    let state: ReadonlySet<string> = new Set()
    const step = (gap: number) => {
      state = decideJumps(rectsAt(gap), [edge], threshold, state)
      return state.has(edge.id)
    }
    expect(step(100)).toBe(false) // exactly the threshold: not greater, stays an arrow
    expect(step(101)).toBe(true)
    expect(step(80)).toBe(true)
    expect(step(75)).toBe(true) // exactly 75 %: not below, stays a jump
    expect(step(70)).toBe(false)
    expect(step(90)).toBe(false)
  })

  test('removed edge forgets its state', () => {
    const jumped = decideJumps(rectsAt(200), [edge], threshold, new Set())
    expect(jumped.has(edge.id)).toBe(true)
    const removed = decideJumps(rectsAt(200), [], threshold, jumped)
    expect(removed.has(edge.id)).toBe(false)
    // Re-added between 75 % and the threshold: judged as an arrow.
    expect(decideJumps(rectsAt(90), [edge], threshold, removed).has(edge.id)).toBe(false)
  })

  test('an edge to an unknown rect is never a jump, even if it was one, and does not throw (condition 9)', () => {
    const dangling = { id: 'a->gone', source: 'a', target: 'gone' }
    expect(decideJumps(rectsAt(200), [dangling], threshold, new Set([dangling.id])).size).toBe(0)
  })
})

test('reuses full-graph routes only when the first pass includes all edges', () => {
  const rects = [box('a', 0, 0), box('b', 200, 0), box('c', 400, 0)]
  const edges = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ac', source: 'a', target: 'c' }]
  const routes = routeEdges(rects, edges)
  expect(decideClearness(rects, edges, new Set(), new Set(), routes)).toEqual(decideClearness(rects, edges, new Set(), new Set()))
  // Removing a distance jump changes endpoint spreading, so full-graph routes cannot be reused.
  const misleadingRoutes = new Map([...routes].map(([id, route]) => [id, { ...route, clear: false }]))
  expect(decideClearness(rects, edges, new Set(['ac']), new Set(), misleadingRoutes)).toEqual(decideClearness(rects, edges, new Set(['ac']), new Set()))
})

test('preserves large finite border gaps without width-sum overflow and keeps jump decisions symmetric', () => {
  const a = { id: 'a', x: -1e308, y: 0, w: 1e308, h: 10 }; const b = { id: 'b', x: 1e307, y: 0, w: 1e308, h: 10 };
  expect(gapBetween(a, b)).toBe(1e307); expect(gapBetween(b, a)).toBe(1e307);
  expect([...decideJumps([a, b], [{ id: 'e', source: 'a', target: 'b' }], 1e306, new Set())]).toEqual(['e']);
  const touching = { ...b, x: 0 }; const overlap = { ...b, x: -1e307 };
  expect(gapBetween(a, touching)).toBe(0); expect(gapBetween(a, overlap)).toBe(0);
});

test('preserves ordinary observable property-read order and getter behavior', () => {
  const calls: string[] = [];
  const tracked = (id: string, values: { x: number; y: number; w: number; h: number }) => {
    const result = { id } as { id: string; x: number; y: number; w: number; h: number };
    for (const key of ['x', 'y', 'w', 'h'] as const) Object.defineProperty(result, key, { get() { calls.push(`${id}.${key}`); return values[key]; } });
    return result;
  };
  expect(gapBetween(tracked('a', { x: 0, y: 0, w: 10, h: 10 }), tracked('b', { x: 13, y: 14, w: 10, h: 10 }))).toBe(5);
  expect(calls).toEqual(['a.x','a.w','b.x','b.w','a.w','b.w','a.y','a.h','b.y','b.h','a.h','b.h']);
});
