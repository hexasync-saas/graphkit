
/** `'out'` follows arrows source → target, `'in'` follows them backwards, `'both'` is the union of the two walks. */
export type TraceDirection = 'in' | 'out' | 'both'

/** A number of arrows from the traced node (breadth-first rings), or `'all'`: no limit, loop edges not followed. */
export type TraceDepth = number | 'all'

export interface TraceOptions {
  direction: TraceDirection
  depth: TraceDepth
  /** `loopEdges(nodes, edges)` of the same graph. Computed when absent; a caller that traces often passes it once. */
  loops?: ReadonlySet<string>
}

/** The nodes and edges a trace shows. `nodes` always holds `nodeId`. */
export interface NodeTrace {
  nodeId: string
  nodes: ReadonlySet<string>
  edges: ReadonlySet<string>
}

export interface TraceNode { id: string }
export interface TraceEdge { id: string; source: string; target: string }

interface Adjacency {
  out: Map<string, TraceEdge[]>
  in: Map<string, TraceEdge[]>
}

/** Each node's outgoing and incoming edges, in edge input order. An edge naming an unknown node is absent. */
function adjacency(nodes: readonly TraceNode[], edges: readonly TraceEdge[]): Adjacency {
  const out = new Map<string, TraceEdge[]>(nodes.map((n) => [n.id, []]))
  const into = new Map<string, TraceEdge[]>(nodes.map((n) => [n.id, []]))
  for (const e of edges) {
    const from = out.get(e.source)
    const to = into.get(e.target)
    if (!from || !to) continue
    from.push(e)
    to.push(e)
  }
  return { out, in: into }
}

/**
 * The loop arrows (PRD §8 H2): walking depth-first from the entry nodes (nodes no edge points to, in definition
 * order; when there are none, the first node), then from every node not yet visited in definition order, an edge
 * whose target is still on the current walk. A self-loop is therefore always a loop. Each node's outgoing edges are
 * walked in edge input order.
 */
export function loopEdges(nodes: readonly TraceNode[], edges: readonly TraceEdge[]): ReadonlySet<string> {
  return findLoopEdges(nodes, adjacency(nodes, edges))
}

function findLoopEdges(nodes: readonly TraceNode[], adj: Adjacency): ReadonlySet<string> {
  const loops = new Set<string>()
  // Absent: not yet visited. true: on the current walk. false: walk finished.
  const onWalk = new Map<string, boolean>()

  // Iterative, so a long chain cannot overflow the call stack. A frame is a node and the next outgoing edge to try.
  const walk = (root: string) => {
    if (onWalk.has(root)) return
    onWalk.set(root, true)
    const stack: { id: string; next: number }[] = [{ id: root, next: 0 }]
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!
      const e = adj.out.get(frame.id)![frame.next++]
      if (e === undefined) {
        onWalk.set(frame.id, false)
        stack.pop()
        continue
      }
      const state = onWalk.get(e.target)
      if (state === true) loops.add(e.id)
      else if (state === undefined) {
        onWalk.set(e.target, true)
        stack.push({ id: e.target, next: 0 })
      }
    }
  }

  const entries = nodes.filter((n) => adj.in.get(n.id)!.length === 0)
  const roots = entries.length > 0 ? entries : nodes.slice(0, 1)
  for (const n of roots) walk(n.id)
  for (const n of nodes) walk(n.id)
  return loops
}

/** A numeric depth floored to an integer; below 1 or not finite counts as 1. */
function ringCount(depth: number): number {
  return Number.isFinite(depth) ? Math.max(1, Math.floor(depth)) : 1
}

/**
 * Breadth-first from `start` along one direction, `rings` arrows deep. Every edge leaving a node of the previous ring
 * is in the trace with its far end, unless `skip` drops it.
 */
function walkRings(
  adj: Adjacency,
  start: string,
  forward: boolean,
  rings: number,
  skip: (e: TraceEdge) => boolean,
  nodes: Set<string>,
  edges: Set<string>,
): void {
  const reached = new Set([start])
  let frontier = [start]
  for (let ring = 0; ring < rings && frontier.length > 0; ring++) {
    const next: string[] = []
    for (const id of frontier) {
      for (const e of (forward ? adj.out : adj.in).get(id)!) {
        if (skip(e)) continue
        const far = forward ? e.target : e.source
        edges.add(e.id)
        nodes.add(far)
        if (!reached.has(far)) {
          reached.add(far)
          next.push(far)
        }
      }
    }
    frontier = next
  }
}

/**
 * The trace of `nodeId` (PRD §8 H2), or `null` when it is not a node. A numeric depth counts arrows from the node and
 * follows every edge, loops included. `'all'` follows every edge except loop edges; a loop edge with the traced node
 * as source or target is still in the trace, with its far end. An edge naming an unknown node is ignored.
 */
export function traceNodes(
  nodes: readonly TraceNode[],
  edges: readonly TraceEdge[],
  nodeId: string,
  options: TraceOptions,
): NodeTrace | null {
  return trace(nodes, edges, nodeId, options, false)
}

/** Internal: caller certifies detached, stable graph records for the duration of this call. */
export function traceNodesFromSafeSnapshot(nodes: readonly TraceNode[], edges: readonly TraceEdge[], nodeId: string, options: TraceOptions): NodeTrace | null {
  return trace(nodes, edges, nodeId, options, true)
}

function trace(nodes: readonly TraceNode[], edges: readonly TraceEdge[], nodeId: string, options: TraceOptions, safeSnapshot: boolean): NodeTrace | null {
  if (!nodes.some((n) => n.id === nodeId)) return null
  const adj = adjacency(nodes, edges)
  const traceNodeIds = new Set([nodeId])
  const traceEdgeIds = new Set<string>()
  const { direction, depth } = options

  let rings: number
  let skip: (e: TraceEdge) => boolean
  if (depth === 'all') {
    const loops = options.loops ?? (safeSnapshot ? findLoopEdges(nodes, adj) : loopEdges(nodes, edges))
    rings = Infinity
    skip = (e) => loops.has(e.id)
    // The traced node's own loop edges, whatever the direction.
    for (const e of [...adj.out.get(nodeId)!, ...adj.in.get(nodeId)!]) {
      if (!loops.has(e.id)) continue
      traceEdgeIds.add(e.id)
      traceNodeIds.add(e.source === nodeId ? e.target : e.source)
    }
  } else {
    rings = ringCount(depth)
    skip = () => false
  }

  if (direction !== 'in') walkRings(adj, nodeId, true, rings, skip, traceNodeIds, traceEdgeIds)
  if (direction !== 'out') walkRings(adj, nodeId, false, rings, skip, traceNodeIds, traceEdgeIds)
  return { nodeId, nodes: traceNodeIds, edges: traceEdgeIds }
}

/** Text used alongside each node id for case-insensitive search. */
export interface SearchOptions<T> {
  text?: (node: T) => string | undefined
}

/** Return all matches, ranked by id prefix, id substring, then text, stable within each rank. */
export function searchNodes<T extends { id: string }>(nodes: readonly T[], query: string, options: SearchOptions<T> = {}): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...nodes]
  const ranks: [T[], T[], T[]] = [[], [], []]
  for (const node of nodes) {
    const id = node.id.toLowerCase()
    if (id.startsWith(q)) ranks[0].push(node)
    else if (id.includes(q)) ranks[1].push(node)
    else if (options.text?.(node)?.toLowerCase().includes(q)) ranks[2].push(node)
  }
  return [...ranks[0], ...ranks[1], ...ranks[2]]
}
