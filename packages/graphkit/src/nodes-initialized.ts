import type { WorkflowLifecycle } from './lifecycle.js';

/** Framework-neutral observer for the lifecycle's current measurement readiness. */
export function observeWorkflowNodesInitialized(
  lifecycle: WorkflowLifecycle,
  options: { includeHiddenNodes?: boolean } = {},
) {
  const check = (value: { includeHiddenNodes?: boolean }) => {
    if (
      !value ||
      (value.includeHiddenNodes !== undefined &&
        typeof value.includeHiddenNodes !== 'boolean')
    )
      throw new TypeError('Invalid hidden-node measurement policy.');
  };
  if (!lifecycle.getNodesInitialized)
    throw new TypeError('Lifecycle does not expose measurement readiness.');
  const getNodesInitialized = lifecycle.getNodesInitialized.bind(lifecycle);
  check(options);
  let includeHiddenNodes = options.includeHiddenNodes ?? false;
  let destroyed = false;
  let version = 0;
  let current = getNodesInitialized({ includeHiddenNodes });
  const listeners = new Set<(value: boolean, previous: boolean) => void>();
  const update = () => {
    if (destroyed) return;
    const next = getNodesInitialized({ includeHiddenNodes });
    if (next === current) return;
    const old = current;
    current = next;
    const revision = ++version;
    let failed = false;
    let failure: unknown;
    for (const listener of [...listeners])
      if (!destroyed && version === revision && listeners.has(listener))
        try {
          listener(next, old);
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
        }
    if (failed) throw failure;
  };
  const stop = lifecycle.subscribe((event) => {
    try {
      update();
    } finally {
      if (event.type === 'disposed') {
        destroyed = true;
        listeners.clear();
      }
    }
  });
  return {
    get: () => current,
    setOptions(next: { includeHiddenNodes?: boolean }) {
      if (destroyed)
        throw new Error('Nodes initialized observer is destroyed.');
      check(next);
      includeHiddenNodes = next.includeHiddenNodes ?? false;
      update();
    },
    subscribe(listener: (value: boolean, previous: boolean) => void) {
      if (destroyed)
        throw new Error('Nodes initialized observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      listeners.clear();
    },
  };
}
