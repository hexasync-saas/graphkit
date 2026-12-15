import { ancestorIn, containerOf } from './hierarchy.js'
import type { GraphEdge, Point, Rect, Side } from './types.js'
import { END_INSET, LANE_CORNER_RADIUS, SPREAD_INSET, SPREAD_INSET_WIDE, SPREAD_WIDE_ABOVE } from './constants.js'
import {
  bezierAt,
  curvePoints,
  geometryEntersEllipse,
  geometryEntersHalfPlanes,
  geometryEntersObstacles,
  type Obstacle,
  obstaclesFor,
  ownEnvelope,
  pathOf,
  type RouteGeometry,
} from './geometry.js'
import { type LaneSide, placeLanes, placeLanesFromSnapshot } from './lanes.js'
import { CORNERS, type Corner, type SelfLoop, selfLoop } from './self-loops.js'
import { HEXAGON_POINT, spreadPoint } from './shapes.js'
import { chooseCurve, type CurveChoice, preferredSides, shortestCurve, type SidePair } from './sides.js'
import { createBoxIndex, type BoxBounds } from './box-index.js'
import { createObstacleOrdinalIndex, obstacleBounds } from './obstacle-index.js'
import { routingWork } from './routing-work.js'

export type RouteKind = 'curve' | 'lane' | 'self'

/** What routing needs of an edge; a `GraphEdge` is one. */
export interface RouteAnchor extends Point { side: Side }
export type RoutableEdge = Pick<GraphEdge, 'id' | 'source' | 'target' | 'sourcePort' | 'targetPort'> & {
  /** Measured endpoints in graph coordinates. An absent anchor retains automatic outline routing. */
  sourceAnchor?: RouteAnchor
  targetAnchor?: RouteAnchor
}

export interface Route {
  kind: RouteKind
  sourceSide: Side
  targetSide: Side
  /** Border endpoints, after spreading. */
  source: Point
  target: Point
  /** SVG path data, built from `geometry`. */
  path: string
  label: Point
  /** The drawn geometry; sample it with `sampleGeometry` instead of parsing `path` (condition 11). */
  geometry: RouteGeometry
  /**
   * False for a lane no outward offset clears on either side (condition 12), for a self-loop with no clear corner
   * left on its box (G10, G5), or for any route whose drawn geometry, after endpoint spreading, enters a box
   * (decision A: shown as a jump, never drawn through a box).
   */
  clear: boolean
  /** x of a lane's vertical leg; null for curves and self-loops. */
  laneX: number | null
}

interface Draft {
  id: string
  /** Place in the list of drafts. */
  index: number
  order: number
  a: Rect
  b: Rect
  /** The boxes this edge is routed among: its container's children, less the ones holding an end (groups). */
  boxes: readonly Rect[]
  /** Its container (`containerOf`; undefined: the top level): lanes of one container are placed together. */
  container: string | undefined
  kind: RouteKind
  sourceSide: Side
  targetSide: Side
  laneX: number | null
  /** A compatible lateral pin restricts lane placement; absent preserves automatic side choice. */
  laneSide?: LaneSide
  clear: boolean
  source?: Point
  target?: Point
  sourceAnchor?: Point
  targetAnchor?: Point
  /** A self-loop's geometry at its corner; its endpoints are not spread. */
  loop?: SelfLoop
  memo: EdgeMemo
}

/** Candidates for a path, or with `whole` for the bounds of the complete geometry. */
type QueryBoxes = (geometry: RouteGeometry, whole?: boolean) => readonly Rect[]

interface Slot {
  draft: Draft
  end: 'source' | 'target'
  other: Rect
}

/** The drafts whose endpoints each box spreads, in routing order; a self-loop's and a measured endpoint are not spread. */
function endsByBox(drafts: readonly Draft[]): Map<Rect, Draft[]> {
  const result = new Map<Rect, Draft[]>()
  const put = (r: Rect, d: Draft) => {
    const list = result.get(r)
    if (!list) result.set(r, [d])
    else if (list[list.length - 1] !== d) list.push(d)
  }
  for (const d of drafts) {
    // Spread among a side's other arrows, a self-loop's endpoints move away from its corner and the loop cuts into
    // its box (story 2.2 QA P3), so they stay where its corner puts them.
    if (d.kind === 'self') continue
    if (d.sourceAnchor) d.source = d.sourceAnchor
    else put(d.a, d)
    if (d.targetAnchor) d.target = d.targetAnchor
    else put(d.b, d)
  }
  return result
}

/**
 * Spreads the endpoints on each side of one box, ordered by the centre of their other ends (condition 6), along the
 * part of the side where the box's outline lies on it (story 4.1, I2).
 */
