import type { WorkflowCanvasEdge, WorkflowCanvasNode } from './canvas.js';

export interface WorkflowPlacedGroupNode {
  readonly id: string;
  /** Last committed position, relative to its parent. */
  readonly position: Readonly<{ x: number; y: number }>;
  /** Measured header point relative to the node's position, including its origin. */
  readonly headerOffset?: Readonly<{ x: number; y: number }>;
}
export interface WorkflowGroupFlipLayoutPlan {
  /** Copy of the host graph with retained positions applied; the input is not changed. */
  readonly graph: { nodes: WorkflowCanvasNode[]; edges: WorkflowCanvasEdge[] };
  /** Previously placed nodes outside flipped subtrees. */
  readonly pinned: ReadonlySet<string>;
  /** Header points relative to each group's parent. */
  readonly headerAnchors: ReadonlyMap<string, Readonly<{ x: number; y: number }>>;
}

/** Prepare host-owned layout input for one or more group flips in linear time. */
export function planWorkflowGroupFlipLayout(input: {
  graph: { readonly nodes: readonly WorkflowCanvasNode[]; readonly edges: readonly WorkflowCanvasEdge[] };
  placed: readonly WorkflowPlacedGroupNode[];
  flippedIds: readonly string[];
  /** IDs that the host's next graph actually draws, including group visibility rules. */
  visibleIds: ReadonlySet<string>;
}): WorkflowGroupFlipLayoutPlan {
  const nodes = new Map<string, WorkflowCanvasNode>(); const children = new Map<string, string[]>();
  for (const node of input.graph.nodes) {
    if (!node.id || nodes.has(node.id)) throw new TypeError('Group layout requires unique node IDs.');
    nodes.set(node.id, node);
    if (node.parentId) { const list = children.get(node.parentId) ?? []; list.push(node.id); children.set(node.parentId, list); }
  }
  const placed = new Map<string, WorkflowPlacedGroupNode>();
  for (const item of input.placed) {
    if (!item.id || placed.has(item.id) || !Number.isFinite(item.position.x) || !Number.isFinite(item.position.y)) throw new TypeError('Invalid placed node snapshot.');
    placed.set(item.id, item);
  }
  const headerAnchors = new Map<string, { x: number; y: number }>();
  for (const id of input.flippedIds) {
    const node = nodes.get(id); const previous = placed.get(id);
    if (!node?.group || !previous || !input.visibleIds.has(id) || headerAnchors.has(id)) continue;
    const offset = previous.headerOffset;
    if (!offset || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) throw new TypeError(`Missing measured header offset for group ${JSON.stringify(id)}.`);
    const anchor = { x: previous.position.x + offset.x, y: previous.position.y + offset.y };
    if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) throw new RangeError('Group header anchor exceeds numeric range.');
    headerAnchors.set(id, anchor);
  }
  const covered = new Set<string>(headerAnchors.keys()); const queue = [...covered];
  for (let cursor = 0; cursor < queue.length; cursor++) for (const id of children.get(queue[cursor]!) ?? []) if (!covered.has(id)) { covered.add(id); queue.push(id); }
  const pinned = new Set<string>();
  const outputNodes = input.graph.nodes.map(node => {
    const previous = placed.get(node.id);
    if (!previous || !input.visibleIds.has(node.id) || covered.has(node.id)) return node;
    pinned.add(node.id); return { ...node, position: { ...previous.position } };
  });
  return { graph: { nodes: outputNodes, edges: [...input.graph.edges] }, pinned, headerAnchors };
}

/** Resolve a host-measured header anchor after the layout has sized the frame. */
export function resolveWorkflowGroupHeaderAnchor(
  node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>,
  anchor: Readonly<{ x: number; y: number }>,
  measure: ((node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => Readonly<{ x: number; y: number }>) | undefined,
): { x: number; y: number } {
  const offset = measure?.(node, { ...size });
  if (!offset || ![anchor.x, anchor.y, offset.x, offset.y].every(Number.isFinite)) throw new TypeError('A group header anchor requires a finite measured header offset.');
  const position = { x: anchor.x - offset.x, y: anchor.y - offset.y };
  if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Group header position exceeds numeric range.');
  return position;
}

/** Merge host initial positions after retained flip positions and anchors. */
export function mergeWorkflowInitialPositions(plan: WorkflowGroupFlipLayoutPlan, initial: ReadonlyMap<string, Readonly<{ x: number; y: number }>>): WorkflowGroupFlipLayoutPlan {
  const nodes = new Map(plan.graph.nodes.map(node => [node.id, node]));
  const pinned = new Set(plan.pinned);
  const anchors = new Map([...plan.headerAnchors].map(([id, point]) => [id, { ...point }]));
  const positions = new Map<string, { x: number; y: number }>();
  for (const [id, point] of initial) {
    const node = nodes.get(id);
    if (!node || pinned.has(id) || anchors.has(id)) continue;
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError(`Invalid initial position for ${JSON.stringify(id)}.`);
    const copy = { x: point.x, y: point.y };
    if (node.group) anchors.set(id, copy);
    else { pinned.add(id); positions.set(id, copy); }
  }
  return { graph: { nodes: plan.graph.nodes.map(node => { const position = positions.get(node.id); return position ? { ...node, position } : node; }), edges: [...plan.graph.edges] }, pinned, headerAnchors: anchors };
}
