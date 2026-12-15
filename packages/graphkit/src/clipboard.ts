import { deserializeWorkflowGraph, serializeWorkflowGraph, type SerializableWorkflowNode } from './graph-serialization.js';
import { applyPathEdit, type PathEditPlan } from './path-editing.js';
import { resolveWorkflowHierarchy, type WorkflowCoordinateExtent, type WorkflowHierarchyNode, type WorkflowHierarchyOptions } from './hierarchy.js';
import { createGraphState, equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateSnapshot } from './graph-state.js';
import { copyValue } from './graph-value.js';

export interface WorkflowClipboard { writeText(text: string): Promise<void>; readText(): Promise<string> }
export type ClipboardDecision = 'accept' | 'reject' | 'defer';
export type ClipboardOutcome = 'committed' | 'partial' | 'cancelled' | 'proposed';
export type ClipboardNode = SerializableWorkflowNode & WorkflowHierarchyNode & { deletable?: boolean };
export type ClipboardEdge = GraphStateEdge & { sourceHandle?: string | null; targetHandle?: string | null; controlPoints?: readonly { x: number; y: number }[]; deletable?: boolean };
export interface ClipboardSelectionOptions<N extends ClipboardNode> {
  nodeIds: readonly string[];
  /** Opt into copying descendants of ordinary parent nodes. */
  parentPolicy?: WorkflowHierarchyOptions['parentPolicy'];
  /** Explicit edges are copied even when one or both endpoints remain in the destination. */
  edgeIds?: readonly string[];
  /** Default node origin of the source canvas, used when a node has no explicit origin. */
  defaultOrigin?: readonly [number, number];
  /** Measured sizes are required for nonzero origins when dimensions are absent. */
  measureNode?: (node: Readonly<N>) => { width: number; height: number } | undefined;
}
export interface ClipboardPasteOptions<N extends ClipboardNode, E extends ClipboardEdge> {
  /** Must match the destination hierarchy policy. */
  parentPolicy?: WorkflowHierarchyOptions['parentPolicy'];
  offset?: { x: number; y: number };
  createNodeId?: (oldId: string, used: ReadonlySet<string>) => string;
  createEdgeId?: (oldId: string, used: ReadonlySet<string>) => string;
  /** Reject by throwing; asynchronous validation is awaited before requesting paste. */
  validate?: ((plan: Readonly<PathEditPlan<N, E>>) => void) | ((plan: Readonly<PathEditPlan<N, E>>) => Promise<void>);
  request: (plan: PathEditPlan<N, E>) => ClipboardDecision;
}
const viewport = { x: 0, y: 0, zoom: 1 };

/** Move finite coordinate bounds with their node; retain explicit unbounded sides. */
function translateExtent(extent: WorkflowCoordinateExtent, x: number, y: number): WorkflowCoordinateExtent {
  const add = (value: number, offset: number) => {
    const result = value + offset;
    if (Number.isFinite(value) && !Number.isFinite(result)) throw new RangeError('Clipboard extent exceeds finite coordinates.');
    return result;
  };
  return [[add(extent[0][0], x), add(extent[0][1], y)], [add(extent[1][0], x), add(extent[1][1], y)]];
}


