/** Graph-order keyboard navigation; callers supply the visible graph in display order. */
export type WorkflowNavigationAction = 'next' | 'previous' | 'prevSibling' | 'nextSibling';
export interface WorkflowNavigationMemory {
  readonly parent: ReadonlyMap<string, string>;
  readonly child: ReadonlyMap<string, string>;
}
export interface WorkflowNavigationPlan {
  readonly nodeId: string | null;
  /** Apply this memory only after the host accepts the selection. Reset it after a new layout. */
  readonly memory: WorkflowNavigationMemory;
}

/**
 * Plan one move without mutating graph or memory. Parallel edges count once and self-loops,
 * hidden elements and dangling edges do not create navigable neighbors. Neighbor order follows
 * edge order. Siblings wrap; distinct entry nodes use node order. If the current node is absent,
 * the visible entry node, or the first visible node, is chosen. A remembered branch is used only
 * while the corresponding edge is still present.
 */
export function planWorkflowNodeNavigation(
  graph: { readonly nodes: readonly { id: string; hidden?: boolean }[]; readonly edges: readonly { source: string; target: string; hidden?: boolean }[] },
  current: string | null,
  action: WorkflowNavigationAction,
  memory: WorkflowNavigationMemory = { parent: new Map(), child: new Map() },
  entry?: string,
): WorkflowNavigationPlan {
  if (!['next', 'previous', 'prevSibling', 'nextSibling'].includes(action)) throw new TypeError('Invalid navigation action.');
  const nodeIds = graph.nodes.filter(node => !node.hidden).map(node => node.id);
  const known = new Set(nodeIds); const incoming = new Map<string, string[]>(); const outgoing = new Map<string, string[]>();
  for (const id of nodeIds) { incoming.set(id, []); outgoing.set(id, []); }
  const seen = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.hidden || edge.source === edge.target || !known.has(edge.source) || !known.has(edge.target)) continue;
    const key = JSON.stringify([edge.source, edge.target]); if (seen.has(key)) continue; seen.add(key);
    outgoing.get(edge.source)!.push(edge.target); incoming.get(edge.target)!.push(edge.source);
  }
  const parents = new Map(memory.parent); const children = new Map(memory.child);
  const result = (nodeId: string | null): WorkflowNavigationPlan => ({ nodeId, memory: { parent: parents, child: children } });
  if (current === null || !known.has(current)) return result(entry && known.has(entry) ? entry : nodeIds[0] ?? null);
  const choose = (items: readonly string[], preferred: string | undefined) => preferred !== undefined && items.includes(preferred) ? preferred : items[0];
  const remember = (parent: string, child: string) => { parents.set(child, parent); children.set(parent, child); };
  if (action === 'next') {
    const child = choose(outgoing.get(current)!, children.get(current));
    if (child !== undefined) remember(current, child);
    return result(child ?? null);
  }
  const parent = choose(incoming.get(current)!, parents.get(current));
  if (action === 'previous') {
    if (parent !== undefined) remember(parent, current);
    return result(parent ?? null);
  }
  const siblings = parent === undefined ? nodeIds.filter(id => !incoming.get(id)!.length) : outgoing.get(parent)!;
  const index = siblings.indexOf(current);
  if (index < 0 || siblings.length < 2) return result(null);
  const next = siblings[(index + (action === 'nextSibling' ? 1 : siblings.length - 1)) % siblings.length]!;
  if (parent !== undefined) remember(parent, next);
  return result(next);
}
