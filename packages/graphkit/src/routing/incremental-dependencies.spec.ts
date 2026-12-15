import { expect, test } from 'vitest'
import { planIncrementalRoutingDependencies } from './incremental-dependencies.js'
import { routeEdgesFromSnapshot, type RoutableEdge } from './route-edges.js'
import type { Rect } from './types.js'

const boxes: Rect[] = [
  { id: 'left', x: 0, y: 0, w: 220, h: 250 },
  { id: 'a', parent: 'left', x: 10, y: 20, w: 35, h: 35 },
  { id: 'b', parent: 'left', x: 120, y: 20, w: 35, h: 35 },
  { id: 'right', x: 400, y: 0, w: 220, h: 250 },
  { id: 'c', parent: 'right', x: 420, y: 20, w: 35, h: 35 },
  { id: 'd', parent: 'right', x: 520, y: 20, w: 35, h: 35 },
]
const parents = new Map(boxes.flatMap(box => box.parent ? [[box.id, box.parent] as const] : []))
const previous: RoutableEdge[] = [
  { id: 'ab', source: 'a', target: 'b' },
  { id: 'loop', source: 'a', target: 'a' },
  { id: 'cd', source: 'c', target: 'd' },
]

test('recomputes the entire affected component in original order and matches full routing', () => {
  const next = [...previous, { id: 'ab2', source: 'a', target: 'b' }]
  const plan = planIncrementalRoutingDependencies({ previous, next, parents, changedIds: new Set(['ab2']), fullInvalidation: false })
  expect(plan.reroute.map(edge => edge.id)).toEqual(['ab', 'loop', 'ab2'])
  const oldRoutes = routeEdgesFromSnapshot(boxes, previous)
  const replacement = routeEdgesFromSnapshot(boxes, plan.reroute)
  const incremental = new Map(next.map(edge => [edge.id, replacement.get(edge.id) ?? oldRoutes.get(edge.id)]))
  expect(incremental).toEqual(routeEdgesFromSnapshot(boxes, next))
})

test('joins dependencies through a cross-container endpoint and includes deleted edges', () => {
  const next = [...previous.filter(edge => edge.id !== 'loop'), { id: 'cross', source: 'a', target: 'c' }]
  const plan = planIncrementalRoutingDependencies({ previous, next, parents, changedIds: new Set(['loop', 'cross']), fullInvalidation: false })
  expect(plan.removed).toEqual(['loop'])
  expect(plan.reroute.map(edge => edge.id)).toEqual(['ab', 'cd', 'cross'])
  expect(routeEdgesFromSnapshot(boxes, plan.reroute)).toEqual(routeEdgesFromSnapshot(boxes, next))
})

test('geometry, hierarchy or opaque host behavior forces a complete pass', () => {
  const plan = planIncrementalRoutingDependencies({ previous, next: previous, parents, changedIds: new Set(), fullInvalidation: true })
  expect(plan.reroute).toEqual(previous)
})

test('falls back when an obstacle changes, matching a fresh route pass', () => {
  const moved = boxes.map(box => box.id === 'b' ? { ...box, x: box.x + 35 } : box)
  const plan = planIncrementalRoutingDependencies({ previous, next: previous, parents, changedIds: new Set(), fullInvalidation: true })
  expect(routeEdgesFromSnapshot(moved, plan.reroute)).toEqual(routeEdgesFromSnapshot(moved, previous))
})

test('preserves changed source order for parallel routes', () => {
  const before = [...previous, { id: 'parallel', source: 'a', target: 'b' }]
  const next = [before[3]!, ...before.slice(0, 3)]
  const plan = planIncrementalRoutingDependencies({ previous: before, next, parents, changedIds: new Set(['parallel']), fullInvalidation: false })
  const oldRoutes = routeEdgesFromSnapshot(boxes, before)
  const updated = routeEdgesFromSnapshot(boxes, plan.reroute)
  expect(new Map(next.map(edge => [edge.id, updated.get(edge.id) ?? oldRoutes.get(edge.id)]))).toEqual(routeEdgesFromSnapshot(boxes, next))
})

test('full invalidation does not inspect endpoint providers or invoke custom geometry', () => {
  const reads: string[] = []
  const opaque = new Proxy(previous[0]!, { get(target, property, receiver) {
    reads.push(String(property))
    if (property === 'source' || property === 'target') throw new Error('host provider must not run')
    return Reflect.get(target, property, receiver)
  } })
  const plan = planIncrementalRoutingDependencies({ previous: [opaque], next: [opaque], parents, changedIds: new Set(), fullInvalidation: true })
  expect(reads.every(property => property === 'id')).toBe(true)
  expect(plan.reroute[0]).toBe(opaque)
})

test('falls back for invalid cyclic hierarchy without walking it in the planner', () => {
  const cyclic = new Map([['a', 'b'], ['b', 'a']])
  const plan = planIncrementalRoutingDependencies({ previous, next: previous, parents: cyclic, changedIds: new Set(['ab']), fullInvalidation: false })
  expect(plan.reroute).toEqual(previous)
})

test('a moved edge invalidates both old and new dependency components', () => {
  const next = previous.map(edge => edge.id === 'ab' ? { ...edge, source: 'c', target: 'd' } : edge)
  const plan = planIncrementalRoutingDependencies({ previous, next, parents, changedIds: new Set(['ab']), fullInvalidation: false })
  expect(plan.reroute.map(edge => edge.id)).toEqual(['ab', 'loop', 'cd'])
  expect(routeEdgesFromSnapshot(boxes, plan.reroute)).toEqual(routeEdgesFromSnapshot(boxes, next))
})
