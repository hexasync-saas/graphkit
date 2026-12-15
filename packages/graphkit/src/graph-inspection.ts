import { createWorkflowRotatedGeometry, type WorkflowRotatedShapeKind } from './routing/rotated-geometry.js';
import type { WorkflowHandleBounds } from './handles.js';

/** Framework-neutral queries over host-owned graph values. Results preserve input order and references. */
export interface InspectionNode {
  id: string;
  selected?: boolean;
  hidden?: boolean;
}
export interface InspectionEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  selected?: boolean;
  hidden?: boolean;
}
export interface InspectionRect { x: number; y: number; width: number; height: number }
export interface InspectionBox { x: number; y: number; x2: number; y2: number }

/** Union two flow-space boxes, including empty-box infinity sentinels. */
export function getBoundsOfBoxes(first: InspectionBox, second: InspectionBox): InspectionBox {
  return { x: Math.min(first.x, second.x), y: Math.min(first.y, second.y), x2: Math.max(first.x2, second.x2), y2: Math.max(first.y2, second.y2) };
}

/** Union two flow-space rectangles without modifying either input. */
export function getBoundsOfRects(first: InspectionRect, second: InspectionRect): InspectionRect {
  const toBox = ({ x, y, width, height }: InspectionRect): InspectionBox => ({ x, y, x2: x + width, y2: y + height });
  const box = getBoundsOfBoxes(toBox(first), toBox(second));
  return { x: box.x, y: box.y, width: box.x2 - box.x, height: box.y2 - box.y };
}
export interface InspectionPositionedNode extends InspectionNode {
  position: { x: number; y: number };
  width?: number;
  height?: number;
  initialWidth?: number;
  initialHeight?: number;
  measured?: { width?: number; height?: number };
  origin?: readonly [number, number];
  parentId?: string;
  /** Supply absolute position for nested nodes; it is already adjusted for node origin. */
  positionAbsolute?: { x: number; y: number };
}
export interface InspectionViewportNode extends InspectionPositionedNode {
  selectable?: boolean;
  dragging?: boolean;
  /** Set true once handle bounds have been resolved, even when there are no handles. */
  handleBoundsResolved?: boolean;
}

export interface WorkflowInternalNode<N extends InspectionNode> {
  /** Returned exactly as supplied by the host; graph-state getters already return copies. */
  userNode: N;
  /** Missing dimensions remain undefined until the host measures them. */
  measured: { width?: number; height?: number };
  internals: {
    positionAbsolute: { x: number; y: number };
    /** Undefined means unresolved; empty arrays mean resolved with no handles. Bounds are graph-space. */
    handleBounds?: { source: WorkflowHandleBounds[]; target: WorkflowHandleBounds[] };
  };
}

/** Internal node returned by the canvas, with its source-compatible top-level ID. */
export type WorkflowIdentifiedInternalNode<N extends InspectionNode> = WorkflowInternalNode<N> & { id: string };

/** Query one node using the host's current position and measurement sources. */
export function getWorkflowInternalNode<N extends InspectionNode>(id: string, host: {
  getNode(id: string): N | undefined;
  getGeometry(id: string): { positionAbsolute: { x: number; y: number }; measured?: { width?: number; height?: number } } | undefined;
  /** Return undefined while handles are unresolved and [] when a node has none. */
  getHandleBounds?(id: string): readonly WorkflowHandleBounds[] | undefined;
}): WorkflowIdentifiedInternalNode<N> | undefined {
  if (!id) return undefined;
  const node = host.getNode(id); if (!node) return undefined;
  if (node.id !== id) throw new Error(`Host returned a mismatched node for '${id}'.`);
  const geometry = host.getGeometry(id);
  if (!geometry) throw new Error(`Internal geometry is unavailable for node '${id}'.`);
  const position = geometry.positionAbsolute; const measured = geometry.measured ?? {};
  if (!position || ![position.x, position.y].every(Number.isFinite) || (measured.width !== undefined && (!Number.isFinite(measured.width) || measured.width < 0)) || (measured.height !== undefined && (!Number.isFinite(measured.height) || measured.height < 0))) throw new TypeError(`Invalid internal geometry for node '${id}'.`);
  const handles = host.getHandleBounds?.(id); const grouped = handles === undefined ? undefined : { source: [] as WorkflowHandleBounds[], target: [] as WorkflowHandleBounds[] };
  for (const handle of handles ?? []) {
    if (handle.nodeId !== id || !['source', 'target'].includes(handle.type) || (handle.id !== null && (typeof handle.id !== 'string' || !handle.id)) || !['top', 'right', 'bottom', 'left'].includes(handle.side) || ![handle.x, handle.y, handle.width, handle.height].every(Number.isFinite) || handle.width < 0 || handle.height < 0) throw new TypeError(`Invalid handle bounds for node '${id}'.`);
    grouped![handle.type].push({ ...handle });
  }
  return { id: node.id, userNode: node, measured: { ...measured }, internals: { positionAbsolute: { ...position }, ...(grouped ? { handleBounds: grouped } : {}) } };
}

