/** A node of a nested graph. A child names the frame or group that holds it in `parent`. */
export interface WorkflowNestedNode { readonly id: string; readonly parent?: string }

/**
 * A graph whose top-level nodes may each own a subgraph. A subgraph holds frames (whose `parent` is the owning
 * top-level node) and members (whose `parent` is their frame, or the owning node for a member without a frame).
 */
export interface WorkflowNestedGraph<N extends WorkflowNestedNode = WorkflowNestedNode> {
  readonly nodes: readonly N[];
  readonly subflows: ReadonlyMap<string, { readonly nodes: readonly N[] }>;
}

export interface WorkflowNestedQueries<N extends WorkflowNestedNode> {
  /**
   * The drawn node of `id`: a top-level node, a frame of an expanded top-level node, or a member of an expanded frame
   * (or a frameless member) of an expanded top-level node; undefined when the canvas does not draw it, a collapsed
   * frame's descendants included.
   */
  nodeById(graph: WorkflowNestedGraph<N>, id: string, expanded: ReadonlySet<string>): N | undefined;
  /**
   * Where an edge end is drawn: the deepest drawn ancestor of its inner `site` — the site itself while its top-level
   * node and frame are expanded, its frame while only the top-level node is, else `end` itself (a node without a
   * subgraph, a collapsed node, or a site its subgraph does not hold). The edge keeps its identity; only this end moves.
   */
  edgeEnd(graph: WorkflowNestedGraph<N>, end: string, site: string | undefined, expanded: ReadonlySet<string>): string;
  /** Whether `id` can be expanded: a top-level node with a subgraph, or a frame. */
  isGroup(graph: WorkflowNestedGraph<N>, id: string): boolean;
}

/**
 * Queries over nested graphs. `isFrame` tells a frame from a member. Each graph is indexed on its first query (one
 * pass over its nodes and subgraph nodes, held in a `WeakMap`), so every later query is O(1). The first entry wins
 * when an ID repeats.
 */
export function createWorkflowNestedQueries<N extends WorkflowNestedNode>(isFrame: (node: N) => boolean): WorkflowNestedQueries<N> {
  const lookups = new WeakMap<WorkflowNestedGraph<N>, { top: Map<string, N>; inner: Map<string, { node: N; owner: string }> }>();
  const lookupOf = (graph: WorkflowNestedGraph<N>) => {
    let lookup = lookups.get(graph);
    if (lookup === undefined) {
      const top = new Map<string, N>();
      for (const node of graph.nodes) if (!top.has(node.id)) top.set(node.id, node);
      const inner = new Map<string, { node: N; owner: string }>();
      for (const [owner, subflow] of graph.subflows) for (const node of subflow.nodes) if (!inner.has(node.id)) inner.set(node.id, { node, owner });
      lookups.set(graph, (lookup = { top, inner }));
    }
    return lookup;
  };
  /** Whether an inner node is drawn under `expanded`: a frame always, a member once its parent is. */
  const innerDrawn = (node: N, expanded: ReadonlySet<string>) => isFrame(node) || expanded.has(node.parent!);
  return {
    nodeById(graph, id, expanded) {
      const { top, inner } = lookupOf(graph);
      const node = top.get(id);
      if (node) return node;
      const found = inner.get(id);
      return found && expanded.has(found.owner) && innerDrawn(found.node, expanded) ? found.node : undefined;
    },
    edgeEnd(graph, end, site, expanded) {
      if (site === undefined || !expanded.has(end)) return end;
      const found = lookupOf(graph).inner.get(site);
      if (found === undefined || found.owner !== end) return end;
      return innerDrawn(found.node, expanded) ? found.node.id : found.node.parent!;
    },
    isGroup(graph, id) {
      if (graph.subflows.has(id)) return true;
      const found = lookupOf(graph).inner.get(id);
      return found !== undefined && isFrame(found.node);
    },
  };
}
