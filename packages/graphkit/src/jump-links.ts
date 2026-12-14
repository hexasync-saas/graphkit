import type { Rect } from './routing/types.js'
import { routeEdges, type RoutableEdge } from './routing/index.js'
import { createSnapshotRoutingPasses, routeEdgesFromSnapshot } from './routing/route-edges.js'

export interface JumpEdge extends RoutableEdge { variant?: 'default' | 'failure'; layout?: boolean; jump?: boolean; label?: string }
interface GraphNode { id: string }
type GraphEdge = JumpEdge
function closest(list: readonly GraphEdge[], dist: (edge: GraphEdge) => number): GraphEdge | undefined {
  let best: GraphEdge | undefined
  for (const edge of list) if (best === undefined || dist(edge) < dist(best)) best = edge
  return best
}

/**
 * The main arrows of a graph (PRD §8 N1, N2; story 7.2): for every node but a root, the one incoming edge that keeps
 * it joined to a root. Returns their ids. Reads only the nodes' definition order and each edge's `id`, `source`,
 * `target`, `variant` and `layout`, so the result is the same before and after any layout. Internal: not a package
 * export (N4). The one computation both the hint (`hintedEdges`) and the canvas's never-jump set use.
 *
 * 1. **Candidates.** An edge the layout places a node by (not `layout: false`) between two different nodes, both in
 *    `nodesInDefinitionOrder`. An overlay, a self-loop, or an edge naming an unknown node, is never a main arrow and
 *    is no node's incoming edge: letting an overlay win would leave its target with no laid-out main arrow.
 * 2. **Preferred** incoming edge of a node: the closest non-failure candidate in definition order, else the closest
 *    one, the first listed winning a tie — `layoutHint`'s `closest`, the edge it keeps for a fan-in.
 * 3. **Roots:** the nodes with no candidate incoming edge, in definition order. A root has no main arrow.
 * 4. **Reach.** A node is reached when the source of its preferred edge is reached; that edge is then its main arrow.
 *    A traversal from each newly reached node along preferred edges, not a sweep repeated until nothing changes.
 * 5. **Repair.** While nodes remain unreached, their preferred edges form a cycle cut off from every root. Each
 *    unreached node with a candidate edge from a reached node takes its best such edge by step 2's rule; of those
 *    nodes, the one whose edge spans least in definition order (ties: the node earlier in definition order) is reached
 *    by it, its main arrow, and step 4 continues. If no unreached node has such an edge, the first unreached node in
 *    definition order becomes a root.
 *
 * A node id given twice counts once, at its first place (G15). Each crossing edge updates its target once at most;
 * a heap selects the next repair in O((nodes + edges) log(edges + 1)) time and O(nodes + edges) space.
 */
