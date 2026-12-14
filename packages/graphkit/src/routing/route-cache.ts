import { copyValue } from '../graph-value.js';
import { createSnapshotRoutingPasses, routeEdgesFromSnapshot, type RoutableEdge, type Route, type SnapshotRoutingPasses } from './route-edges.js';
import type { Rect } from './types.js';

/** Cache only the pure core router; renderers and host measurement run independently. */
export function createWorkflowRouteCache() {
  type Key = readonly (string | number | undefined)[];
  let passesBefore: SnapshotRoutingPasses | undefined;
  let previous: { key: Key; routes: Map<string, Route> } | undefined;
  const clone = (routes: Map<string, Route>) => copyValue(routes, new WeakMap());
  const keyOf = (rects: readonly Rect[], edges: readonly RoutableEdge[]): Key => {
    const key: (string | number | undefined)[] = [rects.length, edges.length];
    for (const rect of rects) key.push(rect.id, rect.x, rect.y, rect.w, rect.h, rect.shape, rect.parent,
      rect.envelope ? 1 : 0, rect.envelope?.x, rect.envelope?.y, rect.envelope?.w, rect.envelope?.h);
    for (const edge of edges) key.push(edge.id, edge.source, edge.target, edge.sourcePort, edge.targetPort,
      edge.sourceAnchor ? 1 : 0, edge.sourceAnchor?.x, edge.sourceAnchor?.y, edge.sourceAnchor?.side,
      edge.targetAnchor ? 1 : 0, edge.targetAnchor?.x, edge.targetAnchor?.y, edge.targetAnchor?.side);
    return key;
  };
  return {
    prepare(rects: readonly Rect[], edges: readonly RoutableEdge[]) {
      // Later passes among these rects continue from what this one decided, and this one from the last render's.
      const passes = passesBefore = createSnapshotRoutingPasses(rects, passesBefore, edges);
      if (rects.some(rect => rect.visual)) return { routes: routeEdgesFromSnapshot(rects, edges, passes), passes, commit() {} };
      const key = keyOf(rects, edges);
      const hit = previous && key.length === previous.key.length && key.every((value, index) => Object.is(value, previous!.key[index]));
      const routes = hit ? clone(previous!.routes) : routeEdgesFromSnapshot(rects, edges, passes);
      // Commit only after the caller completes the same render pass successfully.
      const saved = hit ? undefined : clone(routes);
      return { routes, passes, commit: () => { if (saved) previous = { key, routes: saved }; } };
    },
    clear() { previous = undefined; passesBefore = undefined; },
  };
}
