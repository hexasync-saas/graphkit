import { resolveWorkflowHierarchy } from './hierarchy.js';
import { createIndexedHierarchyMove } from './indexed-hierarchy-move.js';
import type { GraphChange, GraphState, GraphStateEdge, GraphStateNode } from './graph-state.js';

type Point = { x: number; y: number };
type Dimensions = { width: number; height: number };
export interface WorkflowPositionNode {
  id: string;
  position: Point;
  positionAbsolute: Point;
  measured?: Partial<Dimensions>;
  width?: number;
  height?: number;
  initialWidth?: number;
  initialHeight?: number;
  origin?: readonly [number, number];
  parentId?: string;
  expandParent?: boolean;
  dragging?: boolean;
}
export interface WorkflowDraggedNode { id: string; position: Point; positionAbsolute: Point; measured?: Partial<Dimensions> }
export type WorkflowPositionPlanChange =
  | { type: 'position'; id: string; position?: Point; positionAbsolute?: Point; dragging?: boolean }
  | { type: 'dimensions'; id: string; dimensions: Dimensions; setAttributes: true };

/** Plans Vue Flow-style drag changes from one immutable snapshot. Absolute positions are host-supplied. */
export function planWorkflowNodePositions(nodes: readonly WorkflowPositionNode[], dragItems: readonly WorkflowDraggedNode[], changed: boolean, dragging: boolean, nodeOrigin: readonly [number, number] = [0, 0]): WorkflowPositionPlanChange[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const children = new Map<string, WorkflowPositionNode[]>();
  for (const node of nodes) if (node.parentId) { const siblings = children.get(node.parentId) ?? []; siblings.push(node); children.set(node.parentId, siblings); }
  const changes: WorkflowPositionPlanChange[] = [];
  const expansions = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  const expandingIds = new Set<string>();
  for (const item of dragItems) {
    const lookup = byId.get(item.id); const parentId = lookup?.expandParent ? lookup.parentId : undefined; const parent = parentId ? byId.get(parentId) : undefined;
    const position = changed ? parentId ? { x: Math.max(0, item.position.x), y: Math.max(0, item.position.y) } : { ...item.position } : undefined;
    changes.push({ type: 'position', id: item.id, dragging, positionAbsolute: { ...item.positionAbsolute }, ...(position ? { position } : {}) });
    if (changed && parentId) expandingIds.add(item.id);
    if (!changed || !parent) continue;
    const width = parent.measured?.width ?? parent.width ?? parent.initialWidth ?? 0; const height = parent.measured?.height ?? parent.height ?? parent.initialHeight ?? 0;
    const rect = expansions.get(parent.id) ?? { minX: parent.positionAbsolute.x, minY: parent.positionAbsolute.y, maxX: parent.positionAbsolute.x + width, maxY: parent.positionAbsolute.y + height };
    rect.minX = Math.min(rect.minX, item.positionAbsolute.x); rect.minY = Math.min(rect.minY, item.positionAbsolute.y);
    rect.maxX = Math.max(rect.maxX, item.positionAbsolute.x + (item.measured?.width ?? 0)); rect.maxY = Math.max(rect.maxY, item.positionAbsolute.y + (item.measured?.height ?? 0));
    expansions.set(parent.id, rect);
  }
  for (const [id, rect] of expansions) {
    const parent = byId.get(id)!; const width = parent.measured?.width ?? parent.width ?? parent.initialWidth ?? 0; const height = parent.measured?.height ?? parent.height ?? parent.initialHeight ?? 0;
    const origin = parent.origin ?? nodeOrigin; const x = rect.minX < parent.positionAbsolute.x ? Math.round(parent.positionAbsolute.x - rect.minX) : 0; const y = rect.minY < parent.positionAbsolute.y ? Math.round(parent.positionAbsolute.y - rect.minY) : 0;
    const nextWidth = Math.max(width, Math.round(rect.maxX - rect.minX)); const nextHeight = Math.max(height, Math.round(rect.maxY - rect.minY));
    const dx = (nextWidth - width) * origin[0]; const dy = (nextHeight - height) * origin[1];
    if (x || y || dx || dy) {
      changes.push({ type: 'position', id, position: { x: parent.position.x - x + dx, y: parent.position.y - y + dy } });
      for (const child of children.get(id) ?? []) if (!expandingIds.has(child.id)) changes.push({ type: 'position', id: child.id, position: { x: child.position.x + x, y: child.position.y + y } });
    }
    if (width < rect.maxX - rect.minX || height < rect.maxY - rect.minY || x || y) changes.push({ type: 'dimensions', id, setAttributes: true, dimensions: { width: nextWidth + (x ? origin[0] * x - dx : 0), height: nextHeight + (y ? origin[1] * y - dy : 0) } });
  }
  return changes;
}

/** Publish one atomic proposal. Absolute geometry remains in the returned planner changes, not graph state. */
export function proposeWorkflowNodePositionPlan<N extends GraphStateNode & { position?: Point; measured?: Partial<Dimensions>; width?: number; height?: number; dragging?: boolean }, E extends GraphStateEdge>(state: GraphState<N, E>, plan: readonly WorkflowPositionPlanChange[]): void {
  const changes: GraphChange<N>[] = plan.map(change => change.type === 'dimensions'
    ? { type: 'update', id: change.id, patch: { ...change.dimensions, measured: { ...change.dimensions } } as unknown as Partial<Omit<N, 'id'>> }
    : change.position ? { type: 'position', id: change.id, position: { ...change.position }, ...(change.dragging === undefined ? {} : { dragging: change.dragging }) }
      : { type: 'update', id: change.id, patch: { dragging: change.dragging } as unknown as Partial<Omit<N, 'id'>> });
  if (changes.length) state.proposeChanges({ nodes: changes });
}