export function mainArrows(
  nodesInDefinitionOrder: readonly Pick<GraphNode, 'id'>[],
  edges: readonly GraphEdge[],
): Set<string> {
  const index = new Map<string, number>()
  const order: string[] = []
  for (const n of nodesInDefinitionOrder) {
    if (index.has(n.id)) continue
    index.set(n.id, order.length)
    order.push(n.id)
  }
  const at = (id: string) => index.get(id)!
  const span = (e: GraphEdge) => Math.abs(at(e.source) - at(e.target))
  const best = (list: readonly GraphEdge[]) =>
    closest(
      list.filter((e) => e.variant !== 'failure'),
      span,
    ) ?? closest(list, span)

  // Step 1.
  const candidates = edges.filter(
    (e) => e.layout !== false && e.source !== e.target && index.has(e.source) && index.has(e.target),
  )
  const incoming = new Map<string, GraphEdge[]>()
  for (const e of candidates) {
    const list = incoming.get(e.target)
    if (list) list.push(e)
    else incoming.set(e.target, [e])
  }

  // Step 2, kept as: source → the nodes whose preferred edge leaves it, so step 4 walks forward from a reached node.
  const preferred = new Map<string, GraphEdge>()
  const preferredFrom = new Map<string, string[]>()
  for (const [target, list] of incoming) {
    const e = best(list)!
    preferred.set(target, e)
    const from = preferredFrom.get(e.source)
    if (from) from.push(target)
    else preferredFrom.set(e.source, [target])
  }

  const outgoing = new Map<string, GraphEdge[]>()
  const edgeOrder = new Map<GraphEdge, number>()
  candidates.forEach((edge, i) => {
    if (!edgeOrder.has(edge)) edgeOrder.set(edge, i)
    const list = outgoing.get(edge.source)
    if (list) list.push(edge)
    else outgoing.set(edge.source, [edge])
  })
  const reached = new Set<string>()
  const main = new Set<string>()
  // Per target, prefer non-failure first, then the shortest span, then input order.
  const crossing = new Map<string, GraphEdge>()
  const betterForTarget = (a: GraphEdge, b: GraphEdge) => {
    const af = a.variant === 'failure', bf = b.variant === 'failure'
    return af !== bf ? !af : span(a) !== span(b) ? span(a) < span(b) : edgeOrder.get(a)! < edgeOrder.get(b)!
  }
  // Across targets, only span and target order decide; stale entries are discarded on removal.
  const before = (a: GraphEdge, b: GraphEdge) => span(a) < span(b) || (span(a) === span(b) && at(a.target) < at(b.target))
  const heap: GraphEdge[] = []
  function push(edge: GraphEdge) {
    let i = heap.length
    heap.push(edge)
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2)
      if (!before(edge, heap[parent]!)) break
      heap[i] = heap[parent]!
      i = parent
    }
    heap[i] = edge
  }
  function pop(): GraphEdge | undefined {
    const first = heap[0]
    const last = heap.pop()
    if (heap.length && last) {
      let i = 0
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        if (child + 1 < heap.length && before(heap[child + 1]!, heap[child]!)) child++
        if (!before(heap[child]!, last)) break
        heap[i] = heap[child]!
        i = child
      }
      heap[i] = last
    }
    return first
  }
  function reach(id: string, by?: GraphEdge) {
    reached.add(id)
    if (by) main.add(by.id)
    const stack = [id]
    for (let u = stack.pop(); u !== undefined; u = stack.pop()) {
      for (const edge of outgoing.get(u) ?? []) {
        if (reached.has(edge.target)) continue
        const old = crossing.get(edge.target)
        if (!old || betterForTarget(edge, old)) {
          crossing.set(edge.target, edge)
          push(edge)
        }
      }
      for (const v of preferredFrom.get(u) ?? []) {
        if (reached.has(v)) continue
        reached.add(v)
        main.add(preferred.get(v)!.id)
        stack.push(v)
      }
    }
  }

  for (const id of order) if (!incoming.has(id)) reach(id)
  let first = 0
  while (reached.size < order.length) {
    let pick = pop()
    while (pick && (reached.has(pick.target) || crossing.get(pick.target) !== pick)) pick = pop()
    if (pick) reach(pick.target, pick)
    else {
      while (reached.has(order[first]!)) first++
      reach(order[first]!)
    }
  }
  return main
}


/** A jump turns back into an arrow only below this fraction of the threshold (PRD §5.4). */
export const JUMP_DRAW_BACK = 0.75

/** Border-to-border distance of two boxes; 0 when they overlap or touch. */
export function gapBetween(a: Rect, b: Rect): number {
  let ax: number, aw: number, bx: number, bw: number, aw2: number, bw2: number
  const xDistance = Math.abs((ax = a.x) + (aw = a.w) / 2 - ((bx = b.x) + (bw = b.w) / 2))
  const widths = (aw2 = a.w) + (bw2 = b.w)
  let dx = Math.max(0, xDistance - widths / 2)
  if ((!Number.isFinite(xDistance) || !Number.isFinite(widths)) && [ax, aw, bx, bw].every(Number.isFinite) && aw >= 0 && bw >= 0 && Object.is(aw, aw2) && Object.is(bw, bw2)) {
    dx = Math.max(0, bx - (ax + aw), ax - (bx + bw))
  }
  let ay: number, ah: number, by: number, bh: number, ah2: number, bh2: number
  const yDistance = Math.abs((ay = a.y) + (ah = a.h) / 2 - ((by = b.y) + (bh = b.h) / 2))
  const heights = (ah2 = a.h) + (bh2 = b.h)
  let dy = Math.max(0, yDistance - heights / 2)
  if ((!Number.isFinite(yDistance) || !Number.isFinite(heights)) && [ay, ah, by, bh].every(Number.isFinite) && ah >= 0 && bh >= 0 && Object.is(ah, ah2) && Object.is(bh, bh2)) {
    dy = Math.max(0, by - (ay + ah), ay - (by + bh))
  }
  return Math.hypot(dx, dy)
}

