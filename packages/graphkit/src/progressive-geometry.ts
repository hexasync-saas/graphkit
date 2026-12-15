import type { WorkflowProgressiveGraph, WorkflowProgressiveNode, WorkflowProgressiveEdge } from './progressive-mount.js'
import type { Rect } from './routing/types.js'
import type { RoutableEdge } from './routing/route-edges.js'

/**
 * Optional explicit host capability: boxes and endpoint anchors must describe
 * the same revision and the DOM geometry the host will actually mount. The host
 * must invalidate the revision when those measurements or styles can change.
 */
export interface WorkflowProgressiveGeometrySnapshot {
  readonly revision: string | number
  readonly rects: readonly Rect[]
  readonly edges: readonly RoutableEdge[]
  /** Optional capture-owned resources; called once after copying or when a late result is discarded. */
  readonly dispose?: () => void
}
export interface WorkflowProgressiveGeometryCapability<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge> {
  capture(graph: WorkflowProgressiveGraph<N, E>, signal: AbortSignal): WorkflowProgressiveGeometrySnapshot | Promise<WorkflowProgressiveGeometrySnapshot>
  isCurrent(revision: string | number): boolean
}

/**
 * Validate and detach an explicitly supplied snapshot. Undefined requests the
 * host's normal full render; it is not a graph-size admission decision.
 * Routing visuals and incomplete geometry retain the normal full-render path.
 */
export function prepareWorkflowProgressiveGeometry<N extends WorkflowProgressiveNode, E extends WorkflowProgressiveEdge>(
  graph: WorkflowProgressiveGraph<N, E>, snapshot: WorkflowProgressiveGeometrySnapshot,
): WorkflowProgressiveGeometrySnapshot | undefined {
  if ((typeof snapshot.revision !== 'string' && typeof snapshot.revision !== 'number') ||
      (typeof snapshot.revision === 'number' && !Number.isFinite(snapshot.revision))) return undefined
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  if (nodes.size !== graph.nodes.length || snapshot.rects.length !== nodes.size) return undefined
  const seen = new Set<string>()
  for (const rect of snapshot.rects) {
    const node = nodes.get(rect.id)
    if (!node || seen.has(rect.id) || rect.visual || rect.envelope || ![rect.x, rect.y, rect.w, rect.h, rect.x + rect.w, rect.y + rect.h].every(Number.isFinite) || rect.w <= 0 || rect.h <= 0 || rect.parent !== node.parentId) return undefined
    if (rect.parent !== undefined && typeof rect.parent !== 'string') return undefined
    if (rect.shape !== undefined && !['rect', 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine'].includes(rect.shape)) return undefined
    seen.add(rect.id)
  }
  if (snapshot.edges.length !== graph.edges.length) return undefined
  const edgeIds = new Set<string>()
  for (const [index, edge] of snapshot.edges.entries()) {
    const actual = graph.edges[index]
    if (!actual || edge.id !== actual.id || edge.source !== actual.source || edge.target !== actual.target || edgeIds.has(edge.id) || !nodes.has(edge.source) || !nodes.has(edge.target)) return undefined
    for (const [anchor, port] of [[edge.sourceAnchor, edge.sourcePort], [edge.targetAnchor, edge.targetPort]] as const) {
      if (port !== undefined && !['top', 'right', 'bottom', 'left'].includes(port)) return undefined
      if (anchor && (![anchor.x, anchor.y].every(Number.isFinite) || !['top', 'right', 'bottom', 'left'].includes(anchor.side) || (port !== undefined && port !== anchor.side))) return undefined
    }
    edgeIds.add(edge.id)
  }
  return {
    revision: snapshot.revision,
    rects: snapshot.rects.map(rect => ({ id: rect.id, x: rect.x, y: rect.y, w: rect.w, h: rect.h, shape: rect.shape, parent: rect.parent,
      ...(rect.envelope ? { envelope: { x: rect.envelope.x, y: rect.envelope.y, w: rect.envelope.w, h: rect.envelope.h } } : {}) })),
    edges: snapshot.edges.map(edge => ({ id: edge.id, source: edge.source, target: edge.target, sourcePort: edge.sourcePort, targetPort: edge.targetPort,
      ...(edge.sourceAnchor ? { sourceAnchor: { x: edge.sourceAnchor.x, y: edge.sourceAnchor.y, side: edge.sourceAnchor.side } } : {}),
      ...(edge.targetAnchor ? { targetAnchor: { x: edge.targetAnchor.x, y: edge.targetAnchor.y, side: edge.targetAnchor.side } } : {}) })),
  }
}
