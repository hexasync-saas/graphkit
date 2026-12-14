import { equivalentSelection, type GraphChange, type GraphState, type GraphStateEdge, type GraphStateSnapshot } from './graph-state.js';
import { reparentWorkflowNodes, ungroupWorkflowNode, type WorkflowHierarchyNode, type WorkflowHierarchyOptions } from './hierarchy.js';
import { copyValue } from './graph-value.js';

export interface WorkflowUngroupEndpoint {
  edgeId: string;
  end: 'source' | 'target';
  nodeId: string;
  /** Null explicitly selects the node's unnumbered endpoint. */
  handleId: string | null;
}

/** Plan one atomic ungroup; the host chooses every endpoint formerly attached to the group. */
export function planWorkflowUngroup<N extends WorkflowHierarchyNode & { handles?: readonly { id: string | null; kind: 'source' | 'target'; connectable?: boolean; canStart?: boolean; canEnd?: boolean }[] }, E extends GraphStateEdge & { sourceHandle?: string | null; targetHandle?: string | null; sourcePort?: unknown; targetPort?: unknown }>(graph: GraphStateSnapshot<N, E>, groupId: string, mappings: readonly WorkflowUngroupEndpoint[], geometry: WorkflowReparentGeometry = {}): { before: GraphStateSnapshot<N, E>; after: GraphStateSnapshot<N, E> } {
  const before = copyValue(graph, new WeakMap());
  const nodesById = new Map(before.nodes.map(node => [node.id, node]));
  const edgesById = new Map(before.edges.map(edge => [edge.id, edge]));
  if (nodesById.size !== before.nodes.length || edgesById.size !== before.edges.length) throw new Error('Ungroup requires unique node and edge IDs.');
  const positions = before.nodes.map(node => {
    const size = geometry.measured?.get(node.id);
    return { ...node, width: size?.width ?? node.width ?? geometry.defaultSize?.width, height: size?.height ?? node.height ?? geometry.defaultSize?.height, origin: node.origin ?? geometry.defaultOrigin };
  });
  const transformed = ungroupWorkflowNode(positions, groupId, geometry.parentPolicy === undefined ? {} : { parentPolicy: geometry.parentPolicy });
  const afterNodes = transformed.map(node => {
    const original = nodesById.get(node.id)!; const next = { ...original, position: node.position };
    if (node.parentId === undefined) delete next.parentId; else next.parentId = node.parentId;
    return next;
  });
  const remaining = new Map(afterNodes.map(node => [node.id, node]));
  const mapped = new Map<string, WorkflowUngroupEndpoint>();
  const key = (id: string, end: 'source' | 'target') => JSON.stringify([id, end]);
  type Handle = { id: string | null; kind: 'source' | 'target'; connectable?: boolean; canStart?: boolean; canEnd?: boolean };
  const handleIndexes = new Map<string, { first?: Handle; byId: Map<string | null, Handle> }>();
  for (const mapping of mappings) {
    const edge = edgesById.get(mapping.edgeId); const target = remaining.get(mapping.nodeId);
    if (!edge || (mapping.end !== 'source' && mapping.end !== 'target') || edge[mapping.end] !== groupId || !target || (mapping.handleId !== null && typeof mapping.handleId !== 'string')) throw new Error('Invalid ungroup endpoint mapping.');
    const token = key(mapping.edgeId, mapping.end); if (mapped.has(token)) throw new Error('Duplicate ungroup endpoint mapping.');
    const handleKey = key(target.id, mapping.end); let index = handleIndexes.get(handleKey);
    if (!index) { index = { byId: new Map() }; for (const handle of target.handles ?? []) if (handle.kind === mapping.end) { index.first ??= handle; index.byId.set(handle.id, handle); } handleIndexes.set(handleKey, index); }
    const handle = mapping.handleId === null ? index.first : index.byId.get(mapping.handleId);
    if (mapping.handleId !== null ? !handle : !!handle && handle.id !== null) throw new Error('Invalid ungroup endpoint handle.');
    if (handle && (handle.connectable === false || (mapping.end === 'source' ? handle.canStart === false : handle.canEnd === false))) throw new Error('Invalid ungroup endpoint handle.');
    mapped.set(token, mapping);
  }
  const edges = before.edges.map(edge => {
    const next = { ...edge };
    for (const end of ['source', 'target'] as const) if (edge[end] === groupId) {
      const mapping = mapped.get(key(edge.id, end)); if (!mapping) throw new Error('Missing ungroup endpoint mapping.');
      next[end] = mapping.nodeId;
      if (end === 'source') { next.sourceHandle = mapping.handleId; delete next.sourcePort; }
      else { next.targetHandle = mapping.handleId; delete next.targetPort; }
    }
    return next;
  });
  return { before, after: copyValue({ nodes: afterNodes, edges }, new WeakMap()) };
}

