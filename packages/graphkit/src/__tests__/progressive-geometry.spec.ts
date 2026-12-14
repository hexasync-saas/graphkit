import { expect, it } from 'vitest'
import { prepareWorkflowProgressiveGeometry } from '../progressive-geometry.js'

const graph = { nodes: [{ id: 'a' }, { id: 'b', parentId: 'a' }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }
const geometry = { revision: 1, rects: [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', parent: 'a', x: 20, y: 20, w: 30, h: 20 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }

it('detaches complete canonical geometry from the host snapshot', () => {
  const result = prepareWorkflowProgressiveGeometry(graph, geometry)!
  expect(result).toEqual(geometry); expect(result.rects[0]).not.toBe(geometry.rects[0])
  geometry.rects[0]!.x = 7; expect(result.rects[0]!.x).toBe(0); geometry.rects[0]!.x = 0
})

it('requests full rendering for stale membership, parent, endpoint or measurement information', () => {
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: geometry.rects.slice(0, 1) })).toBeUndefined()
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: [{ ...geometry.rects[0]!, w: 0 }, geometry.rects[1]!] })).toBeUndefined()
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: [geometry.rects[0]!, { ...geometry.rects[1]!, parent: undefined }] })).toBeUndefined()
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, edges: [{ id: 'ab', source: 'b', target: 'a' }] })).toBeUndefined()
})

it('falls back before rendering for overflowed or unsupported envelope geometry', () => {
  const overflow = { ...geometry.rects[0]!, x: Number.MAX_VALUE, w: Number.MAX_VALUE }
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: [overflow, geometry.rects[1]!] })).toBeUndefined()
  const envelope = { ...geometry.rects[0]!, envelope: { x: 0, y: 0, w: 120, h: 80 } }
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: [envelope, geometry.rects[1]!] })).toBeUndefined()
})

it('falls back for unsupported shapes or port sides instead of using an invalid snapshot', () => {
  const invalidShape = { ...geometry.rects[0]!, shape: 'unknown' as never }
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, rects: [invalidShape, geometry.rects[1]!] })).toBeUndefined()
  expect(prepareWorkflowProgressiveGeometry(graph, { ...geometry, edges: [{ ...geometry.edges[0]!, sourcePort: 'unknown' as never }] })).toBeUndefined()
})
