import type { NodeShape, Rect, WorkflowRoutingVisual } from './routing/types.js';

export interface WorkflowRoutingBox { x: number; y: number; width: number; height: number }
/** Host-measured boxes in node-local flow units, independent of viewport pan and zoom. */
export interface WorkflowRoutingMeasurement { outline: WorkflowRoutingBox; envelope?: WorkflowRoutingBox; /** Optional immutable, flow-coordinate rotated shape snapshot. */ visual?: WorkflowRoutingVisual }
export interface WorkflowRoutingNodeGeometry extends WorkflowRoutingBox { id: string; parent?: string; shape?: NodeShape; frame?: boolean }

/**
 * Translate a host-measured card outline and obstacle envelope to flow coordinates.
 * Hosts must request remeasurement when these boxes move without resizing. A missing
 * measurement keeps whole-node routing. This helper does not measure the DOM or
 * persist geometry to graph state.
 */
export function resolveWorkflowRoutingGeometry(node: Readonly<WorkflowRoutingNodeGeometry>, measured?: Readonly<WorkflowRoutingMeasurement>): Rect {
  const valid = (box: Readonly<WorkflowRoutingBox>, allowEmpty = false) => [box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(Number.isFinite) && (allowEmpty ? box.width >= 0 && box.height >= 0 : box.width > 0 && box.height > 0);
  if (!node.id || !valid(node, true)) throw new TypeError('Invalid node routing geometry.');
  const visual = measured?.visual;
  if (visual?.extras !== undefined && !Array.isArray(visual.extras)) throw new TypeError('Invalid routing visual extra regions.');
  if (visual?.clearanceExact !== undefined && typeof visual.clearanceExact !== 'boolean') throw new TypeError('Invalid routing visual precision.');
  if (visual?.extras?.some(extra => !extra || (extra.exact !== undefined && typeof extra.exact !== 'boolean'))) throw new TypeError('Invalid routing visual extra precision.');
  if (visual) for (const region of [visual.clearance, visual.inner, ...(visual.extras ?? []).flatMap(extra => [extra.clearance, extra.own])]) {
    const bounds = region?.bounds;
    if (!bounds || typeof region.intersects !== 'function' || ![bounds.x, bounds.y, bounds.width, bounds.height, bounds.x + bounds.width, bounds.y + bounds.height].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) throw new TypeError('Invalid routing visual region.');
  }
  const parent = node.parent === undefined ? {} : { parent: node.parent };
  if (node.frame) {
    const envelope = measured?.visual && measured.envelope;
    if (envelope && (!valid(envelope) || envelope.x > 0 || envelope.y > 0 || envelope.x + envelope.width < node.width || envelope.y + envelope.height < node.height || !valid({ x: node.x + envelope.x, y: node.y + envelope.y, width: envelope.width, height: envelope.height }))) throw new TypeError('Invalid routing frame envelope.');
    return { id: node.id, x: node.x, y: node.y, w: node.width, h: node.height, ...parent, ...(measured?.visual ? { visual: measured.visual } : {}), ...(envelope ? { envelope: { x: node.x + envelope.x, y: node.y + envelope.y, w: envelope.width, h: envelope.height } } : {}) };
  }
  const shape = node.shape === undefined ? {} : { shape: node.shape };
  if (!measured) return { id: node.id, x: node.x, y: node.y, w: node.width, h: node.height, ...shape, ...parent };
  const outline = measured.outline; const envelope = measured.envelope ?? { x: 0, y: 0, width: node.width, height: node.height };
  if (!outline || !valid(outline) || !valid(envelope) || outline.x < envelope.x || outline.y < envelope.y || outline.x + outline.width > envelope.x + envelope.width || outline.y + outline.height > envelope.y + envelope.height || envelope.x > 0 || envelope.y > 0 || envelope.x + envelope.width < node.width || envelope.y + envelope.height < node.height) throw new TypeError('Invalid routing outline or envelope.');
  const absoluteOutline = { x: node.x + outline.x, y: node.y + outline.y, width: outline.width, height: outline.height };
  const absoluteEnvelope = { x: node.x + envelope.x, y: node.y + envelope.y, width: envelope.width, height: envelope.height };
  if (!valid(absoluteOutline) || !valid(absoluteEnvelope)) throw new RangeError('Routing geometry exceeds finite coordinates.');
  return { id: node.id, x: absoluteOutline.x, y: absoluteOutline.y, w: absoluteOutline.width, h: absoluteOutline.height, ...shape, ...parent, ...(measured.visual ? { visual: measured.visual } : {}), ...(!measured.visual || measured.envelope || outline.x !== 0 || outline.y !== 0 || outline.width !== node.width || outline.height !== node.height ? { envelope: { x: absoluteEnvelope.x, y: absoluteEnvelope.y, w: absoluteEnvelope.width, h: absoluteEnvelope.height } } : {}) };
}