function spread(r: Rect, drafts: readonly Draft[]): void {
  const bySide = new Map<Side, Slot[]>()
  const put = (side: Side, slot: Slot) => {
    const list = bySide.get(side)
    if (list) list.push(slot)
    else bySide.set(side, [slot])
  }
  for (const d of drafts) {
    if (d.a === r && !d.sourceAnchor) put(d.sourceSide, { draft: d, end: 'source', other: d.b })
    if (d.b === r && !d.targetAnchor) put(d.targetSide, { draft: d, end: 'target', other: d.a })
  }
  for (const [side, list] of bySide) {
    const horizontal = side === 'top' || side === 'bottom'
    const centre = (o: Rect) => (horizontal ? o.x + o.w / 2 : o.y + o.h / 2)
    list.sort((p, q) => centre(p.other) - centre(q.other) || p.draft.order - q.draft.order)
    const k = list.length
    const lo = k > SPREAD_WIDE_ABOVE ? SPREAD_INSET_WIDE : SPREAD_INSET
    list.forEach((slot, i) => {
      slot.draft[slot.end] = spreadPoint(r, side, i, k, lo)
    })
  }
}

function build(d: Draft): Route {
  const s = d.source!
  const t = d.target!
  let geometry: RouteGeometry
  let label: Point
  if (d.loop) {
    geometry = d.loop.geometry
    label = d.loop.label
  } else if (d.kind === 'lane') {
    const x = d.laneX!
    const sign = d.sourceSide === 'right' ? 1 : -1
    const vy = t.y < s.y ? -1 : 1
    const rad = Math.min(LANE_CORNER_RADIUS, Math.abs(s.y - t.y) / 2)
    geometry = {
      start: s,
      segments: [
        { type: 'L', to: { x: x - sign * rad, y: s.y } },
        { type: 'Q', control: { x, y: s.y }, to: { x, y: s.y + vy * rad } },
        { type: 'L', to: { x, y: t.y - vy * rad } },
        { type: 'Q', control: { x, y: t.y }, to: { x: x - sign * rad, y: t.y } },
        { type: 'L', to: t },
      ],
    }
    label = { x, y: (s.y + t.y) / 2 }
  } else {
    const [p0, p1, p2, p3] = curvePoints(s, d.sourceSide, t, d.targetSide)
    geometry = { start: p0, segments: [{ type: 'C', control1: p1, control2: p2, to: p3 }] }
    label = bezierAt(p0, p1, p2, p3, 0.5)
  }
  return {
    kind: d.kind,
    sourceSide: d.sourceSide,
    targetSide: d.targetSide,
    source: s,
    target: t,
    path: pathOf(geometry),
    label,
    geometry,
    clear: d.clear,
    laneX: d.laneX,
  }
}

/**
 * The drawn check after spreading (decision A). A route's own hexagon, diamond or ellipse is judged by its inset
 * outline: spread anchors can lie inside the bounding box's empty corners. The rest of its envelope (a collapsed
 * group's toggle) stays an obstacle. Other boxes remain conservative obstacles.
 */
function drawnEntersAfterSpreading(g: RouteGeometry, boxes: readonly Rect[], a: Rect, b: Rect, query?: QueryBoxes): boolean {
  if (routingWork.current) routingWork.current.drawnChecks++
  // Judging a tiny outline divides by its size and can overflow away from the line, so it keeps the wider search.
  const tiny = [a, b].some((r) => r.shape !== undefined && r.shape !== 'rect' && Math.min(r.w, r.h) < 2 * END_INSET + 2)
  boxes = query?.(g, tiny) ?? boxes
  const clearance = endpointOutlineClearance(boxes, a, b)
  return geometryEntersObstacles(g, clearance.obstacles) || clearance.entersOutline(g)
}

/**
 * The obstacles for one route with its own hexagon, diamond or ellipse ends replaced by their inset outlines, and the
 * outline test for those ends. Shared by the router's post-spread check and authored-waypoint routes.
 */
export function endpointOutlineClearance(boxes: readonly Rect[], a: Rect, b: Rect): { obstacles: Obstacle[]; entersOutline: (g: RouteGeometry) => boolean } {
  const ownOutline = (r: Rect) =>
    !r.visual && (r.shape === 'hexagon' || r.shape === 'diamond' || r.shape === 'ellipse') && (r.id === a.id || r.id === b.id)
  const outlines = boxes.filter(ownOutline)
  const obstacles = outlines.length > 0
    ? [...obstaclesFor(boxes.filter((r) => !ownOutline(r)), a, b), ...outlines.flatMap(ownEnvelope)]
    : obstaclesFor(boxes, a, b)
  return { obstacles, entersOutline: (g) => outlines.some((r) => entersOwnOutline(g, r)) }
}

