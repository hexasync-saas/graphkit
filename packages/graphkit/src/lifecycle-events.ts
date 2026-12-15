import { snapshotWorkflowEventData } from './graph-value.js';
import type { WorkflowDiagnostic, WorkflowLifecycle } from './lifecycle.js';

export type WorkflowLifecycleHookEvent<N, I> =
  | { readonly type: 'init'; readonly instance: I }
  | { readonly type: 'nodesInitialized'; readonly nodes: readonly N[] }
  | { readonly type: 'updateNodeInternals'; readonly ids: readonly string[] }
  | { readonly type: 'error'; readonly diagnostic: WorkflowDiagnostic };

/** Bridges lifecycle readiness to host events; the host still owns DOM measurement and node updates. */
export function createWorkflowLifecycleEvents<N, I>(options: {
  readonly lifecycle: WorkflowLifecycle;
  readonly instance: I;
  readonly getNodes: () => readonly N[];
  /** Must schedule after the host has committed its DOM; defaults to a microtask. */
  readonly schedule?: (callback: () => void) => void;
}) {
  const { lifecycle, instance, getNodes } = options;
  const schedule = options.schedule ?? queueMicrotask;
  const listeners = new Set<(event: WorkflowLifecycleHookEvent<N, I>) => void>();
  const queue: WorkflowLifecycleHookEvent<N, I>[] = [];
  let disposed = false; let dispatching = false; let scheduled = false;
  let viewportInitialized = false; let nodesInitialized = false;
  const emit = (event: WorkflowLifecycleHookEvent<N, I>) => {
    if (disposed) return;
    queue.push(event); if (dispatching) return;
    dispatching = true; let failure: unknown; let failed = false;
    try {
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i]!;
        for (const listener of [...listeners]) if (!disposed && listeners.has(listener)) {
          try {
            const copy = item.type === 'nodesInitialized' ? { ...item, nodes: snapshotWorkflowEventData(item.nodes) }
              : item.type === 'updateNodeInternals' ? { ...item, ids: Object.freeze([...item.ids]) }
              : item.type === 'error' ? { ...item, diagnostic: snapshotWorkflowEventData(item.diagnostic) } : item;
            listener(Object.freeze(copy));
          } catch (error) { if (!failed) { failed = true; failure = error; } }
        }
      }
    } finally { queue.length = 0; dispatching = false; }
    if (failed) throw failure;
  };
  const flush = () => {
    scheduled = false; if (disposed) return;
    const snapshot = lifecycle.getSnapshot(); if (snapshot.phase !== 'mounted') return;
    const viewportReady = snapshot.viewport !== null;
    if (viewportReady && !viewportInitialized) { viewportInitialized = true; emit({ type: 'init', instance }); }
    else if (!viewportReady) viewportInitialized = false;
    if (disposed) return;
    const current = lifecycle.getSnapshot(); if (current.phase !== 'mounted') return;
    const ready = current.nodesMeasured;
    if (ready && !nodesInitialized) { nodesInitialized = true; emit({ type: 'nodesInitialized', nodes: snapshotWorkflowEventData(getNodes()) }); }
    else if (!ready) nodesInitialized = false;
  };
  const requestFlush = () => { if (!scheduled && !disposed) { scheduled = true; schedule(flush); } };
  const off = lifecycle.subscribe(event => {
    if (event.type === 'disposed') { dispose(); return; }
    if (event.type === 'error') emit({ type: 'error', diagnostic: snapshotWorkflowEventData(event.diagnostic) });
    else requestFlush();
  }, { replay: true });
  function dispose() { if (disposed) return; disposed = true; off(); listeners.clear(); queue.length = 0; }
  return {
    subscribe(listener: (event: WorkflowLifecycleHookEvent<N, I>) => void) {
      if (disposed) throw new Error('Workflow lifecycle events have been disposed.');
      listeners.add(listener); return () => { listeners.delete(listener); };
    },
    /** Invoke before the host requests a measurement; unknown and repeated IDs are preserved. */
    notifyNodeInternals(input: string | readonly string[]) {
      if (disposed) throw new Error('Workflow lifecycle events have been disposed.');
      const ids = typeof input === 'string' ? [input] : input;
      if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new TypeError('Invalid node IDs.');
      emit({ type: 'updateNodeInternals', ids: [...ids] });
    },
    dispose,
  };
}
