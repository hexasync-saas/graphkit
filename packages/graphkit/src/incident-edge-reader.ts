/** Read incident edges in graph order, caching only snapshots proven safe by the owner. */
export function createWorkflowIncidentEdgeReader<E extends { source: string; target: string }>(options: {
  readEdges(): readonly E[];
  revision?: () => number;
  canCache?: () => boolean;
}): (nodeId: string) => readonly E[] {
  let cachedRevision: number | undefined;
  let cached: Map<string, E[]> | undefined;
  return nodeId => {
    const version = options.revision?.();
    const safe = version !== undefined && options.canCache?.() === true;
    if (!safe) {
      cached = undefined; cachedRevision = undefined;
      return options.readEdges().filter(edge => edge.source === nodeId || edge.target === nodeId);
    }
    if (!cached || cachedRevision !== version) {
      const edges = options.readEdges();
      const index = new Map<string, E[]>();
      const add = (id: string, edge: E) => { const list = index.get(id); if (list) list.push(edge); else index.set(id, [edge]); };
      for (const edge of edges) { add(edge.source, edge); if (edge.target !== edge.source) add(edge.target, edge); }
      if (options.revision?.() === version && options.canCache?.() === true) { cached = index; cachedRevision = version; }
      else { cached = undefined; cachedRevision = undefined; }
      return index.get(nodeId) ?? [];
    }
    return cached.get(nodeId) ?? [];
  };
}
