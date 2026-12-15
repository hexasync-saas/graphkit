import { expect, it } from 'vitest'
import { createWorkflowProgressiveGeometryHost } from '../progressive-geometry-host.js'

it('captures host geometry in graph order and detects changed revisions', () => {
  let revision = 1
  const capability = createWorkflowProgressiveGeometryHost({ revision: () => revision,
    nodeRect: (node: { id: string }) => ({ id: node.id, x: 0, y: 0, w: 20, h: 20 }),
    edgeRoute: (edge: { id: string; source: string; target: string }) => ({ ...edge }),
  })
  const snapshot = capability.capture({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, new AbortController().signal)
  expect(snapshot).toMatchObject({ revision: 1, rects: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab' }] })
  revision++; expect(capability.isCurrent(1)).toBe(false)
})

it('aborts capture and rejects a revision change during resolution', () => {
  let revision = 1; const controller = new AbortController()
  const capability = createWorkflowProgressiveGeometryHost({ revision: () => revision,
    nodeRect: (node: { id: string }) => { revision++; return { id: node.id, x: 0, y: 0, w: 10, h: 10 } },
    edgeRoute: (edge: { id: string; source: string; target: string }) => ({ ...edge }),
  })
  expect(() => capability.capture({ nodes: [{ id: 'a' }], edges: [] }, controller.signal)).toThrow(/changed/)
  controller.abort(); expect(() => capability.capture({ nodes: [], edges: [] }, controller.signal)).toThrow()
})

it('does not call the host for an already aborted capture', () => {
  let calls = 0; const signal = AbortSignal.abort()
  const capability = createWorkflowProgressiveGeometryHost({ revision() { calls++; return 1 }, nodeRect: (node: { id: string }) => ({ id: node.id, x: 0, y: 0, w: 10, h: 10 }), edgeRoute: (edge: { id: string; source: string; target: string }) => edge })
  expect(() => capability.capture({ nodes: [], edges: [] }, signal)).toThrow(); expect(calls).toBe(0)
})