/**
 * The edges that are jumps now. `previous` is the set this function returned last time; an edge absent from it
 * is judged as an arrow. The result holds only ids of `edges` whose ends are both in `rects`, so a removed edge's
 * state is dropped.
 */
export function decideJumps(
  rects: readonly Rect[],
  edges: readonly Pick<GraphEdge, 'id' | 'source' | 'target'>[],
  threshold: number,
  previous: ReadonlySet<string>,
): Set<string> {
  const byId = new Map(rects.map((r) => [r.id, r]))
  const jumps = new Set<string>()
  for (const e of edges) {
    const a = byId.get(e.source)
    const b = byId.get(e.target)
    if (!a || !b) continue
    const gap = gapBetween(a, b)
    const jump = previous.has(e.id) ? gap >= threshold * JUMP_DRAW_BACK : gap > threshold
    if (jump) jumps.add(e.id)
  }
  return jumps
}

type RouteClearness = (rects: readonly Rect[], edges: readonly RoutableEdge[]) => ReadonlyMap<string, { clear: boolean }>

/** Compute both blocked-route passes. `fullRoutes`, when supplied, must be for these exact rects and all edges. */
export function decideClearness(rects: readonly Rect[], edges: readonly RoutableEdge[], distance: ReadonlySet<string>, noJump: ReadonlySet<string>, fullRoutes?: ReadonlyMap<string, { clear: boolean }>): { pass1: Set<string>; pass2: Set<string> } {
  return decideClearnessCore(rects, edges, distance, noJump, fullRoutes, routeEdges)
}

function decideClearnessCore(rects: readonly Rect[], edges: readonly RoutableEdge[], distance: ReadonlySet<string>, noJump: ReadonlySet<string>, fullRoutes: ReadonlyMap<string, { clear: boolean }> | undefined, route: RouteClearness): { pass1: Set<string>; pass2: Set<string> } {
  const input = edges.filter((edge) => !distance.has(edge.id))
  const blocked = (routes: ReadonlyMap<string, { clear: boolean }>) => {
    const result = new Set<string>()
    for (const [id, route] of routes) if (!route.clear && !noJump.has(id)) result.add(id)
    return result
  }
  const pass1 = blocked(input.length === edges.length && fullRoutes ? fullRoutes : route(rects, input))
  return { pass1, pass2: pass1.size ? blocked(route(rects, input.filter((edge) => !pass1.has(edge.id)))) : new Set() }
}

/** Classify all eligible edges; protected main arrows and jump:false remain drawn even if blocked. */
export function classifyJumps(nodes: readonly GraphNode[], rects: readonly Rect[], edges: readonly JumpEdge[], threshold: number, previous: ReadonlySet<string> = new Set(), fullRoutes?: ReadonlyMap<string, { clear: boolean }>): { jumps: Set<string>; distance: Set<string>; noJump: Set<string>; pass1: Set<string>; pass2: Set<string> } {
  return classifyJumpsCore(nodes, rects, edges, threshold, previous, fullRoutes, routeEdges)
}

/**
 * Internal only: rects must be immutable plain snapshots during classification. `passes` continues the passes that
 * produced `fullRoutes`, so both blocked-route passes reuse what those already decided.
 */
export function classifyJumpsFromSnapshot(nodes: readonly GraphNode[], rects: readonly Rect[], edges: readonly JumpEdge[], threshold: number, previous: ReadonlySet<string> = new Set(), fullRoutes?: ReadonlyMap<string, { clear: boolean }>, passes = createSnapshotRoutingPasses(rects)): { jumps: Set<string>; distance: Set<string>; noJump: Set<string>; pass1: Set<string>; pass2: Set<string> } {
  return classifyJumpsCore(nodes, rects, edges, threshold, previous, fullRoutes, (_rects, input) => routeEdgesFromSnapshot(rects, input, passes))
}

