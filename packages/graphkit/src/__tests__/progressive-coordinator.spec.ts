import { expect, it, vi } from 'vitest'
import { createWorkflowProgressiveCoordinator } from '../progressive-coordinator.js'
import type { WorkflowProgressiveClock } from '../progressive-mount.js'

function setup() {
  const frames: Array<() => void> = []; let revision = 1; const mounted = new Set<string>(); const calls: string[] = []
  const clock: WorkflowProgressiveClock = { now: () => 0, schedule(callback) { let live = true; frames.push(() => { if (live) callback() }); return () => { live = false } } }
  const graph = { nodes: [{ id: 'a' }, { id: 'b', parentId: 'a' }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }
  const options = { clock, capability: { capture: (_graph: typeof graph, _signal: AbortSignal) => ({ revision, rects: [{ id: 'a', x: 0, y: 0, w: 20, h: 20 }, { id: 'b', parent: 'a', x: 50, y: 0, w: 20, h: 20 }], edges: graph.edges }), isCurrent: (value: string | number) => value === revision },
    hasNode: (id: string) => mounted.has(id), hasEdge: () => false,
    begin: vi.fn(() => { calls.push('begin') }), mountNode: (node: { id: string }) => { mounted.add(node.id); calls.push(node.id) },
    mountEdge: (edge: { id: string }, _index: number, route: unknown) => { expect(route).toBeDefined(); calls.push(edge.id) },
    fallback: vi.fn(() => { calls.push('fallback') }), onError: vi.fn(),
  }
  return { graph, options, calls, frames, setRevision(value: number) { revision = value }, drain() { while (frames.length) frames.shift()!() } }
}

it('mounts ancestors and ready edges with a single stable capability revision', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  const done = job.start(f.graph, ['b']); await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await done).toBe('complete'); expect(f.calls).toEqual(['begin', 'a', 'b', 'ab']); job.destroy()
})

it('cancels a stale graph and falls back if revision changes before commit', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  const old = job.start(f.graph); const current = job.start(f.graph); expect(await old).toBe('cancelled')
  await Promise.resolve(); await Promise.resolve(); f.setRevision(2); f.drain()
  expect(await current).toBe('incomplete'); expect(f.options.fallback).toHaveBeenCalledOnce(); job.destroy()
})

it('falls back for focus requested during preparation instead of silently losing focus', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  const done = job.start(f.graph); expect(job.materializeNode('b')).toBe(false)
  expect(await done).toBe('incomplete'); expect(f.options.fallback).toHaveBeenCalledOnce(); job.destroy()
})

it('does not settle a replacement started synchronously by the fallback callback', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  let replacement: Promise<string> | undefined
  f.options.fallback.mockImplementationOnce(() => { replacement = job.start(f.graph) })
  const first = job.start(f.graph); job.invalidate(); expect(await first).toBe('incomplete')
  await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await replacement).toBe('complete'); job.destroy()
})

it('does not commit an old item if the revision callback synchronously rebases', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  const prior = f.options.capability.isCurrent; let checks = 0; let replacement: Promise<string> | undefined
  f.options.capability.isCurrent = value => { checks++; if (checks === 3) replacement = job.start(f.graph); return prior(value) }
  const first = job.start(f.graph); await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await first).toBe('cancelled'); await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await replacement).toBe('complete'); expect(f.calls).toEqual(['begin', 'begin', 'a', 'b', 'ab']); job.destroy()
})

it('preserves the job started by a synchronous capture abort listener', async () => {
  const f = setup(); const originalCapture = f.options.capability.capture
  let replacement: Promise<string> | undefined; let firstCapture = true
  f.options.capability.capture = (_graph, signal) => {
    if (firstCapture) { firstCapture = false; signal.addEventListener('abort', () => { replacement = job.start(f.graph) }, { once: true }) }
    return originalCapture(_graph, signal)
  }
  const job = createWorkflowProgressiveCoordinator(f.options)
  const first = job.start(f.graph); await Promise.resolve()
  const intervening = job.start(f.graph)
  expect(await first).toBe('cancelled'); expect(await intervening).toBe('cancelled')
  await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await replacement).toBe('complete'); job.destroy()
})

