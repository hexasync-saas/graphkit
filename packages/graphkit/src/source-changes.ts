import { equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';

type BaseChange<T> =
  | { id: string; type: 'add' | 'replace'; item: T }
  | { id: string; type: 'remove' }
  | { id: string; type: 'select'; selected: boolean }
  | { id: string; type: 'update'; item: Partial<T> }
  | { id: string; type: 'data'; data: unknown; replace?: boolean };
export type SourceEdgeChange<E> = BaseChange<E>;
export type SourceNodeChange<N> = BaseChange<N>
  | { id: string; type: 'position'; position?: { x: number; y: number }; dragging?: boolean }
  | { id: string; type: 'dimensions'; dimensions?: { width: number; height: number }; resizing?: boolean; setAttributes?: boolean | 'width' | 'height' };

/** Apply the pinned source Changeset ordering to an opt-in graph-state update.
 * GraphState still validates its invariants and controls proposals/commits. Unknown IDs are ignored.
 * Input accepts a source Changeset's iterable interface or ordinary change arrays.
 */
export function createWorkflowSourceChanges<N extends GraphStateNode, E extends GraphStateEdge>(state: GraphState<N, E>) {
  function apply<T extends { id: string }>(previous: T[], iterable: Iterable<SourceNodeChange<T> | SourceEdgeChange<T>>, nodes: boolean): T[] {
    const grouped = new Map<string, (SourceNodeChange<T> | SourceEdgeChange<T>)[]>();
    const additions = new Map<string, T>();
    for (const change of iterable) {
      if (change.type === 'add') { additions.set(change.id, change.item); continue; }
      const group = grouped.get(change.id);
      if (group) group.push(change); else grouped.set(change.id, [change]);
    }
    const added = [...additions.values()];
    const addedIds = new Set(added.map(item => item.id));
    const result: T[] = [];
    for (const [items, isPrevious] of [[previous, true], [added, false]] as const) {
      itemLoop: for (const item of items) {
        if (!isPrevious && !addedIds.has(item.id)) continue;
        let next: Record<string, unknown> = { ...item };
        for (const change of grouped.get(item.id) ?? []) {
          switch (change.type) {
            case 'remove': addedIds.delete(item.id); continue itemLoop;
            case 'replace': next = { ...change.item }; break;
            case 'update': Object.assign(next, change.item); break;
            case 'select': next.selected = change.selected; break;
            case 'data': next.data = change.replace ? change.data : { ...(next.data as object), ...(change.data as object) }; break;
            case 'position':
              if (nodes && change.position !== undefined) next.position = change.position;
              if (nodes && change.dragging !== undefined) next.dragging = change.dragging;
              break;
            case 'dimensions':
              if (!nodes) break;
              if (change.dimensions !== undefined) {
                next.measured = { ...change.dimensions };
                if (change.setAttributes === true || change.setAttributes === 'width') next.width = change.dimensions.width;
                if (change.setAttributes === true || change.setAttributes === 'height') next.height = change.dimensions.height;
              }
              if (typeof change.resizing === 'boolean') next.resizing = change.resizing;
              break;
          }
        }
        result.push(next as T);
        addedIds.delete(item.id);
      }
    }
    return result;
  }
  return {
    applyNodeChanges(changes: Iterable<SourceNodeChange<N>>): void {
      state.setNodes(current => apply(current, copyValue([...changes], new WeakMap()), true));
    },
    applyEdgeChanges(changes: Iterable<SourceEdgeChange<E>>): void {
      state.setEdges(current => apply(current, copyValue([...changes], new WeakMap()), false));
    },
  };
}

export type SourceChangesDispatchResult = 'dispatched' | 'apply-requested' | 'superseded';
/** Delivers host-supplied changes as a distinct input event, never as a commit notification.
 * Iteration order is preserved as received; a source Changeset may already group its entries.
 * Auto-application is opt-in. `apply-requested` does not imply host acceptance or commit.
 */
export function createWorkflowSourceChangesDispatcher<N extends GraphStateNode, E extends GraphStateEdge>(
  state: GraphState<N, E>,
  options: {
    managed?: { nodes?: boolean; edges?: boolean };
    defaultEdgeDeletable?: boolean;
    onNodesChange?: (changes: readonly SourceNodeChange<N>[]) => void;
    onEdgesChange?: (changes: readonly SourceEdgeChange<E>[]) => void;
  } = {},
) {
  const apply = createWorkflowSourceChanges(state);
  let dispatching = false;
  function dispatch<T>(changes: Iterable<T>, notify: ((items: readonly T[]) => void) | undefined, managed: boolean, commit: (items: T[]) => void): SourceChangesDispatchResult {
    if (dispatching) throw new Error('Source changes dispatch is already in progress.');
    let changed = false;
    const revision = state.getRevision?.();
    const unsubscribe = revision === undefined ? state.subscribeChanges(() => { changed = true; }) : () => {};
    dispatching = true;
    try {
      const before = revision === undefined ? state.getSnapshot() : undefined;
      const input = copyValue([...changes], new WeakMap());
      if (revision !== undefined) { if (state.getRevision!() !== revision) return 'superseded'; }
      else { const verifyAfterInput = state.subscribeChanges(() => {}); verifyAfterInput(); if (changed || !equivalentSelection(before, state.getSnapshot())) return 'superseded'; }
      notify?.(copyValue(input, new WeakMap()));
      if (revision !== undefined) { if (state.getRevision!() !== revision) return 'superseded'; }
      else { const verifyActive = state.subscribeChanges(() => {}); verifyActive(); if (changed || !equivalentSelection(before, state.getSnapshot())) return 'superseded'; }
      if (!managed) return 'dispatched';
      commit(input);
      return 'apply-requested';
    } finally { dispatching = false; unsubscribe(); }
  }
  return {
    removeEdges: (input: string | { id: string; deletable?: boolean } | readonly (string | { id: string; deletable?: boolean })[] | ((edges: E[]) => string | { id: string; deletable?: boolean } | readonly (string | { id: string; deletable?: boolean })[])): SourceChangesDispatchResult | 'unchanged' => {
      const before = state.getSnapshot();
      const revision = state.getRevision?.();
      const value = typeof input === 'function' ? input(copyValue(before.edges, new WeakMap())) : input;
      if (revision !== undefined ? state.getRevision!() !== revision : !equivalentSelection(before, state.getSnapshot())) return 'superseded';
      const items = Array.isArray(value) ? value : [value];
      const existing = new Map(before.edges.map(edge => [edge.id, edge]));
      const grouped = new Map<string, SourceEdgeChange<E>[]>();
      for (const item of items) {
        if (typeof item !== 'string' && (!item || typeof item.id !== 'string')) throw new TypeError('Invalid edge reference.');
        const edge = typeof item === 'string' ? existing.get(item) : item;
        if (!edge || ((edge as { deletable?: boolean }).deletable ?? options.defaultEdgeDeletable) === false) continue;
        const group = grouped.get(edge.id) ?? [];
        group.push({ id: edge.id, type: 'remove' }); grouped.set(edge.id, group);
      }
      if (revision !== undefined ? state.getRevision!() !== revision : !equivalentSelection(before, state.getSnapshot())) return 'superseded';
      const changes = [...grouped.values()].flat();
      return changes.length ? dispatch(changes, options.onEdgesChange, options.managed?.edges === true, apply.applyEdgeChanges) : 'unchanged';
    },
    dispatchNodes: (changes: Iterable<SourceNodeChange<N>>) => dispatch(changes, options.onNodesChange, options.managed?.nodes === true, apply.applyNodeChanges),
    dispatchEdges: (changes: Iterable<SourceEdgeChange<E>>) => dispatch(changes, options.onEdgesChange, options.managed?.edges === true, apply.applyEdgeChanges),
  };
}