/** Structural classification only; these predicates do not validate field values. */
export function isNode(value: unknown): value is InspectionPositionedNode {
  return !!value && typeof value === 'object' && 'id' in value && 'position' in value && !('source' in value) && !('target' in value);
}
export function isEdge(value: unknown): value is InspectionEdge {
  return !!value && typeof value === 'object' && 'id' in value && 'source' in value && 'target' in value;
}

export type WorkflowViewportPaddingValue = number | `${number}px` | `${number}%`;
export type WorkflowViewportPadding = WorkflowViewportPaddingValue | { top?: WorkflowViewportPaddingValue; right?: WorkflowViewportPaddingValue; bottom?: WorkflowViewportPaddingValue; left?: WorkflowViewportPaddingValue; x?: WorkflowViewportPaddingValue; y?: WorkflowViewportPaddingValue };

/** Fit flow-space bounds into a screen-space pane using pixel or percentage padding. */
export function getViewportForBounds(bounds: InspectionRect, width: number, height: number, minZoom = 0, maxZoom = Infinity, padding: WorkflowViewportPadding = 0): { x: number; y: number; zoom: number } {
  if (!validRect(bounds) || !Number.isFinite(bounds.x + bounds.width) || !Number.isFinite(bounds.y + bounds.height)) throw new TypeError('Invalid viewport bounds.');
  if (![width, height, minZoom].every(Number.isFinite) || width <= 0 || height <= 0 || minZoom < 0 || !(maxZoom > 0) || (maxZoom !== Infinity && !Number.isFinite(maxZoom)) || minZoom > maxZoom) throw new TypeError('Invalid viewport dimensions or zoom bounds.');
  const parse = (value: WorkflowViewportPaddingValue, dimension: number): number => {
    let result: number;
    if (typeof value === 'number') result = value;
    else if (typeof value === 'string' && /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:px|%)$/.test(value)) result = parseFloat(value) * (value.endsWith('%') ? dimension / 100 : 1);
    else throw new TypeError('Invalid viewport padding.');
    if (!Number.isFinite(result) || result < 0) throw new TypeError('Invalid viewport padding.');
    return Math.floor(result);
  };
  const values = typeof padding === 'object' && padding !== null ? padding : { x: padding, y: padding };
  const left = parse(values.left ?? values.x ?? 0, width); const right = parse(values.right ?? values.x ?? 0, width);
  const top = parse(values.top ?? values.y ?? 0, height); const bottom = parse(values.bottom ?? values.y ?? 0, height);
  if (left + right >= width || top + bottom >= height) throw new RangeError('Viewport padding leaves no drawable area.');
  const zoom = Math.min(maxZoom, Math.max(minZoom, Math.min((width - left - right) / bounds.width, (height - top - bottom) / bounds.height)));
  if (!Number.isFinite(zoom) || zoom <= 0) throw new RangeError('Viewport bounds cannot produce a finite positive zoom.');
  const x = width / 2 - (bounds.x + bounds.width / 2) * zoom; const y = height / 2 - (bounds.y + bounds.height / 2) * zoom;
  const leftOffset = Math.min(Math.floor(bounds.x * zoom + x) - left, 0);
  const rightOffset = Math.min(Math.floor(width - ((bounds.x + bounds.width) * zoom + x)) - right, 0);
  const topOffset = Math.min(Math.floor(bounds.y * zoom + y) - top, 0);
  const bottomOffset = Math.min(Math.floor(height - ((bounds.y + bounds.height) * zoom + y)) - bottom, 0);
  const result = { x: x - leftOffset + rightOffset, y: y - topOffset + bottomOffset, zoom };
  if (![result.x, result.y, result.zoom].every(Number.isFinite)) throw new RangeError('Viewport exceeds the supported numeric range.');
  return result;
}