/** Select descendants, internal edges and explicitly selected edges. */
function selection<N extends ClipboardNode, E extends ClipboardEdge>(graph: GraphStateSnapshot<N, E>, options: ClipboardSelectionOptions<N>, exact = false) {
  if (options.defaultOrigin !== undefined && (!Array.isArray(options.defaultOrigin) || options.defaultOrigin.length !== 2 || !Number.isFinite(options.defaultOrigin[0]) || !Number.isFinite(options.defaultOrigin[1]))) throw new TypeError('Invalid clipboard default origin.');
  const defaultOrigin = options.defaultOrigin ?? [0, 0];
  if (!Array.isArray(options.nodeIds) || (options.edgeIds !== undefined && !Array.isArray(options.edgeIds))) throw new TypeError('Selection IDs must be arrays.');
  if (!options.nodeIds.length && !options.edgeIds?.length) throw new Error('Select at least one node or edge to copy.');
  const explicit = new Set(options.edgeIds ?? []);
  const availableEdges = new Set(graph.edges.map((edge) => edge.id));
  for (const id of explicit) if (!availableEdges.has(id)) throw new Error(`Unknown selected edge '${id}'.`);
  const byId = new Map(graph.nodes.map((node) => [node.id, node])); const children = new Map<string, N[]>();
  for (const node of graph.nodes) if (node.parentId) { const items = children.get(node.parentId) ?? []; items.push(node); children.set(node.parentId, items); }
  const included = new Set<string>(); const queue = [...options.nodeIds];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!; if (included.has(id)) continue;
    const node = byId.get(id); if (!node) throw new Error(`Unknown selected node '${id}'.`);
    included.add(id); if (!exact && (node.group || options.parentPolicy === 'any-node')) for (const child of children.get(id) ?? []) queue.push(child.id);
  }
  // Only detached roots need absolute-coordinate reconstruction; do not require unrelated measurements.
  const requiredGeometry = new Set<string>();
  for (const id of included) {
    const node = byId.get(id)!;
    if (!node.parentId || included.has(node.parentId)) continue;
    let current: N | undefined = node; const visited = new Set<string>();
    while (current && !visited.has(current.id) && !requiredGeometry.has(current.id)) { visited.add(current.id); requiredGeometry.add(current.id); current = current.parentId ? byId.get(current.parentId) : undefined; }
  }
  const measured = graph.nodes.map((node) => {
    const origin = node.origin ?? defaultOrigin;
    const geometryNode = node.origin ? node : { ...node, origin };
    if (!requiredGeometry.has(node.id) || (!origin[0] && !origin[1])) return geometryNode;
    const dimensions = options.measureNode?.(node);
    if (dimensions && (!Number.isFinite(dimensions.width) || dimensions.width < 0 || !Number.isFinite(dimensions.height) || dimensions.height < 0)) throw new Error(`Invalid measured dimensions for node '${node.id}'.`);
    const width = dimensions?.width ?? node.width; const height = dimensions?.height ?? node.height;
    if ((origin[0] && width === undefined) || (origin[1] && height === undefined)) throw new Error(`Measured dimensions are required for node '${node.id}'.`);
    return { ...geometryNode, width, height };
  });
  const hierarchy = resolveWorkflowHierarchy(measured, [], options.parentPolicy === undefined ? {} : { parentPolicy: options.parentPolicy }); const rects = hierarchy.rects;
  for (const id of included) if (!rects.has(id)) throw new Error(`Cannot copy node '${id}' with an invalid hierarchy.`);
  const nodes = graph.nodes.filter((node) => included.has(node.id)).map((node) => {
    const source = options.defaultOrigin !== undefined && node.origin === undefined ? { ...node, origin: [defaultOrigin[0], defaultOrigin[1]] as const } : node;
    if (!node.parentId || included.has(node.parentId)) return source;
    const rect = rects.get(node.id)!; const parentRect = rects.get(node.parentId)!; const origin = node.origin ?? defaultOrigin;
    const copy = { ...source, position: { x: rect.x + origin[0] * rect.width, y: rect.y + origin[1] * rect.height }, ...(Array.isArray(node.extent) ? { extent: translateExtent(node.extent as WorkflowCoordinateExtent, parentRect.x, parentRect.y) } : {}) }; delete copy.parentId; return copy;
  });
  const edges = graph.edges.filter((edge) => explicit.has(edge.id) || (!exact && included.has(edge.source) && included.has(edge.target)));
  return { nodes, edges, included };
}

