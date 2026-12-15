import type { WorkflowCustomCullingCapability } from './viewport-culling-custom.js';

/** Capture a custom renderer without changing its connection or lifecycle. */
export function captureWorkflowCustomRenderer<T extends HTMLElement | SVGElement>(
  element: T,
  capability: WorkflowCustomCullingCapability<T>,
  signal?: AbortSignal,
): { element: T; dispose(): void } {
  signal?.throwIfAborted();
  const parent = element.parentNode; const next = element.nextSibling; const connected = element.isConnected;
  const serialize = capability.snapshotForExport;
  if (typeof serialize !== 'function') throw new Error('Custom renderer does not provide an export snapshot.');
  const revision = capability.revision();
  signal?.throwIfAborted();
  if (element.isConnected !== connected || element.parentNode !== parent || element.nextSibling !== next) throw new Error('Custom renderer changed before export capture.');
  const snapshot = serialize.call(capability, element, signal);
  if (!snapshot) throw new TypeError('Custom renderer export snapshot requires cleanup.');
  const dispose = snapshot.dispose;
  if (typeof dispose !== 'function') throw new TypeError('Custom renderer export snapshot requires cleanup.');
  let released = false;
  const release = () => { if (!released) { released = true; dispose.call(snapshot); } };
  try {
    signal?.throwIfAborted();
    const copy = snapshot.element; const view = element.ownerDocument.defaultView;
    const unchanged = Object.is(revision, capability.revision());
    signal?.throwIfAborted();
    if (element.isConnected !== connected || element.parentNode !== parent || element.nextSibling !== next || !unchanged) throw new Error('Custom renderer changed during export capture.');
    if (!view || !(copy instanceof (element instanceof view.SVGElement ? view.SVGElement : view.HTMLElement)) || copy.ownerDocument !== element.ownerDocument || copy.isConnected || copy === element || copy.contains(element) || element.contains(copy)) throw new TypeError('Custom renderer export snapshot must be an independent detached element.');
    return { element: copy, dispose: release };
  } catch (error) {
    try { release(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom export capture and cleanup failed.'); }
    throw error;
  }
}
