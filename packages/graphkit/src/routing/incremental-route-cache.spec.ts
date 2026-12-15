import { expect, test, vi } from 'vitest'
import { createWorkflowIncrementalRouteCache } from './incremental-route-cache.js'
import * as router from './route-edges.js'
import type { Rect } from './types.js'

const boxes: Rect[] = [
  { id: 'one', x: 0, y: 0, w: 200, h: 220 },
  { id: 'a', parent: 'one', x: 15, y: 20, w: 30, h: 30 },
  { id: 'b', parent: 'one', x: 110, y: 70, w: 30, h: 30 },
  { id: 'two', x: 400, y: 0, w: 200, h: 220 },
  { id: 'c', parent: 'two', x: 415, y: 20, w: 30, h: 30 },
  { id: 'd', parent: 'two', x: 510, y: 70, w: 30, h: 30 },
]
const edges = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'aa', source: 'a', target: 'a' }, { id: 'cd', source: 'c', target: 'd' }]

test('incremental insertion, removal, reorder and moved endpoints match complete routing', () => {
  const cache = createWorkflowIncrementalRouteCache()
  const changes = [edges, [...edges, { id: 'parallel', source: 'a', target: 'b' }],
    [{ id: 'parallel', source: 'a', target: 'b' }, ...edges],
    [{ id: 'parallel', source: 'c', target: 'd' }, ...edges.filter(edge => edge.id !== 'aa')], edges]
  for (const graph of changes) { const result = cache.prepare(boxes, graph, true); expect([...result.routes]).toEqual([...router.routeEdgesFromSnapshot(boxes, graph)]); result.commit() }
})

test('geometry changes force all edges through the router; uncommitted and stale work cannot become baseline', () => {
  const spy = vi.spyOn(router, 'routeEdgesFromSnapshot'); const cache = createWorkflowIncrementalRouteCache()
  try {
    cache.prepare(boxes, edges, true).commit()
    const moved = boxes.map(rect => rect.id === 'b' ? { ...rect, x: rect.x + 30 } : rect)
    const stale = cache.prepare(moved, edges, true)
    const current = cache.prepare(boxes, [...edges, { id: 'new', source: 'c', target: 'd' }], true)
    stale.commit(); current.commit()
    expect(stale.routes).toEqual(router.routeEdgesFromSnapshot(moved, edges))
    expect(current.routes).toEqual(router.routeEdgesFromSnapshot(boxes, [...edges, { id: 'new', source: 'c', target: 'd' }]))
    expect(spy.mock.calls.some(([rects, links]) => rects === moved && links.length === edges.length)).toBe(true)
  } finally { spy.mockRestore() }
})

test('unknown provenance takes the full path without inspecting anchors for planning', () => {
  const cache = createWorkflowIncrementalRouteCache(); const spy = vi.spyOn(router, 'routeEdgesFromSnapshot')
  try { const result = cache.prepare(boxes, edges, false); expect(result.routes).toEqual(router.routeEdges(boxes, edges)); expect(spy).toHaveBeenCalledWith(boxes, edges); result.commit() } finally { spy.mockRestore() }
})

test('unknown host anchor getters retain full-router read order', () => {
  const reads: string[] = []
  const anchor = new Proxy({ x: 45, y: 35, side: 'right' as const }, { get(target, key, receiver) { reads.push(String(key)); return Reflect.get(target, key, receiver) } })
  const links = [{ id: 'anchored', source: 'a', target: 'b', sourcePort: 'right' as const, sourceAnchor: anchor }]
  const expected = router.routeEdgesFromSnapshot(boxes, links); const fullReads = [...reads]; reads.length = 0
  const actual = createWorkflowIncrementalRouteCache().prepare(boxes, links, false).routes
  expect(actual).toEqual(expected); expect(reads).toEqual(fullReads)
})

test('removed edges do not retain an old cached route', () => {
  const cache = createWorkflowIncrementalRouteCache(); cache.prepare(boxes, edges, true).commit()
  const next = edges.filter(edge => edge.id !== 'aa'); const result = cache.prepare(boxes, next, true)
  expect(result.routes.has('aa')).toBe(false); expect(result.routes).toEqual(router.routeEdgesFromSnapshot(boxes, next))
})

test('lane placement remains identical through additions and removal in a shared obstacle field', () => {
  const box = (id: string, x: number, y: number, h = 84): Rect => ({ id, x, y, w: 248, h })
  const rects = [box('P', 0, 0), box('M', 0, 250), box('Q', 0, 500), box('E', 400, 100), box('EF', 400, 200, 60), box('F', 400, 300), box('G', 400, 500), box('Y', -270, 500)]
  const qp = { id: 'qp', source: 'Q', target: 'P' }; const fe = { id: 'fe', source: 'F', target: 'E' }; const parallel = { id: 'qp2', source: 'Q', target: 'P' }
  const cache = createWorkflowIncrementalRouteCache()
  for (const links of [[qp], [fe, qp], [fe, qp, parallel], [qp, parallel]]) {
    const full = router.routeEdgesFromSnapshot(rects, links); const result = cache.prepare(rects, links, true)
    if (links.length === 2 && links[0]?.id === 'fe') expect(full.get('qp')?.kind).toBe('lane')
    expect([...result.routes]).toEqual([...full]); result.commit()
  }
})