function classifyJumpsCore(nodes: readonly GraphNode[], rects: readonly Rect[], edges: readonly JumpEdge[], threshold: number, previous: ReadonlySet<string>, fullRoutes: ReadonlyMap<string, { clear: boolean }> | undefined, route: RouteClearness): { jumps: Set<string>; distance: Set<string>; noJump: Set<string>; pass1: Set<string>; pass2: Set<string> } {
  const noJump = mainArrows(nodes, edges)
  for (const edge of edges) if (edge.jump === false) noJump.add(edge.id)
  const distance = decideJumps(rects, edges.filter((edge) => !noJump.has(edge.id)), threshold, previous)
  const { pass1, pass2 } = decideClearnessCore(rects, edges, distance, noJump, fullRoutes, route)
  return { jumps: new Set([...distance, ...pass1, ...pass2]), distance, noJump, pass1, pass2 }
}

/** Group every jump in edge definition order for chips and incoming counters. */
export function groupJumpLinks<T extends RoutableEdge>(edges: readonly T[], jumps: ReadonlySet<string>): { incoming: Map<string, T[]>; outgoing: Map<string, T[]> } {
  const incoming = new Map<string, T[]>()
  const outgoing = new Map<string, T[]>()
  const add = (map: Map<string, T[]>, id: string, edge: T) => {
    const list = map.get(id)
    if (list) list.push(edge)
    else map.set(id, [edge])
  }
  for (const edge of edges) if (jumps.has(edge.id)) { add(outgoing, edge.source, edge); add(incoming, edge.target, edge) }
  return { incoming, outgoing }
}

/** Jump links attached to a hovered node, or included in an active trace, are temporarily revealed. */
export function revealedJumpLinks(edges: readonly RoutableEdge[], jumps: ReadonlySet<string>, hovered: string | null, traced: ReadonlySet<string> = new Set()): Set<string> {
  const result = new Set<string>()
  for (const edge of edges) if (jumps.has(edge.id) && (edge.source === hovered || edge.target === hovered || traced.has(edge.id))) result.add(edge.id)
  return result
}

export interface JumpViewport { x: number; y: number; zoom: number }
/** Calculate jump viewport in host coordinates, respecting the host's zoom bounds. */
export function jumpViewport(node: Rect, viewport: JumpViewport, size: { width: number; height: number }, bounds: { minZoom: number; maxZoom: number }): JumpViewport {
  const zoom = Math.min(bounds.maxZoom, Math.max(bounds.minZoom, viewport.zoom, 1))
  return { x: size.width / 2 - (node.x + node.w / 2) * zoom, y: size.height / 2 - (node.y + node.h / 2) * zoom, zoom }
}

/** Fit all boxes with workflow-canvas padding and top clearance; null if nothing is measurable. */
export function fitJumpViewport(rects: readonly Rect[], size: { width: number; height: number }, clearance: { inset: number; bar: number } = { inset: 0, bar: 0 }, maxZoom = 1): JumpViewport | null {
  if (!rects.length || size.width <= 0 || size.height <= 0) return null
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const box of rects) {
    left = Math.min(left, box.x); top = Math.min(top, box.y)
    right = Math.max(right, box.x + box.w); bottom = Math.max(bottom, box.y + box.h)
  }
  const side = Math.floor((size.width - size.width / 1.12) / 2)
  const lower = Math.floor((size.height - size.height / 1.12) / 2)
  const upper = Math.ceil(clearance.inset + Math.max(lower, clearance.bar))
  const availableWidth = size.width - side * 2
  const availableHeight = size.height - lower - upper
  if (availableWidth <= 0 || availableHeight <= 0) return null
  const width = right - left, height = bottom - top
  const zoom = Math.min(maxZoom, width > 0 ? availableWidth / width : maxZoom, height > 0 ? availableHeight / height : maxZoom)
  return { x: side + (availableWidth - width * zoom) / 2 - left * zoom, y: upper + (availableHeight - height * zoom) / 2 - top * zoom, zoom }
}

/** Per-instance jump history; viewport values are copied at its boundary. */
export function createJumpHistory(): { push(viewport: JumpViewport): void; peek(): JumpViewport | undefined; back(): JumpViewport | undefined; clear(): void } {
  const stack: JumpViewport[] = []
  return { push: (viewport) => { stack.push({ ...viewport }) }, peek: () => { const value = stack.at(-1); return value && { ...value } }, back: () => stack.pop(), clear: () => { stack.length = 0 } }
}