function entersOwnOutline(g: RouteGeometry, r: Rect): boolean {
  const cx = r.x + r.w / 2; const cy = r.y + r.h / 2
  const rx = r.w / 2 - END_INSET; const ry = r.h / 2 - END_INSET
  if (r.shape === 'ellipse') return geometryEntersEllipse(g, { x: cx, y: cy }, rx, ry)
  if (r.shape === 'diamond') {
    if (rx <= 0 || ry <= 0) return false
    const planes = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => (p: Point) => 1 - sx * ((p.x - cx) / rx) - sy * ((p.y - cy) / ry)))
    return geometryEntersHalfPlanes(g, planes)
  }
  if (r.h <= 0) return false
  const point = Math.min(HEXAGON_POINT, r.w / 2); const half = r.h / 2
  const planes = [
    (p: Point) => p.y - r.y - END_INSET,
    (p: Point) => r.y + r.h - END_INSET - p.y,
    ...[-1, 1].map((sign) => (p: Point) => p.x - r.x - END_INSET - sign * point * (p.y - cy) / half),
    ...[-1, 1].map((sign) => (p: Point) => r.x + r.w - END_INSET - p.x - sign * point * (p.y - cy) / half),
  ]
  return geometryEntersHalfPlanes(g, planes)
}

/**
 * A self-loop's corner (G9, G10, G5): the first in order whose loop is clear and that no earlier self-loop of the box
 * took. With none left it is not clear and keeps the first corner, as a not-clear lane keeps its unpushed start.
 */
function placeSelfLoop(box: Rect, boxes: readonly Rect[], taken: Corner[], sourcePort?: Side, targetPort?: Side, sourceAnchor?: Point, targetAnchor?: Point, query?: QueryBoxes): { loop: SelfLoop; clear: boolean } {
  for (const corner of CORNERS) {
    if (taken.includes(corner)) continue
    const loop = selfLoop(box, corner, sourcePort, targetPort, sourceAnchor, targetAnchor)
    if (!drawnEntersAfterSpreading(loop.geometry, boxes, box, box, query)) {
      taken.push(corner)
      return { loop, clear: true }
    }
  }
  return { loop: selfLoop(box, CORNERS[0]!, sourcePort, targetPort, sourceAnchor, targetAnchor), clear: false }
}

const samePoint = (a: Point, b: Point) => Object.is(a.x, b.x) && Object.is(a.y, b.y)
const finiteBox = (r: Rect) => [r.x, r.y, r.w, r.h].every(Number.isFinite)

/** The boxes an edge is routed among, and the container whose lanes it is placed with. */
interface Among {
  boxes: readonly Rect[]
  container: string | undefined
}

/**
 * The boxes each edge is routed among (groups): with no `parent` on any box, every box; else the children of the edge's
 * container (`containerOf`), with an end held deeper down standing in for the child that holds it. A frame is one box to
 * the edges beside it and no obstacle to the edges inside it. One list per container and stand-ins: shared by every
 * edge between the same holders and ends, so each list is built once per routing.
 */
export function obstacleSets(boxes: readonly Rect[], byId: ReadonlyMap<string, Rect>, registerBase?: (boxes: readonly Rect[]) => void): (source: string, target: string) => Among {
  return obstacleSetsCore(boxes, byId, registerBase)
}

