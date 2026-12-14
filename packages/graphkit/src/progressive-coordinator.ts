import { snapshotWorkflowEventData } from './graph-value.js'
import { routeEdgesFromSnapshot, type Route } from './routing/route-edges.js'
import { createWorkflowProgressiveMount, type WorkflowProgressiveClock, type WorkflowProgressiveEdge, type WorkflowProgressiveGraph, type WorkflowProgressiveNode, type WorkflowProgressiveOutcome } from './progressive-mount.js'
import { prepareWorkflowProgressiveGeometry, type WorkflowProgressiveGeometryCapability, type WorkflowProgressiveGeometrySnapshot } from './progressive-geometry.js'

/** Host adapters use the existing renderer; fallback must synchronously restore its full render path. */
export function createWorkflowProgressiveCoordinator<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge>(options: {
  clock: WorkflowProgressiveClock
  capability: WorkflowProgressiveGeometryCapability<N, E>
  captureTimeoutMs?: number
  hasNode(id: string): boolean
  hasEdge(id: string): boolean
  begin(snapshot: WorkflowProgressiveGeometrySnapshot, routes: ReadonlyMap<string, Route>): void
  mountNode(node: N, index: number): void
  mountEdge(edge: E, index: number, route: Route | undefined): void
  fallback(reason: unknown): void
  onError(error: unknown): void
}) {
  const timeout = options.captureTimeoutMs ?? 1000
  if (!Number.isFinite(timeout) || timeout < 0) throw new TypeError('Invalid progressive capture timeout.')
  let cancelCaptureTimeout: (() => void) | undefined
  let epoch = 0; let destroyed = false; let controller: AbortController | undefined
  let active: ReturnType<typeof createWorkflowProgressiveMount<N, E>> | undefined
  let completion: Promise<WorkflowProgressiveOutcome> = Promise.resolve('complete')
  let settle: ((outcome: WorkflowProgressiveOutcome) => void) | undefined
  const stop = () => {
    const abort = controller; const runner = active; const finish = settle; const cancelTimer = cancelCaptureTimeout
    controller = undefined; active = undefined; settle = undefined; cancelCaptureTimeout = undefined
    cancelTimer?.(); abort?.abort(); runner?.destroy(); finish?.('cancelled')
  }
  const fallback = (reason: unknown, current: number) => {
    if (destroyed || current !== epoch || !settle) return
    const abort = controller; const runner = active; const finish = settle; const cancelTimer = cancelCaptureTimeout
    controller = undefined; active = undefined; settle = undefined; cancelCaptureTimeout = undefined
    cancelTimer?.(); abort?.abort(reason); runner?.destroy()
    if (destroyed || current !== epoch) { finish?.('cancelled'); return }
    try { options.fallback(reason); finish?.('incomplete') }
    catch (error) { finish?.('failed'); options.onError(error) }
  }
  return {
    start(graph: WorkflowProgressiveGraph<N, E>, priority: readonly string[] = []) {
      if (destroyed) throw new Error('Progressive coordinator is disposed.')
      const current = ++epoch; stop()
      if (destroyed || current !== epoch) return Promise.resolve('cancelled')
      const abort = new AbortController(); controller = abort
      completion = new Promise(resolve => { settle = resolve })
      let remaining = timeout; let timer: ReturnType<typeof setTimeout> | undefined
      const scheduleTimeout = () => {
        const delay = Math.min(remaining, 2147483647)
        timer = setTimeout(() => { remaining -= delay; if (remaining > 0) scheduleTimeout(); else fallback(new Error('Progressive geometry capture timed out.'), current) }, delay)
      }
      cancelCaptureTimeout = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined }
      scheduleTimeout()
      let input: WorkflowProgressiveGraph<N, E>
      void Promise.resolve().then(() => {
        if (destroyed || current !== epoch || abort.signal.aborted) return undefined
        input = snapshotWorkflowEventData(graph)
        if (destroyed || current !== epoch || abort.signal.aborted) return undefined
        return options.capability.capture(input, abort.signal)
      }).then(snapshot => {
        const stale = () => destroyed || current !== epoch || abort.signal.aborted
        if (!snapshot) { if (!stale()) fallback('geometry snapshot is incomplete', current); return }
        const release = () => {
          try {
            const dispose = snapshot.dispose
            if (dispose !== undefined && typeof dispose !== 'function') throw new TypeError('Invalid geometry snapshot disposer.')
            dispose?.call(snapshot)
          } catch (error) { if (stale()) options.onError(error); else throw error }
        }
        if (stale()) { release(); return }
        cancelCaptureTimeout?.(); cancelCaptureTimeout = undefined
        let geometry: WorkflowProgressiveGeometrySnapshot | undefined
        try {
          const captureCurrent = options.capability.isCurrent(snapshot.revision)
          if (stale()) return
          if (!captureCurrent) { fallback('geometry revision changed', current); return }
          geometry = prepareWorkflowProgressiveGeometry(input, snapshot)
        } finally { release() }
        if (stale()) return
        if (!geometry) { fallback('geometry snapshot is incomplete', current); return }
        const routes = routeEdgesFromSnapshot(geometry.rects, geometry.edges)
        if (destroyed || current !== epoch || abort.signal.aborted) return
        const routeCurrent = options.capability.isCurrent(geometry.revision)
        if (destroyed || current !== epoch || abort.signal.aborted) return
        if (!routeCurrent) { fallback('geometry revision changed', current); return }
        options.begin(geometry, routes)
        if (destroyed || current !== epoch || abort.signal.aborted) return
        const check = () => {
          if (destroyed || current !== epoch || abort.signal.aborted) return false
          const valid = options.capability.isCurrent(geometry.revision)
          if (destroyed || current !== epoch || abort.signal.aborted) return false
          if (!valid) { fallback('geometry revision changed', current); return false }
          return true
        }
        const runner = createWorkflowProgressiveMount<N, E>({ clock: options.clock, hasNode: options.hasNode, hasEdge: options.hasEdge,
          mountNode(node, index) { if (check()) options.mountNode(node, index) },
          mountEdge(edge, index) { if (check()) options.mountEdge(edge, index, routes.get(edge.id)) },
          onError(error) { fallback(error, current) },
        })
        active = runner; runner.replace(input, priority)
        void runner.whenComplete().then(result => {
          if (destroyed || current !== epoch || active !== runner) return
          if (result !== 'complete') { fallback(`progressive job ${result}`, current); return }
          let valid: boolean
          try { valid = options.capability.isCurrent(geometry.revision) } catch (error) { fallback(error, current); return }
          if (destroyed || current !== epoch || active !== runner || abort.signal.aborted) return
          if (!valid) { fallback('geometry revision changed', current); return }
          active = undefined; controller = undefined; runner.destroy()
          const finish = settle; settle = undefined; finish?.('complete')
        })
      }).catch(error => fallback(error, current))
      return completion
    },
    /** A focus request during preparation must immediately restore the full canvas. */
    materializeNode(id: string): boolean {
      if (destroyed) return false
      if (!active) { if (settle) fallback('focus requested before preparation completed', epoch); return false }
      return active.materializeNode(id)
    },
    whenComplete() { return completion },
    invalidate() { if (!destroyed && settle) fallback('geometry invalidated', epoch) },
    destroy() { if (destroyed) return; destroyed = true; epoch++; stop() },
  }
}
