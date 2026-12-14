import { useMemo, useSyncExternalStore } from 'react';
import { createWorkflowFrameworkStore, type GraphState, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';

/** What `useGraphkit` follows: a canvas handle (its `graphState`) or a graph state. */
export type GraphkitSource<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge> = GraphState<N, E> | { readonly graphState: GraphState<N, E> };

export interface GraphkitGraph<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge> {
  /** The graph revision; it changes on every committed graph change. `undefined` while there is no source. */
  readonly revision: number | undefined;
  /** A detached snapshot of the graph at `revision`, read once per revision. `undefined` while there is no source. */
  readonly graph: GraphStateSnapshot<N, E> | undefined;
}

const subscribeToNothing = () => () => {};
const readNothing = () => undefined;

/**
 * Follows a canvas or graph state with `useSyncExternalStore` over `createWorkflowFrameworkStore`, so the host
 * re-renders on each committed graph change. The source may be `null` until the canvas exists:
 *
 * ```tsx
 * const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
 * const { graph } = useGraphkit(canvas);
 * return <GraphkitCanvas ref={setCanvas} graph={initial} />;
 * ```
 */
export function useGraphkit<N extends GraphStateNode = WorkflowCanvasNode, E extends GraphStateEdge = WorkflowCanvasEdge>(source: GraphkitSource<N, E> | null | undefined): GraphkitGraph<N, E> {
  const state = source ? ('graphState' in source ? source.graphState : source) : undefined;
  const store = useMemo(() => (state ? createWorkflowFrameworkStore(state) : undefined), [state]);
  const revision = useSyncExternalStore<number | undefined>(store?.subscribe ?? subscribeToNothing, store?.getSnapshot ?? readNothing, store?.getServerSnapshot ?? readNothing);
  const graph = useMemo(() => (store && revision !== undefined ? store.getGraph() : undefined), [store, revision]);
  return { revision, graph };
}
