import type { Point, Side } from './routing/index.js';

export type WorkflowHandleType = 'source' | 'target';
export interface WorkflowHandleCapacityAdvisory {
  readonly nodeId: string;
  readonly kind: WorkflowHandleType;
  readonly handleId: string | null;
  readonly limit: number;
  readonly used: number;
  /** Additional incident edges whose physical handle is ambiguous in loose mode. */
  readonly uncertain?: number;
}

/** Count source-style handle usage on demand. A result is informational and never blocks a connection. */
export function getWorkflowHandleCapacityAdvisory(
  nodeId: string,
  kind: WorkflowHandleType,
  handleId: string | null,
  capacity: 'single' | number | undefined,
  edges: readonly { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }[],
  /** The first same-kind handle: missing edge IDs resolve to it. Omit for conservative legacy counting. */
  options?: { defaultHandleId: string | null; looseHandles?: readonly { id: string | null; kind: WorkflowHandleType }[] },
): WorkflowHandleCapacityAdvisory | undefined {
  const limit = capacity === 'single' ? 1 : capacity;
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 0) return undefined;
  let used = 0; let uncertain = 0;
  const loose = options?.looseHandles;
  const byId = new Map<string, { id: string | null; kind: WorkflowHandleType }[]>(); const defaults: { id: string | null; kind: WorkflowHandleType }[] = []; const kinds = new Set<WorkflowHandleType>();
  for (const handle of loose ?? []) {
    if (handle.id) { const group = byId.get(handle.id) ?? []; group.push(handle); byId.set(handle.id, group); }
    if (!kinds.has(handle.kind)) { kinds.add(handle.kind); defaults.push(handle); }
  }
  const classify = (id: string | null | undefined): 'match' | 'uncertain' | 'none' => {
    const candidates = id ? byId.get(id) ?? [] : defaults;
    if (!candidates.some(handle => handle.kind === kind && handle.id === handleId)) return 'none';
    return candidates.length === 1 ? 'match' : 'uncertain';
  };
  for (const edge of edges) {
    if (loose) {
      const matches = [edge.source === nodeId ? classify(edge.sourceHandle) : 'none', edge.target === nodeId ? classify(edge.targetHandle) : 'none'];
      if (matches.includes('match')) used++; else if (matches.includes('uncertain')) uncertain++;
    } else {
      if ((kind === 'source' ? edge.source : edge.target) !== nodeId) continue;
      const id = kind === 'source' ? edge.sourceHandle : edge.targetHandle;
      if (id ? id === handleId : options === undefined || options.defaultHandleId === handleId) used++;
    }
  }
  return used + uncertain >= limit ? { nodeId, kind, handleId, limit, used, ...(uncertain ? { uncertain } : {}) } : undefined;
}
export interface WorkflowHandleIdentity {
  readonly nodeId: string;
  /** Null identifies a default handle; source and target IDs have independent namespaces. */
  readonly id: string | null;
  readonly type: WorkflowHandleType;
  readonly side: Side;
}
export interface WorkflowHandleBounds extends WorkflowHandleIdentity {
  /** The handle's border box in graph coordinates. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface WorkflowScreenRect { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** Convert an axis-aligned screen measurement to graph coordinates using the node's absolute graph position. */
export function measureWorkflowHandle(identity: WorkflowHandleIdentity, nodePosition: Point, nodeScreen: WorkflowScreenRect, handleScreen: WorkflowScreenRect, zoom: number): WorkflowHandleBounds {
  if (!identity.nodeId || (identity.id !== null && !identity.id) || !['source', 'target'].includes(identity.type) || !['top', 'right', 'bottom', 'left'].includes(identity.side)) throw new TypeError('Invalid handle identity.');
  if (![nodePosition.x, nodePosition.y, nodeScreen.left, nodeScreen.top, nodeScreen.width, nodeScreen.height, handleScreen.left, handleScreen.top, handleScreen.width, handleScreen.height, zoom].every(Number.isFinite) || zoom <= 0 || nodeScreen.width < 0 || nodeScreen.height < 0 || handleScreen.width < 0 || handleScreen.height < 0) throw new TypeError('Invalid handle measurement.');
  const result = { ...identity, x: nodePosition.x + (handleScreen.left - nodeScreen.left) / zoom, y: nodePosition.y + (handleScreen.top - nodeScreen.top) / zoom, width: handleScreen.width / zoom, height: handleScreen.height / zoom };
  if (![result.x, result.y, result.width, result.height].every(Number.isFinite)) throw new RangeError('Handle measurement exceeds the supported coordinate range.');
  return result;
}

/** Return the midpoint on the outward side of a handle's box. */
export function workflowHandleAnchor(handle: WorkflowHandleBounds): Point {
  switch (handle.side) {
    case 'top': return { x: handle.x + handle.width / 2, y: handle.y };
    case 'right': return { x: handle.x + handle.width, y: handle.y + handle.height / 2 };
    case 'bottom': return { x: handle.x + handle.width / 2, y: handle.y + handle.height };
    case 'left': return { x: handle.x, y: handle.y + handle.height / 2 };
  }
}

export interface WorkflowHandleIndex {
  /** Replace all handle measurements for a node atomically, including removing absent handles. */
  updateNode(nodeId: string, handles: readonly WorkflowHandleBounds[]): void;
  removeNode(nodeId: string): void;
  /** Omitted/null ID chooses the first handle of that type; loose targets may resolve a source handle. */
  get(nodeId: string, type: WorkflowHandleType, id?: string | null, mode?: 'strict' | 'loose'): WorkflowHandleBounds | undefined;
  list(nodeId: string): WorkflowHandleBounds[];
}

/** Measurements belong to one host instance; reads return copies and never expose the index. */
export function createWorkflowHandleIndex(): WorkflowHandleIndex {
  interface Group { order: WorkflowHandleBounds[]; source: Map<string | null, WorkflowHandleBounds>; target: Map<string | null, WorkflowHandleBounds> }
  const nodes = new Map<string, Group>();
  return {
    updateNode(nodeId, handles) {
      if (!nodeId) throw new TypeError('Node ID is required.');
      const group: Group = { order: [], source: new Map(), target: new Map() };
      for (const handle of handles) {
        if (handle.nodeId !== nodeId || (handle.id !== null && !handle.id) || !['source', 'target'].includes(handle.type) || !['top', 'right', 'bottom', 'left'].includes(handle.side) || ![handle.x, handle.y, handle.width, handle.height].every(Number.isFinite) || handle.width < 0 || handle.height < 0) throw new TypeError('Invalid handle bounds or identity.');
        const target = group[handle.type];
        if (target.has(handle.id)) throw new Error(`Duplicate ${handle.type} handle on node '${nodeId}'.`);
        const copy = { ...handle }; target.set(copy.id, copy); group.order.push(copy);
      }
      nodes.set(nodeId, group);
    },
    removeNode: (nodeId) => { nodes.delete(nodeId); },
    get(nodeId, type, id, mode = 'strict') {
      if (!nodeId || (type !== 'source' && type !== 'target') || (id !== undefined && id !== null && !id) || (mode !== 'strict' && mode !== 'loose')) throw new TypeError('Invalid handle lookup.');
      const group = nodes.get(nodeId);
      if (!group) return undefined;
      const primary = group[type];
      const other = type === 'target' && mode === 'loose' ? group.source : undefined;
      const match = id == null ? primary.values().next().value ?? other?.values().next().value : primary.get(id) ?? other?.get(id);
      return match ? { ...match } : undefined;
    },
    list: (nodeId) => (nodes.get(nodeId)?.order ?? []).map((handle) => ({ ...handle })),
  };
}
