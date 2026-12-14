import type { WorkflowProgressiveClock } from './progressive-mount.js'

/** Coalesces actual ResizeObserver IDs; the host compares only those against its snapshot. */
export function createWorkflowProgressiveObserver(options: {
  clock: WorkflowProgressiveClock
  isCurrent(): boolean
  matches(id: string): boolean
  fallback(reason: unknown): void
}) {
  const dirty = new Set<string>(); let rootChanged = false; let disposed = false; let failed = false
  let cancel: (() => void) | undefined; let generation = 0
  const fail = (reason: unknown) => {
    if (disposed || failed) return
    failed = true; cancel?.(); cancel = undefined; dirty.clear(); options.fallback(reason)
  }
  const schedule = () => {
    if (disposed || failed || cancel) return
    cancel = options.clock.schedule(() => {
      cancel = undefined; if (disposed || failed) return
      const current = generation; const ids = [...dirty]; const root = rootChanged
      dirty.clear(); rootChanged = false
      const requeue = () => { for (const id of ids) dirty.add(id); rootChanged ||= root; schedule() }
      try {
        const revisionValid = options.isCurrent()
        if (disposed || failed) return
        if (current !== generation) { requeue(); return }
        if (!revisionValid || root) { fail(!revisionValid ? 'geometry revision changed' : 'viewport size changed'); return }
        for (const id of ids) {
          const matches = options.matches(id)
          if (disposed || failed) return
          if (current !== generation) { requeue(); return }
          if (!matches) { fail(`geometry mismatch: ${id}`); return }
        }
      } catch (error) { if (failed || disposed) throw error; fail(error) }
    })
  }
  return {
    invalidate(ids: readonly string[], viewportChanged = false) {
      if (disposed || failed) return
      for (const id of ids) dirty.add(id)
      rootChanged ||= viewportChanged; generation++; schedule()
    },
    destroy() { if (disposed) return; disposed = true; cancel?.(); cancel = undefined; dirty.clear() },
  }
}