export function getConnectedEdges<E extends InspectionEdge>(nodes: readonly Pick<InspectionNode, 'id'>[], edges: readonly E[]): E[] {
  const ids = new Set(nodes.map((node) => node.id));
  return edges.filter((edge) => ids.has(edge.source) || ids.has(edge.target));
}

export function getIncomers<N extends InspectionNode>(node: Pick<InspectionNode, 'id'>, nodes: readonly N[], edges: readonly InspectionEdge[]): N[] {
  if (!node.id) return [];
  const ids = new Set(edges.filter((edge) => edge.target === node.id).map((edge) => edge.source));
  return nodes.filter((item) => ids.has(item.id));
}

export function getOutgoers<N extends InspectionNode>(node: Pick<InspectionNode, 'id'>, nodes: readonly N[], edges: readonly InspectionEdge[]): N[] {
  if (!node.id) return [];
  const ids = new Set(edges.filter((edge) => edge.source === node.id).map((edge) => edge.target));
  return nodes.filter((item) => ids.has(item.id));
}

export function getSelectedNodes<N extends InspectionNode>(nodes: readonly N[]): N[] { return nodes.filter((node) => node.selected === true); }
export function getSelectedEdges<E extends InspectionEdge>(edges: readonly E[]): E[] { return edges.filter((edge) => edge.selected === true); }
/** Visibility flags only; viewport clipping is queried with getNodesInRect. */
export function getVisibleNodes<N extends InspectionNode>(nodes: readonly N[]): N[] { return nodes.filter((node) => node.hidden !== true); }
/** Edges hidden themselves or attached to a hidden or missing node are not visible. */
export function getVisibleEdges<E extends InspectionEdge>(nodes: readonly InspectionNode[], edges: readonly E[]): E[] {
  const visible = new Set(getVisibleNodes(nodes).map((node) => node.id));
  return edges.filter((edge) => !edge.hidden && visible.has(edge.source) && visible.has(edge.target));
}

export interface NodeConnectionFilter { nodeId: string; type?: 'source' | 'target'; handleId?: string | null }
export interface InspectionConnection { edgeId: string; source: string; target: string; sourceHandle: string | null; targetHandle: string | null }
/** Without a type, handleId is ignored; with a type, null/omitted means all handles of that type. */
export function getNodeConnections(edges: readonly InspectionEdge[], filter: NodeConnectionFilter): InspectionConnection[] {
  return edges.filter((edge) => {
    if (!filter.type) return edge.source === filter.nodeId || edge.target === filter.nodeId;
    const isSource = filter.type === 'source';
    const matchesNode = (isSource ? edge.source : edge.target) === filter.nodeId;
    const handle = isSource ? edge.sourceHandle : edge.targetHandle;
    return matchesNode && (!filter.handleId || handle === filter.handleId);
  }).map((edge) => ({ edgeId: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle ?? null, targetHandle: edge.targetHandle ?? null }));
}

/** Rectangles use absolute graph coordinates. Nested nodes require a host-provided absolute position. */
export function getNodeRect(node: InspectionPositionedNode, defaultOrigin: readonly [number, number] = [0, 0]): InspectionRect {
  const width = node.measured?.width ?? node.width ?? node.initialWidth ?? 0;
  const height = node.measured?.height ?? node.height ?? node.initialHeight ?? 0;
  const origin = node.origin ?? defaultOrigin;
  if (node.parentId && !node.positionAbsolute) throw new Error(`Absolute position is required for nested node '${node.id}'.`);
  const x = node.positionAbsolute?.x ?? node.position.x - width * origin[0];
  const y = node.positionAbsolute?.y ?? node.position.y - height * origin[1];
  if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) throw new TypeError(`Invalid geometry for node '${node.id}'.`);
  return { x, y, width, height };
}