/** Transform the same group delta before geometry planning; alignment is constrained again. */
export interface WorkflowMovementTransforms {
  parentPolicy?: import('./hierarchy.js').WorkflowHierarchyOptions['parentPolicy'];
  snap?: (delta: Readonly<Point>) => Point;
  constrain?: (delta: Readonly<Point>) => Point;
  align?: (delta: Readonly<Point>) => Point;
  /** Emit position changes with this dragging value when position is the only changed field. */
  dragging?: boolean;
}

/**
 * Plans a canvas-style drag using the existing recursive hierarchy solver. Nodes must
 * include their resolved dimensions; callers select movable roots and supply movement
 * policies, including viewport/grid/extent/alignment, before any state proposal.
 */
export function planWorkflowHierarchyMovement<N extends import('./hierarchy.js').WorkflowHierarchyNode>(nodes: readonly N[], ids: readonly string[], inputDelta: Readonly<Point>, transforms: WorkflowMovementTransforms = {}): { delta: Point; changes: GraphChange<N>[] } {
  const apply = (delta: Readonly<Point>, transform?: (delta: Readonly<Point>) => Point): Point => {
    const value = transform ? transform({ ...delta }) : delta;
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) throw new TypeError('Movement delta must be finite.');
    return { ...value };
  };
  let delta = apply(inputDelta, transforms.snap);
  delta = apply(delta, transforms.constrain);
  if (transforms.align) { delta = apply(delta, transforms.align); delta = apply(delta, transforms.constrain); }
  const hierarchyOptions = transforms.parentPolicy === undefined ? {} : { parentPolicy: transforms.parentPolicy };
  const geometry = resolveWorkflowHierarchy(nodes, [], hierarchyOptions);
  if (geometry.invalidIds.length) throw new Error('Cannot edit an invalid hierarchy.');
  const selected = new Set<string>();
  for (const id of ids) {
    if (selected.has(id)) throw new Error(`Duplicate node '${id}'.`);
    if (!geometry.rects.has(id)) throw new Error(`Unknown node '${id}'.`);
    selected.add(id);
  }
  const byId = new Map(nodes.map(node => [node.id, node]));
  const selectedAncestor = new Map<string, boolean>();
  const hasSelectedAncestor = (id: string | undefined): boolean => {
    const path: string[] = [];
    while (id !== undefined && !selectedAncestor.has(id)) { path.push(id); id = byId.get(id)?.parentId; }
    let found = id === undefined ? false : selectedAncestor.get(id)!;
    for (let i = path.length - 1; i >= 0; i--) { found ||= selected.has(path[i]!); selectedAncestor.set(path[i]!, found); }
    return found;
  };
  for (const id of ids) if (hasSelectedAncestor(byId.get(id)?.parentId)) throw new Error('Movement nodes must not include selected descendants.');
  // Unconstrained moves do not change parent dimensions or other nodes, so the
  // common path can avoid running the whole hierarchy solver for each root.
  if (ids.every(id => { const node = byId.get(id)!; return !node.extent && !node.expandParent; })) {
    const changes: GraphChange<N>[] = [];
    for (const id of ids) {
      const node = byId.get(id)!; const rect = geometry.rects.get(id)!; const parent = node.parentId ? geometry.rects.get(node.parentId) : undefined; const origin = node.origin ?? [0, 0];
      const position = { x: rect.x + delta.x - (parent?.x ?? 0) + origin[0] * rect.width, y: rect.y + delta.y - (parent?.y ?? 0) + origin[1] * rect.height };
      if (position.x === node.position.x && position.y === node.position.y) continue;
      if (transforms.dragging !== undefined) changes.push({ type: 'position', id, position, dragging: transforms.dragging });
      else changes.push({ type: 'update', id, patch: { position } as Partial<Omit<N, 'id'>> });
    }
    return { delta, changes };
  }
  const index = createIndexedHierarchyMove(nodes, hierarchyOptions);
  for (const id of ids) { const rect = geometry.rects.get(id)!; index.move(id, { ...rect, x: rect.x + delta.x, y: rect.y + delta.y }); }
  const updated = index.snapshot();
  const changes: GraphChange<N>[] = [];
  for (let index = 0; index < nodes.length; index++) {
    const old = nodes[index]!; const next = updated[index]!; const patch: { position?: Point; width?: number; height?: number } = {};
    if (old.position.x !== next.position.x || old.position.y !== next.position.y) patch.position = next.position;
    if (old.width !== next.width) patch.width = next.width;
    if (old.height !== next.height) patch.height = next.height;
    if (patch.position && Object.keys(patch).length === 1 && transforms.dragging !== undefined) changes.push({ type: 'position', id: old.id, position: patch.position, dragging: transforms.dragging });
    else if (Object.keys(patch).length) changes.push({ type: 'update', id: old.id, patch: patch as Partial<Omit<N, 'id'>> });
  }
  return { delta, changes };
}
