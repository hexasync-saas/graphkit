export type WorkflowZIndexMode = 'basic' | 'auto' | 'manual';
export interface WorkflowStackNode { id: string; parentId?: string; zIndex?: number; selected?: boolean }
export interface WorkflowStackEdge { id: string; source: string; target: string; zIndex?: number; selected?: boolean }
export interface WorkflowStacking { nodes: ReadonlyMap<string, number>; edges: ReadonlyMap<string, number> }

/** Resolve fresh-snapshot z values; the host owns DOM layers and reruns this when graph state changes. */
export function resolveWorkflowStacking(nodes: readonly WorkflowStackNode[], edges: readonly WorkflowStackEdge[], options: { mode?: WorkflowZIndexMode; elevateNodesOnSelect?: boolean; elevateEdgesOnSelect?: boolean } = {}): WorkflowStacking {
  const mode = options.mode ?? 'basic';
  if (!['basic', 'auto', 'manual'].includes(mode)) throw new TypeError('Invalid z-index mode.');
  const byId = new Map<string, WorkflowStackNode>(); const edgeIds = new Set<string>();
  for (const node of nodes) { if (!node.id || byId.has(node.id) || (node.zIndex !== undefined && !Number.isFinite(node.zIndex))) throw new TypeError('Invalid or duplicate stacking node.'); byId.set(node.id, node); }
  for (const edge of edges) { if (!edge.id || edgeIds.has(edge.id) || (edge.zIndex !== undefined && !Number.isFinite(edge.zIndex))) throw new TypeError('Invalid or duplicate stacking edge.'); edgeIds.add(edge.id); }
  const nodeZ = new Map<string, number>(); const rootIndex = new Map<string, number>(); const waiting = new Map<string, WorkflowStackNode[]>();
  const processed = new Set<string>(); let counter = 0;
  const base = (node: WorkflowStackNode) => (node.zIndex ?? 0) + (mode !== 'manual' && options.elevateNodesOnSelect !== false && node.selected ? 1000 : 0);
  const visit = (initial: WorkflowStackNode) => {
    const stack = [initial];
    while (stack.length) {
      const node = stack.pop()!; if (processed.has(node.id)) continue;
      if (node.parentId && !processed.has(node.parentId)) { const children = waiting.get(node.parentId) ?? []; children.push(node); waiting.set(node.parentId, children); continue; }
      let z = base(node);
      if (node.parentId) {
        const parent = byId.get(node.parentId)!;
        if (mode === 'auto' && !parent.parentId && !rootIndex.has(parent.id)) { const index = ++counter; rootIndex.set(parent.id, index); nodeZ.set(parent.id, nodeZ.get(parent.id)! + index * 10); }
        if (rootIndex.has(parent.id)) counter = rootIndex.get(parent.id)!;
        const parentZ = nodeZ.get(parent.id)!; if (parentZ >= z) z = parentZ + 1;
      }
      if (!Number.isFinite(z)) throw new RangeError('Node z-index exceeds the supported numeric range.');
      nodeZ.set(node.id, z); processed.add(node.id);
      const children = waiting.get(node.id); if (children) { waiting.delete(node.id); for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!); }
    }
  };
  for (const node of nodes) visit(node);
  if (processed.size !== nodes.length) throw new Error('Stacking hierarchy has a missing parent or cycle.');
  // Source parity (workflow-canvas src/vue/lifecycle.ts:440-447 `elevateGroupedEdges`, over Vue Flow 1.48.2
  // `getEdgeZIndex(..., elevateEdgesOnSelect = false)`): unset means off for a flat graph and on for a grouped one.
  const elevate = options.elevateEdgesOnSelect ?? nodes.some(node => node.parentId !== undefined && byId.has(node.parentId));
  const edgeZ = new Map<string, number>();
  for (const edge of edges) {
    const source = byId.get(edge.source); const target = byId.get(edge.target);
    if (!source || !target) { edgeZ.set(edge.id, 0); continue; }
    const own = (edge.zIndex ?? 0) + (mode !== 'manual' && elevate && edge.selected ? 1000 : 0);
    const endpointZ = mode === 'manual' ? 0 : Math.max(source.parentId || (elevate && source.selected) ? nodeZ.get(source.id)! : 0, target.parentId || (elevate && target.selected) ? nodeZ.get(target.id)! : 0);
    const z = own + endpointZ; if (!Number.isFinite(z)) throw new RangeError('Edge z-index exceeds the supported numeric range.'); edgeZ.set(edge.id, z);
  }
  return { nodes: nodeZ, edges: edgeZ };
}
