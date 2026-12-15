import { equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';

type Data<T> = T extends { data?: infer D } ? D | (NonNullable<D> extends object ? Partial<NonNullable<D>> : never) : unknown;
type Update<T, U> = U | ((record: Readonly<T>) => U);
export type SourceUpdateResult = 'committed' | 'proposed' | 'cancelled' | 'unchanged' | 'indeterminate' | 'not-found' | 'unresolved';

/** Opt-in source-style missing-ID handling and internal-node callbacks.
 * Results reflect synchronous observations only; later controlled host acceptance is separate.
 * Internal node resolution remains host-owned; no synthetic internal geometry is supplied.
 */
export function createWorkflowSourceUpdatePolicy<N extends GraphStateNode, E extends GraphStateEdge, I extends N = N>(
  state: GraphState<N, E>,
  options: { getInternalNode?: (id: string) => I | undefined } = {},
) {
  function observe(kind: 'nodes' | 'edges', id: string, apply: () => void): SourceUpdateResult {
    const before = kind === 'nodes' ? state.getNode(id) : state.getEdge(id);
    let expected: N | E | undefined;
    const unsubscribe = state.subscribeProposals(proposal => {
      if (proposal.collection !== kind) return;
      for (const change of proposal.changes) {
        if (change.type === 'replace' && change.id === id) expected = change.item;
        else if (change.type === 'update' && change.id === id && before) expected = { ...before, ...change.patch, id } as N | E;
      }
    });
    try { apply(); } finally { unsubscribe(); }
    const after = kind === 'nodes' ? state.getNode(id) : state.getEdge(id);
    if (!expected) return equivalentSelection(before, after) ? 'cancelled' : 'indeterminate';
    if (equivalentSelection(before, expected)) return equivalentSelection(after, expected) ? 'unchanged' : 'indeterminate';
    if (equivalentSelection(after, expected)) return 'committed';
    return equivalentSelection(before, after) ? 'proposed' : 'indeterminate';
  }
  function nodeUpdate(id: string, apply: (node: I) => void): SourceUpdateResult {
    // Getters remain readable after disposal; subscribeChanges verifies the lifecycle first.
    let changed = false;
    const unsubscribe = state.subscribeChanges(() => { changed = true; });
    try {
      const record = state.getNode(id);
      if (!record) return 'not-found';
      if (!options.getInternalNode) return 'unresolved';
      const internal = options.getInternalNode(id);
      if (changed || !equivalentSelection(state.getNode(id), record)) throw new Error('Graph state changed during internal node resolution.');
      if (!internal) return 'unresolved';
      if (internal.id !== id) throw new Error('Internal node resolver returned a different ID.');
      return observe('nodes', id, () => apply(copyValue(internal, new WeakMap())));
    } finally { unsubscribe(); }
  }
  function edgeUpdate(id: string, apply: () => void): SourceUpdateResult {
    const unsubscribe = state.subscribeChanges(() => {});
    try {
      if (!state.getEdge(id)) return 'not-found';
      return observe('edges', id, apply);
    } finally { unsubscribe(); }
  }
  function updateNode(id: string, update: Update<I, Partial<Omit<N, 'id'>>>, settings?: { replace?: false }): SourceUpdateResult;
  function updateNode(id: string, update: Update<I, N>, settings: { replace: true }): SourceUpdateResult;
  function updateNode(id: string, update: Update<I, N | Partial<Omit<N, 'id'>>>, settings?: { replace?: boolean }): SourceUpdateResult {
    return nodeUpdate(id, internal => {
      const value = typeof update === 'function' ? () => update(internal) : update;
      if (settings?.replace) state.updateNode(id, value as N | (() => N), { replace: true });
      else state.updateNode(id, value);
    });
  }
  function updateEdge(id: string, update: Update<E, Partial<Omit<E, 'id'>>>, settings?: { replace?: false }): SourceUpdateResult;
  function updateEdge(id: string, update: Update<E, E>, settings: { replace: true }): SourceUpdateResult;
  function updateEdge(id: string, update: Update<E, E | Partial<Omit<E, 'id'>>>, settings?: { replace?: boolean }): SourceUpdateResult {
    return edgeUpdate(id, () => {
      if (settings?.replace) state.updateEdge(id, update as Update<E, E>, { replace: true });
      else state.updateEdge(id, update);
    });
  }
  return {
    updateNode,
    updateNodeData(id: string, update: Update<I, Data<N>>, settings?: { replace?: boolean }): SourceUpdateResult {
      return nodeUpdate(id, internal => state.updateNode(id, node => {
        const next = typeof update === 'function' ? (update as (node: Readonly<I>) => Data<N>)(internal) : update;
        const data = settings?.replace ? next : { ...(node as N & { data?: object }).data, ...(next as object) };
        return { data } as unknown as Partial<Omit<N, 'id'>>;
      }));
    },
    updateEdge,
    updateEdgeData(id: string, update: Update<E, Data<E>>, settings?: { replace?: boolean }): SourceUpdateResult {
      return edgeUpdate(id, () => state.updateEdge(id, edge => {
        const next = typeof update === 'function' ? (update as (edge: Readonly<E>) => Data<E>)(edge) : update;
        const data = settings?.replace ? next : { ...(edge as E & { data?: object }).data, ...(next as object) };
        return { data } as unknown as Partial<Omit<E, 'id'>>;
      }));
    },
  };
}