export function getNodesBounds(nodes: readonly InspectionPositionedNode[], defaultOrigin: readonly [number, number] = [0, 0]): InspectionRect {
  if (!nodes.length) return { x: 0, y: 0, width: 0, height: 0 };
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const node of nodes) {
    const rect = getNodeRect(node, defaultOrigin);
    left = Math.min(left, rect.x); top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width); bottom = Math.max(bottom, rect.y + rect.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Positive overlap excludes edge-only contact. Containment includes boundaries,
// including a zero-sized node only when its point lies in the rectangle.
function overlaps(a: InspectionRect, b: InspectionRect): boolean {
  return Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
}
function contains(outer: InspectionRect, inner: InspectionRect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}
function validRect(rect: InspectionRect): boolean {
  return [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width >= 0 && rect.height >= 0;
}
function viewportRect(pane: InspectionRect, viewport: { x: number; y: number; zoom: number }): InspectionRect {
  if (!validRect(pane)) throw new TypeError('Invalid viewport pane rectangle.');
  if (!viewport || ![viewport.x, viewport.y, viewport.zoom].every(Number.isFinite) || viewport.zoom <= 0) throw new TypeError('Invalid viewport transform.');
  const rect = { x: (pane.x - viewport.x) / viewport.zoom, y: (pane.y - viewport.y) / viewport.zoom, width: pane.width / viewport.zoom, height: pane.height / viewport.zoom };
  if (!validRect(rect) || !Number.isFinite(rect.x + rect.width) || !Number.isFinite(rect.y + rect.height)) throw new RangeError('Viewport pane exceeds the supported coordinate range.');
  return rect;
}
/** Vue Flow semantics: partial positive overlap, or full containment of either rectangle. */
export function isNodeIntersecting(node: InspectionPositionedNode, area: InspectionRect, partially = true): boolean {
  if (!validRect(area)) throw new TypeError('Invalid intersection rectangle.');
  const rect = getNodeRect(node);
  return (partially && overlaps(rect, area)) || contains(rect, area) || contains(area, rect);
}
/** Node queries exclude the queried node; rectangle queries include all matching nodes. */
export function getIntersectingNodes<N extends InspectionPositionedNode>(input: N | InspectionRect, nodes: readonly N[], partially = true): N[] {
  const byNode = 'position' in input;
  const stored = byNode ? nodes.find((node) => node.id === input.id) : undefined;
  if (byNode && !stored) return [];
  const area = byNode ? getNodeRect(stored!) : input;
  if (!validRect(area)) throw new TypeError('Invalid intersection rectangle.');
  return nodes.filter((node) => (!byNode || node.id !== input.id) && isNodeIntersecting(node, area, partially));
}
/** Viewport-style query excludes hidden nodes and supports full containment or positive partial overlap. */
export function getNodesInRect<N extends InspectionPositionedNode>(nodes: readonly N[], rect: InspectionRect, partially = false): N[] {
  if (!validRect(rect)) throw new TypeError('Invalid intersection rectangle.');
  return nodes.filter((node) => {
    if (node.hidden) return false;
    const nodeRect = getNodeRect(node);
    return (partially && overlaps(nodeRect, rect)) || contains(rect, nodeRect);
  });
}

/**
 * Query a screen-space pane using its flow-to-screen transform. Unmeasured handle
 * bounds and active drags stay visible so the host can measure and finish gestures.
 */
export function getNodesInside<N extends InspectionViewportNode>(nodes: readonly N[], pane: InspectionRect, viewport: { x: number; y: number; zoom: number } = { x: 0, y: 0, zoom: 1 }, options: { partially?: boolean; excludeNonSelectable?: boolean; mode?: WorkflowIntersectionMode } = {}): N[] {
  const flowRect = viewportRect(pane, viewport);
  if (options.mode !== undefined && options.mode !== 'geometric' && options.mode !== 'vue-flow') throw new TypeError('Invalid intersection mode.');
  return nodes.filter(node => {
    if (node.hidden || (options.excludeNonSelectable && node.selectable === false)) return false;
    if (node.handleBoundsResolved !== true || node.dragging) return true;
    const rect = getNodeRect(node);
    if (options.mode === 'vue-flow') {
      const x = Math.max(0, Math.min(rect.x + rect.width, flowRect.x + flowRect.width) - Math.max(rect.x, flowRect.x));
      const y = Math.max(0, Math.min(rect.y + rect.height, flowRect.y + flowRect.height) - Math.max(rect.y, flowRect.y));
      const area = Math.ceil(x * y);
      return (!!options.partially && area > 0) || area >= rect.width * rect.height;
    }
    return (!!options.partially && overlaps(rect, flowRect)) || contains(flowRect, rect);
  });
}

/** Vue Flow's endpoint-box visibility test. It does not include edge routes, labels or markers. */
export function isEdgeInViewport(source: InspectionPositionedNode, target: InspectionPositionedNode, pane: InspectionRect, viewport: { x: number; y: number; zoom: number } = { x: 0, y: 0, zoom: 1 }): boolean {
  const view = viewportRect(pane, viewport); const a = getNodeRect(source); const b = getNodeRect(target);
  const x = Math.min(a.x, b.x); const y = Math.min(a.y, b.y);
  let right = Math.max(a.x + a.width, b.x + b.width); let bottom = Math.max(a.y + a.height, b.y + b.height);
  if (x === right) right += 1; if (y === bottom) bottom += 1;
  if (![right, bottom, right - x, bottom - y].every(Number.isFinite)) throw new RangeError('Edge bounds exceed the supported coordinate range.');
  return overlaps(view, { x, y, width: right - x, height: bottom - y });
}

/** Vue Flow's structural internal-node predicate; it does not validate contents. */
export function isInternalNode(value: unknown): value is { id: unknown; internals: unknown } {
  return !!value && typeof value === 'object' && 'id' in value && 'internals' in value && !('source' in value) && !('target' in value);
}

/** Host provides current internal snapshots, including already resolved absolute positions. */
export interface WorkflowGeometryLookup<N extends InspectionPositionedNode> {
  getInternalNode(id: string): WorkflowInternalNode<N> | undefined;
  getInternalNodes(): readonly WorkflowInternalNode<N>[];
}
export type WorkflowGeometryNodeRef = string | { id: string };

function lookupNode<N extends InspectionPositionedNode>(lookup: WorkflowGeometryLookup<N>, id: string): WorkflowInternalNode<N> | undefined {
  const result = lookup.getInternalNode(id);
  if (result && result.userNode.id !== id) throw new Error(`Host returned a mismatched node for '${id}'.`);
  return result;
}
function inspectionNode<N extends InspectionPositionedNode>(node: WorkflowInternalNode<N>): InspectionPositionedNode {
  return { ...node.userNode, measured: node.measured, positionAbsolute: node.internals.positionAbsolute };
}
function lookupRect<N extends InspectionPositionedNode>(lookup: WorkflowGeometryLookup<N>, input: WorkflowGeometryNodeRef | InspectionRect): { rect: InspectionRect; id?: string } | undefined {
  if (typeof input === 'string' || 'id' in input) {
    const id = typeof input === 'string' ? input : input.id; const node = lookupNode(lookup, id);
    return node ? { id, rect: getNodeRect(inspectionNode(node)) } : undefined;
  }
  if (!validRect(input)) throw new TypeError('Invalid intersection rectangle.');
  return { rect: input };
}

/** Resolve IDs/partial nodes against the current host lookup; stale IDs are skipped. */
export function getWorkflowNodesBounds<N extends InspectionPositionedNode>(items: readonly WorkflowGeometryNodeRef[], lookup: WorkflowGeometryLookup<N>): InspectionRect {
  const resolved: InspectionPositionedNode[] = [];
  for (const item of items) {
    const node = lookupNode(lookup, typeof item === 'string' ? item : item.id);
    if (node) resolved.push(inspectionNode(node));
  }
  return getNodesBounds(resolved);
}

/** Select source-compatible overlap area or geometric containment. */
export type WorkflowIntersectionMode = 'geometric' | 'vue-flow';
function workflowRectIntersects(a: InspectionRect, b: InspectionRect, partially: boolean, mode: WorkflowIntersectionMode): boolean {
  if (mode === 'geometric') return (partially && overlaps(a, b)) || contains(a, b) || contains(b, a);
  if (mode !== 'vue-flow') throw new TypeError('Invalid intersection mode.');
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const area = Math.ceil(x * y);
  return (partially && area > 0) || area >= a.width * a.height || area >= b.width * b.height;
}

/** Return host internal snapshots in host order; a stale input resolves to no matches. */
export function getWorkflowIntersectingNodes<N extends InspectionPositionedNode>(input: WorkflowGeometryNodeRef | InspectionRect, lookup: WorkflowGeometryLookup<N>, partially = true, mode: WorkflowIntersectionMode = 'geometric'): WorkflowInternalNode<N>[] {
  const resolved = lookupRect(lookup, input); if (!resolved) return [];
  return lookup.getInternalNodes().filter(node => node.userNode.id !== resolved.id && workflowRectIntersects(getNodeRect(inspectionNode(node)), resolved.rect, partially, mode));
}

/** Resolve a node reference or rectangle using geometric containment. */
export function isWorkflowNodeIntersecting<N extends InspectionPositionedNode>(input: WorkflowGeometryNodeRef | InspectionRect, area: InspectionRect, lookup: WorkflowGeometryLookup<N>, partially = true, mode: WorkflowIntersectionMode = 'geometric'): boolean {
  const resolved = lookupRect(lookup, input); if (!resolved) return false;
  if (!validRect(area)) throw new TypeError('Invalid intersection rectangle.');
  return workflowRectIntersects(resolved.rect, area, partially, mode);
}


/** Host-provided visual outline; graph layout/query defaults remain axis-aligned. */
export interface WorkflowVisualNodeGeometry {
  id: string;
  box: InspectionRect;
  angle: number;
  shape: WorkflowRotatedShapeKind;
}

/** Union of actual visual AABBs, retaining the input order and geometry contracts. */
export function getWorkflowVisualNodesBounds(nodes: readonly WorkflowVisualNodeGeometry[]): InspectionRect {
  if (!nodes.length) return { x: 0, y: 0, width: 0, height: 0 };
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const node of nodes) {
    if (!node.id) throw new TypeError('Visual node requires an ID.');
    const bounds = createWorkflowRotatedGeometry(node.box, node.angle, node.shape).bounds;
    left = Math.min(left, bounds.x); top = Math.min(top, bounds.y); right = Math.max(right, bounds.x + bounds.width); bottom = Math.max(bottom, bounds.y + bounds.height);
  }
  const result = { x: left, y: top, width: right - left, height: bottom - top };
  if (![result.x, result.y, result.width, result.height].every(Number.isFinite)) throw new RangeError('Visual bounds exceed finite coordinates.');
  return result;
}

/** As in node intersection, full containment of either input also counts. */
export function isWorkflowVisualNodeIntersecting(node: WorkflowVisualNodeGeometry, area: InspectionRect, partially = true): boolean {
  if (!node?.id || typeof partially !== 'boolean') throw new TypeError('Invalid visual node query.');
  const shape = createWorkflowRotatedGeometry(node.box, node.angle, node.shape);
  return (partially && shape.intersectsRect(area, 'partial')) || shape.intersectsRect(area, 'shape-inside') || shape.intersectsRect(area, 'rect-inside');
}

/** Query a rectangle against host-provided visual node shapes in input order. */
export function getWorkflowVisualNodesIntersecting<N extends WorkflowVisualNodeGeometry>(area: InspectionRect, nodes: readonly N[], partially = true): N[] {
  if (!Array.isArray(nodes)) throw new TypeError('Visual nodes must be an array.');
  if (!validRect(area) || !Number.isFinite(area.x + area.width) || !Number.isFinite(area.y + area.height) || typeof partially !== 'boolean') throw new TypeError('Invalid visual intersection query.');
  return nodes.filter(node => isWorkflowVisualNodeIntersecting(node, area, partially));
}