function obstacleSetsCore(boxes: readonly Rect[], byId: ReadonlyMap<string, Rect>, registerBase?: (boxes: readonly Rect[]) => void, makeSnapshotView?: (base: readonly Rect[], held: ReadonlyMap<string, Rect>) => readonly Rect[]): (source: string, target: string) => Among {
  const parents = new Map<string, string>()
  for (const r of boxes) if (r.parent !== undefined && byId.has(r.parent)) parents.set(r.id, r.parent)
  if (!parents.size) {
    registerBase?.(boxes)
    const all: Among = { boxes, container: undefined }
    return () => all
  }
  const siblings = new Map<string | undefined, Rect[]>()
  for (const r of boxes) {
    const parent = parents.get(r.id)
    const list = siblings.get(parent)
    if (list) list.push(r)
    else siblings.set(parent, [r])
  }
  for (const list of siblings.values()) registerBase?.(list)
  const lists = new Map<string, Among>()
  // `parents` is a private snapshot. Build jump pointers lazily so endpoint
  // pairs in a deep hierarchy do not each walk the same ancestor chain.
  type Ancestor = { depth: number; root: string; up: string[] }
  const ancestors = new Map<string, Ancestor>()
  const ensureAncestor = (start: string): Ancestor | undefined => {
    const cached = ancestors.get(start)
    if (cached) return cached
    const path: string[] = []; const visiting = new Set<string>()
    let id: string | undefined = start
    while (id !== undefined && !ancestors.has(id)) {
      // Invalid cycles retain the previous hierarchy behavior on the fallback.
      if (visiting.has(id)) return undefined
      visiting.add(id); path.push(id); id = parents.get(id)
    }
    for (let i = path.length - 1; i >= 0; i--) {
      const current = path[i]!; const parent = parents.get(current); const info = parent === undefined ? undefined : ancestors.get(parent)!
      const up = parent === undefined ? [] : [parent]
      for (let level = 1; up[level - 1] !== undefined; level++) {
        const next = ancestors.get(up[level - 1]!)?.up[level - 1]
        if (next === undefined) break
        up.push(next)
      }
      ancestors.set(current, { depth: info ? info.depth + 1 : 0, root: info?.root ?? current, up })
    }
    return ancestors.get(start)
  }
  const lift = (id: string, count: number): string => {
    let current = id; let level = 0
    while (count > 0) { if (count % 2 === 1) current = ancestors.get(current)!.up[level]!; count = Math.floor(count / 2); level++ }
    return current
  }
  const locate = (source: string, target: string): { container: string | undefined; sourceHolder: string | undefined; targetHolder: string | undefined } | undefined => {
    if (typeof source !== 'string' || typeof target !== 'string') return undefined
    const a = ensureAncestor(source); const b = ensureAncestor(target)
    if (!a || !b) return undefined
    let container: string | undefined
    if (source === target) container = parents.get(source)
    else if (a.root === b.root) {
      let left = lift(source, Math.max(0, a.depth - b.depth)); let right = lift(target, Math.max(0, b.depth - a.depth))
      if (left === right) container = left
      else {
        for (let level = Math.max(ancestors.get(left)!.up.length, ancestors.get(right)!.up.length) - 1; level >= 0; level--) {
          const nextLeft = ancestors.get(left)!.up[level]; const nextRight = ancestors.get(right)!.up[level]
          if (nextLeft !== undefined && nextRight !== undefined && nextLeft !== nextRight) { left = nextLeft; right = nextRight }
        }
        container = parents.get(left)
      }
    }
    const holder = (id: string, info: Ancestor) => id === container ? undefined : lift(id, info.depth - (container === undefined ? 0 : ancestors.get(container)!.depth + 1))
    return { container, sourceHolder: holder(source, a), targetHolder: holder(target, b) }
  }
  // Per pass, K visited ancestors cost O(K log D) to index and U distinct
  // endpoint pairs cost O(U log D); parallel edges reuse the pair cache.
  const pairs = new Map<string, Map<string, Among>>()
  return (source, target) => {
    const from = pairs.get(source)
    const cached = from?.get(target)
    if (cached) return cached
    const indexed = locate(source, target)
    const container = indexed ? indexed.container : containerOf(parents, source, target)
    // The key names the container and each end held deeper down with its holder.
    const key: (string | null)[] = [container ?? null]
    const held = new Map<string, Rect>()
    for (const [index, end] of [source, target].entries()) {
      const holder = indexed ? (index === 0 ? indexed.sourceHolder : indexed.targetHolder) : ancestorIn(parents, end, container)
      if (holder === undefined || holder === end) continue
      held.set(holder, byId.get(end)!)
      key.push(holder, end)
    }
    const name = JSON.stringify(key)
    let among = lists.get(name)
    if (!among) {
      const list = siblings.get(container) ?? []
      among = { boxes: held.size ? (makeSnapshotView ? makeSnapshotView(list, held) : list.map((r) => held.get(r.id) ?? r)) : list, container }
      lists.set(name, among)
    }
    const targets = from ?? new Map<string, Among>()
    targets.set(target, among)
    if (!from) pairs.set(source, targets)
    return among
  }
}

/**
 * Routes every edge from box geometry alone (PRD §5.1–5.3). An edge whose source or target is not in `rects`, or
 * is a box with a non-finite coordinate or size, gets no route (condition 10, G13). With grouped boxes (`Rect.parent`),
 * an edge's obstacles are its container's other children only.
 */
export function routeEdges(rects: readonly Rect[], edges: readonly RoutableEdge[]): Map<string, Route> {
  return createPass(rects, false)(edges)
}

/**
 * Internal only: caller owns immutable plain rect and envelope snapshots for the duration of this pass. `passes`, when
 * supplied, must come from `createSnapshotRoutingPasses` for these exact rects; the result is the same without it.
 */
export function routeEdgesFromSnapshot(rects: readonly Rect[], edges: readonly RoutableEdge[], passes = createSnapshotRoutingPasses(rects)): Map<string, Route> {
  return passes(edges)
}

/**
 * Internal only: routes several edge lists among the same boxes, for instance all edges and then the ones left after
 * removing jumps. What an edge's own ends and the boxes near it decide is computed once; what depends on the other
 * edges (self-loop corners, lanes, spreading) is decided again for each list. Each call returns the routes
 * `routeEdgesFromSnapshot` returns. Rects and edges must not change while the passes are in use.
 *
 * `previous`, passes over an earlier state of the boxes, lends what it decided for every edge that no changed box can
 * affect. `edges` names the edges to carry over. The results are the same without both.
 */
export function createSnapshotRoutingPasses(rects: readonly Rect[], previous?: SnapshotRoutingPasses, edges: readonly RoutableEdge[] = []): SnapshotRoutingPasses {
  return createPass(rects, true, previous && kept.get(previous), edges)
}

export type SnapshotRoutingPasses = (edges: readonly RoutableEdge[]) => Map<string, Route>