/** Serialize the selected graph before invoking the host's clipboard writer. */
export async function copyWorkflowSelection<N extends ClipboardNode, E extends ClipboardEdge>(state: GraphState<N, E>, clipboard: Pick<WorkflowClipboard, 'writeText'>, options: ClipboardSelectionOptions<N>): Promise<void> {
  const selected = selection(state.getSnapshot(), options);
  const text = serializeWorkflowGraph({ nodes: selected.nodes, edges: selected.edges }, viewport);
  await clipboard.writeText(text);
}

/** The host's delete confirmation is requested only after the clipboard write succeeds. */
export async function cutWorkflowSelection<N extends ClipboardNode, E extends ClipboardEdge>(state: GraphState<N, E>, clipboard: Pick<WorkflowClipboard, 'writeText'>, options: ClipboardSelectionOptions<N> & {
  confirmDelete: (removed: Readonly<GraphStateSnapshot<N, E>>) => boolean | Promise<boolean>;
  request: (plan: PathEditPlan<N, E>) => ClipboardDecision;
  /** Default accepted mode preserves historical accept→sync; controlled mode emits proposals. */
  commitMode?: 'accepted' | 'controlled';
}): Promise<ClipboardOutcome> {
  if (options.commitMode !== undefined && options.commitMode !== 'accepted' && options.commitMode !== 'controlled') throw new TypeError('Invalid cut commit mode.');
  let changes = 0; const unsubscribe = state.subscribeChanges(() => { changes++; });
  try {
    const revision = state.getRevision?.();
    const before = state.getSnapshot(); const selected = selection(before, options);
    const unchanged = () => {
      if (changes || (revision !== undefined && state.getRevision?.() !== revision)) return false;
      const equal = equivalentSelection(state.getSnapshot(), before);
      return equal && !changes && (revision === undefined || state.getRevision?.() === revision);
    };
    if (!unchanged()) throw new Error('Graph changed before cut preparation.');
    if (!state.prepareDeletion) throw new Error('Cut requires a host adapter supporting prepared deletion and incident-edge protection.');
    const pending = state.prepareDeletion({ nodes: [...selected.included], edges: options.edgeIds ?? [] });
    const prepared = pending && typeof (pending as Promise<unknown>).then === 'function' ? await pending : pending as Exclude<typeof pending, Promise<unknown>>;
    if (!unchanged()) throw new Error('Graph changed during cut preparation.');
    if (!prepared) return 'cancelled';
    if (typeof prepared.commitPreservingIncidentEdges !== 'function' || (options.commitMode !== 'controlled' && typeof prepared.commitAcceptedPreservingIncidentEdges !== 'function')) throw new Error('Cut requires a prepared deletion adapter supporting incident-edge protection and its selected commit mode.');
    const nodeById = new Map(before.nodes.map(node => [node.id, node])); const edgeById = new Map(before.edges.map(edge => [edge.id, edge]));
    const nodeIds = new Set<string>(); const edgeIds = new Set<string>();
    for (const node of prepared.selection.nodes) {
      const actual = nodeById.get(node.id);
      if (!actual || actual.deletable === false || nodeIds.has(node.id)) throw new Error('Prepared cut contains an invalid or protected node.');
      nodeIds.add(node.id);
    }
    for (const edge of prepared.selection.edges) {
      const actual = edgeById.get(edge.id);
      if (!actual || actual.deletable === false || edgeIds.has(edge.id)) throw new Error('Prepared cut contains an invalid or protected edge.');
      edgeIds.add(edge.id);
    }
    for (const edge of before.edges) if ((nodeIds.has(edge.source) || nodeIds.has(edge.target)) && !edgeIds.has(edge.id)) throw new Error('Cannot cut a node while an incident edge remains protected or excluded.');
    for (const node of before.nodes) if (node.parentId && nodeIds.has(node.parentId) && !nodeIds.has(node.id)) throw new Error('Cannot cut a parent while a child remains.');
    const fragment = selection(before, { ...options, nodeIds: [...nodeIds], edgeIds: [...edgeIds] }, true);
    if (!unchanged()) throw new Error('Graph changed before cut clipboard write.');
    const text = serializeWorkflowGraph({ nodes: fragment.nodes, edges: fragment.edges }, viewport);
    await clipboard.writeText(text);
    if (!unchanged()) throw new Error('Graph changed before cut confirmation.');
    const removed = copyValue({ nodes: prepared.selection.nodes.map(node => nodeById.get(node.id)!), edges: prepared.selection.edges.map(edge => edgeById.get(edge.id)!) }, new WeakMap());
    if (!unchanged()) throw new Error('Graph changed before cut confirmation.');
    const confirmed: unknown = await options.confirmDelete(removed);
    if (typeof confirmed !== 'boolean') throw new TypeError('Cut confirmation must return a boolean.');
    if (!confirmed) return 'cancelled';
    if (!unchanged()) throw new Error('Graph changed during cut confirmation.');
    const after = { nodes: before.nodes.filter(node => !nodeIds.has(node.id)), edges: before.edges.filter(edge => !edgeIds.has(edge.id)) };
    const decision = options.request(copyValue({ before, after }, new WeakMap()));
    if (!unchanged()) throw new Error('Graph changed during cut request.');
    if (decision === 'reject') return 'cancelled';
    if (decision === 'defer') return 'proposed';
    if (decision !== 'accept') throw new TypeError('Invalid cut decision.');
    return (options.commitMode === 'controlled' ? prepared.commitPreservingIncidentEdges() : prepared.commitAcceptedPreservingIncidentEdges!()).status;
  } finally { unsubscribe(); }
}