export type WorkflowReparentResult = 'unchanged' | 'committed' | 'proposed' | 'cancelled';
export interface WorkflowReparentGeometry {
  /** Opt into allowing ordinary nodes to be parents; workflow group policy is the default. */
  parentPolicy?: WorkflowHierarchyOptions['parentPolicy'];
  /** Measured sizes override graph dimensions for geometry calculations only. */
  measured?: ReadonlyMap<string, { width: number; height: number }>;
  /** Used when neither a measured size nor the corresponding graph dimension exists. */
  defaultSize?: { width: number; height: number };
  /** Used for nodes without an explicit origin. */
  defaultOrigin?: readonly [number, number];
}

/** Propose a parent change while preserving the node's absolute rectangle. */
export function changeWorkflowParent<N extends WorkflowHierarchyNode, E extends GraphStateEdge>(state: GraphState<N, E>, nodeId: string, parentId?: string, geometry: WorkflowReparentGeometry = {}): WorkflowReparentResult {
  const snapshot = state.getSnapshot();
  const previous = snapshot.nodes.find(node => node.id === nodeId);
  if (!previous) throw new Error(`Unknown node '${nodeId}'.`);
  const validSize = (size: { width: number; height: number }) => Number.isFinite(size.width) && size.width >= 0 && Number.isFinite(size.height) && size.height >= 0;
  if (geometry.defaultSize && !validSize(geometry.defaultSize)) throw new TypeError('Invalid default reparent size.');
  if (geometry.defaultOrigin && !geometry.defaultOrigin.every(Number.isFinite)) throw new TypeError('Invalid default reparent origin.');
  if (geometry.measured) for (const size of geometry.measured.values()) if (!validSize(size)) throw new TypeError('Invalid measured reparent size.');
  const measuredNodes = snapshot.nodes.map(node => {
    const size = geometry.measured?.get(node.id);
    return { ...node, width: size?.width ?? node.width ?? geometry.defaultSize?.width, height: size?.height ?? node.height ?? geometry.defaultSize?.height, origin: node.origin ?? geometry.defaultOrigin };
  });
  const next = reparentWorkflowNodes(measuredNodes, [nodeId], parentId, geometry.parentPolicy === undefined ? {} : { parentPolicy: geometry.parentPolicy }).find(node => node.id === nodeId)!;
  if (previous.parentId === next.parentId && equivalentSelection(previous.position, next.position)) return 'unchanged';
  const changes: GraphChange<N>[] = [{ type: 'update', id: nodeId, patch: { parentId: next.parentId, position: next.position } as Partial<Omit<N, 'id'>> }];
  let proposed = false;
  const unsubscribe = state.subscribeProposals(event => { if (event.collection === 'nodes' && equivalentSelection(event.changes, changes)) proposed = true; });
  try { state.proposeChanges({ nodes: changes }); } finally { unsubscribe(); }
  const actual = state.getNode(nodeId);
  if (actual && actual.parentId === next.parentId && equivalentSelection(actual.position, next.position)) return 'committed';
  return proposed ? 'proposed' : 'cancelled';
}
