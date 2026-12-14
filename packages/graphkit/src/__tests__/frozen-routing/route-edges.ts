// Frozen on 2026-12-11: the route-edges module before story 9.5. Test support for exact comparison only; never edit it to match new behavior.
import { ancestorIn, containerOf } from '../../routing/hierarchy.js'
import type { GraphEdge, Point, Rect, Side } from '../../routing/types.js'
import { END_INSET, LANE_CORNER_RADIUS, SPREAD_INSET, SPREAD_INSET_WIDE, SPREAD_WIDE_ABOVE } from '../../routing/constants.js'
import {
  bezierAt,
  curvePoints,
  geometryEntersEllipse,
  geometryEntersHalfPlanes,
  geometryEntersObstacles,
  obstaclesFor,
  ownEnvelope,
  pathOf,
  type RouteGeometry,
} from '../../routing/geometry.js'
import { type LaneSide, placeLanes, placeLanesFromSnapshot } from './lanes.js'
import { CORNERS, type Corner, type SelfLoop, selfLoop } from '../../routing/self-loops.js'
import { HEXAGON_POINT, spreadPoint } from '../../routing/shapes.js'
import { chooseCurve, preferredSides, shortestCurve, type SidePair } from './sides.js'
import { createObstacleOrdinalIndex } from './obstacle-index.js'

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
  /**
   * An unpinned loop-back lane's fallback, the shortest clear curve, once looked for: `null` when there is none. Looked
   * for once per routing, however many placement rounds mark the lane not clear.
   */
  fallback?: SidePair | null
}

interface Slot {
  draft: Draft
  end: 'source' | 'target'
  other: Rect
}

/**
 * Spreads the endpoints on each box side, ordered by the centre of their other ends (condition 6), along the part of
 * the side where the box's outline lies on it (story 4.1, I2).
 */
function spread(drafts: readonly Draft[]): void {
  const slots = new Map<Rect, Map<Side, Slot[]>>()
  const put = (r: Rect, side: Side, slot: Slot) => {
    let bySide = slots.get(r)
    if (!bySide) slots.set(r, (bySide = new Map()))
    const list = bySide.get(side)
    if (list) list.push(slot)
    else bySide.set(side, [slot])
  }
  for (const d of drafts) {
    // Spread among a side's other arrows, a self-loop's endpoints move away from its corner and the loop cuts into
    // its box (story 2.2 QA P3), so they stay where its corner puts them.
    if (d.kind === 'self') continue
    if (d.sourceAnchor) d.source = d.sourceAnchor
    else put(d.a, d.sourceSide, { draft: d, end: 'source', other: d.b })
    if (d.targetAnchor) d.target = d.targetAnchor
    else put(d.b, d.targetSide, { draft: d, end: 'target', other: d.a })
  }
  for (const [r, bySide] of slots) {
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
function drawnEntersAfterSpreading(g: RouteGeometry, boxes: readonly Rect[], a: Rect, b: Rect, query?: (geometry: RouteGeometry) => readonly Rect[]): boolean {
  boxes = query?.(g) ?? boxes
  const ownOutline = (r: Rect) =>
    !r.visual && (r.shape === 'hexagon' || r.shape === 'diamond' || r.shape === 'ellipse') && (r.id === a.id || r.id === b.id)
  const outlines = boxes.filter(ownOutline)
  const obstacles = outlines.length > 0
    ? [...obstaclesFor(boxes.filter((r) => !ownOutline(r)), a, b), ...outlines.flatMap(ownEnvelope)]
    : obstaclesFor(boxes, a, b)
  if (geometryEntersObstacles(g, obstacles)) return true
  for (const r of outlines) {
    const cx = r.x + r.w / 2; const cy = r.y + r.h / 2
    const rx = r.w / 2 - END_INSET; const ry = r.h / 2 - END_INSET
    if (r.shape === 'ellipse') { if (geometryEntersEllipse(g, { x: cx, y: cy }, rx, ry)) return true; continue }
    if (r.shape === 'diamond') {
      if (rx <= 0 || ry <= 0) continue
      const planes = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => (p: Point) => 1 - sx * ((p.x - cx) / rx) - sy * ((p.y - cy) / ry)))
      if (geometryEntersHalfPlanes(g, planes)) return true
      continue
    }
    if (r.h <= 0) continue
    const point = Math.min(HEXAGON_POINT, r.w / 2); const half = r.h / 2
    const planes = [
      (p: Point) => p.y - r.y - END_INSET,
      (p: Point) => r.y + r.h - END_INSET - p.y,
      ...[-1, 1].map((sign) => (p: Point) => p.x - r.x - END_INSET - sign * point * (p.y - cy) / half),
      ...[-1, 1].map((sign) => (p: Point) => r.x + r.w - END_INSET - p.x - sign * point * (p.y - cy) / half),
    ]
    if (geometryEntersHalfPlanes(g, planes)) return true
  }
  return false
}

