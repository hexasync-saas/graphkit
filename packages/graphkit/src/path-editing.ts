import { connectionValidationAccepted } from './connection-validation.js';
import { createGraphState, equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot } from './graph-state.js';
import { resolveWorkflowHierarchy, type WorkflowHierarchyNode } from './hierarchy.js';
import { copyValue } from './graph-value.js';

export type PathConnection = { source: string; target: string; sourceHandle: string | null; targetHandle: string | null };
type PathEdge = GraphStateEdge & { sourceHandle?: string | null; targetHandle?: string | null; controlPoints?: readonly { x: number; y: number }[] };
export interface PathEditPlan<N extends GraphStateNode, E extends PathEdge> {
  readonly before: GraphStateSnapshot<N, E>;
  readonly after: GraphStateSnapshot<N, E>;
}

/** Detach copyable graph data while retaining opaque host objects under graph-state's contract. */
function copyGraph<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> {
  const temporary = createGraphState(graph);
  try { return temporary.getSnapshot(); } finally { temporary.destroy(); }
}

/** Split an existing edge. The original identity and metadata remain on the incoming segment.
 * Control points follow the segment nearest the inserted node's center when node
 * geometry is available; otherwise they stay on the incoming segment. A host can
 * specify the split index or replace both segments with makeSegments. By default
 * metadata is cloned onto both segments, except port sides on the changed
 * endpoints; hosts can use makeSegments to set those or distribute metadata.
 */
type InsertEdgeOptions<N extends GraphStateNode, E extends PathEdge> = {
  edgeId: string; node: N; outgoingEdgeId: string; inputHandle?: string | null; outputHandle?: string | null;
  parentPolicy?: import('./hierarchy.js').WorkflowHierarchyOptions['parentPolicy'];
  /** Canvas default origin used for nodes without an explicit origin. */
  defaultOrigin?: readonly [number, number];
  /** Current rendered dimensions, when available; absent values use graph dimensions. */
  measureNode?: (node: Readonly<N>) => { width: number; height: number } | undefined;
  /** Number of original control points to retain on the incoming segment. */
  controlPointSplitIndex?: number;
  validate?: (connection: Readonly<PathConnection>) => boolean;
  makeSegments?: (original: Readonly<E>, incoming: Readonly<E>, outgoing: Readonly<E>) => { incoming: E; outgoing: E };
};

export function planInsertNodeOnEdge<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>, options: InsertEdgeOptions<N, E>): PathEditPlan<N, E> {
  return splitEdge(graph, options, false);
}

/** Insert an existing node without changing its identity, data or position. */
export function planInsertExistingNodeOnEdge<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>, options: Omit<InsertEdgeOptions<N, E>, 'node'> & { nodeId: string }): PathEditPlan<N, E> {
  const node = graph.nodes.find(item => item.id === options.nodeId);
  if (!node) throw new Error('Inserted node does not exist.');
  return splitEdge(graph, { ...options, node }, true);
}