/** A stable read-only view over an append-only, insertion-ordered ID index. */
function idSnapshot(index: Map<string, number>): ReadonlySet<string> {
  const size = index.size;
  function* values() { for (const [id, ordinal] of index) { if (ordinal >= size) break; yield id; } }
  function* entries(): IterableIterator<[string, string]> { for (const id of values()) yield [id, id]; }
  const view = {
    size,
    has: (id: string) => { const ordinal = index.get(id); return ordinal !== undefined && ordinal < size; },
    values, keys: values, entries,
    [Symbol.iterator]: values,
    forEach(callback: (value: string, key: string, set: ReadonlySet<string>) => void, thisArg?: unknown) {
      for (const id of values()) callback.call(thisArg, id, id, view);
    },
  } as ReadonlySet<string>;
  // Match the runtime's optional Set methods without copying unless one is called.
  for (const name of ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']) {
    const method: unknown = Reflect.get(Set.prototype, name);
    if (typeof method === 'function') Object.defineProperty(view, name, { value: (other: unknown) => Reflect.apply(method, new Set(values()), [other]) });
  }
  return Object.freeze(view);
}

/** Read a validated clipboard document, allocate fresh IDs and request one atomic paste. */
export async function pasteWorkflowSelection<N extends ClipboardNode, E extends ClipboardEdge>(state: GraphState<N, E>, clipboard: Pick<WorkflowClipboard, 'readText'>, options: ClipboardPasteOptions<N, E>): Promise<ClipboardOutcome> {
  const raw = await clipboard.readText(); const document = deserializeWorkflowGraph<N, E>(raw); const fragment = document.graph;
  if (!fragment.nodes.length && !fragment.edges.length) throw new Error('Clipboard graph is empty.');
  for (const edge of fragment.edges) if (edge.controlPoints !== undefined && (!Array.isArray(edge.controlPoints) || edge.controlPoints.some((point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)))) throw new TypeError('Clipboard edge control points must be finite coordinates.');
  const hierarchy = resolveWorkflowHierarchy(fragment.nodes, [], options.parentPolicy === undefined ? {} : { parentPolicy: options.parentPolicy });
  if (hierarchy.invalidIds.length) throw new Error('Clipboard graph has invalid hierarchy.');
  const offset = options.offset ?? { x: 20, y: 20 }; if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) throw new TypeError('Paste offset must be finite.');
  const before = state.getSnapshot(); const destinationNodeIds = new Set(before.nodes.map((node) => node.id)); const nodeIds = new Map([...destinationNodeIds].map((id, ordinal) => [id, ordinal])); const edgeIds = new Map(before.edges.map((edge, ordinal) => [edge.id, ordinal]));
  const allocate = (old: string, used: Map<string, number>, custom?: (id: string, used: ReadonlySet<string>) => string): string => {
    let id: string;
    if (custom) id = custom(old, idSnapshot(used));
    else { let number = 1; do { id = `${old}-copy${number === 1 ? '' : `-${number}`}`; number++; } while (used.has(id)); }
    if (typeof id !== 'string' || !id || used.has(id)) throw new Error(`Paste ID for '${old}' is empty or already exists.`);
    used.set(id, used.size); return id;
  };
  const mapping = new Map(fragment.nodes.map((node) => [node.id, allocate(node.id, nodeIds, options.createNodeId)]));
  const nodes = fragment.nodes.map((node) => ({ ...node, id: mapping.get(node.id)!, ...(node.parentId ? { parentId: mapping.get(node.parentId)! } : { position: { x: node.position.x + offset.x, y: node.position.y + offset.y }, ...(Array.isArray(node.extent) ? { extent: translateExtent(node.extent as WorkflowCoordinateExtent, offset.x, offset.y) } : {}) }) }));
  const edges = fragment.edges.map((edge) => {
    const source = mapping.get(edge.source) ?? edge.source; const target = mapping.get(edge.target) ?? edge.target;
    if ((!mapping.has(edge.source) && !destinationNodeIds.has(edge.source)) || (!mapping.has(edge.target) && !destinationNodeIds.has(edge.target))) throw new Error(`Cannot paste edge '${edge.id}': an endpoint is missing in the destination graph.`);
    const moveGeometry = mapping.has(edge.source) && mapping.has(edge.target);
    return { ...edge, id: allocate(edge.id, edgeIds, options.createEdgeId), source, target, ...(edge.controlPoints ? { controlPoints: edge.controlPoints.map((point) => moveGeometry ? { x: point.x + offset.x, y: point.y + offset.y } : { ...point }) } : {}) };
  });
  if (nodes.some((node) => !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y)) || edges.some((edge) => edge.controlPoints?.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y)))) throw new RangeError('Paste geometry exceeds finite coordinates.');
  const plan: PathEditPlan<N, E> = { before, after: { nodes: [...before.nodes, ...nodes], edges: [...before.edges, ...edges] } };
  if (options.validate) {
    const temporary = createGraphState(plan.after); let stop: (() => void) | undefined;
    let changed = false; let revision: number | undefined; let failure: unknown; let failed = false;
    try {
      revision = state.getRevision?.();
      stop = state.subscribeChanges(() => { changed = true; });
      const result = options.validate({ before: state.getSnapshot(), after: temporary.getSnapshot() });
      const then = result && result.then;
      if (typeof then === 'function') {
        // Read a host thenable once and preserve its receiver when awaited.
        await { then: (resolve: (value: void) => void, reject: (reason: unknown) => void) => { Reflect.apply(then, result, [resolve, reject]); } };
        const actual = state.getSnapshot();
        if (changed || (revision !== undefined && state.getRevision?.() !== revision) || !equivalentSelection(actual, before) || changed || (revision !== undefined && state.getRevision?.() !== revision)) throw new Error('Graph changed during paste validation.');
      }
    } catch (error) { failure = error; failed = true; throw error; }
    finally {
      const cleanup: unknown[] = [];
      try { stop?.(); } catch (error) { cleanup.push(error); }
      try { temporary.destroy(); } catch (error) { cleanup.push(error); }
      if (cleanup.length) throw new AggregateError(failed ? [failure, ...cleanup] : cleanup, 'Paste validation cleanup failed.');
    }
  }
  return applyPathEdit(state, plan, options.request);
}
