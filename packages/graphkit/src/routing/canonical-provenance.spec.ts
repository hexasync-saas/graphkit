import { expect, test } from 'vitest'
import { hasCanonicalWorkflowRoutingProvenance } from './canonical-provenance.js'

test('accepts owned primitive anchors and unanchored scalar records', () => {
  const boxes = [{ id: 'a', x: 0, y: 0, w: 20, h: 20 }]
  const links = [{ id: 'aa', source: 'a', target: 'a', sourceAnchor: { x: 0, y: 10, side: 'left' as const } }]
  expect(hasCanonicalWorkflowRoutingProvenance(boxes, links, [{ source: true, target: false }])).toBe(true)
})

test('rejects unowned anchors without touching nested host values', () => {
  let reads = 0
  const anchor = new Proxy({ x: 0, y: 10, side: 'left' as const }, { get(target, key, receiver) { reads++; return Reflect.get(target, key, receiver) } })
  const links = [{ id: 'aa', source: 'a', target: 'a', sourceAnchor: anchor }]
  expect(hasCanonicalWorkflowRoutingProvenance([], links, [{ source: false, target: false }])).toBe(false)
  expect(reads).toBe(0)
})

test('rejects visual predicates and non-primitive owned fields', () => {
  const visual = { clearance: { bounds: { x: 0, y: 0, width: 1, height: 1 }, intersects: () => true }, inner: { bounds: { x: 0, y: 0, width: 1, height: 1 }, intersects: () => true } }
  expect(hasCanonicalWorkflowRoutingProvenance([{ id: 'a', x: 0, y: 0, w: 1, h: 1, visual }], [], [])).toBe(false)
  const links = [{ id: 'aa', source: 'a', target: 'a', sourceAnchor: { x: NaN, y: 0, side: 'left' as const } }]
  expect(hasCanonicalWorkflowRoutingProvenance([], links, [{ source: true, target: false }])).toBe(true)
  const malformed = [{ id: 'aa', source: 'a', target: 'a', sourceAnchor: { x: '0' as unknown as number, y: 0, side: 'left' as const } }]
  expect(hasCanonicalWorkflowRoutingProvenance([], malformed, [{ source: true, target: false }])).toBe(false)
})
