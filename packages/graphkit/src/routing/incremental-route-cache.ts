import { copyValue } from '../graph-value.js'
import { planIncrementalRoutingDependencies } from './incremental-dependencies.js'
import { routeEdgesFromSnapshot, type Route, type RoutableEdge } from './route-edges.js'
import type { Rect } from './types.js'

type Scalar = string | number | undefined
type Snapshot = { rectKey: Scalar[]; edges: readonly RoutableEdge[]; routes: Map<string, Route> }
const equal = (a: readonly Scalar[], b: readonly Scalar[]) => a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
const edgeKey = (edge: RoutableEdge): Scalar[] => [edge.id, edge.source, edge.target, edge.sourcePort, edge.targetPort,
  edge.sourceAnchor ? 1 : 0, edge.sourceAnchor?.x, edge.sourceAnchor?.y, edge.sourceAnchor?.side,
  edge.targetAnchor ? 1 : 0, edge.targetAnchor?.x, edge.targetAnchor?.y, edge.targetAnchor?.side]
const rectKey = (rects: readonly Rect[]): Scalar[] => rects.flatMap(rect => [rect.id, rect.x, rect.y, rect.w, rect.h, rect.shape, rect.parent,
  rect.envelope ? 1 : 0, rect.envelope?.x, rect.envelope?.y, rect.envelope?.w, rect.envelope?.h])
const clone = <T>(value: T): T => copyValue(value, new WeakMap())

/**
 * Internal experiment, not a general cache: `canonical` is a provenance assertion
 * from the canvas, only for records built and owned there, with primitive routing
 * fields and internally-created anchors/envelopes. Caller must use the original
 * full router for unknown host accessors, objects, predicates or reentrant reads.
 * Route publication remains transactional; stale preparations cannot commit.
 */
export function createWorkflowIncrementalRouteCache() {
  let previous: Snapshot | undefined
  let generation = 0
  return {
    prepare(rects: readonly Rect[], edges: readonly RoutableEdge[], canonical: boolean) {
      const current = ++generation
      if (!canonical || rects.some(rect => rect.visual)) {
        const routes = routeEdgesFromSnapshot(rects, edges)
        return { routes, commit() { if (current === generation) previous = undefined } }
      }
      const nextRectKey = rectKey(rects)
      const unique = new Set(edges.map(edge => edge.id)).size === edges.length
      let routes: Map<string, Route>
      if (!unique || !previous || !equal(previous.rectKey, nextRectKey)) routes = routeEdgesFromSnapshot(rects, edges)
      else {
        const oldEdges = previous.edges
        const oldById = new Map(oldEdges.map((edge, index) => [edge.id, { edge, index }]))
        const changed = new Set<string>()
        for (const [index, edge] of edges.entries()) {
          const old = oldById.get(edge.id)
          if (!old || old.index !== index || !equal(edgeKey(old.edge), edgeKey(edge))) changed.add(edge.id)
        }
        const valid = rects.filter(rect => [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite))
        const validIds = new Set(valid.map(rect => rect.id))
        const parents = new Map(valid.flatMap(rect => rect.parent !== undefined && validIds.has(rect.parent) ? [[rect.id, rect.parent] as const] : []))
        const plan = planIncrementalRoutingDependencies({ previous: oldEdges, next: edges, parents, changedIds: changed, fullInvalidation: false })
        const recomputed = routeEdgesFromSnapshot(rects, plan.reroute)
        const rerouted = new Set(plan.reroute.map(edge => edge.id))
        routes = new Map()
        for (const edge of edges) {
          const route = rerouted.has(edge.id) ? recomputed.get(edge.id) : previous.routes.get(edge.id)
          if (route) routes.set(edge.id, clone(route))
        }
      }
      const saved = unique ? { rectKey: nextRectKey, edges: clone(edges), routes: clone(routes) } : undefined
      return { routes, commit() { if (current === generation) previous = saved } }
    },
    clear() { generation++; previous = undefined },
  }
}
