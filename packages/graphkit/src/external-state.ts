import type { GraphCommitEvent, GraphState, GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';

/** Host owns the transport, conflict resolution, reconnection and serialization.
 * The bridge forwards local or mixed-source commits, while suppressing only
 * commits that came entirely from this bridge's remote application. The host
 * must reconcile mixed-source events rather than treating them as remote-only.
 */
export function createWorkflowExternalState<N extends GraphStateNode, E extends GraphStateEdge>(state: GraphState<N, E>, options: {
  onLocalChange(event: GraphCommitEvent<N, E>, context: { includesRemote: boolean }): void;
}) {
  const remoteSource = Symbol('workflow-external-state'); let disposed = false;
  const unsubscribe = state.subscribeChanges(event => {
    const includesRemote = event.sources.includes(remoteSource);
    if (!disposed && !(event.sources.length === 1 && includesRemote)) options.onLocalChange(event, { includesRemote });
  });
  return {
    applyRemote(snapshot: GraphStateSnapshot<N, E>) {
      if (disposed) throw new Error('External state bridge is disposed.');
      state.sync(snapshot, { source: remoteSource });
    },
    dispose() { if (disposed) return; disposed = true; unsubscribe(); },
  };
}