/**
 * A self-loop's corner (G9, G10, G5): the first in order whose loop is clear and that no earlier self-loop of the box
 * took. With none left it is not clear and keeps the first corner, as a not-clear lane keeps its unpushed start.
 */
function placeSelfLoop(box: Rect, boxes: readonly Rect[], taken: Corner[], sourcePort?: Side, targetPort?: Side, sourceAnchor?: Point, targetAnchor?: Point, query?: (geometry: RouteGeometry) => readonly Rect[]): { loop: SelfLoop; clear: boolean } {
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
  return routeEdgesCore(rects, edges, false)
}

/** Internal only: caller owns immutable plain rect and envelope snapshots for the duration of this pass. */
export function routeEdgesFromSnapshot(rects: readonly Rect[], edges: readonly RoutableEdge[]): Map<string, Route> {
  return routeEdgesCore(rects, edges, true)
}

function routeEdgesCore(rects: readonly Rect[], edges: readonly RoutableEdge[], snapshot: boolean): Map<string, Route> {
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
  const queries = new WeakMap<readonly Rect[], ((geometry: RouteGeometry) => readonly Rect[]) | null>()
  const queryFor = (list: readonly Rect[]) => {
    const cached = queries.get(list)
    if (cached !== undefined) return cached ?? undefined
    const replacement = replacements.get(list)
    const base = replacement?.base ?? list
    if (!baseLists.has(base)) return undefined
    let query = spatialIndexes.get(base)
    if (query === undefined) { query = createObstacleOrdinalIndex(base) ?? null; spatialIndexes.set(base, query) }
    if (!query) { queries.set(list, null); return undefined }
    if (!replacement) {
      const resolve = (geometry: RouteGeometry) => { const ordinals = query!(geometry); return ordinals ? ordinals.map(ordinal => base[ordinal]!) : base }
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
    const resolve = (geometry: RouteGeometry) => {
      // Always include replacements: unlike the base holder, their geometry may
      // extend beyond the indexed bounds. Sorting restores exact list order.
      const found = query!(geometry)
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
    const base = { id: e.id, order, a, b, boxes: near, container, laneX: null, clear: true, sourceAnchor, targetAnchor }
    if (e.source === e.target) {
      let taken = takenCorners.get(a)
      if (!taken) takenCorners.set(a, (taken = []))
      const { loop, clear } = placeSelfLoop(a, near, taken, sourcePort, targetPort, sourceAnchor, targetAnchor, query)
      const { sourceSide, targetSide, source, target } = loop
      drafts.push({ ...base, kind: 'self', sourceSide, targetSide, source, target, loop, clear })
      return
    }
    const curve = chooseCurve(a, b, query ? [] : obstaclesFor(near, a, b), sourcePort, targetPort, sourceAnchor, targetAnchor, query ? geometry => obstaclesFor(query(geometry), a, b) : undefined)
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
    if (d.fallback === undefined) {
      const query = queryFor(d.boxes)
      d.fallback = shortestCurve(d.a, d.b, query ? [] : obstaclesFor(d.boxes, d.a, d.b), undefined, undefined, undefined, undefined, query ? geometry => obstaclesFor(query(geometry), d.a, d.b) : undefined)
    }
    const curve = d.fallback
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
  const lanes = drafts.filter((d) => d.kind === 'lane')
  const marked = new Set<Draft>()
  for (;;) {
    // Lanes are placed per container, each among the boxes it is routed among, so every lane of a container keeps its
    // spacing from the others, also where an end inside a frame gives a lane its own boxes.
    const placing = new Map<string | undefined, Draft[]>()
    for (const d of lanes) {
      if (marked.has(d)) continue
      const list = placing.get(d.container)
      if (list) list.push(d)
      else placing.set(d.container, [d])
    }
    for (const group of placing.values()) {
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

    spread(drafts)
    const routes = new Map<string, Route>()
    let newlyMarked = false
    for (const d of drafts) {
      const route = build(d)
      // Sides and lanes were chosen between side midpoints; spreading then moves the endpoints, so check what is
      // actually drawn. A drawn route that enters a box is not clear (decision A) rather than drawn through it; its
      // own nonrectangular end is judged by its actual outline. A self-loop keeps its placement result; this check
      // only ever lowers `clear`, never changes an authored endpoint side.
      if (route.clear && drawnEntersAfterSpreading(route.geometry, d.boxes, d.a, d.b, queryFor(d.boxes))) {
        route.clear = false
        if (d.kind === 'lane') {
          // The next round routes it as its clear curve, if it has one, or keeps it not clear without a position.
          if (!toCurve(d)) d.clear = false
          marked.add(d)
          newlyMarked = true
        }
      }
      routes.set(d.id, route)
    }
    if (!newlyMarked) return routes
  }
}