function splitEdge<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>, options: InsertEdgeOptions<N, E>, existing: boolean): PathEditPlan<N, E> {
  if (options.defaultOrigin !== undefined && (!Array.isArray(options.defaultOrigin) || options.defaultOrigin.length !== 2 || !options.defaultOrigin.every(Number.isFinite))) throw new TypeError('Invalid split default origin.');
  const defaultOrigin = options.defaultOrigin ? [options.defaultOrigin[0], options.defaultOrigin[1]] as const : undefined;
  graph = copyGraph(graph);
  const before = copyGraph(graph);
  const edge = graph.edges.find((item) => item.id === options.edgeId);
  if (!edge || !graph.nodes.some((node) => node.id === edge.source) || !graph.nodes.some((node) => node.id === edge.target)) throw new Error('Edge or its endpoints do not exist.');
  if (!options.node.id || (!existing && graph.nodes.some((node) => node.id === options.node.id))) throw new Error('Inserted node ID must be unique.');
  if (existing && (edge.source === options.node.id || edge.target === options.node.id)) throw new Error('Inserted node cannot be an edge endpoint.');
  if (!options.outgoingEdgeId || graph.edges.some((item) => item.id === options.outgoingEdgeId)) throw new Error('Outgoing edge ID must be unique.');
  const input: PathConnection = { source: edge.source, sourceHandle: edge.sourceHandle ?? null, target: options.node.id, targetHandle: options.inputHandle ?? null };
  const output: PathConnection = { source: options.node.id, sourceHandle: options.outputHandle ?? null, target: edge.target, targetHandle: edge.targetHandle ?? null };
  for (const connection of [input, output]) if (!connectionValidationAccepted(options.validate?.(Object.freeze({ ...connection })))) throw new Error('Connection validation rejected insertion.');
  let incoming = { ...edge, ...input } as E;
  let outgoing = { ...edge, ...output, id: options.outgoingEdgeId } as E;
  delete (incoming as E & { targetPort?: unknown }).targetPort;
  delete (outgoing as E & { sourcePort?: unknown }).sourcePort;
  if (edge.controlPoints) {
    const points = edge.controlPoints;
    let index = options.controlPointSplitIndex;
    if (index !== undefined && (!Number.isInteger(index) || index < 0 || index > points.length)) throw new RangeError('Invalid control point split index.');
    if (index === undefined) {
      // Geometry is optional in GraphState. Resolve available parent offsets before
      // comparing graph-space control points with the centers of positioned nodes.
      const positioned = (existing ? graph.nodes : [...graph.nodes, options.node]).filter((node): node is N & WorkflowHierarchyNode => {
        const position = (node as N & { position?: { x?: number; y?: number } }).position;
        return !!position && Number.isFinite(position.x) && Number.isFinite(position.y);
      });
      let geometry: readonly (N & WorkflowHierarchyNode)[] = positioned;
      if (defaultOrigin || options.measureNode) {
        const byId = new Map(positioned.map(node => [node.id, node]));
        const needed = new Set<string>();
        if (options.measureNode) for (const id of [edge.source, edge.target, options.node.id]) {
          let node = byId.get(id);
          while (node && !needed.has(node.id)) { needed.add(node.id); node = node.parentId ? byId.get(node.parentId) : undefined; }
        }
        geometry = positioned.map(node => {
          const dimensions = needed.has(node.id) ? options.measureNode?.(copyValue(node, new WeakMap())) : undefined;
          if (dimensions && (!Number.isFinite(dimensions.width) || dimensions.width < 0 || !Number.isFinite(dimensions.height) || dimensions.height < 0)) throw new TypeError(`Invalid measured dimensions for node '${node.id}'.`);
          return { ...node, ...(defaultOrigin && node.origin === undefined ? { origin: defaultOrigin } : {}), ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}) };
        });
      }
      const rects = resolveWorkflowHierarchy(geometry, [], options.parentPolicy === undefined ? {} : { parentPolicy: options.parentPolicy }).rects;
      const center = (id: string) => { const rect = rects.get(id); return rect && { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; };
      const source = center(edge.source); const target = center(edge.target); const inserted = center(options.node.id);
      index = points.length;
      if (source && target && inserted && points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))) {
        const route = [source, ...points, target]; let nearest = Infinity;
        for (let i = 0; i < route.length - 1; i++) {
          const a = route[i]!; const b = route[i + 1]!;
          const dx = b.x - a.x; const dy = b.y - a.y;
          const length = Math.hypot(dx, dy);
          const t = length ? Math.max(0, Math.min(1, ((inserted.x - a.x) * (dx / length) + (inserted.y - a.y) * (dy / length)) / length)) : 0;
          const distance = Math.hypot(inserted.x - (a.x + t * dx), inserted.y - (a.y + t * dy));
          if (distance < nearest) { nearest = distance; index = i; }
        }
      }
    }
    incoming = { ...incoming, controlPoints: points.slice(0, index) };
    outgoing = { ...outgoing, controlPoints: points.slice(index) };
  } else if (options.controlPointSplitIndex !== undefined && options.controlPointSplitIndex !== 0) throw new RangeError('Invalid control point split index.');
  incoming = copyValue(incoming, new WeakMap());
  outgoing = copyValue(outgoing, new WeakMap());
  if (options.makeSegments) {
    const segments = options.makeSegments(Object.freeze(copyValue({ ...edge }, new WeakMap())), Object.freeze(incoming), Object.freeze(outgoing));
    const matches = (value: E, id: string, connection: PathConnection) => value && value.id === id && value.source === connection.source && value.target === connection.target && (value.sourceHandle ?? null) === connection.sourceHandle && (value.targetHandle ?? null) === connection.targetHandle;
    if (!segments || !matches(segments.incoming, edge.id, input) || !matches(segments.outgoing, options.outgoingEdgeId, output)) throw new Error('Invalid insertion segment.');
    incoming = segments.incoming; outgoing = segments.outgoing;
  }
  const edges = graph.edges.flatMap((item) => item.id === edge.id ? [incoming, outgoing] : [item]);
  return { before, after: copyGraph({ nodes: existing ? graph.nodes : [...graph.nodes, options.node], edges }) };
}