/** What the boxes and an edge's own ends decide, whatever other edges are routed. */
interface EdgeMemo {
  /** Copies of everything about the edge that the decisions read. */
  source: string
  target: string
  sourcePort?: Side
  targetPort?: Side
  sourceAnchor?: RouteAnchor
  targetAnchor?: RouteAnchor
  curve?: CurveChoice | null
  fallback?: SidePair | null
  /** The last drawn line checked, and whether it enters a box. */
  checked?: { route: Pick<Route, 'kind' | 'laneX' | 'sourceSide' | 'targetSide' | 'source' | 'target'>; enters: boolean }
  /** Holds every search made for the decisions above: a box outside it took no part. Null when all boxes took part. */
  searched?: BoxBounds | null
}

/** The boxes and decisions of earlier passes. */
interface KeptPasses { boxes: readonly Rect[]; memos: ReadonlyMap<string, EdgeMemo> }
const kept = new WeakMap<SnapshotRoutingPasses, KeptPasses>()

/** Relative allowance beside a searched area, above the one the searches use. */
const SEARCH_ROUNDING = 1e-11

const sameAnchor = (a?: RouteAnchor, b?: RouteAnchor) => a === b || (!!a && !!b && samePoint(a, b) && a.side === b.side)
const sameEdge = (memo: EdgeMemo, e: RoutableEdge) => memo.source === e.source && memo.target === e.target &&
  memo.sourcePort === e.sourcePort && memo.targetPort === e.targetPort && sameAnchor(memo.sourceAnchor, e.sourceAnchor) && sameAnchor(memo.targetAnchor, e.targetAnchor)
const sameArea = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  Object.is(a.x, b.x) && Object.is(a.y, b.y) && Object.is(a.w, b.w) && Object.is(a.h, b.h)
const sameBox = (a: Rect, b: Rect) => sameArea(a, b) && a.shape === b.shape &&
  (a.envelope === b.envelope || (!!a.envelope && !!b.envelope && sameArea(a.envelope, b.envelope)))

/**
 * The decisions of `previous` that still hold among `boxes`. A decision reads the edge, its two boxes and the boxes
 * near the lines it tested. It holds when those two boxes are unchanged and no changed, added or removed box meets the
 * searched area, neither where it was nor where it is.
 */
function surviving(previous: KeptPasses, boxes: readonly Rect[], byId: ReadonlyMap<string, Rect>, edges: readonly RoutableEdge[]): Map<string, EdgeMemo> {
  const result = new Map<string, EdgeMemo>()
  const before = new Map(previous.boxes.map((r) => [r.id, r]))
  // A host can observe its visual predicates, and equal ids leave it open which box an edge means.
  if (before.size !== previous.boxes.length || byId.size !== boxes.length || previous.boxes.some((r) => r.visual) || boxes.some((r) => r.visual)) return result
  const holder = (r: Rect, among: ReadonlyMap<string, Rect>) => r.parent !== undefined && among.has(r.parent) ? r.parent : undefined
  const changed = new Set<string>(); const areas: BoxBounds[] = []
  const change = (r: Rect) => { changed.add(r.id); const area = obstacleBounds(r); if (area) areas.push(area); return !!area }
  for (const r of boxes) {
    const old = before.get(r.id)
    // The container of an edge, and which boxes stand in for its ends, follow from the parents of boxes that stay.
    if (old && holder(old, before) !== holder(r, byId)) return result
    if ((!old || !sameBox(old, r)) && !(change(r) && (!old || change(old)))) return result
  }
  for (const r of previous.boxes) if (!byId.has(r.id) && !change(r)) return result
  const index = createBoxIndex(areas)
  for (const e of edges) {
    const memo = previous.memos.get(e.id)
    if (!memo || !sameEdge(memo, e) || changed.has(memo.source) || changed.has(memo.target)) continue
    const at = memo.searched
    if (changed.size && at !== undefined) {
      if (at === null) continue
      // The searches and exact tests round, so a box this close beside the area may have taken part.
      const near = Math.max(Math.abs(at.x0), Math.abs(at.y0), Math.abs(at.x1), Math.abs(at.y1)) * SEARCH_ROUNDING
      if (index.searchBounds([[{ x: at.x0 - near, y: at.y0 - near }, { x: at.x1 + near, y: at.y1 + near }]]).length) continue
    }
    // The earlier passes keep their own record, so using them again stays correct. The searched area grows in place
    // during a pass, so it is copied too.
    result.set(e.id, { ...memo, ...(memo.searched ? { searched: { ...memo.searched } } : {}) })
  }
  return result
}

const withObstacles = (query: QueryBoxes | undefined, a: Rect, b: Rect) => query && ((geometry: RouteGeometry) => obstaclesFor(query(geometry), a, b))

