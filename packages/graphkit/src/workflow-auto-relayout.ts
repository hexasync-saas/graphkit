export interface AutoNode { id: string; parentId?: string; layer?: number; group?: { expanded: boolean }; }
export interface AutoEdge { id: string; source: string; target: string; layout?: boolean; }
export interface AutoGraph { nodes: readonly AutoNode[]; edges: readonly AutoEdge[] }
const stage = (node: AutoNode) => Number.isInteger(node.layer) && node.layer! >= 0 ? node.layer : undefined;
/** Source graphChange topology projection. Sizes, positions, and input order do not cause a layout. */
export function hasTopologyChange(before: AutoGraph, after: AutoGraph): boolean {
  const previousNodes = new Map(before.nodes.map(node => [node.id, node]));
  const previousEdges = new Map(before.edges.map(edge => [edge.id, edge]));
  if (previousNodes.size !== after.nodes.length || previousEdges.size !== after.edges.length) return true;
  for (const node of after.nodes) {
    const old = previousNodes.get(node.id);
    if (!old || old.parentId !== node.parentId || !!old.group !== !!node.group || old.group?.expanded !== node.group?.expanded || stage(old) !== stage(node)) return true;
  }
  for (const edge of after.edges) {
    const old = previousEdges.get(edge.id);
    if (!old || old.source !== edge.source || old.target !== edge.target || (old.layout === false) !== (edge.layout === false)) return true;
  }
  return false;
}
/** Coalesce commits and notify a running host request when a newer layout supersedes it. */
export function createAutoRelayout(run: (signal: AbortSignal) => Promise<unknown>, onError: (error: unknown) => void) {
  let disposed = false, scheduled = false, active: AbortController | undefined;
  return {
    request() {
      if (disposed) return;
      active?.abort();
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (disposed) return;
        const controller = new AbortController(); active = controller;
        Promise.resolve().then(() => { if (!controller.signal.aborted) return run(controller.signal); return undefined; }).catch(error => {
          if (controller.signal.aborted && (error === controller.signal.reason || (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError'))) return;
          if (!disposed) onError(error); else queueMicrotask(() => { throw error; });
        }).finally(() => { if (active === controller) active = undefined; });
      });
    },
    destroy() { disposed = true; active?.abort(); active = undefined; },
  };
}
/** Reject non-topological commits before projecting the visible hierarchy. */
export function mayChangeTopology(event: { nodes: { added: readonly AutoNode[]; removed: readonly AutoNode[]; updated: readonly {before: AutoNode; after: AutoNode}[] }; edges: { added: readonly AutoEdge[]; removed: readonly AutoEdge[]; updated: readonly {before: AutoEdge; after: AutoEdge}[] } }): boolean {
  if (event.nodes.added.length || event.nodes.removed.length || event.edges.added.length || event.edges.removed.length) return true;
  const node = (value: AutoNode & { hidden?: boolean }) => [value.parentId, stage(value), !!value.group, value.group?.expanded, !!value.hidden];
  const edge = (value: AutoEdge & { hidden?: boolean }) => [value.source, value.target, value.layout === false, !!value.hidden];
  const differs = (a: readonly unknown[], b: readonly unknown[]) => a.some((value, i) => value !== b[i]);
  return event.nodes.updated.some(item => differs(node(item.before), node(item.after))) || event.edges.updated.some(item => differs(edge(item.before), edge(item.after)));
}

/** Source flip classification; descendants of flipped groups may change while outside topology stays fixed. */
export function findGroupFlips(before: AutoGraph, after: AutoGraph): Set<string> | null {
  const old = new Map(before.nodes.map(node => [node.id,node]));
  const flipped = new Set(after.nodes.filter(node => old.get(node.id)?.group && node.group && old.get(node.id)!.group!.expanded !== node.group.expanded).map(node => node.id));
  if (!flipped.size) return null;
  const outside = (nodes: readonly AutoNode[]) => {
    const children = new Map<string, string[]>();
    for (const node of nodes) if (node.parentId !== undefined) { const list = children.get(node.parentId); if (list) list.push(node.id); else children.set(node.parentId,[node.id]); }
    const inside = new Set<string>(); const queue = [...flipped];
    for (let i=0;i<queue.length;i++) for (const child of children.get(queue[i]!) ?? []) if (!inside.has(child)) { inside.add(child); queue.push(child); }
    return new Set(nodes.filter(node => !inside.has(node.id)).map(node => node.id));
  };
  const a=outside(before.nodes),b=outside(after.nodes);
  if (a.size !== b.size || [...a].some(id=>!b.has(id))) return null;
  for (const node of after.nodes) if (b.has(node.id)) {
    const previous=old.get(node.id)!;
    if (previous.parentId!==node.parentId || stage(previous)!==stage(node) || !!previous.group!==!!node.group || (!flipped.has(node.id) && previous.group?.expanded!==node.group?.expanded)) return null;
  }
  const between=(edges:readonly AutoEdge[],ids:Set<string>)=>new Map(edges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target)&&!flipped.has(edge.source)&&!flipped.has(edge.target)).map(edge=>[edge.id,edge]));
  const beforeEdges=between(before.edges,a),afterEdges=between(after.edges,b);
  if(beforeEdges.size!==afterEdges.size)return null;
  for(const [id,edge] of afterEdges){const previous=beforeEdges.get(id);if(!previous||previous.source!==edge.source||previous.target!==edge.target||(previous.layout===false)!==(edge.layout===false))return null;}
  return flipped;
}