/** Insert a new node between endpoints of a connection that has not yet been committed. */
export function planInsertNodeOnConnection<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>, options: {
  connection: PathConnection; node: N; incoming: E; outgoing: E; inputHandle?: string | null; outputHandle?: string | null;
  validate?: (connection: Readonly<PathConnection>) => boolean;
}): PathEditPlan<N, E> {
  graph = copyGraph(graph); const before = copyGraph(graph);
  const { connection, node, incoming, outgoing } = options;
  if (!graph.nodes.some((item) => item.id === connection.source) || !graph.nodes.some((item) => item.id === connection.target)) throw new Error('Connection endpoint does not exist.');
  if (!node.id || graph.nodes.some((item) => item.id === node.id)) throw new Error('Inserted node ID must be unique.');
  if (!incoming.id || !outgoing.id || incoming.id === outgoing.id || graph.edges.some((edge) => edge.id === incoming.id || edge.id === outgoing.id)) throw new Error('Inserted edge IDs must be unique.');
  const first: PathConnection = { source: connection.source, sourceHandle: connection.sourceHandle, target: node.id, targetHandle: options.inputHandle ?? null };
  const second: PathConnection = { source: node.id, sourceHandle: options.outputHandle ?? null, target: connection.target, targetHandle: connection.targetHandle };
  for (const value of [first, second]) if (!connectionValidationAccepted(options.validate?.(Object.freeze({ ...value })))) throw new Error('Connection validation rejected insertion.');
  return { before, after: copyGraph({ nodes: [...graph.nodes, node], edges: [...graph.edges, { ...incoming, ...first }, { ...outgoing, ...second }] }) };
}

/** Remove a node and connect incoming/outgoing pairs accepted by the host validator.
 * By default any rejected pair aborts the plan. `skip` explicitly permits removing the node
 * without those connections; inspect `skippedConnections` before accepting the transaction.
 */
export function planDeleteIntermediateNode<N extends GraphStateNode, E extends PathEdge>(graph: GraphStateSnapshot<N, E>, options: {
  nodeId: string; createEdge: (incoming: Readonly<E>, outgoing: Readonly<E>, connection: Readonly<PathConnection>) => E;
  validate?: (connection: Readonly<PathConnection>) => boolean;
  invalidConnectionPolicy?: 'reject' | 'skip';
}): PathEditPlan<N, E> & { skippedConnections?: PathConnection[] } {
  if (options.invalidConnectionPolicy !== undefined && options.invalidConnectionPolicy !== 'reject' && options.invalidConnectionPolicy !== 'skip') throw new TypeError('Invalid reconnection policy.');
  graph = copyGraph(graph);
  const before = copyGraph(graph);
  const removed = graph.nodes.find((node) => node.id === options.nodeId);
  if (!removed) throw new Error('Intermediate node does not exist.');
  if ((removed as N & { deletable?: boolean }).deletable === false || graph.nodes.some((node) => (node as N & { parentId?: string }).parentId === options.nodeId)) throw new Error('Intermediate node cannot be removed with protected or nested content.');
  if (graph.edges.some((edge) => (edge.source === options.nodeId || edge.target === options.nodeId) && (edge as E & { deletable?: boolean }).deletable === false)) throw new Error('Intermediate node has a protected edge.');
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const incoming = graph.edges.filter((edge) => edge.target === options.nodeId && edge.source !== options.nodeId);
  const outgoing = graph.edges.filter((edge) => edge.source === options.nodeId && edge.target !== options.nodeId);
  const used = new Set(graph.edges.filter((edge) => edge.source !== options.nodeId && edge.target !== options.nodeId).map((edge) => edge.id));
  const replacement = new Map<string, E[]>(); const skippedConnections: PathConnection[] = [];
  for (const first of incoming) for (const last of outgoing) {
    if (!nodeIds.has(first.source) || !nodeIds.has(last.target)) throw new Error('Connection endpoint does not exist.');
    const connection: PathConnection = { source: first.source, sourceHandle: first.sourceHandle ?? null, target: last.target, targetHandle: last.targetHandle ?? null };
    if (!connectionValidationAccepted(options.validate?.(Object.freeze({ ...connection })))) { if (options.invalidConnectionPolicy !== 'skip') throw new Error('Connection validation rejected reconnection.'); skippedConnections.push({ ...connection }); continue; }
    // Each pair gets detached inputs: a factory may customize nested data for
    // one output without changing later pairs or an earlier returned edge.
    const pair = copyGraph<N, E>({ nodes: [], edges: [first, last] }).edges;
    const edge = options.createEdge(Object.freeze(pair[0]!), Object.freeze(pair[1]!), Object.freeze({ ...connection }));
    if (!edge || !edge.id || used.has(edge.id) || edge.source !== connection.source || edge.target !== connection.target || (edge.sourceHandle ?? null) !== connection.sourceHandle || (edge.targetHandle ?? null) !== connection.targetHandle) throw new Error('Invalid or duplicate reconnection edge.');
    used.add(edge.id); const group = replacement.get(first.id) ?? [];
    group.push(copyGraph<N, E>({ nodes: [], edges: [edge] }).edges[0]!); replacement.set(first.id, group);
  }
  const edges = graph.edges.flatMap((edge) => edge.target === options.nodeId && edge.source !== options.nodeId ? replacement.get(edge.id) ?? [] : edge.source === options.nodeId || edge.target === options.nodeId ? [] : [edge]);
  const after = copyGraph({ nodes: graph.nodes.filter((node) => node.id !== options.nodeId), edges });
  return options.invalidConnectionPolicy === 'skip' ? { before, after, skippedConnections } : { before, after };
}

