import type { GraphState, GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';

/**
 * A framework-neutral revision store for APIs such as React's useSyncExternalStore.
 * The revision is stable between commits; graph reads follow the graph state's
 * detached snapshot contract, including its treatment of opaque host objects.
 * The server revision is fixed for hydration and may be supplied by the host.
 */
export function createWorkflowFrameworkStore<N extends GraphStateNode, E extends GraphStateEdge>(
  state: GraphState<N, E>,
  options: { serverRevision?: number } = {},
) {
  if (typeof state.getRevision !== 'function') throw new Error('Framework store requires graph revision support.');
  const revision = () => state.getRevision!();
  const serverRevision = options.serverRevision ?? revision();
  if (!Number.isSafeInteger(serverRevision) || serverRevision < 0) throw new TypeError('Invalid server graph revision.');
  let disposed = false;
  const stops = new Set<() => void>();
  const ensure = () => { if (disposed) throw new Error('Framework store is disposed.'); };
  return {
    getSnapshot(): number { ensure(); return revision(); },
    getServerSnapshot(): number { ensure(); return serverRevision; },
    getGraph(): GraphStateSnapshot<N, E> { ensure(); revision(); return state.getSnapshot(); },
    subscribe(listener: () => void): () => void {
      ensure(); if (typeof listener !== 'function') throw new TypeError('A store listener is required.');
      let active = true;
      const unsubscribe = state.subscribeChanges(() => { if (active && !disposed) listener(); });
      const stop = () => { if (!active) return; active = false; stops.delete(stop); unsubscribe(); };
      stops.add(stop); return stop;
    },
    dispose(): void { if (disposed) return; disposed = true; for (const stop of [...stops]) stop(); },
  };
}