function createPass(rects: readonly Rect[], snapshot: boolean, previous?: KeptPasses, carried: readonly RoutableEdge[] = []): SnapshotRoutingPasses {
  // G13: a non-finite box is treated as missing, so it is no obstacle either.
  const boxes = rects.filter(finiteBox)
  const byId = new Map(boxes.map((r) => [r.id, r]))
  const baseLists = new WeakSet<readonly Rect[]>()
  interface SnapshotView { base: readonly Rect[]; held: ReadonlyMap<string, Rect>; holders: readonly string[]; full?: readonly Rect[] }
  const replacements = new WeakMap<readonly Rect[], SnapshotView>()
  const materialize = (view: SnapshotView) => view.full ??= view.base.map(box => view.held.get(box.id) ?? box)
  const among = obstacleSetsCore(boxes, byId, snapshot ? list => baseLists.add(list) : undefined, snapshot ? (base, held) => {
    // Private identity token, never read as a list. Public obstacleSets still returns real arrays.
    const token: readonly Rect[] = []
    replacements.set(token, { base, held, holders: [...held.keys()] })
    return token
  } : undefined)
  const spatialIndexes = new WeakMap<readonly Rect[], ReturnType<typeof createObstacleOrdinalIndex> | null>()
  const ordinalMaps = new WeakMap<readonly Rect[], Map<string, number[]>>()
  const queries = new WeakMap<readonly Rect[], QueryBoxes | null>()
  const queryFor = (list: readonly Rect[]) => {
    const cached = queries.get(list)
    if (cached !== undefined) return cached ?? undefined
    const replacement = replacements.get(list)
    const base = replacement?.base ?? list
    if (!baseLists.has(base)) return undefined
    let query = spatialIndexes.get(base)
    if (query === undefined) { query = createObstacleOrdinalIndex(base, true) ?? null; spatialIndexes.set(base, query) }
    if (!query) { queries.set(list, null); return undefined }
    if (!replacement) {
      const resolve: QueryBoxes = (geometry, whole) => { const ordinals = query!(geometry, whole); return ordinals ? ordinals.map(ordinal => base[ordinal]!) : base }
      queries.set(list, resolve)
      return resolve
    }
    let byHolder = ordinalMaps.get(base)
    if (!byHolder) {
      byHolder = new Map<string, number[]>()
      base.forEach((box, ordinal) => { const ordinals = byHolder!.get(box.id); if (ordinals) ordinals.push(ordinal); else byHolder!.set(box.id, [ordinal]) })
      ordinalMaps.set(base, byHolder)
    }
    const ordinals = replacement.holders.flatMap(holder => byHolder!.get(holder) ?? []).sort((a, b) => a - b)
    const resolve: QueryBoxes = (geometry, whole) => {
      // Always include replacements: unlike the base holder, their geometry may
      // extend beyond the indexed bounds. Sorting restores exact list order.
      const found = query!(geometry, whole)
      if (!found) return materialize(replacement)
      // Both lists are sorted ordinals; merge without re-sorting every query.
      const candidates: Rect[] = []
      let i = 0; let j = 0; let previous = -1
      while (i < found.length || j < ordinals.length) {
        const left = found[i] ?? Infinity; const right = ordinals[j] ?? Infinity
        const ordinal = Math.min(left, right)
        if (left === ordinal) i++
        if (right === ordinal) j++
        if (ordinal === previous) continue
        previous = ordinal
        const box = base[ordinal]!
        candidates.push(replacement.held.get(box.id) ?? box)
      }
      return candidates
    }
    queries.set(list, resolve)
    return resolve
  }
  // A host can observe the calls of its visual predicates, so such lists repeat every test in the original order.
  const observed = boxes.some((r) => r.visual)
  const memos = previous ? surviving(previous, boxes, byId, carried) : new Map<string, EdgeMemo>()
  const memoOf = (e: RoutableEdge): EdgeMemo => {
    const found = observed ? undefined : memos.get(e.id)
    if (found && sameEdge(found, e)) return found
    const memo: EdgeMemo = {
      source: e.source, target: e.target, sourcePort: e.sourcePort, targetPort: e.targetPort,
      sourceAnchor: e.sourceAnchor && { x: e.sourceAnchor.x, y: e.sourceAnchor.y, side: e.sourceAnchor.side },
      targetAnchor: e.targetAnchor && { x: e.targetAnchor.x, y: e.targetAnchor.y, side: e.targetAnchor.side },
    }
    memos.set(e.id, memo)
    return memo
  }
  /** `query`, recording in `memo` what it searched. */
  const recorded = (memo: EdgeMemo, query: QueryBoxes | undefined): QueryBoxes | undefined => {
    if (!query) { memo.searched = null; return undefined }
    return (geometry, whole) => {
      if (memo.searched !== null) {
        const at = memo.searched ??= { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        const include = (p: Point) => { at.x0 = Math.min(at.x0, p.x); at.y0 = Math.min(at.y0, p.y); at.x1 = Math.max(at.x1, p.x); at.y1 = Math.max(at.y1, p.y) }
        include(geometry.start)
        for (const segment of geometry.segments) {
          include(segment.to)
          if (segment.type === 'Q') include(segment.control)
          if (segment.type === 'C') { include(segment.control1); include(segment.control2) }
        }
        // Without finite bounds the search falls back to every box.
        if (![at.x0, at.y0, at.x1, at.y1].every(Number.isFinite)) memo.searched = null
      }
      return query(geometry, whole)
    }
  }
  const passes: SnapshotRoutingPasses = (edges) => {
    if (routingWork.current) routingWork.current.passes++
    const takenCorners = new Map<Rect, Corner[]>()
    const drafts: Draft[] = []
    edges.forEach((e, order) => {
      for (const [anchor, port] of [[e.sourceAnchor, e.sourcePort], [e.targetAnchor, e.targetPort]] as const) {
        if (anchor && (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y) || !['top', 'right', 'bottom', 'left'].includes(anchor.side) || (port !== undefined && port !== anchor.side))) throw new TypeError(`Invalid or conflicting anchor for edge '${e.id}'.`)
      }
      const a = byId.get(e.source)
      const b = byId.get(e.target)
      if (!a || !b) return
      const { boxes: unresolved, container } = among(e.source, e.target)
      let near = unresolved
      let query = queryFor(near)
      const view = replacements.get(near)
      if (view && !query) { near = materialize(view); query = undefined }
      const sourcePort = e.sourceAnchor?.side ?? e.sourcePort
      const targetPort = e.targetAnchor?.side ?? e.targetPort
      const sourceAnchor = e.sourceAnchor && { x: e.sourceAnchor.x, y: e.sourceAnchor.y }
      const targetAnchor = e.targetAnchor && { x: e.targetAnchor.x, y: e.targetAnchor.y }
      const memo = memoOf(e)
      const base = { id: e.id, index: drafts.length, memo, order, a, b, boxes: near, container, laneX: null, clear: true, sourceAnchor, targetAnchor }
      if (e.source === e.target) {
        let taken = takenCorners.get(a)
        if (!taken) takenCorners.set(a, (taken = []))
        const { loop, clear } = placeSelfLoop(a, near, taken, sourcePort, targetPort, sourceAnchor, targetAnchor, query)
        const { sourceSide, targetSide, source, target } = loop
        drafts.push({ ...base, kind: 'self', sourceSide, targetSide, source, target, loop, clear })
        return
      }
      const curve = memo.curve !== undefined ? memo.curve : memo.curve = chooseCurve(a, b, query ? [] : obstaclesFor(near, a, b), sourcePort, targetPort, sourceAnchor, targetAnchor, withObstacles(recorded(memo, query), a, b), observed)
      const pin = sourcePort ?? targetPort
      // D5: an unpinned edge that is no loop-back keeps its shortest curve, not clear, when no curve is clear.
      if (curve && (curve.clear || pin === undefined)) {
        drafts.push({ ...base, kind: 'curve', sourceSide: curve.source, targetSide: curve.target, clear: curve.clear })
      } else {
        const laneSide = pin === 'left' || pin === 'right' ? pin : undefined
        if (
          pin === undefined ||
          (laneSide !== undefined &&
            (sourcePort === undefined || sourcePort === laneSide) &&
            (targetPort === undefined || targetPort === laneSide))
        ) {
          drafts.push({ ...base, kind: 'lane', sourceSide: laneSide ?? 'right', targetSide: laneSide ?? 'right', laneSide })
        } else {
          // No permitted curve or compatible lateral lane: retain the authored pins and expose a blocked route.
          const preferred = preferredSides(a, b)
          drafts.push({
            ...base, kind: 'curve', clear: false,
            sourceSide: sourcePort ?? preferred.source,
            targetSide: targetPort ?? preferred.target,
          })
        }
      }
    })

    /**
     * An unpinned loop-back lane that is not clear takes the shortest clear curve instead, if any, rather than a lane
     * drawn over other boxes: whether placement found no clear offset or the drawn check marked it. True when it did.
     */
    const toCurve = (d: Draft): boolean => {
      if (d.laneSide !== undefined) return false
      // Looked for once, however many placement rounds and passes mark the lane not clear.
      if (d.memo.fallback === undefined) {
        const query = recorded(d.memo, queryFor(d.boxes))
        d.memo.fallback = shortestCurve(d.a, d.b, query ? [] : obstaclesFor(d.boxes, d.a, d.b), undefined, undefined, undefined, undefined, withObstacles(query, d.a, d.b), observed)
      }
      const curve = d.memo.fallback
      if (!curve) return false
      d.kind = 'curve'
      d.sourceSide = curve.source
      d.targetSide = curve.target
      d.laneX = null
      d.clear = true
      return true
    }

    // G12: a lane the drawn check marks not clear takes no lane position, so placement runs again without it. A re-run
    // moves later lanes inward, and a moved lane can fail the drawn check in turn, so repeat until no lane is newly
    // marked. A marked lane stays marked (at most lanes + 1 rounds) and keeps the offset it had when marked, unless it
    // takes its clear curve.
    const lanes = new Map<string | undefined, Draft[]>()
    // Lanes are placed per container, each among the boxes it is routed among, so every lane of a container keeps its
    // spacing from the others, also where an end inside a frame gives a lane its own boxes.
    for (const d of drafts) if (d.kind === 'lane') {
      const list = lanes.get(d.container)
      if (list) list.push(d)
      else lanes.set(d.container, [d])
    }
    const marked = new Set<Draft>()
    const place = (container: string | undefined) => {
      const group = lanes.get(container)!.filter((d) => !marked.has(d))
      if (!group.length) return
      const placements = snapshot ? placeLanesFromSnapshot(group, group[0]!.boxes, queryFor) : placeLanes(group, group[0]!.boxes)
      placements.forEach((p, i) => {
        const d = group[i]!
        // Not clear, it took no lane position, so the other placements stand.
        if (!p.clear && toCurve(d)) {
          marked.add(d)
          return
        }
        d.sourceSide = p.side
        d.targetSide = p.side
        d.laneX = p.x
        d.clear = p.clear
      })
    }
    const enters = (d: Draft, route: Route): boolean => {
      const checked = d.memo.checked
      // These values determine the geometry of a curve or lane. A self-loop also depends on its corner.
      if (checked && !observed && d.kind !== 'self' && checked.route.kind === route.kind && checked.route.laneX === route.laneX &&
        checked.route.sourceSide === route.sourceSide && checked.route.targetSide === route.targetSide &&
        samePoint(checked.route.source, route.source) && samePoint(checked.route.target, route.target)) return checked.enters
      const result = drawnEntersAfterSpreading(route.geometry, d.boxes, d.a, d.b, recorded(d.memo, queryFor(d.boxes)))
      d.memo.checked = { route: { kind: route.kind, laneX: route.laneX, sourceSide: route.sourceSide, targetSide: route.targetSide, source: { ...route.source }, target: { ...route.target } }, enters: result }
      return result
    }

    // Each round repeats only what a newly marked lane can change: the other lanes of its container, then the boxes on
    // which a side changed, then the routes whose ends or lane moved. The rest depends on nothing that changed.
    const ends = endsByBox(drafts)
    const routes: Route[] = new Array(drafts.length)
    let containers = new Set(lanes.keys())
    let fresh = new Set<Draft>()
    for (let first = true; ; first = false) {
      if (routingWork.current) routingWork.current.rounds++
      const before = first || observed ? undefined : new Map([...containers].flatMap((container) => lanes.get(container)!.map((d) => [d, { ...d }] as const)))
      for (const container of observed ? lanes.keys() : containers) place(container)
      const all = first || observed
      const changed = all ? drafts : []
      if (all) for (const [r, list] of ends) spread(r, list)
      else {
        const boxes = new Set<Rect>()
        const moved = new Set<Draft>()
        for (const [d, old] of before!) {
          if (d.kind !== old.kind || d.laneX !== old.laneX || d.clear !== old.clear) moved.add(d)
          // A draft marked by the last check already has its new sides, so its boxes are spread again in any case.
          if (d.sourceSide !== old.sourceSide || d.targetSide !== old.targetSide || fresh.has(d)) { boxes.add(d.a); boxes.add(d.b); moved.add(d) }
        }
        for (const r of boxes) {
          const list = ends.get(r) ?? []
          const points = list.map((d) => [d.source, d.target] as const)
          spread(r, list)
          list.forEach((d, i) => {
            const [source, target] = points[i]!
            if (!samePoint(d.source!, source!) || !samePoint(d.target!, target!)) moved.add(d)
          })
        }
        changed.push(...moved)
      }
      fresh = new Set()
      containers = new Set()
      for (const d of changed) {
        if (routingWork.current) routingWork.current.routesBuilt++
        const route = build(d)
        // Sides and lanes were chosen between side midpoints; spreading then moves the endpoints, so check what is
        // actually drawn. A drawn route that enters a box is not clear (decision A) rather than drawn through it; its
        // own nonrectangular end is judged by its actual outline. A self-loop keeps its placement result; this check
        // only ever lowers `clear`, never changes an authored endpoint side.
        if (route.clear && enters(d, route)) {
          route.clear = false
          if (d.kind === 'lane') {
            // The next round routes it as its clear curve, if it has one, or keeps it not clear without a position.
            if (!toCurve(d)) d.clear = false
            marked.add(d)
            fresh.add(d)
            containers.add(d.container)
          }
        }
        routes[d.index] = route
      }
      if (!fresh.size) return new Map(drafts.map((d, i) => [d.id, routes[i]!]))
    }
  }
  if (snapshot) kept.set(passes, { boxes: boxes.map((r) => r.envelope ? { ...r, envelope: { ...r.envelope } } : { ...r }), memos })
  return passes
}