/** The host accepts the complete transaction, rejects it, or retains the proposal for later. */
export function applyPathEdit<N extends GraphStateNode, E extends PathEdge>(state: GraphState<N, E>, plan: PathEditPlan<N, E>, request: (plan: PathEditPlan<N, E>) => 'accept' | 'reject' | 'defer'): 'committed' | 'cancelled' | 'proposed' {
  let changes = 0;
  const stop = state.subscribeChanges(() => { changes++; });
  let failed = false; let failure: unknown;
  try {
    const revision = state.getRevision?.();
    const transaction = { before: copyGraph(plan.before), after: copyGraph(plan.after) };
    const unchangedRevision = () => {
      if (changes) return false;
      const current = revision === undefined ? undefined : state.getRevision?.();
      return !changes && (revision === undefined || current === revision);
    };
    const unchanged = () => {
      if (!unchangedRevision()) return false;
      const snapshot = state.getSnapshot();
      if (!unchangedRevision()) return false;
      const same = equivalentSelection(snapshot, transaction.before);
      return same && unchangedRevision();
    };
    if (!unchanged()) throw new Error('Graph changed before path edit.');
    const beforeProposal = copyGraph(transaction.before);
    if (!unchangedRevision()) throw new Error('Graph changed during path edit.');
    const afterProposal = copyGraph(transaction.after);
    if (!unchangedRevision()) throw new Error('Graph changed during path edit.');
    const decision = request({ before: beforeProposal, after: afterProposal });
    if (!unchanged()) throw new Error('Graph changed during path edit.');
    if (decision === 'reject') return 'cancelled';
    if (decision === 'defer') return 'proposed';
    if (decision !== 'accept') throw new TypeError('Invalid path edit decision.');
    state.sync(transaction.after);
    const commitCurrent = () => {
      if (changes > 1) return false;
      const committedRevision = state.getRevision?.();
      return changes <= 1 && !(revision !== undefined && committedRevision !== undefined && (committedRevision < revision || committedRevision > revision + 1));
    };
    if (!commitCurrent()) throw new Error('Graph changed during path edit commit.');
    const committed = state.getSnapshot();
    if (!commitCurrent() || !equivalentSelection(committed, transaction.after) || !commitCurrent()) throw new Error('Graph changed during path edit commit.');
    return 'committed';
  } catch (error) { failed = true; failure = error; throw error; }
  finally {
    try { stop(); } catch (cleanup) {
      if (failed) throw new AggregateError([failure, cleanup], 'Path edit and cleanup failed.');
      throw cleanup;
    }
  }
}
