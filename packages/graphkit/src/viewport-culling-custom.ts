import { workflowCullingContainsFocus } from './viewport-culling-focus.js'
import { captureWorkflowCustomRenderer } from './custom-renderer-export.js'

/** A host certifies that disconnecting this renderer preserves its state and accessible proxy. */
export interface WorkflowCustomCullingLease<T extends HTMLElement | SVGElement = HTMLElement> {
  readonly proxy: T
  /** Called after the original element is detached. */
  suspended(): void
  /** Called after the same original element has been reconnected. */
  resume(): void
  /** Roll back a prepared lease or clean up after a failed resume. */
  abort(): void
}
export interface WorkflowCustomCullingCapability<T extends HTMLElement | SVGElement = HTMLElement> {
  /** A side-effect-free revision token that never repeats after any export-visible renderer change. */
  revision(): string | number | symbol
  /** Snapshot a connected or suspended renderer without changing its lifecycle. The detached visual must be self-contained. */
  snapshotForExport?(element: T, signal?: AbortSignal): { element: T; dispose(): void }
  /** Return null when lifecycle, accessibility or export cannot be preserved. */
  prepare(element: T, restore: (focus?: T extends SVGElement ? HTMLElement | SVGElement : HTMLElement) => boolean): WorkflowCustomCullingLease<T> | null
}

function composedContains(root: Element, target: Element): boolean {
  let current: Node | null = target
  while (current) {
    if (current === root) return true
    const parent: Node | null = current.parentNode
    current = parent ?? ('host' in current ? (current as ShadowRoot).host : null)
  }
  return false
}

/** Transactional single-renderer adapter; host callbacks may be reentrant. */
export function createWorkflowCustomCullingLease<T extends HTMLElement | SVGElement>(element: T, capability: WorkflowCustomCullingCapability<T>) {
  let current: { lease: WorkflowCustomCullingLease<T>; proxy: T; parent: Node; next: Node | null } | undefined; let disposed = false; let preparing = false; let resuming = false
  const restore = (focus?: HTMLElement | SVGElement): boolean => {
    const entry = current
    if (!entry || resuming) return false
    const { lease, proxy } = entry
    if (!entry.parent.isConnected) throw new Error('Custom culling parent was removed before restore.')
    resuming = true
    try {
      if (proxy.parentNode === entry.parent) proxy.replaceWith(element)
      else {
        entry.parent.insertBefore(element, entry.next?.parentNode === entry.parent ? entry.next : null)
        proxy.remove()
      }
      current = undefined
      try { lease.resume() } catch (error) { try { lease.abort() } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom culling resume and cleanup failed.') } throw error }
      if (!disposed && focus?.isConnected && composedContains(element, focus)) focus.focus({ preventScroll: true })
      return true
    } finally { resuming = false }
  }
  return {
    suspend(): boolean {
      if (disposed) throw new Error('Custom culling lease is disposed.')
      if (current || preparing || resuming || !element.isConnected || workflowCullingContainsFocus(element)) return false
      preparing = true
      let lease: WorkflowCustomCullingLease<T> | null = null; let committed = false; let failure: unknown; let failed = false
      const parent = element.parentNode; const next = element.nextSibling
      try {
        const revision = capability.revision()
        lease = capability.prepare(element, restore)
        if (!lease) return false
        const view = element.ownerDocument.defaultView; const proxy = lease.proxy
        if (!view || !(proxy instanceof (element instanceof view.SVGElement ? view.SVGElement : view.HTMLElement)) || proxy.ownerDocument !== element.ownerDocument || proxy.isConnected || proxy === element || element.contains(proxy) || typeof lease.suspended !== 'function' || typeof lease.resume !== 'function' || typeof lease.abort !== 'function') throw new TypeError('Invalid custom culling lease.')
        const unchanged = Object.is(revision, capability.revision())
        if (disposed || !parent || !element.isConnected || element.parentNode !== parent || element.nextSibling !== next || workflowCullingContainsFocus(element) || !unchanged || proxy.isConnected) return false
        const rollback = () => {
          if (element.parentNode === parent) return
          if (proxy.parentNode === parent) proxy.replaceWith(element)
          else if (parent.isConnected) { proxy.remove(); parent.insertBefore(element, next?.parentNode === parent ? next : null) }
          else throw new Error('Custom culling parent was removed during suspension.')
        }
        try { element.replaceWith(proxy) } catch (error) {
          try { rollback() } catch (failure) { throw new AggregateError([error, failure], 'Custom culling replacement and rollback failed.') }
          throw error
        }
        let stillCurrent: boolean
        try { stillCurrent = Object.is(revision, capability.revision()) } catch (error) {
          try { rollback() } catch (failure) { throw new AggregateError([error, failure], 'Custom culling revision and rollback failed.') }
          throw error
        }
        if (disposed || !parent.isConnected || proxy.parentNode !== parent || !stillCurrent) { rollback(); return false }
        current = { lease, proxy, parent, next }; committed = true
        try { lease.suspended() }
        catch (error) {
          if (current?.lease === lease) {
            try { rollback() } catch (failure) { throw new AggregateError([error, failure], 'Custom culling suspend and rollback failed.') }
            finally { current = undefined; committed = false }
          }
          throw error
        }
        if (current?.lease === lease) {
          let stable: boolean
          try { stable = Object.is(revision, capability.revision()) }
          catch (error) { try { restore() } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom culling revision and restore failed.') } throw error }
          if (current?.lease !== lease) return false
          if (!stable || disposed || proxy.parentNode !== parent) { restore(); return false }
        }
        return current?.lease === lease
      } catch (error) { failed = true; failure = error; throw error }
      finally {
        preparing = false
        if (lease && !committed && typeof lease.abort === 'function') {
          try { lease.abort() } catch (cleanup) { if (failed) throw new AggregateError([failure, cleanup], 'Custom culling operation and cleanup failed.'); throw cleanup }
        }
      }
    },
    restore,
    snapshotForExport(signal?: AbortSignal): { element: T; dispose(): void } {
      const entry = current
      if (!entry) throw new Error('Custom renderer is not suspended.')
      const snapshot = captureWorkflowCustomRenderer(element, capability, signal)
      if (current !== entry || snapshot.element === entry.proxy) {
        try { snapshot.dispose() } catch (cleanup) { throw new AggregateError([new Error('Custom renderer changed during export capture.'), cleanup], 'Custom export capture and cleanup failed.') }
        throw new Error('Custom renderer changed during export capture.')
      }
      return snapshot
    },
    revision() {
      const entry = current
      if (!entry) throw new Error('Custom renderer is not suspended.')
      const revision = capability.revision()
      if (current !== entry) throw new Error('Custom renderer changed during revision inspection.')
      return revision
    },
    isSuspended() { return !!current },
    destroy() { if (disposed) return; disposed = true; if (current) restore() },
  }
}
