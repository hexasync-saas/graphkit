import type { WorkflowProgressiveGraph, WorkflowProgressiveNode, WorkflowProgressiveEdge } from './progressive-mount.js'
import type { WorkflowProgressiveGeometryCapability, WorkflowProgressiveGeometrySnapshot } from './progressive-geometry.js'
import type { Rect } from './routing/types.js'
import type { RoutableEdge } from './routing/route-edges.js'

/**
 * Adapt a host-owned layout to a progressive capability. `revision` must change
 * whenever a box, handle anchor, style affecting measurements, or graph layout
 * changes, and must not be reused for a different snapshot. Resolvers return
 * flow-coordinate geometry for the exact graph revision given to `capture`.
 */
export function createWorkflowProgressiveGeometryHost<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge>(host: {
  revision(): string | number
  nodeRect(node: N): Rect
  edgeRoute(edge: E): RoutableEdge
}): WorkflowProgressiveGeometryCapability<N, E> {
  return {
    capture(graph: WorkflowProgressiveGraph<N, E>, signal: AbortSignal): WorkflowProgressiveGeometrySnapshot {
      if (signal.aborted) throw signal.reason ?? new Error('Geometry capture cancelled.')
      const revision = host.revision()
      const rects: Rect[] = []
      for (const node of graph.nodes) {
        if (signal.aborted) throw signal.reason ?? new Error('Geometry capture cancelled.')
        rects.push(host.nodeRect(node))
      }
      const edges: RoutableEdge[] = []
      for (const edge of graph.edges) {
        if (signal.aborted) throw signal.reason ?? new Error('Geometry capture cancelled.')
        edges.push(host.edgeRoute(edge))
      }
      if (signal.aborted) throw signal.reason ?? new Error('Geometry capture cancelled.')
      if (!Object.is(revision, host.revision())) throw new Error('Geometry changed during capture.')
      return { revision, rects, edges }
    },
    isCurrent(revision) { return Object.is(revision, host.revision()) },
  }
}
