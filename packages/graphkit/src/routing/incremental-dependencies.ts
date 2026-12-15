import { createWorkflowContainerIndex } from './container-index.js'
import type { RoutableEdge } from './route-edges.js'

/**
 * Conservative candidate set for internal, immutable snapshots only.
 * The caller must invalidate everything when geometry, hierarchy, predicates,
 * callback behavior or the safety of a snapshot is uncertain. `changedIds`
 * must include every changed descriptor and every edge whose relative order
 * changed; insertions and removals are detected separately. Parents must match
 * the router’s finite, acyclic box snapshot. No host callbacks run here.
 * Planning uses O(E + V log V) storage and O((V + E) log V) time,
 * where V includes parent and endpoint IDs and Map/Set operations are assumed
 * constant-time. Routing may still
 * affect the entire graph and has its own cost.
 */
export function planIncrementalRoutingDependencies(input: {
  previous: readonly RoutableEdge[]
  next: readonly RoutableEdge[]
  parents: ReadonlyMap<string, string>
  changedIds: ReadonlySet<string>
  fullInvalidation: boolean
}): { reroute: RoutableEdge[]; removed: string[] } {
  const { previous, next, parents, changedIds } = input
  const previousIds = new Set(previous.map(edge => edge.id))
  const nextIds = new Set(next.map(edge => edge.id))
  const removed = previous.filter(edge => !nextIds.has(edge.id)).map(edge => edge.id)
  if (input.fullInvalidation) return { reroute: [...next], removed }

  // An ID joins both snapshots, so endpoint/container changes connect both
  // old and new dependency components. Arrays retain source order.
  const ids = new Map<string, number>()
  const roots: number[] = []
  const sizes: number[] = []
  const find = (value: number): number => {
    let root = value
    while (roots[root] !== root) root = roots[root]!
    while (roots[value] !== value) { const parent = roots[value]!; roots[value] = root; value = parent }
    return root
  }
  const join = (a: number, b: number) => {
    let x = find(a); let y = find(b)
    if (x === y) return
    if (sizes[x]! < sizes[y]!) [x, y] = [y, x]
    roots[y] = x; sizes[x] = sizes[x]! + sizes[y]!
  }
  const edgeIndex = (id: string) => {
    const existing = ids.get(id)
    if (existing !== undefined) return existing
    const index = roots.length; roots.push(index); sizes.push(1); ids.set(id, index); return index
  }
  const nodes = new Map<string, number>()
  const containers = new Map<string | undefined, number>()
  const allEdges = [...previous, ...next]
  const edgeContainer = createWorkflowContainerIndex(parents, allEdges.flatMap(edge => [edge.source, edge.target]))
  // A cyclic hierarchy has no valid LCA. Leave the full router to the caller.
  if (!edgeContainer) return { reroute: [...next], removed }
  const attach = (map: Map<string | undefined, number>, key: string | undefined, index: number) => {
    const existing = map.get(key)
    if (existing === undefined) map.set(key, index); else join(index, existing)
  }
  for (const edge of allEdges) {
    const index = edgeIndex(edge.id)
    attach(nodes, edge.source, index); attach(nodes, edge.target, index)
    attach(containers, edgeContainer(edge.source, edge.target), index)
  }
  const affected = new Set<number>()
  for (const id of [...changedIds, ...removed, ...next.filter(edge => !previousIds.has(edge.id)).map(edge => edge.id)]) { const index = ids.get(id); if (index !== undefined) affected.add(find(index)) }
  return { reroute: next.filter(edge => affected.has(find(ids.get(edge.id)!))), removed }
}
