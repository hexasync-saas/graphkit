import type { RoutableEdge } from './route-edges.js'
import type { Rect } from './types.js'

/**
 * Only call on the new outer records made by canvas routing. `ownedAnchors`
 * records which anchors the canvas itself constructed; an unowned nested value
 * must never be inspected, even to look at its property descriptors.
 */
export function hasCanonicalWorkflowRoutingProvenance(
  rects: readonly Rect[], edges: readonly RoutableEdge[],
  ownedAnchors: readonly { source: boolean; target: boolean }[],
): boolean {
  const text = (value: unknown) => value === undefined || typeof value === 'string'
  const point = (value: { x: number; y: number; side: string }) =>
    typeof value.x === 'number' && typeof value.y === 'number' && typeof value.side === 'string'
  for (const rect of rects) {
    if (rect.visual || typeof rect.id !== 'string' || typeof rect.x !== 'number' || typeof rect.y !== 'number' ||
      typeof rect.w !== 'number' || typeof rect.h !== 'number' || !text(rect.shape) || !text(rect.parent)) return false
    const envelope = rect.envelope
    if (envelope && (typeof envelope.x !== 'number' || typeof envelope.y !== 'number' || typeof envelope.w !== 'number' || typeof envelope.h !== 'number')) return false
  }
  for (const [index, edge] of edges.entries()) {
    const owned = ownedAnchors[index]
    if (!owned || typeof edge.id !== 'string' || typeof edge.source !== 'string' || typeof edge.target !== 'string' || !text(edge.sourcePort) || !text(edge.targetPort)) return false
    if (edge.sourceAnchor && (!owned.source || !point(edge.sourceAnchor))) return false
    if (edge.targetAnchor && (!owned.target || !point(edge.targetAnchor))) return false
  }
  return true
}
