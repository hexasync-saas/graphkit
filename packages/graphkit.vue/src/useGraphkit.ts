import { shallowRef, toValue, watch, type MaybeRefOrGetter, type ShallowRef } from 'vue';
import { createWorkflowFrameworkStore, type GraphState, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';

/** What `useGraphkit` follows: a canvas handle (its `graphState`) or a graph state. */
export type GraphkitSource<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge> = GraphState<N, E> | { readonly graphState: GraphState<N, E> };

export interface GraphkitGraph<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge> {
  /** The graph revision; it changes on every committed graph change. `undefined` while there is no source. */
  readonly revision: Readonly<ShallowRef<number | undefined>>;
  /** A detached snapshot of the graph at `revision`. `undefined` while there is no source. */
  readonly graph: Readonly<ShallowRef<GraphStateSnapshot<N, E> | undefined>>;
}

/**
 * Follows a canvas or graph state through `createWorkflowFrameworkStore`. The source may be a ref or a getter, so it
 * can start `undefined` and follow the `GraphkitCanvas` handle once it is ready:
 *
 * ```ts
 * const view = ref<GraphkitCanvasInstance>();
 * const { graph } = useGraphkit(() => view.value?.canvas);
 * ```
 *
 * Call it in `setup` or inside an `effectScope`; the subscription ends with that scope.
 */
export function useGraphkit<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge>(source: MaybeRefOrGetter<GraphkitSource<N, E> | null | undefined>): GraphkitGraph<N, E> {
  const revision = shallowRef<number>();
  const graph = shallowRef<GraphStateSnapshot<N, E>>();
  watch(() => stateOf(toValue(source)), (state, _previous, onCleanup) => {
    if (!state) { revision.value = undefined; graph.value = undefined; return; }
    const store = createWorkflowFrameworkStore(state);
    const read = () => { revision.value = store.getSnapshot(); graph.value = store.getGraph(); };
    read();
    store.subscribe(() => { if (store.getSnapshot() !== revision.value) read(); });
    onCleanup(() => store.dispose());
  }, { immediate: true });
  return { revision, graph };
}

function stateOf<N extends GraphStateNode, E extends GraphStateEdge>(source: GraphkitSource<N, E> | null | undefined): GraphState<N, E> | undefined {
  if (!source) return undefined;
  return 'graphState' in source ? source.graphState : source;
}
