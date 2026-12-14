import { connectionValidationAccepted } from './connection-validation.js';
import { createGraphState, equivalentSelection, type GraphChange, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot } from './graph-state.js';
import type { PathEditPlan } from './path-editing.js';
import { copyValue } from './graph-value.js';

export interface PlannedConnection { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }
export interface ProximityNode { id: string; x: number; y: number; hidden?: boolean; connectable?: boolean }
export interface WorkflowConnectionPlan<N extends GraphStateNode, E extends GraphStateEdge> { before: GraphStateSnapshot<N, E>; nodes?: GraphChange<N>[]; edges?: GraphChange<E>[] }
type PlanGraph<N extends GraphStateNode, E extends GraphStateEdge> = { readonly nodes: readonly N[]; readonly edges: readonly E[] };
type PlanOptions<E extends GraphStateEdge> = { createEdge(connection: Readonly<PlannedConnection>, index: number): E; validate?(connection: Readonly<PlannedConnection>): boolean };

/** Find the closest eligible node in flow coordinates; no graph change occurs during preview.
 * Existing same-direction endpoints are skipped by default. Hosts may opt into parallel edges,
 * then attach handles and validate the complete connection in their transaction plan.
 */
export function findProximityConnection(nodes: readonly ProximityNode[], edges: readonly Pick<GraphStateEdge, 'source' | 'target'>[], movingId: string, radius: number, validate?: (connection: Readonly<PlannedConnection>) => boolean, options: { allowParallelEdges?: boolean } = {}): PlannedConnection | null {
  if (!Number.isFinite(radius) || radius < 0) throw new TypeError('Proximity radius must be nonnegative and finite.');
  if (!options || typeof options !== 'object' || Array.isArray(options) || (options.allowParallelEdges !== undefined && typeof options.allowParallelEdges !== 'boolean')) throw new TypeError('Invalid proximity connection options.');
  const moving = nodes.find((node) => node.id === movingId);
  if (!moving || moving.hidden || moving.connectable === false || !Number.isFinite(moving.x) || !Number.isFinite(moving.y)) return null;
  let distance = radius; let closest: PlannedConnection | undefined;
  const existing = options.allowParallelEdges ? undefined : new Set(edges.map((edge) => JSON.stringify([edge.source, edge.target])));
  for (const node of nodes) {
    if (node.id === moving.id || node.hidden || node.connectable === false || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
    const next = Math.hypot(node.x - moving.x, node.y - moving.y);
    if (next >= distance) continue;
    const connection = node.x < moving.x ? { source: node.id, target: moving.id } : { source: moving.id, target: node.id };
    if (existing?.has(JSON.stringify([connection.source, connection.target])) || !connectionValidationAccepted(validate?.(Object.freeze({ ...connection })))) continue;
    distance = next; closest = connection;
  }
  return closest ?? null;
}
function snapshot<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>): GraphStateSnapshot<N, E> {
  const state = createGraphState({ nodes: [...graph.nodes], edges: [...graph.edges] });
  try { return state.getSnapshot(); } finally { state.destroy(); }
}

/** Capture an independent baseline and proposed graph for applyPathEdit's stale/host checks. */
export function materializeConnectionPlan<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>, plan: WorkflowConnectionPlan<N, E>): PathEditPlan<N, E> {
  const state = createGraphState({ nodes: [...graph.nodes], edges: [...graph.edges] });
  try {
    const before = state.getSnapshot();
    if (!equivalentSelection(before, plan.before)) throw new Error('Graph changed before connection plan was materialized.');
    state.proposeChanges(plan);
    const after = state.getSnapshot();
    const retainedNodes = new Set(after.nodes.map(node => node.id));
    const removedNodes = new Set(before.nodes.filter(node => !retainedNodes.has(node.id)).map(node => node.id));
    if (after.edges.some(edge => removedNodes.has(edge.source) || removedNodes.has(edge.target))) throw new Error('Connection plan leaves an incident edge on a removed node.');
    if (after.nodes.some(node => { const parent = (node as N & { parentId?: string }).parentId; return parent !== undefined && removedNodes.has(parent); })) throw new Error('Connection plan leaves a child on a removed parent.');
    for (const node of before.nodes) if (removedNodes.has(node.id) && (node as N & { deletable?: boolean }).deletable === false) throw new Error('Connection plan removes a protected node.');
    const retainedEdges = new Set(after.edges.map(edge => edge.id));
    for (const edge of before.edges) if (!retainedEdges.has(edge.id) && (edge as E & { deletable?: boolean }).deletable === false) throw new Error('Connection plan removes a protected edge.');
    return { before, after };
  } finally { state.destroy(); }
}