it('does not invoke a superseded capture before its microtask starts', async () => {
  const f = setup(); const capture = vi.spyOn(f.options.capability, 'capture'); const job = createWorkflowProgressiveCoordinator(f.options)
  const first = job.start(f.graph); const second = job.start(f.graph)
  expect(await first).toBe('cancelled'); await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await second).toBe('complete'); expect(capture).toHaveBeenCalledOnce(); job.destroy()
})

it('does not call fallback a second time when a reentrant cancellation is followed by an error', async () => {
  const f = setup(); const job = createWorkflowProgressiveCoordinator(f.options)
  f.options.begin.mockImplementationOnce(() => { job.invalidate(); throw new Error('stale begin') })
  const done = job.start(f.graph); await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  expect(await done).toBe('incomplete'); expect(f.options.fallback).toHaveBeenCalledOnce(); expect(f.options.onError).not.toHaveBeenCalled(); job.destroy()
})

it('checks the host revision again after the last mount', async () => {
  const f = setup(); const mount = f.options.mountEdge
  f.options.mountEdge = (edge, index, route) => { mount(edge, index, route); f.setRevision(2) }
  const job = createWorkflowProgressiveCoordinator(f.options); const done = job.start(f.graph)
  await Promise.resolve(); await Promise.resolve(); f.drain()
  expect(await done).toBe('incomplete'); expect(f.options.fallback).toHaveBeenCalledOnce(); job.destroy()
})

it('does not let the geometry capability mutate the graph snapshot used by the job', async () => {
  const f = setup(); const capture = f.options.capability.capture
  f.options.capability.capture = (graph, signal) => { graph.nodes[0]!.id = 'changed'; return capture(graph, signal) }
  const job = createWorkflowProgressiveCoordinator(f.options); const done = job.start(f.graph)
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  expect(await done).toBe('incomplete'); expect(f.graph.nodes[0]!.id).toBe('a'); expect(f.options.fallback).toHaveBeenCalledOnce(); job.destroy()
})

it('times out a stalled capture, aborts it and ignores its late result', async () => {
  vi.useFakeTimers(); const f = setup(); let signal: AbortSignal | undefined; let resolveCapture: ((value: ReturnType<typeof f.options.capability.capture>) => void) | undefined
  const capability = { isCurrent: f.options.capability.isCurrent, capture(_graph: typeof f.graph, next: AbortSignal) { signal = next; return new Promise<ReturnType<typeof f.options.capability.capture>>(resolve => { resolveCapture = resolve }) } }
  const job = createWorkflowProgressiveCoordinator({ ...f.options, capability, captureTimeoutMs: 20 })
  try {
    const done = job.start(f.graph); await Promise.resolve(); vi.advanceTimersByTime(20)
    expect(await done).toBe('incomplete'); expect(signal?.aborted).toBe(true); expect(f.options.fallback).toHaveBeenCalledOnce()
    const dispose = vi.fn(); const snapshot = { ...f.options.capability.capture(f.graph, new AbortController().signal), dispose }
    resolveCapture!(snapshot); await Promise.resolve(); await Promise.resolve(); f.drain()
    expect(dispose).toHaveBeenCalledOnce(); expect(f.options.begin).not.toHaveBeenCalled()
  } finally { job.destroy(); vi.useRealTimers() }
})

it('releases capture-owned resources once after making a detached snapshot', async () => {
  const f = setup(); const dispose = vi.fn(); const capture = f.options.capability.capture
  f.options.capability.capture = (graph, signal) => ({ ...capture(graph, signal), dispose })
  const job = createWorkflowProgressiveCoordinator(f.options); const done = job.start(f.graph)
  await Promise.resolve(); await Promise.resolve(); f.drain(); expect(await done).toBe('complete')
  expect(dispose).toHaveBeenCalledOnce(); job.destroy(); expect(dispose).toHaveBeenCalledOnce()
})