/** Plan only: hosts must independently confirm and apply every collection atomically. */
export function planMultiConnection<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>, connections: readonly PlannedConnection[], options: PlanOptions<E>): WorkflowConnectionPlan<N, E> | null {
  if (!options || typeof options.createEdge !== 'function') throw new TypeError('An edge factory is required.');
  if (!connections.length) return null;
  const before = snapshot(graph);
  const nodes = new Set(before.nodes.map((node) => node.id)); const ids = new Set(before.edges.map((edge) => edge.id));
  const changes: GraphChange<E>[] = [];
  for (const [index, item] of connections.entries()) {
    if (!item || !item.source || !item.target || !nodes.has(item.source) || !nodes.has(item.target)) throw new Error('Invalid connection endpoint.');
    if ((item.sourceHandle != null && typeof item.sourceHandle !== 'string') || (item.targetHandle != null && typeof item.targetHandle !== 'string')) throw new TypeError('Invalid connection handle.');
    // Empty handle IDs use the same default-handle semantics as reconnectEdge.
    const connection = Object.freeze({ ...item, ...(item.sourceHandle === '' ? { sourceHandle: null } : {}), ...(item.targetHandle === '' ? { targetHandle: null } : {}) });
    if (!connectionValidationAccepted(options.validate?.(connection))) return null;
    const made = options.createEdge(connection, index);
    const raw = made as E & { sourceHandle?: string | null; targetHandle?: string | null };
    const edge = raw && (raw.sourceHandle === '' || raw.targetHandle === '') ? { ...raw, ...(raw.sourceHandle === '' ? { sourceHandle: null } : {}), ...(raw.targetHandle === '' ? { targetHandle: null } : {}) } as E : made;
    if (!edge || !edge.id || ids.has(edge.id)) throw new Error('Duplicate or missing edge id.');
    if (edge.source !== connection.source || edge.target !== connection.target) throw new Error('Edge endpoints must match the proposed connection.');
    const withHandles = edge as E & { sourceHandle?: string | null; targetHandle?: string | null };
    if ((withHandles.sourceHandle ?? null) !== (connection.sourceHandle ?? null) || (withHandles.targetHandle ?? null) !== (connection.targetHandle ?? null)) throw new Error('Edge handles must match the proposed connection.');
    ids.add(edge.id); changes.push({ type: 'add', item: edge });
  }
  // Detach copyable factory data before returning, like other graph transaction plans.
  const after = snapshot({ nodes: before.nodes, edges: [...before.edges, ...changes.map((change) => (change as { type: 'add'; item: E }).item)] });
  return { before, edges: after.edges.slice(before.edges.length).map((item) => ({ type: 'add' as const, item })) };
}

/** Ghost identity and payload belong to the host. Empty-drop policy is selected before calling. */
export function planGhostConnection<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>, options: PlanOptions<E> & { node: N; connection: PlannedConnection }): WorkflowConnectionPlan<N, E> | null {
  if (!options.node?.id || graph.nodes.some((node) => node.id === options.node.id)) throw new Error('Duplicate or missing ghost node id.');
  if ((options.connection.source === options.node.id) === (options.connection.target === options.node.id)) throw new Error('Temporary edge must have exactly one ghost endpoint.');
  const before = snapshot(graph);
  const withGhost = snapshot({ nodes: [...before.nodes, options.node], edges: before.edges });
  const edges = planMultiConnection(withGhost, [options.connection], options);
  return edges ? { before, nodes: [{ type: 'add', item: withGhost.nodes[withGhost.nodes.length - 1]! }], edges: edges.edges } : null;
}

/** Only an explicitly enabled empty-pane drop proposes deletion; cancellation never does. */
export function planReconnectDrop<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>, edgeId: string, reason: 'empty' | 'invalid-target' | 'cancelled' | 'error', deleteOnEmpty: boolean): WorkflowConnectionPlan<N, E> | null {
  if (reason !== 'empty' || !deleteOnEmpty || !graph.edges.some((edge) => edge.id === edgeId && (edge as E & { deletable?: boolean }).deletable !== false)) return null;
  return { before: snapshot(graph), edges: [{ type: 'remove', id: edgeId }] };
}

/** Combine with the host's edge removals or replacements in one accepted transaction. */
export function planGhostCleanup<N extends GraphStateNode, E extends GraphStateEdge>(graph: PlanGraph<N, E>, nodeId: string, detachedEdgeIds: readonly string[], isGhost: (node: Readonly<N>) => boolean): WorkflowConnectionPlan<N, E> | null {
  if (typeof isGhost !== 'function') throw new TypeError('A ghost identity predicate is required.');
  const before = snapshot(graph);
  const node = before.nodes.find((item) => item.id === nodeId);
  if (!node || (node as N & { deletable?: boolean }).deletable === false || !isGhost(copyValue(node, new WeakMap()))) return null;
  const detached = new Set(detachedEdgeIds);
  if (before.edges.some((edge) => (edge.source === nodeId || edge.target === nodeId) && !detached.has(edge.id))) return null;
  return { before, nodes: [{ type: 'remove', id: nodeId }] };
}
