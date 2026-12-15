import { isGraphChangeSignal } from './graph-change-signal.js';
import { registerGuardedProposals } from './layout-lease-internal.js';
import { collectionKind, copyValue as copyGraphValue, freezeCopyable, isCopyable } from './graph-value.js';
export interface GraphStateNode { id: string }
export interface GraphStateEdge { id: string; source: string; target: string }
export interface GraphReconnectConnection { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }
export interface GraphReconnectResult<E> { status: 'committed' | 'proposed' | 'cancelled'; edge?: E }
export interface GraphStateSnapshot<N extends GraphStateNode, E extends GraphStateEdge> { nodes: N[]; edges: E[] }
export interface GraphRecordChanges<T> { added: T[]; removed: T[]; updated: { before: T; after: T }[] }
/** Certified operations contributing to an uncontrolled node commit; absent means provenance is unknown. */
export interface GraphCommittedNodeMutation { id: string; kind: 'replace' | 'measured' | 'other' }
export interface GraphCommitEvent<N extends GraphStateNode, E extends GraphStateEdge> {
  origin: 'mutation' | 'sync';
  /** Sources contributing to this notification; undefined means an unlabeled local mutation. */
  sources: readonly (string | symbol | undefined)[];
  nodeMutations?: readonly GraphCommittedNodeMutation[];
  before: GraphStateSnapshot<N, E>;
  after: GraphStateSnapshot<N, E>;
  nodes: GraphRecordChanges<N>;
  edges: GraphRecordChanges<E>;
}
/** Changes are applied in array order; update merges a partial record, replace replaces it. */
export type GraphChange<T extends { id: string }> =
  | { type: 'add'; item: T; index?: number }
  | { type: 'remove'; id: string }
  | { type: 'replace'; id: string; item: T }
  | { type: 'update'; id: string; patch: Partial<Omit<T, 'id'>> }
  | { type: 'select'; id: string; selected: boolean }
  | { type: 'position'; id: string; position: { x: number; y: number }; dragging?: boolean }
  | { type: 'dimensions'; id: string; dimensions: { width: number; height: number } };
export type GraphProposal<N extends GraphStateNode, E extends GraphStateEdge> =
  | { collection: 'nodes'; changes: GraphChange<N>[] }
  | { collection: 'edges'; changes: GraphChange<E>[] };
export interface GraphDeletion<N extends GraphStateNode, E extends GraphStateEdge> { nodes: N[]; edges: E[] }
export interface PreparedGraphDeletion<N extends GraphStateNode, E extends GraphStateEdge> {
  readonly selection: GraphDeletion<N, E>;
  commit(): GraphDeletionResult<N, E>;
  /** Propose the same deletion while keeping local nodes whose incident edges remain.
   * Custom implementations must invoke the optional guard after host callbacks and immediately before mutation or publication; legacy implementations that ignore it cannot guarantee cancellation during commit. */
  commitPreservingIncidentEdges?(guard?: () => void): GraphDeletionResult<N, E>;
  /** Commit an explicitly accepted deletion atomically after proposal callbacks.
   * Custom implementations must invoke the optional guard after host callbacks and immediately before mutation or publication; legacy implementations that ignore it cannot guarantee cancellation during commit. */
  commitAcceptedPreservingIncidentEdges?(guard?: () => void): GraphDeletionResult<N, E>;
  /** Apply an ordered removal and edge-addition transaction with the same deletion hook. */
  commitPathEdit?(after: GraphStateSnapshot<N, E>, mode: 'accepted' | 'controlled', isCurrent?: () => boolean): GraphDeletionResult<N, E>;
}
export interface GraphDeletionResult<N extends GraphStateNode, E extends GraphStateEdge> extends GraphDeletion<N, E> {
  /** `nodes` and `edges` are the elements actually removed before this call returned. */
  status: 'cancelled' | 'proposed' | 'partial' | 'committed';
  /** The validated deletion proposal, which may await host acceptance. */
  proposed: GraphDeletion<N, E>;
}
type ReadonlyGraphRecord<T> = { readonly [K in keyof T]: K extends 'position' ? Readonly<T[K]> : T[K] };
/** Selector views are read-only; non-plain host objects remain host-owned. */
export interface GraphStateView<N extends GraphStateNode, E extends GraphStateEdge> {
  readonly nodes: readonly ReadonlyGraphRecord<N>[];
  readonly edges: readonly ReadonlyGraphRecord<E>[];
}
type GraphData<T> = T extends { data?: infer D } ? NonNullable<D> extends object ? NonNullable<D> : Record<string, unknown> : Record<string, unknown>;
type GraphInput<T> = T | readonly T[] | ((current: T[]) => T | readonly T[]);
type GraphIds = readonly (string | { id: string })[];
export type GraphNodeRemovalInput<N extends GraphStateNode> = string | { id: string } | readonly (string | { id: string })[] | ((nodes: N[]) => string | { id: string } | readonly (string | { id: string })[]);
export type GraphEdgeRemovalInput<E extends GraphStateEdge> = string | { id: string } | readonly (string | { id: string })[] | ((edges: E[]) => string | { id: string } | readonly (string | { id: string })[]);
function removalIds(input: unknown, kind: 'Node' | 'Edge'): Set<string> {
  const items = Array.isArray(input) ? input : [input];
  const ids = new Set<string>();
  for (const item of items) {
    const id = typeof item === 'string' ? item : item && typeof item === 'object' ? (item as { id?: unknown }).id : undefined;
    if (typeof id !== 'string') throw new TypeError(`${kind} removal inputs must be IDs or objects with string IDs.`);
    ids.add(id);
  }
  return ids;
}
export interface GraphStateOptions<N extends GraphStateNode, E extends GraphStateEdge> {
  controlled?: { nodes?: boolean; edges?: boolean };
  /** Opt in to tracking source data identity independently of detached snapshots. */
  dataIdentity?: 'source';
  /** Whether resetSelectedElements may clear selection; explicit removals remain available. */
  elementsSelectable?: boolean;
  /** Current host fallback for edges that omit deletable; explicit edge values take precedence. */
  defaultEdgeDeletable?: () => boolean | undefined;
  /** Optional host-specific structural validation, applied before commit. */
  validate?: (snapshot: GraphStateView<N, E>) => void;
  /** Called before a proposed mutation. Return false to cancel it. */
  onChange?: (proposed: GraphStateSnapshot<N, E>) => void | boolean;
  /** Return false to cancel, true to accept, or a replacement deletion set. */
  onBeforeDelete?: (selection: GraphDeletion<N, E>) => boolean | GraphDeletion<N, E> | Promise<boolean | GraphDeletion<N, E>>;
}
export interface GraphState<N extends GraphStateNode, E extends GraphStateEdge> {
  destroy(): void;
  getSnapshot(): GraphStateSnapshot<N, E>;
  /** Internal fast-path proof: snapshot reads cannot invoke host-owned object behavior. */
  canSkipSnapshotRead?(): boolean;
  /** Monotonic committed-state token; optional on host-supplied GraphState implementations. */
  getRevision?(): number;
  /** Available only when source identity tracking was enabled at creation. */
  getDataIdentity?(kind: 'nodes' | 'edges', id: string): { data: symbol; record: symbol } | undefined;
  subscribeDataIdentities?(listener: (changes: { nodes: readonly string[]; edges: readonly string[] }) => void): () => void;
  /** Internal-safe revision guard; collection comparisons retain the captured committed state. */
  captureRevision?(): { isCurrent(): boolean; isCollectionUnchanged(collection: 'nodes' | 'edges'): boolean; getSelectionChanges?(collection: 'nodes' | 'edges', selectedIds: readonly string[]): { id: string; type: 'select'; selected: boolean }[] };
  getNode(id: string): N | undefined;
  /** Detached committed nodes in graph order; optional for host state implementations. */
  getNodes?(): N[];
  /** Detached selected nodes in graph order; optional for host state implementations. */
  getSelectedNodes?(): N[];
  getEdge(id: string): E | undefined;
  setNodes(nodes: readonly N[] | ((current: N[]) => readonly N[])): void;
  setEdges(edges: readonly E[] | ((current: E[]) => readonly E[])): void;
  addNode(node: N): void;
  addNodes(nodes: GraphInput<N>): void;
  updateNode(id: string, patch: Partial<Omit<N, 'id'>> | ((node: Readonly<N>) => Partial<Omit<N, 'id'>>), options?: { replace?: false }): void;
  updateNode(id: string, replacement: N | ((node: Readonly<N>) => N), options: { replace: true }): void;
  /** Merge plain-object data by default; replace it when explicitly requested. */
  updateNodeData(id: string, data: Partial<GraphData<N>> | ((node: Readonly<N>) => Partial<GraphData<N>>), options?: { replace?: boolean }): void;
  removeNode(id: string): void;
  /** Remove deletable nodes, optionally their incident deletable edges and descendants. */
  removeNodes(ids: GraphNodeRemovalInput<N>, options?: { removeConnectedEdges?: boolean; removeChildren?: boolean }): void;
  addEdge(edge: E): void;
  addEdges(edges: GraphInput<E>): void;
  updateEdge(id: string, patch: Partial<Omit<E, 'id'>> | ((edge: Readonly<E>) => Partial<Omit<E, 'id'>>), options?: { replace?: false }): void;
  updateEdge(id: string, replacement: E | ((edge: Readonly<E>) => E), options: { replace: true }): void;
  updateEdgeData(id: string, data: Partial<GraphData<E>> | ((edge: Readonly<E>) => Partial<GraphData<E>>), options?: { replace?: boolean }): void;
  reconnectEdge(id: string, connection: GraphReconnectConnection, options?: { shouldReplaceId?: boolean }): GraphReconnectResult<E> | false;
  removeEdge(id: string): void;
  removeEdges(edges: GraphEdgeRemovalInput<E>): void;
  addSelectedNodes(nodes: GraphIds, options?: { additive?: boolean }): void;
  addSelectedEdges(edges: GraphIds, options?: { additive?: boolean }): void;
  removeSelectedNodes(nodes?: GraphIds): void;
  removeSelectedEdges(edges?: GraphIds): void;
  resetSelectedElements(): void;
  /** Mutate a draft atomically; proposals describe net add/remove/replace changes, not intermediate draft operations. */
  batch(change: (draft: GraphStateSnapshot<N, E>) => void): void;
  /** Accept host state without issuing a change proposal. */
  sync(snapshot: GraphStateSnapshot<N, E>, options?: { source?: string | symbol }): void;
  subscribe<T>(selector: (snapshot: GraphStateView<N, E>) => T, listener: (value: T, previous: T) => void, equals?: (a: T, b: T) => boolean): () => void;
  /** Observe committed changes in commit order. Cancelled proposals do not emit. */
  subscribeChanges(listener: (event: GraphCommitEvent<N, E>) => void): () => void;
  /** Propose ordered changesets. Controlled collections only change after host sync. */
  proposeChanges(changes: { nodes?: GraphChange<N>[]; edges?: GraphChange<E>[] }, options?: { source?: string | symbol }): void;
  subscribeProposals(listener: (proposal: GraphProposal<N, E>) => void): () => void;
  /** Resolve a set, run the hook and propose removal. Observe later host commits through subscribeChanges. */
  deleteElements(selection: { nodes?: GraphIds; edges?: GraphIds }): Promise<GraphDeletionResult<N, E>>;
  /** Prepare asynchronous delete policy before a synchronous transaction. */
  prepareDeletion?(selection: { nodes?: GraphIds; edges?: GraphIds }): PreparedGraphDeletion<N, E> | null | Promise<PreparedGraphDeletion<N, E> | null>;
  /** Prepare node deletion together with endpoint replacements in one graph transaction. */
  prepareReconnectionDeletion?(selection: { nodes?: GraphIds; edges?: GraphIds }, replacements: readonly E[], addedNodes?: readonly N[]): PreparedGraphDeletion<N, E> | null | Promise<PreparedGraphDeletion<N, E> | null>;
  /**
   * Vue Flow ordered pre-removal notifications describe a proposal, not a confirmed deletion.
   * Events arrive in the order `edges`, `nodes`, `delete`; an empty `edges` or `nodes` event is skipped.
   * Each listener receives its own mutable copy of the selection. A listener that throws, or that
   * changes the graph, rejects the deletion and stops the remaining listeners. Starting another
   * deletion from a listener throws `Deletion notification in progress.`
   */
  subscribeDeletion(listener: (event: { type: 'nodes' | 'edges' | 'delete'; phase: 'proposed'; selection: GraphDeletion<N, E> }) => void): () => void;
}

function mergedData(current: unknown, data: unknown, replace: boolean): Record<string, unknown> {
  const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value) && isCopyable(value) && !collectionKind(value);
  if (!isPlain(data) || (!replace && current != null && !isPlain(current))) throw new TypeError('Graph data must be a plain object for data updates.');
  return replace ? data : { ...(current ?? {}), ...data };
}

function copySnapshot<N extends GraphStateNode, E extends GraphStateEdge>(snapshot: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> {
  return copyGraphValue(snapshot, new WeakMap());
}

function recordChanges<T extends { id: string }>(before: T[], after: T[]): GraphRecordChanges<T> {
  const old = new Map(before.map((item) => [item.id, item]));
  const next = new Map(after.map((item) => [item.id, item]));
  const added = after.filter((item) => !old.has(item.id));
  const removed = before.filter((item) => !next.has(item.id));
  const updated = after.flatMap((item) => {
    const previous = old.get(item.id);
    return previous && !equivalentSelection(previous, item) ? [{ before: previous, after: item }] : [];
  });
  return { added, removed, updated };
}

// A commit that only reorders a collection still changes what the graph draws and stacks.
function orderChanged(before: readonly { id: string }[], after: readonly { id: string }[]): boolean {
  return before.length !== after.length || before.some((item, index) => item.id !== after[index]!.id);
}

const snapshotsWithMutableCollections = new WeakSet<object>();

function freezeSnapshot<N extends GraphStateNode, E extends GraphStateEdge>(snapshot: GraphStateSnapshot<N, E>, settled?: WeakSet<object>): GraphStateSnapshot<N, E> {
  if (freezeCopyable(snapshot, false, undefined, settled)) snapshotsWithMutableCollections.add(snapshot);
  return snapshot;
}

/** Compare copied selection values without recursion; opaque host objects compare by identity. */
export function equivalentSelection(left: unknown, right: unknown): boolean {
  const pending: [unknown, unknown][] = [[left, right]];
  const seenLeft = new WeakMap<object, object>();
  const seenRight = new WeakMap<object, object>();
  while (pending.length) {
    const [a, b] = pending.pop()!;
    if (Object.is(a, b)) continue;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const mapped = seenLeft.get(a);
    if (mapped || seenRight.has(b)) {
      if (mapped !== b || seenRight.get(b) !== a) return false;
      continue;
    }
    const prototype = Object.getPrototypeOf(a);
    if (prototype !== Object.getPrototypeOf(b)) return false;
    seenLeft.set(a, b); seenRight.set(b, a);
    if (prototype === Date.prototype) {
      if (!Object.is((a as Date).getTime(), (b as Date).getTime())) return false;
    } else if (prototype === Map.prototype) {
      const first = a as Map<unknown, unknown>; const second = b as Map<unknown, unknown>;
      if (first.size !== second.size) return false;
      const other = second.entries();
      for (const [key, value] of first) { const [otherKey, otherValue] = other.next().value!; pending.push([key, otherKey], [value, otherValue]); }
    } else if (prototype === Set.prototype) {
      const first = a as Set<unknown>; const second = b as Set<unknown>;
      if (first.size !== second.size) return false;
      const other = second.values();
      for (const value of first) pending.push([value, other.next().value]);
    } else if (!isCopyable(a) || !isCopyable(b)) return false;
    if (Array.isArray(a) && (!Array.isArray(b) || a.length !== b.length)) return false;
    const aKeys = Reflect.ownKeys(a).filter((key) => Object.prototype.propertyIsEnumerable.call(a, key));
    const bKeys = Reflect.ownKeys(b).filter((key) => Object.prototype.propertyIsEnumerable.call(b, key));
    if (aKeys.length !== bKeys.length) return false;
    for (const key of aKeys) {
      if (!Object.prototype.propertyIsEnumerable.call(b, key)) return false;
      pending.push([(a as Record<PropertyKey, unknown>)[key], (b as Record<PropertyKey, unknown>)[key]]);
    }
  }
  return true;
}

/** Identify records that share structured data or contain mutable collection values. `settled` records are known to do neither. */
function unshareableRecords<N extends GraphStateNode, E extends GraphStateEdge>(snapshot: GraphStateSnapshot<N, E>, excludeMutable: boolean, settled?: WeakSet<object>): Set<string> {
  const owners = new WeakMap<object, string>();
  const excluded = new Set<string>();
  const roots: [string, object][] = [
    ...snapshot.nodes.map((node): [string, object] => [`node:${node.id}`, node]),
    ...snapshot.edges.map((edge): [string, object] => [`edge:${edge.id}`, edge]),
  ];
  for (const [owner, root] of roots) {
    if (settled?.has(root)) continue;
    const pending: unknown[] = [root];
    const visited = new WeakSet<object>();
    while (pending.length) {
      const value = pending.pop();
      if (!value || typeof value !== 'object' || visited.has(value)) continue;
      visited.add(value);
      const prototype = Object.getPrototypeOf(value);
      const collection = prototype === Date.prototype || prototype === Map.prototype || prototype === Set.prototype;
      if (!collection && !isCopyable(value)) continue;
      if (collection && excludeMutable) excluded.add(owner);
      const previous = owners.get(value);
      if (previous && previous !== owner) { excluded.add(previous); excluded.add(owner); continue; }
      owners.set(value, owner);
      if (prototype === Map.prototype) for (const [key, item] of value as Map<unknown, unknown>) pending.push(key, item);
      if (prototype === Set.prototype) for (const item of value as Set<unknown>) pending.push(item);
      for (const key of Reflect.ownKeys(value)) {
        if (Object.prototype.propertyIsEnumerable.call(value, key)) pending.push((value as Record<PropertyKey, unknown>)[key]);
      }
    }
  }
  return excluded;
}

function shareUnchangedRecords<N extends GraphStateNode, E extends GraphStateEdge>(clone: GraphStateSnapshot<N, E>, previous: GraphStateSnapshot<N, E>, excludeMutable = true, baseline?: GraphStateSnapshot<N, E>, settled?: WeakSet<object>): Set<string> {
  const excluded = unshareableRecords(clone, excludeMutable, settled);
  for (const key of unshareableRecords(previous, excludeMutable, settled)) excluded.add(key);
  if (baseline) for (const key of unshareableRecords(baseline, excludeMutable)) excluded.add(key);
  const oldNodes = new Map(previous.nodes.map((node) => [node.id, node]));
  const oldEdges = new Map(previous.edges.map((edge) => [edge.id, edge]));
  const baselineNodes = baseline && new Map(baseline.nodes.map((node) => [node.id, node]));
  const baselineEdges = baseline && new Map(baseline.edges.map((edge) => [edge.id, edge]));
  clone.nodes = clone.nodes.map((node) => {
    const old = oldNodes.get(node.id);
    const base = baselineNodes?.get(node.id);
    return old && !excluded.has(`node:${node.id}`) && equivalentSelection(old, node) &&
      (!baselineNodes || (base && equivalentSelection(base, node))) ? old : node;
  });
  clone.edges = clone.edges.map((edge) => {
    const old = oldEdges.get(edge.id);
    const base = baselineEdges?.get(edge.id);
    return old && !excluded.has(`edge:${edge.id}`) && equivalentSelection(old, edge) &&
      (!baselineEdges || (base && equivalentSelection(base, edge))) ? old : edge;
  });
  return excluded;
}

function selectorView<N extends GraphStateNode, E extends GraphStateEdge>(snapshot: GraphStateSnapshot<N, E>, previous?: GraphStateSnapshot<N, E>, baseline?: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> {
  if (!snapshotsWithMutableCollections.has(snapshot)) return snapshot;
  const detached = copySnapshot(snapshot);
  // Views are private to one subscriber, so unchanged collections can be reused
  // there after comparison; committed state never shares their mutable instances.
  if (previous) shareUnchangedRecords(detached, previous, false, baseline);
  return freezeSnapshot(detached);
}

/** Isolated graph structure with transaction validation and host-controlled proposal support. */
export function createGraphState<N extends GraphStateNode, E extends GraphStateEdge>(initial: GraphStateSnapshot<N, E>, options: GraphStateOptions<N, E> = {}): GraphState<N, E> {
  const identityEnabled = options.dataIdentity === 'source';
  if (options.dataIdentity !== undefined && !identityEnabled) throw new TypeError('Invalid data identity mode.');
  const objectIdentities = new WeakMap<object, symbol>();
  const identityFor = (value: unknown): symbol => {
    if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
      const object = value as object; let token = objectIdentities.get(object);
      if (!token) { token = Symbol('graph identity'); objectIdentities.set(object, token); }
      return token;
    }
    // Primitive identities are managed per record in getIdentities; no global
    // map retains historical strings or symbols indefinitely.
    return Symbol('primitive graph identity');
  };
  const canonicalCopies = new WeakSet<object>();
  const safeSnapshots = new WeakSet<object>();
  const copyValue = <T>(value: T, seen: WeakMap<object, object>): T => copyGraphValue(value, seen, (source, target) => {
    const prototype = Object.getPrototypeOf(target);
    if (prototype === Object.prototype || prototype === Array.prototype || prototype === null) canonicalCopies.add(target);
    if (identityEnabled) objectIdentities.set(target, identityFor(source));
  });
  /**
   * Committed records of plain data that no other record shares a part of. Nothing can change them or what is known about
   * them, so internal drafts and validation views hold them as they are, and later commits do not inspect them again.
   */
  const settled = new WeakSet<object>();
  /** `excluded` names the records that share a part with another one. */
  const freezeStateSnapshot = (snapshot: GraphStateSnapshot<N, E>, excluded: ReadonlySet<string>) => {
    let safe = true; let mutable = false;
    const freeze = (value: object): boolean => {
      let plain = true;
      if (freezeCopyable(value, false, (item, kind) => { if (kind || !canonicalCopies.has(item)) plain = false; }, settled)) mutable = true;
      if (!plain) safe = false;
      return plain;
    };
    for (const [kind, records] of [['node', snapshot.nodes], ['edge', snapshot.edges]] as const) for (const record of records) {
      if (!settled.has(record) && freeze(record) && !excluded.has(`${kind}:${record.id}`)) settled.add(record);
    }
    freeze(snapshot);
    if (mutable) snapshotsWithMutableCollections.add(snapshot);
    if (safe) safeSnapshots.add(snapshot);
    return snapshot;
  };
  const copyRecord = <T extends object>(record: T): T => copyValue(record, new WeakMap());
  const copySnapshot = (snapshot: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> => copyValue(snapshot, new WeakMap());
  type IdentityEntry = { data: symbol; record: symbol; primitive: boolean; primitiveValue?: unknown };
  type IdentityIndex = { nodes: Map<string, IdentityEntry>; edges: Map<string, IdentityEntry> };
  const getIdentities = (snapshot: GraphStateSnapshot<N, E>, previous?: IdentityIndex): IdentityIndex => {
    const entries = (items: readonly { id: string }[], prior?: Map<string, IdentityEntry>) => new Map(items.map(item => {
      const value = (item as { data?: unknown }).data;
      const primitive = value === null || (typeof value !== 'object' && typeof value !== 'function');
      const old = prior?.get(item.id);
      const data = primitive && old?.primitive && Object.is(old.primitiveValue, value) ? old.data : identityFor(value);
      return [item.id, { data, record: identityFor(item), primitive, ...(primitive ? { primitiveValue: value } : {}) }] as const;
    }));
    return { nodes: entries(snapshot.nodes, previous?.nodes), edges: entries(snapshot.edges, previous?.edges) };
  };
  /** A copy for internal use that holds settled records as they are. */
  const copyUnsettled = (snapshot: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> => {
    const seen = new WeakMap<object, object>();
    // A source identity belongs to an object, so graphs that track it keep separate copies.
    if (!identityEnabled) for (const records of [snapshot.nodes, snapshot.edges]) for (const record of records) if (settled.has(record)) seen.set(record, record);
    return copyValue(snapshot, seen);
  };
  let current = copySnapshot(initial); current = freezeStateSnapshot(current, unshareableRecords(current, true));
  let identities: IdentityIndex | undefined = identityEnabled ? getIdentities(current) : undefined;
  let nodes = new Map<string, N>();
  let edges = new Map<string, E>();
  let nodePositions = new Map<string, number>();
  let edgePositions = new Map<string, number>();
  let selectedNodeIds = new Set<string>(); let selectedEdgeIds = new Set<string>();
  type Notify = (snapshot: GraphStateSnapshot<N, E>) => void;
  const subscriptions = new Set<Notify>();
  type ChangeListener = (event: GraphCommitEvent<N, E>) => void;
  const changeListeners = new Set<ChangeListener>();
  type IdentityListener = (changes: { nodes: readonly string[]; edges: readonly string[] }) => void;
  const identityListeners = new Set<IdentityListener>();
  const proposalListeners = new Set<(proposal: GraphProposal<N, E>) => void>();
  const deletionListeners = new Set<(event: { type: 'nodes' | 'edges' | 'delete'; phase: 'proposed'; selection: GraphDeletion<N, E> }) => void>();
  const pending: { snapshot: GraphStateSnapshot<N, E>; previous: GraphStateSnapshot<N, E>; origin: 'mutation' | 'sync'; sources: (string | symbol | undefined)[]; nodeMutations?: GraphCommittedNodeMutation[]; listeners: Notify[]; changes: ChangeListener[]; identityBefore?: IdentityIndex; identityAfter?: IdentityIndex; identityListeners: IdentityListener[] }[] = [];
  let notifying = false;
  let notificationHolds = 0;
  let destroyed = false;
  let revision = 0;
  const ensureActive = () => { if (destroyed) throw new Error('Graph state has been destroyed.'); };
  const index = (snapshot: GraphStateSnapshot<N, E>) => {
    const nextNodes = new Map<string, N>(); const nextEdges = new Map<string, E>();
    const nextNodePositions = new Map<string, number>(); const nextEdgePositions = new Map<string, number>();
    const nextSelectedNodeIds=new Set<string>();const nextSelectedEdgeIds=new Set<string>();
    for (const [position, node] of snapshot.nodes.entries()) {
      if (!node.id || nextNodes.has(node.id)) throw new Error(`Duplicate or empty node id: '${node.id}'.`);
      nextNodes.set(node.id, node);
      nextNodePositions.set(node.id, position);
      const nodeSelected=(node as N & {selected?:unknown}).selected;if(nodeSelected!==undefined&&nodeSelected!==false)nextSelectedNodeIds.add(node.id);
    }
    for (const [position, edge] of snapshot.edges.entries()) {
      if (!edge.id || nextEdges.has(edge.id)) throw new Error(`Duplicate or empty edge id: '${edge.id}'.`);
      if (typeof edge.source !== 'string' || !edge.source || typeof edge.target !== 'string' || !edge.target) throw new Error(`Edge '${edge.id}' has an invalid endpoint.`);
      nextEdges.set(edge.id, edge);
      nextEdgePositions.set(edge.id, position);
      const edgeSelected=(edge as E & {selected?:unknown}).selected;if(edgeSelected!==undefined&&edgeSelected!==false)nextSelectedEdgeIds.add(edge.id);
    }
    // Drafts are mutable during validation, so never expose the transaction's own copy.
    if (options.validate) options.validate(selectorView(freezeSnapshot(copyUnsettled(snapshot), settled)) as unknown as GraphStateView<N, E>);
    return { nodes: nextNodes, edges: nextEdges, nodePositions: nextNodePositions, edgePositions: nextEdgePositions, selectedNodeIds:nextSelectedNodeIds, selectedEdgeIds:nextSelectedEdgeIds };
  };
  ({ nodes, edges, nodePositions, edgePositions, selectedNodeIds, selectedEdgeIds } = index(current));
  const drain = () => {
    if (notifying || notificationHolds) return;
    notifying = true;
    const failures: unknown[] = [];
    try {
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i]!;
        if (item.changes.length && item.changes.every(isGraphChangeSignal)) {
          const { previous, snapshot } = item;
          if (orderChanged(previous.nodes, snapshot.nodes) || orderChanged(previous.edges, snapshot.edges) || [recordChanges(previous.nodes, snapshot.nodes), recordChanges(previous.edges, snapshot.edges)].some(change => change.added.length || change.removed.length || change.updated.length)) {
            for (const signal of item.changes) if (changeListeners.has(signal)) try { (signal as () => void)(); } catch (error) { failures.push(error); }
          }
        } else if (item.changes.length) {
          const before = copySnapshot(item.previous); const after = copySnapshot(item.snapshot);
          const changes = { nodes: recordChanges(before.nodes, after.nodes), edges: recordChanges(before.edges, after.edges) };
          if (orderChanged(before.nodes, after.nodes) || orderChanged(before.edges, after.edges) || changes.nodes.added.length || changes.nodes.removed.length || changes.nodes.updated.length || changes.edges.added.length || changes.edges.removed.length || changes.edges.updated.length) {
            for (const listener of item.changes) {
              if (!changeListeners.has(listener)) continue;
              if (isGraphChangeSignal(listener)) { try { (listener as () => void)(); } catch (error) { failures.push(error); } continue; }
              // Each listener receives its own copy so it cannot alter another listener's event.
              const event = copyValue({ origin: item.origin, sources: item.sources, ...(item.nodeMutations ? { nodeMutations: item.nodeMutations } : {}), before, after, ...changes }, new WeakMap()) as GraphCommitEvent<N, E>;
              try { listener(event); } catch (error) { failures.push(error); }
            }
          }
        }
        if (item.identityBefore && item.identityAfter && item.identityListeners.length) {
          const changed = (kind: 'nodes' | 'edges') => {
            const before = item.identityBefore![kind]; const after = item.identityAfter![kind];
            return [...new Set([...before.keys(), ...after.keys()])].filter(id => {
              const previous = before.get(id); const next = after.get(id);
              return !previous || !next || previous.data !== next.data || previous.record !== next.record;
            });
          };
          const nodes = changed('nodes'); const edges = changed('edges');
          if (nodes.length || edges.length) for (const listener of item.identityListeners) {
            if (!identityListeners.has(listener)) continue;
            try { listener({ nodes: [...nodes], edges: [...edges] }); } catch (error) { failures.push(error); }
          }
        }
        for (const notify of item.listeners) {
          if (!subscriptions.has(notify)) continue;
          try { notify(item.snapshot); } catch (error) { failures.push(error); }
        }
      }
    } finally { pending.length = 0; notifying = false; }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Graph notification listeners failed.');
  };
  const publish = (snapshot: GraphStateSnapshot<N, E>, origin: 'mutation' | 'sync', source?: string | symbol, owned = false, nodeMutations?: GraphCommittedNodeMutation[], finalGuard?: () => void) => {
    ensureActive();
    // Only internal, fully uncontrolled proposals can transfer their private draft.
    // Public drafts, host snapshots and mixed controlled merges may escape or share
    // mutable collections with an older revision and must still be detached here.
    const beforeCopy = revision;
    const clone = owned ? snapshot : copySnapshot(snapshot);
    if (identityEnabled && revision !== beforeCopy) throw new Error('Graph state changed during snapshot; draft was not committed.');
    const identityAfter = identityEnabled ? getIdentities(clone, identities) : undefined;
    freezeStateSnapshot(clone, shareUnchangedRecords(clone, current, true, undefined, settled));
    const beforeValidation = revision;
    const next = index(clone);
    ensureActive();
    if (revision !== beforeValidation) throw new Error('Graph state changed during validation; draft was not committed.');
    finalGuard?.(); ensureActive();
    const previous = current; const identityBefore = identities;
    if (identityAfter) {
      // Structural sharing may reuse an old equal-valued record. Keep the source
      // identity of the accepted input on the record used for future drafts.
      for (const kind of ['nodes', 'edges'] as const) for (const item of clone[kind]) {
        const token = identityAfter[kind].get(item.id)!; objectIdentities.set(item, token.record);
        const data = (item as { data?: unknown }).data;
        if (data !== null && (typeof data === 'object' || typeof data === 'function')) objectIdentities.set(data as object, token.data);
      }
    }
    finalGuard?.(); ensureActive();
    identities = identityAfter;
    current = clone; nodes = next.nodes; edges = next.edges; nodePositions = next.nodePositions; edgePositions = next.edgePositions; selectedNodeIds=next.selectedNodeIds;selectedEdgeIds=next.selectedEdgeIds; revision++;
    pending.push({ snapshot: clone, previous, origin, sources: [source], nodeMutations, listeners: [...subscriptions], changes: [...changeListeners], identityBefore, identityAfter, identityListeners: [...identityListeners] });
    drain();
  };
  const certifiedNodeMutations = (proposals?: GraphProposal<N, E>[]): GraphCommittedNodeMutation[] | undefined => {
    if (!proposals) return;
    const output: GraphCommittedNodeMutation[] = [];
    for (const proposal of proposals) if (proposal.collection === 'nodes') for (const change of proposal.changes) {
      if (!change || typeof change !== 'object' || !canonicalCopies.has(change)) return;
      const type = Object.getOwnPropertyDescriptor(change, 'type'); if (!type || !('value' in type)) return;
      if (!['add', 'remove', 'replace', 'update', 'select', 'position', 'dimensions'].includes(type.value)) return;
      const field = Object.getOwnPropertyDescriptor(change, type.value === 'add' ? 'item' : 'id'); if (!field || !('value' in field)) return;
      let id: unknown = field.value; if (type.value === 'add') { if (!id || typeof id !== 'object' || !canonicalCopies.has(id)) return; const itemId = Object.getOwnPropertyDescriptor(id, 'id'); if (!itemId || !('value' in itemId)) return; id = itemId.value; }
      if (typeof id !== 'string') return;
      let kind: GraphCommittedNodeMutation['kind'] = type.value === 'add' || type.value === 'remove' || type.value === 'replace' ? 'replace' : type.value === 'dimensions' ? 'measured' : 'other';
      if (type.value === 'update') { const patch = Object.getOwnPropertyDescriptor(change, 'patch'); if (!patch || !('value' in patch) || !patch.value || typeof patch.value !== 'object' || !canonicalCopies.has(patch.value)) return; if (Object.hasOwn(patch.value, 'measured')) kind = 'measured'; }
      output.push({ id, kind });
    }
    return output;
  };
  // A public batch owns a detached draft. Only identity and flat measured values
  // from known copies are inspected; host objects/accessors retain unknown provenance.
  type BatchNode = { record: object; measured: readonly unknown[] };
  const batchNodes = (items: N[]): Map<string, BatchNode> | undefined => {
    if (!canonicalCopies.has(items)) return;
    const result = new Map<string, BatchNode>();
    for (let i = 0; i < items.length; i++) {
      const slot = Object.getOwnPropertyDescriptor(items, String(i)); if (!slot || !('value' in slot)) return;
      const record: unknown = slot.value; if (!record || typeof record !== 'object' || !canonicalCopies.has(record)) return;
      const id = Object.getOwnPropertyDescriptor(record, 'id'); if (!id || !('value' in id) || typeof id.value !== 'string' || result.has(id.value)) return;
      const measured = Object.getOwnPropertyDescriptor(record, 'measured'); if (measured && !('value' in measured)) return;
      const marker: unknown[] = [!!measured];
      if (measured && measured.value !== undefined && measured.value !== null) {
        const value: unknown = measured.value; if (!value || typeof value !== 'object' || !canonicalCopies.has(value)) return;
        const keys = Reflect.ownKeys(value); if (keys.some(key => key !== 'width' && key !== 'height')) return;
        for (const key of ['width', 'height']) { const field = Object.getOwnPropertyDescriptor(value, key); if (field && (!('value' in field) || typeof field.value !== 'number')) return; marker.push(!!field, field && 'value' in field ? field.value : undefined); }
      } else marker.push(measured && 'value' in measured ? measured.value : undefined);
      result.set(id.value, { record, measured: marker });
    }
    return result;
  };
  const batchNodeMutations = (before: Map<string, BatchNode> | undefined, items: N[]): GraphCommittedNodeMutation[] | undefined => {
    if (!before) return; const after = batchNodes(items); if (!after) return;
    const result: GraphCommittedNodeMutation[] = [];
    for (const [id, item] of before) { const next = after.get(id); if (!next || next.record !== item.record) result.push({ id, kind: 'replace' }); else if (!equivalentSelection(item.measured, next.measured)) result.push({ id, kind: 'measured' }); else result.push({ id, kind: 'other' }); }
    for (const id of after.keys()) if (!before.has(id)) result.push({ id, kind: 'replace' });
    return result;
  };
  const batch = (change: (draft: GraphStateSnapshot<N, E>, positions: { nodes: ReadonlyMap<string, number>; edges: ReadonlyMap<string, number> }) => void, proposals?: GraphProposal<N, E>[], beforeNotifications?: () => void, privateDraft = false, preserveIncidentEdges = false, acceptControlled = false, atomicCollections = false, beforePublish?: () => void, source?: string | symbol, measure?: () => void, mergeResetNodes = false): boolean => {
    ensureActive();
    const startingRevision = revision;
    const original = current;
    const originalIdentities = identities;
    const positions = { nodes: nodePositions, edges: edgePositions };
    // An internal change replaces records in its draft and never writes to one.
    const draft = privateDraft ? copyUnsettled(current) : copySnapshot(current);
    const publicBatch = proposals === undefined; const beforeBatchNodes = publicBatch ? batchNodes(draft.nodes) : undefined;
    change(draft, positions);
    ensureActive();
    if (revision !== startingRevision) throw new Error('Graph state changed during batch; draft was not committed.');
    index(draft);
    ensureActive();
    if (revision !== startingRevision) throw new Error('Graph state changed during validation; draft was not committed.');
    if (!proposals) {
      const netChanges = <T extends { id: string }>(before: T[], after: T[]): GraphChange<T>[] => {
        const changes = recordChanges(before, after);
        const remaining = new Set(after.map(item => item.id));
        const resultingOrder = [...before.filter(item => remaining.has(item.id)).map(item => item.id), ...changes.added.map(item => item.id)];
        if (resultingOrder.some((id, index) => id !== after[index]?.id)) {
          return [...before.map(item => ({ type: 'remove' as const, id: item.id })), ...after.map(item => ({ type: 'add' as const, item }))];
        }
        return [...changes.removed.map(item => ({ type: 'remove' as const, id: item.id })), ...changes.updated.map(({ after: item }) => ({ type: 'replace' as const, id: item.id, item })), ...changes.added.map(item => ({ type: 'add' as const, item }))];
      };
      const nodeChanges = netChanges(original.nodes, draft.nodes); const edgeChanges = netChanges(original.edges, draft.edges);
      proposals = [...(nodeChanges.length ? [{ collection: 'nodes' as const, changes: nodeChanges }] : []), ...(edgeChanges.length ? [{ collection: 'edges' as const, changes: edgeChanges }] : [])];
    }
    const draftIdentities = identityEnabled ? getIdentities(draft, originalIdentities) : undefined;
    const accepted = {
      nodes: options.controlled?.nodes ? current.nodes : draft.nodes,
      edges: options.controlled?.edges ? current.edges : draft.edges,
    };
    const preserveNodes = (candidate: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> => {
      if (!preserveIncidentEdges) return candidate;
      const present = new Set(candidate.nodes.map(node => node.id));
      const originallyPresent = new Set(original.nodes.map(node => node.id));
      const live = new Map(current.nodes.map(node => [node.id, node])); const blocked = new Set<string>();
      const preserve = (id: string) => {
        if (!originallyPresent.has(id) || present.has(id) || blocked.has(id)) return;
        if (!live.has(id)) throw new Error('Host removed a node while an incident edge or child remains; host changes were not rolled back.');
        blocked.add(id);
      };
      for (const edge of candidate.edges) for (const id of [edge.source, edge.target]) preserve(id);
      for (const node of candidate.nodes) { const parent = (node as N & { parentId?: string }).parentId; if (parent) preserve(parent); }
      // A retained parent can itself have an absent parent; propagate in O(V).
      for (const id of blocked) { const parent = (live.get(id) as (N & { parentId?: string }) | undefined)?.parentId; if (parent) preserve(parent); }
      if (!blocked.size) return candidate;
      const desired = new Map(candidate.nodes.map(node => [node.id, node]));
      return { ...candidate, nodes: current.nodes.filter(node => desired.has(node.id) || blocked.has(node.id)).map(node => desired.get(node.id) ?? node) };
    };
    const beforeProposal = revision;
    const pendingStart = pending.length;
    notificationHolds++;
    let transactionError: unknown;
    let transactionFailed = false;
    try {
    const hostDecision = options.onChange?.(copySnapshot(draft));
    if (measure) beforePublish?.();
    if (hostDecision === false) {
      // A veto cannot undo a synchronous host sync that already happened.
      // Report unsafe/partial host side effects instead of silently claiming a veto.
      if (preserveIncidentEdges && revision !== beforeProposal) {
        const checked = revision; preserveNodes(current);
        if (acceptControlled && !equivalentSelection(current, original) && !equivalentSelection(current, draft)) throw new Error('Host changed the graph while vetoing deletion; host changes were not rolled back.');
        if (revision !== checked) throw new Error('Host changed the graph while validating deletion veto; host changes were not rolled back.');
      }
      return false;
    }
    const assertAcceptedHostState = () => {
      if (revision === beforeProposal) return;
      const checked = revision; const same = equivalentSelection(current, draft);
      if (!same || revision !== checked) throw new Error('Host changed the graph during accepted deletion; host changes were not rolled back.');
    };
    if (acceptControlled) assertAcceptedHostState();
    beforeNotifications?.();
    for (const proposal of proposals) for (const listener of [...proposalListeners]) {
      beforePublish?.();
      if (proposalListeners.has(listener)) listener(copyValue(proposal, new WeakMap()));
      beforePublish?.();
    }
    beforePublish?.();
    ensureActive();
    measure?.();
    beforePublish?.();
    if (acceptControlled) {
      assertAcceptedHostState();
      if (revision === beforeProposal) {
        const safe = preserveNodes(draft);
        if (!equivalentSelection(safe, draft) || revision !== beforeProposal) throw new Error('Accepted deletion would leave an incident edge or graph changed during validation.');
        publish(draft, 'sync', undefined, privateDraft, undefined, beforePublish);
      }
      return true;
    }
    // Keep an added endpoint and its replacement edge together across ownership boundaries.
    if (atomicCollections && (options.controlled?.nodes || options.controlled?.edges)) {
      if (revision !== beforeProposal) {
        const present = new Set(current.nodes.map(node => node.id));
        const originalIds = new Set(original.nodes.map(node => node.id));
        for (const edge of current.edges) if ((!present.has(edge.source) && !originalIds.has(edge.source)) || (!present.has(edge.target) && !originalIds.has(edge.target))) throw new Error('Host produced a dangling reconnect endpoint; host changes were not rolled back.');
        preserveNodes(current);
      }
      return true;
    }
    // A host may synchronously accept a controlled proposal in onChange.
    if (revision !== beforeProposal) {
      // A reset's node proposal may synchronously edit only edges. Preserve
      // that host update while completing the already-published node reset.
      // Unknown or node-affecting commits retain the existing conservative path.
      const mergeRevision = revision;
      if (mergeResetNodes && !options.controlled?.nodes && !options.controlled?.edges && pending.length > pendingStart && pending.slice(pendingStart).every(item => item.origin === 'mutation' && item.nodeMutations?.length === 0) && equivalentSelection(original.nodes, current.nodes) && revision === mergeRevision) {
        const guard = () => { if (revision !== mergeRevision) throw new Error('Graph changed during selection reset; host changes were not rolled back.'); };
        const next = copySnapshot(current); guard();
        const nodeProposal = proposals.find((proposal): proposal is Extract<GraphProposal<N, E>, { collection: 'nodes' }> => proposal.collection === 'nodes');
        if (nodeProposal) next.nodes = applyChanges(next.nodes, nodeProposal.changes);
        guard(); publish(next, 'mutation', source, true, certifiedNodeMutations(proposals), guard);
        return true;
      }
      // In mixed mode a host may synchronously accept only its controlled collection.
      // Apply non-conflicting local record changes without overwriting host changes.
      const sameIdentity = (a: IdentityEntry | undefined, b: IdentityEntry | undefined) => a === b || (!!a && !!b && a.data === b.data && a.record === b.record);
      const merge = <T extends { id: string }>(kind: 'nodes' | 'edges', before: T[], proposed: T[], latest: T[]): T[] => {
        if (equivalentSelection(before, latest) && (!identityEnabled || [...new Set([...originalIdentities![kind].keys(), ...identities![kind].keys()])].every(id => sameIdentity(originalIdentities![kind].get(id), identities![kind].get(id))))) return proposed;
        const oldById = new Map(before.map((item) => [item.id, item]));
        const proposedById = new Map(proposed.map((item) => [item.id, item]));
        const result = new Map(latest.map((item) => [item.id, item]));
        for (const id of new Set([...oldById.keys(), ...proposedById.keys()])) {
          const old = oldById.get(id); const next = proposedById.get(id); const now = result.get(id);
          const oldIdentity = originalIdentities?.[kind].get(id); const nextIdentity = draftIdentities?.[kind].get(id); const nowIdentity = identities?.[kind].get(id);
          const proposedUnchanged = equivalentSelection(old, next) && (!identityEnabled || sameIdentity(oldIdentity, nextIdentity));
          const hostUnchanged = equivalentSelection(old, now) && (!identityEnabled || sameIdentity(oldIdentity, nowIdentity));
          if (proposedUnchanged || !hostUnchanged) continue;
          if (next === undefined) result.delete(id); else result.set(id, next);
        }
        return [...result.values()];
      };
      if (!!options.controlled?.nodes !== !!options.controlled?.edges) {
        const merged = preserveNodes({
          nodes: options.controlled?.nodes ? current.nodes : merge('nodes', original.nodes, draft.nodes, current.nodes),
          edges: options.controlled?.edges ? current.edges : merge('edges', original.edges, draft.edges, current.edges),
        });
        const mergedIdentities = identityEnabled ? getIdentities(merged, identities) : undefined;
        const identityChanged = mergedIdentities && (['nodes', 'edges'] as const).some(kind => [...new Set([...identities![kind].keys(), ...mergedIdentities[kind].keys()])].some(id => !sameIdentity(identities![kind].get(id), mergedIdentities[kind].get(id))));
        if (!equivalentSelection(current, merged) || identityChanged) publish(merged, 'mutation', source, false, undefined, beforePublish);
      }
      if (preserveIncidentEdges && !!options.controlled?.nodes === !!options.controlled?.edges) preserveNodes(current);
      return true;
    }
    if (!options.controlled?.nodes || !options.controlled?.edges) {
      const safeAccepted = preserveNodes(accepted);
      if (!options.controlled?.nodes && !options.controlled?.edges) {
        publish(safeAccepted, 'mutation', source, privateDraft && safeAccepted.nodes === draft.nodes && safeAccepted.edges === draft.edges, publicBatch ? batchNodeMutations(beforeBatchNodes, draft.nodes) : certifiedNodeMutations(proposals), beforePublish);
        return true;
      }
      const acceptedIdentities = identityEnabled ? getIdentities(safeAccepted, identities) : undefined;
      const identityChanged = acceptedIdentities && (['nodes', 'edges'] as const).some(kind =>
        [...new Set([...identities![kind].keys(), ...acceptedIdentities[kind].keys()])].some(id => {
          const before = identities![kind].get(id); const after = acceptedIdentities[kind].get(id);
          return before?.data !== after?.data || before?.record !== after?.record;
        }));
      if (!equivalentSelection(current, safeAccepted) || identityChanged) publish(safeAccepted, 'mutation', source, privateDraft && safeAccepted.nodes === draft.nodes && safeAccepted.edges === draft.edges, undefined, beforePublish);
    }
    return true;
    } catch (error) {
      transactionError = error; transactionFailed = true;
      throw error;
    } finally {
      notificationHolds--;
      const held = pending.splice(pendingStart);
      if (held.length) {
        const last = held[held.length - 1]!;
        const nodeMutations = held.every(item => item.origin === 'mutation' && item.nodeMutations !== undefined) ? held.flatMap(item => item.nodeMutations!) : undefined;
        pending.push({ ...last, previous: held[0]!.previous, identityBefore: held[0]!.identityBefore, sources: [...new Set(held.flatMap(item => item.sources))], nodeMutations });
      }
      try { drain(); } catch (error) {
        if (transactionFailed) throw new AggregateError([transactionError, error], 'Graph transaction and notification failed.');
        throw error;
      }
    }
  };
  /** The parts of a settled record are copied, so that versions of a record share none of them. */
  const open = <T extends object>(record: T): T => settled.has(record) ? copyRecord(record) : record;
  const applyChanges = <T extends { id: string }>(items: T[], changes: GraphChange<T>[]): T[] => {
    const firstAdd = changes.findIndex(change => change.type === 'add');
    const indexed = changes.some(change => change.type === 'add' && change.index !== undefined);
    // Ordered removals followed by ascending indexed additions can be merged
    // into the surviving list in O(items + changes), without repeated splices.
    if (indexed && firstAdd >= 0 && changes.slice(0, firstAdd).every(change => change.type === 'remove') && changes.slice(firstAdd).every(change => change.type === 'add' && change.index !== undefined)) {
      const adds = changes.slice(firstAdd) as Extract<GraphChange<T>, { type: 'add' }>[];
      if (adds.every((change, i) => i === 0 || change.index! > adds[i - 1]!.index!)) {
        const present = new Map(items.map(item => [item.id, item]));
        for (const change of changes.slice(0, firstAdd)) { const id = (change as Extract<GraphChange<T>, { type: 'remove' }>).id; if (!present.delete(id)) throw new Error(`Unknown graph element '${id}'.`); }
        const survivors = [...present.values()]; const additions: T[] = [];
        for (const change of adds) {
          if (!Number.isSafeInteger(change.index) || change.index! < 0 || change.index! > survivors.length + additions.length) throw new RangeError('Invalid graph addition index.');
          if (present.has(change.item.id)) throw new Error(`Duplicate graph element '${change.item.id}'.`);
          const item = copyRecord(change.item); present.set(item.id, item); additions.push(item);
        }
        const merged: T[] = []; let survivor = 0; let addition = 0;
        while (survivor < survivors.length || addition < additions.length) {
          if (addition < additions.length && adds[addition]!.index === merged.length) merged.push(additions[addition++]!);
          else merged.push(survivors[survivor++]!);
        }
        return merged;
      }
    }
    if (indexed) {
      const ordered = [...items]; const ids = new Set(items.map(item => item.id));
      // Only index privately copied records and changes with plain own identity
      // fields. Opaque host values may expose observable getters on each scan.
      const ownData = (value: object, key: string) => {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return descriptor && 'value' in descriptor ? descriptor : undefined;
      };
      const safeRecord = (value: unknown): value is T => !!value && typeof value === 'object' && canonicalCopies.has(value) && typeof ownData(value, 'id')?.value === 'string';
      const safeArray = (value: unknown[], check: (item: unknown) => boolean) => {
        if (!canonicalCopies.has(value)) return false;
        for (let i = 0; i < value.length; i++) { const descriptor = ownData(value, String(i)); if (!descriptor || !check(descriptor.value)) return false; }
        return true;
      };
      const indexable = safeArray(items, safeRecord) && safeArray(changes, value => {
        if (!value || typeof value !== 'object' || !canonicalCopies.has(value)) return false;
        const type = ownData(value, 'type')?.value;
        if (type === 'add') return safeRecord(ownData(value, 'item')?.value);
        if (type === 'replace') return typeof ownData(value, 'id')?.value === 'string' && safeRecord(ownData(value, 'item')?.value);
        return ['remove', 'update', 'select', 'position', 'dimensions'].includes(type) && typeof ownData(value, 'id')?.value === 'string';
      });
      let positions: Map<string, number> | undefined;
      const positionOf = (id: string) => {
        if (!indexable) return ordered.findIndex(item => item.id === id);
        positions ??= new Map(ordered.map((item, i) => [item.id, i]));
        return positions.get(id) ?? -1;
      };
      for (const change of changes) {
        if (change.type === 'add') {
          if (ids.has(change.item.id)) throw new Error(`Duplicate graph element '${change.item.id}'.`);
          const position = change.index ?? ordered.length;
          if (!Number.isSafeInteger(position) || position < 0 || position > ordered.length) throw new RangeError('Invalid graph addition index.');
          const item = copyRecord(change.item); ordered.splice(position, 0, item); ids.add(item.id);
          if (positions) { if (position === ordered.length - 1) positions.set(item.id, position); else positions = undefined; }
          continue;
        }
        const position = indexable ? positionOf(change.id) : ordered.findIndex(item => item.id === change.id);
        if (position < 0) throw new Error(`Unknown graph element '${change.id}'.`);
        if (change.type === 'remove') { ordered.splice(position, 1); ids.delete(change.id); if (positions) { if (position === ordered.length) positions.delete(change.id); else positions = undefined; } continue; }
        const previous = ordered[position]!;
        if (change.type === 'replace') { if (change.item.id !== change.id) throw new Error('Replacement must preserve graph element identity.'); ordered[position] = copyRecord(change.item); continue; }
        const patch = change.type === 'update' ? change.patch : change.type === 'select' ? { selected: change.selected } : change.type === 'position' ? { position: change.position, ...(change.dragging === undefined ? {} : { dragging: change.dragging }) } : { measured: change.dimensions };
        ordered[position] = { ...open(previous), ...copyRecord(patch), id: change.id };
      }
      return ordered;
    }
    const result = new Map(items.map((item) => [item.id, item]));
    for (const change of changes) {
      if (change.type === 'add') { if (result.has(change.item.id)) throw new Error(`Duplicate graph element '${change.item.id}'.`); result.set(change.item.id, copyRecord(change.item)); continue; }
      const previous = result.get(change.id);
      if (!previous) throw new Error(`Unknown graph element '${change.id}'.`);
      if (change.type === 'remove') { result.delete(change.id); continue; }
      if (change.type === 'replace') {
        if (change.item.id !== change.id) throw new Error('Replacement must preserve graph element identity.');
        result.set(change.id, copyRecord(change.item)); continue;
      }
      const patch = change.type === 'update' ? change.patch : change.type === 'select' ? { selected: change.selected }
        : change.type === 'position' ? { position: change.position, ...(change.dragging === undefined ? {} : { dragging: change.dragging }) }
          : { measured: change.dimensions };
      result.set(change.id, { ...open(previous), ...copyRecord(patch), id: change.id });
    }
    return [...result.values()];
  };
  const proposeChanges = (changes: { nodes?: GraphChange<N>[]; edges?: GraphChange<E>[] }, beforeNotifications?: () => void, preserveIncidentEdges = false, acceptControlled = false, atomicCollections = false, source?: string | symbol, guard?: () => void, measure?: () => void): boolean => {
    const proposed = copyValue(changes, new WeakMap());
    const notifications: GraphProposal<N, E>[] = [];
    if (proposed.nodes?.length) notifications.push({ collection: 'nodes', changes: proposed.nodes });
    if (proposed.edges?.length) notifications.push({ collection: 'edges', changes: proposed.edges });
    if (!notifications.length) { ensureActive(); return true; }
    return batch((draft) => {
      if (proposed.nodes) draft.nodes = applyChanges(draft.nodes, proposed.nodes);
      if (proposed.edges) draft.edges = applyChanges(draft.edges, proposed.edges);
    }, notifications, beforeNotifications, true, preserveIncidentEdges, acceptControlled, atomicCollections, guard, source, measure);
  };
  const edgeDeletable = (edge: E) => ((edge as E & { deletable?: boolean }).deletable ?? options.defaultEdgeDeletable?.()) !== false;
  const removeNodes = (input: GraphNodeRemovalInput<N>, removalOptions: { removeConnectedEdges?: boolean; removeChildren?: boolean } = {}): void => {
    ensureActive();
    const before = revision;
    const result = typeof input === 'function' ? input(copyValue(current.nodes, new WeakMap())) : input;
    ensureActive();
    if (revision !== before) throw new Error('Graph state changed during node removal; draft was not committed.');
    const requested = removalIds(result, 'Node');
    ensureActive();
    if (revision !== before) throw new Error('Graph state changed during node removal; draft was not committed.');
    const selected = new Set(current.nodes.filter((node) => requested.has(node.id) && (node as N & { deletable?: boolean }).deletable !== false).map((node) => node.id));
    if (removalOptions.removeChildren) {
      const children = new Map<string, string[]>();
      for (const node of current.nodes) {
        const parentId = (node as N & { parentId?: string }).parentId;
        if (!parentId) continue;
        const list = children.get(parentId);
        if (list) list.push(node.id); else children.set(parentId, [node.id]);
      }
      const queue = [...selected];
      for (let i = 0; i < queue.length; i++) for (const id of children.get(queue[i]!) ?? []) {
        if (!selected.has(id)) { selected.add(id); queue.push(id); }
      }
    }
    const nodeChanges: GraphChange<N>[] = current.nodes.filter((node) => selected.has(node.id)).map((node) => ({ type: 'remove', id: node.id }));
    const edgeChanges: GraphChange<E>[] = removalOptions.removeConnectedEdges === false ? [] : current.edges
      .filter((edge) => (selected.has(edge.source) || selected.has(edge.target)) && edgeDeletable(edge))
      .map((edge) => ({ type: 'remove', id: edge.id }));
    ensureActive();
    if (revision !== before) throw new Error('Graph state changed during node removal; draft was not committed.');
    if (!nodeChanges.length) return;
    // Vue Flow emits connected edge changes before node changes for this operation.
    const proposals: GraphProposal<N, E>[] = [];
    if (edgeChanges.length) proposals.push({ collection: 'edges', changes: edgeChanges });
    proposals.push({ collection: 'nodes', changes: nodeChanges });
    batch((draft) => { draft.edges = applyChanges(draft.edges, edgeChanges); draft.nodes = applyChanges(draft.nodes, nodeChanges); }, proposals, undefined, true);
  };
  // True while deletion listeners run. A deletion started from a listener would
  // notify the same listeners again and recurse until the stack overflows.
  let deletionNotifying = false;
  /**
   * Notify deletion listeners in Vue Flow order (edges, nodes, delete). Each listener gets its own
   * copy of the event. `check` runs before and after each listener; a listener error or a graph
   * mutation during notification propagates and rejects the deletion. `verifyEachListener` checks
   * for a mutation after every listener instead of only after each event type.
   */
  const notifyDeletion = (selection: GraphDeletion<N, E>, check: () => void, verifyEachListener: boolean) => {
    const notificationRevision = revision;
    const verify = () => { ensureActive(); if (revision !== notificationRevision) throw new Error('Graph state changed during deletion notification.'); };
    const outer = deletionNotifying; deletionNotifying = true;
    try {
      for (const type of ['edges', 'nodes', 'delete'] as const) {
        if (type !== 'delete' && !selection[type].length) continue;
        for (const listener of [...deletionListeners]) {
          check();
          if (deletionListeners.has(listener)) listener(copyValue({ type, phase: 'proposed' as const, selection }, new WeakMap()));
          check();
          if (verifyEachListener) verify();
        }
        if (verifyEachListener) check();
        verify();
      }
    } finally { deletionNotifying = outer; }
  };
  const prepareDeletion = (selection: { nodes?: GraphIds; edges?: GraphIds }, whenReady?: (prepared: PreparedGraphDeletion<N, E>) => void, replacements: readonly E[] = [], addedNodes: readonly N[] = []): PreparedGraphDeletion<N, E> | null | Promise<PreparedGraphDeletion<N, E> | null> => {
    ensureActive();
    if (deletionNotifying) throw new Error('Deletion notification in progress.');
    const startedAt = revision;
    if (!selection || typeof selection !== 'object' || Array.isArray(selection) || (selection.nodes !== undefined && !Array.isArray(selection.nodes)) || (selection.edges !== undefined && !Array.isArray(selection.edges))) throw new TypeError('Deletion selection must contain arrays of IDs or objects with string IDs.');
    const original = copySnapshot(current);
    const replacementEdges = new Map<string, E>();
    const originalEdgeIds = new Set(replacements.length ? original.edges.map(edge => edge.id) : []);
    const originalNodeIds = new Set(replacements.length || addedNodes.length ? original.nodes.map(node => node.id) : []);
    const additions = new Map<string, N>();
    for (const node of addedNodes) {
      if (!node.id || originalNodeIds.has(node.id) || additions.has(node.id)) throw new Error('Invalid reconnect endpoint addition.');
      additions.set(node.id, copyValue(node, new WeakMap()));
    }
    for (const edge of replacements) {
      if (!originalEdgeIds.has(edge.id) || replacementEdges.has(edge.id) || !(originalNodeIds.has(edge.source) || additions.has(edge.source)) || !(originalNodeIds.has(edge.target) || additions.has(edge.target))) throw new Error('Invalid reconnect replacement.');
      replacementEdges.set(edge.id, copyValue(edge, new WeakMap()));
    }
    const requested = removalIds(selection.nodes ?? [], 'Node');
    const edgeIds = removalIds(selection.edges ?? [], 'Edge');
    ensureActive();
    if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
    const selectedIds = new Set<string>();
    const children = new Map<string, N[]>();
    for (const node of original.nodes) {
      const info = node as N & { parentId?: string; deletable?: boolean };
      if (info.parentId && info.deletable !== false) {
        const siblings = children.get(info.parentId);
        if (siblings) siblings.push(node); else children.set(info.parentId, [node]);
      }
    }
    const queue = original.nodes.filter((node) => requested.has(node.id) && (node as N & { deletable?: boolean }).deletable !== false);
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i]!;
      if (selectedIds.has(node.id)) continue;
      selectedIds.add(node.id);
      for (const child of children.get(node.id) ?? []) queue.push(child);
    }
    // Vue Flow collects incident edges first, followed by explicitly requested
    // edges that were not incident, preserving graph order within each group.
    const incident: E[] = []; const explicit: E[] = [];
    for (const edge of original.edges) {
      const effective = replacementEdges.get(edge.id) ?? edge;
      const connected = selectedIds.has(effective.source) || selectedIds.has(effective.target);
      if ((connected || edgeIds.has(edge.id)) && edgeDeletable(edge)) (connected ? incident : explicit).push(edge);
    }
    let selected: GraphDeletion<N, E> = {
      nodes: original.nodes.filter((node) => selectedIds.has(node.id)),
      edges: [...incident, ...explicit],
    };
    ensureActive();
    if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
    const finishPreparation = (decision: boolean | GraphDeletion<N, E>): PreparedGraphDeletion<N, E> | null => {
    ensureActive();
    if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
    const empty = (): GraphDeletionResult<N, E> => ({ nodes: [], edges: [], proposed: { nodes: [], edges: [] }, status: 'cancelled' });
    if (decision === false) return null;
    if (decision !== true) {
      selected = copyValue(decision, new WeakMap());
      // Prepared callers may need to reject the hook result before performing
      // external effects. The direct deleteElements path skips protected items.
      if (!whenReady) {
        if (selected.nodes.some(node => (nodes.get(node.id) as (N & { deletable?: boolean }) | undefined)?.deletable === false)) throw new Error('Prepared deletion contains a protected node.');
        if (selected.edges.some(edge => (edges.get(edge.id) as (E & { deletable?: boolean }) | undefined)?.deletable === false)) throw new Error('Prepared deletion contains a protected edge.');
      }
      selected.nodes = selected.nodes.filter(node => (nodes.get(node.id) as (N & { deletable?: boolean }) | undefined)?.deletable !== false);
    }
    if (decision !== true || options.defaultEdgeDeletable) selected.edges = selected.edges.filter(edge => { const currentEdge = edges.get(edge.id); return currentEdge ? edgeDeletable(currentEdge) : !options.defaultEdgeDeletable; });
    ensureActive();
    if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
    if (selected.edges.some(edge => replacementEdges.has(edge.id))) throw new Error('A reconnected edge cannot also be deleted.');
    if (!selected.nodes.length && !selected.edges.length && !replacementEdges.size) return null;
    let used = false;
    const commit = (preserveIncidentEdges: boolean, acceptControlled = false, guard?: () => void): GraphDeletionResult<N, E> => {
    ensureActive();
    if (used) throw new Error('Prepared deletion has already been committed.');
    used = true;
    if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
    const accepted = proposeChanges({ nodes: [...selected.nodes.map((node) => ({ type: 'remove' as const, id: node.id })), ...[...additions.values()].map(node => ({ type: 'add' as const, item: node }))], edges: [...selected.edges.map((edge) => ({ type: 'remove' as const, id: edge.id })), ...[...replacementEdges.values()].map(edge => ({ type: 'replace' as const, id: edge.id, item: edge }))] }, () => {
      guard?.();
      notifyDeletion(selected, () => guard?.(), false);
    }, preserveIncidentEdges, acceptControlled, additions.size > 0, undefined, guard);
    const originalNodes = new Map(original.nodes.map(node => [node.id, node]));
    const originalEdges = new Map(original.edges.map(edge => [edge.id, edge]));
    const removedInOrder = <T extends { id: string }>(requested: readonly T[], prior: Map<string, T>, remaining: Map<string, T>): T[] => {
      const seen = new Set<string>(); const result: T[] = [];
      for (const item of requested) { const originalItem = prior.get(item.id); if (originalItem && !remaining.has(item.id) && !seen.has(item.id)) { seen.add(item.id); result.push(originalItem); } }
      return result;
    };
    const actual = {
      nodes: removedInOrder(selected.nodes, originalNodes, nodes),
      edges: removedInOrder(selected.edges, originalEdges, edges),
    };
    const replacementsApplied = [...replacementEdges].filter(([id, replacement]) => { const edge = edges.get(id); return edge && equivalentSelection(edge, replacement) && !equivalentSelection(originalEdges.get(id), replacement); }).length;
    const additionsApplied = [...additions].filter(([id, node]) => { const actualNode = nodes.get(id); return actualNode && equivalentSelection(actualNode, node); }).length;
    const count = actual.nodes.length + actual.edges.length + replacementsApplied + additionsApplied;
    const changedReplacements = [...replacementEdges].filter(([id, replacement]) => !equivalentSelection(originalEdges.get(id), replacement)).length;
    const total = selected.nodes.length + selected.edges.length + changedReplacements + additions.size;
    if ((!accepted && count === 0) || total === 0) return empty();
    return copyValue({ ...actual, proposed: selected, status: count === total ? 'committed' as const : count ? 'partial' as const : 'proposed' as const }, new WeakMap());
    };
    const commitPathEdit = (targetInput: GraphStateSnapshot<N, E>, mode: 'accepted' | 'controlled', isCurrent?: () => boolean): GraphDeletionResult<N, E> => {
      ensureActive();
      if (used) throw new Error('Prepared deletion has already been committed.');
      if (mode !== 'accepted' && mode !== 'controlled') throw new TypeError('Invalid path deletion commit mode.');
      if (revision !== startedAt) throw new Error('Graph state changed while deletion was pending.');
      const target = copySnapshot(targetInput);
      const removedNodeIds = new Set(selected.nodes.map(node => node.id));
      const removedEdgeIds = new Set(selected.edges.map(edge => edge.id));
      if (removedNodeIds.size !== selected.nodes.length || removedEdgeIds.size !== selected.edges.length) throw new Error('Prepared deletion contains duplicate records.');
      const originalNodeIds = new Set(original.nodes.map(node => node.id));
      const originalEdgeIds = new Set(original.edges.map(edge => edge.id));
      if ([...removedNodeIds].some(id => !originalNodeIds.has(id)) || [...removedEdgeIds].some(id => !originalEdgeIds.has(id))) throw new Error('Prepared deletion contains an unknown record.');
      const expectedNodes = original.nodes.filter(node => !removedNodeIds.has(node.id));
      if (!equivalentSelection(expectedNodes, target.nodes)) throw new Error('Path deletion changes nodes outside its prepared selection.');
      const oldEdges = new Map(original.edges.map(edge => [edge.id, edge]));
      const targetEdges = new Map(target.edges.map(edge => [edge.id, edge]));
      if (targetEdges.size !== target.edges.length) throw new Error('Path deletion has duplicate edge IDs.');
      for (const edge of original.edges) if (!removedEdgeIds.has(edge.id) && !equivalentSelection(edge, targetEdges.get(edge.id))) throw new Error('Path deletion changes an edge outside its prepared selection.');
      const kept = target.edges.filter(edge => oldEdges.has(edge.id) && !removedEdgeIds.has(edge.id));
      if (!equivalentSelection(kept, original.edges.filter(edge => !removedEdgeIds.has(edge.id)))) throw new Error('Path deletion reorders an untouched edge.');
      const available = new Set(target.nodes.map(node => node.id));
      const added = target.edges.filter(edge => !oldEdges.has(edge.id) || removedEdgeIds.has(edge.id));
      for (const edge of added) if (!available.has(edge.source) || !available.has(edge.target)) throw new Error('Path deletion adds an edge with a missing endpoint.');
      for (const edge of target.edges) if (removedNodeIds.has(edge.source) || removedNodeIds.has(edge.target)) throw new Error('Path deletion leaves an incident edge.');
      for (const node of target.nodes) if ((node as N & { parentId?: string }).parentId && removedNodeIds.has((node as N & { parentId: string }).parentId)) throw new Error('Path deletion leaves an orphaned child.');
      if (revision !== startedAt) throw new Error('Graph state changed while validating path deletion.');
      used = true;
      const proposals: GraphProposal<N, E>[] = [];
      // Hosts replaying per-collection proposals never see an edge pointing to a removed node.
      if (selected.edges.length || added.length) proposals.push({ collection: 'edges', changes: [...selected.edges.map(edge => ({ type: 'remove' as const, id: edge.id })), ...target.edges.flatMap((item, index) => (!oldEdges.has(item.id) || removedEdgeIds.has(item.id)) ? [{ type: 'add' as const, item, index }] : [])] });
      if (selected.nodes.length) proposals.push({ collection: 'nodes', changes: selected.nodes.map(node => ({ type: 'remove', id: node.id })) });
      const ensureCurrent = () => { if (isCurrent?.() === false) throw new Error('Path deletion was cancelled during commit.'); };
      ensureCurrent();
      const accepted = batch(draft => { draft.nodes = target.nodes; draft.edges = target.edges; }, proposals, () => {
        ensureCurrent();
        notifyDeletion(selected, ensureCurrent, true);
      }, true, true, mode === 'accepted', true, ensureCurrent);
      const now = copySnapshot(current);
      const unchanged = equivalentSelection(now, original); const complete = equivalentSelection(now, target);
      if (!unchanged && !complete) throw new Error('Host changed the graph during atomic path deletion; host changes were not rolled back.');
      if (!accepted && unchanged) return empty();
      if (unchanged && !complete) return copyValue({ ...empty(), proposed: selected, status: 'proposed' as const }, new WeakMap());
      const actual = { nodes: original.nodes.filter(node => removedNodeIds.has(node.id)), edges: original.edges.filter(edge => removedEdgeIds.has(edge.id)) };
      return copyValue({ ...actual, proposed: selected, status: 'committed' as const }, new WeakMap());
    };
    const prepared: PreparedGraphDeletion<N, E> = { selection: whenReady ? selected : copyValue(selected, new WeakMap()), commit: () => commit(false), commitPreservingIncidentEdges: guard => commit(true, false, guard), commitAcceptedPreservingIncidentEdges: guard => commit(true, true, guard), commitPathEdit };
    whenReady?.(prepared);
    return prepared;
    };
    return options.onBeforeDelete ? Promise.resolve(options.onBeforeDelete(copyValue(selected, new WeakMap()))).then(finishPreparation) : finishPreparation(true);
  };
  const deleteElements = async (selection: { nodes?: GraphIds; edges?: GraphIds }): Promise<GraphDeletionResult<N, E>> => {
    let result: GraphDeletionResult<N, E> = { nodes: [], edges: [], proposed: { nodes: [], edges: [] }, status: 'cancelled' };
    const pending = prepareDeletion(selection, prepared => { result = prepared.commit(); });
    if (options.onBeforeDelete) await pending;
    return result;
  };
  const idsOf = (items: GraphIds) => new Set(items.map(item => typeof item === 'string' ? item : item.id));
  const selectionChanges = <T extends { id: string }>(items: readonly T[], requested: Set<string> | undefined, select: boolean, replace: boolean): GraphChange<T>[] => items.flatMap(item => {
    const selected = !!(item as T & { selected?: boolean }).selected;
    const desired = requested?.has(item.id) ? select : replace ? false : selected;
    return desired === selected ? [] : [{ type: 'select' as const, id: item.id, selected: desired }];
  });
  const changeSelection = (kind: 'nodes' | 'edges', ids: GraphIds | undefined, select: boolean, additive = true, mergeResetNodes = false) => {
    ensureActive(); const requested = ids === undefined ? new Set((kind === 'nodes' ? current.nodes : current.edges).map(item => item.id)) : idsOf(ids);
    const nodeChanges = kind === 'nodes' ? selectionChanges(current.nodes, requested, select, !additive) : selectionChanges(current.nodes, undefined, false, !additive);
    const edgeChanges = kind === 'edges' ? selectionChanges(current.edges, requested, select, !additive) : selectionChanges(current.edges, undefined, false, !additive);
    const proposals: GraphProposal<N, E>[] = [];
    if (kind === 'edges' && edgeChanges.length) proposals.push({ collection: 'edges', changes: edgeChanges });
    if (nodeChanges.length) proposals.push({ collection: 'nodes', changes: nodeChanges });
    if (kind === 'nodes' && edgeChanges.length) proposals.push({ collection: 'edges', changes: edgeChanges });
    if (proposals.length) batch(draft => { draft.nodes = applyChanges(draft.nodes, nodeChanges); draft.edges = applyChanges(draft.edges, edgeChanges); }, proposals, undefined, true, false, false, false, undefined, undefined, undefined, mergeResetNodes);
  };
  const resolveUpdate = <T extends { id: string }, U>(record: T, update: U | ((item: Readonly<T>) => U)): U => {
    if (typeof update !== 'function') return update;
    const before = revision; const result = (update as (item: Readonly<T>) => U)(copyRecord(record));
    ensureActive(); if (revision !== before) throw new Error('Graph state changed during update; draft was not committed.');
    return result;
  };
  function updateNode(id: string, patch: Partial<Omit<N, 'id'>> | ((node: Readonly<N>) => Partial<Omit<N, 'id'>>), settings?: { replace?: false }): void;
  function updateNode(id: string, replacement: N | ((node: Readonly<N>) => N), settings: { replace: true }): void;
  function updateNode(id: string, input: N | Partial<Omit<N, 'id'>> | ((node: Readonly<N>) => N | Partial<Omit<N, 'id'>>), settings?: { replace?: boolean }): void {
    ensureActive(); const node = nodes.get(id); if (!node) throw new Error(`Unknown node '${id}'.`);
    const value = resolveUpdate(node, input);
    if (settings?.replace) proposeChanges({ nodes: [{ type: 'replace', id, item: value as N }] });
    else proposeChanges({ nodes: [{ type: 'update', id, patch: value }] });
  }
  function updateEdge(id: string, patch: Partial<Omit<E, 'id'>> | ((edge: Readonly<E>) => Partial<Omit<E, 'id'>>), settings?: { replace?: false }): void;
  function updateEdge(id: string, replacement: E | ((edge: Readonly<E>) => E), settings: { replace: true }): void;
  function updateEdge(id: string, input: E | Partial<Omit<E, 'id'>> | ((edge: Readonly<E>) => E | Partial<Omit<E, 'id'>>), settings?: { replace?: boolean }): void {
    ensureActive(); const edge = edges.get(id); if (!edge) throw new Error(`Unknown edge '${id}'.`);
    const value = resolveUpdate(edge, input);
    if (settings?.replace) proposeChanges({ edges: [{ type: 'replace', id, item: value as E }] });
    else proposeChanges({ edges: [{ type: 'update', id, patch: value }] });
  }
  const result: GraphState<N, E> = {
    destroy: () => { destroyed = true; subscriptions.clear(); changeListeners.clear(); identityListeners.clear(); proposalListeners.clear(); deletionListeners.clear(); },
    getSnapshot: () => copySnapshot(current),
    canSkipSnapshotRead: () => { ensureActive(); return safeSnapshots.has(current); },
    getRevision: () => { ensureActive(); return revision; },
    ...(identityEnabled ? {
      getDataIdentity: (kind: 'nodes' | 'edges', id: string) => { ensureActive(); if (kind !== 'nodes' && kind !== 'edges') throw new TypeError('Invalid graph collection.'); const entry = identities![kind].get(id); return entry && { data: entry.data, record: entry.record }; },
      subscribeDataIdentities: (listener: IdentityListener) => { ensureActive(); if (typeof listener !== 'function') throw new TypeError('An identity listener is required.'); identityListeners.add(listener); return () => { identityListeners.delete(listener); }; },
    } : {}),
    captureRevision: () => {
      ensureActive();const captured=current,capturedRevision=revision,capturedNodes=nodes,capturedEdges=edges,capturedNodePositions=nodePositions,capturedEdgePositions=edgePositions,capturedSelectedNodes=selectedNodeIds,capturedSelectedEdges=selectedEdgeIds;
      return {
        isCurrent:()=>{ensureActive();return revision===capturedRevision;},
        isCollectionUnchanged:collection=>{ensureActive();if(collection!=='nodes'&&collection!=='edges')throw new TypeError('Invalid graph collection.');return equivalentSelection(captured[collection],current[collection]);},
        getSelectionChanges:(collection,selectedIds)=>{
          ensureActive();if((collection!=='nodes'&&collection!=='edges')||!Array.isArray(selectedIds))throw new TypeError('Invalid selection IDs.');const requested=new Set<string>();for(const id of selectedIds){if(typeof id!=='string'||!id)throw new TypeError('Invalid selection IDs.');requested.add(id);}
          const positions=collection==='nodes'?capturedNodePositions:capturedEdgePositions,records:ReadonlyMap<string,{id:string;selected?:boolean}>=collection==='nodes'?capturedNodes:capturedEdges,selected=collection==='nodes'?capturedSelectedNodes:capturedSelectedEdges;
          ensureActive();return [...new Set([...selected,...requested])].filter(id=>records.has(id)).sort((a,b)=>positions.get(a)!-positions.get(b)!).flatMap(id=>{const item=records.get(id)!,value=requested.has(id);return item.selected===value||(item.selected===undefined&&!value)?[]:[{id,type:'select' as const,selected:value}];});
        },
      };
    },
    getNode: (id) => { const value = nodes.get(id); return value === undefined ? undefined : copyRecord(value); },
    getNodes: () => copyValue(current.nodes, new WeakMap()),
    getSelectedNodes: () => {
      const records = nodes; const selected = selectedNodeIds;
      return copyValue([...selected].flatMap(id => { const node = records.get(id)!; return (node as N & { selected?: unknown }).selected ? [node] : []; }), new WeakMap());
    },
    getEdge: (id) => { const value = edges.get(id); return value === undefined ? undefined : copyRecord(value); },
    setNodes: (next) => { batch(draft => { const value = typeof next === 'function' ? next(draft.nodes) : next; draft.nodes = copyValue([...value], new WeakMap()); }); },
    setEdges: (next) => { batch(draft => { const value = typeof next === 'function' ? next(draft.edges) : next; draft.edges = copyValue([...value], new WeakMap()); }); },
    addNode: (node) => { proposeChanges({ nodes: [{ type: 'add', item: node }] }); },
    addNodes: (input) => { batch(draft => { const value = typeof input === 'function' ? input(copyValue(draft.nodes, new WeakMap())) : input; for (const node of copyValue(Array.isArray(value) ? value : [value], new WeakMap()) as N[]) draft.nodes.push(node); }); },
    updateNode,
    updateNodeData: (id, data, settings) => {
      ensureActive(); const node = nodes.get(id); if (!node) throw new Error(`Unknown node '${id}'.`);
      const next = mergedData((node as N & { data?: unknown }).data, resolveUpdate(node, data), settings?.replace === true);
      proposeChanges({ nodes: [{ type: 'update', id, patch: { data: next } as unknown as Partial<Omit<N, 'id'>> }] });
    },
    removeNode: (id) => removeNodes([id]),
    removeNodes,
    addEdge: (edge) => { proposeChanges({ edges: [{ type: 'add', item: edge }] }); },
    addEdges: (input) => { batch(draft => { const value = typeof input === 'function' ? input(copyValue(draft.edges, new WeakMap())) : input; for (const edge of copyValue(Array.isArray(value) ? value : [value], new WeakMap()) as E[]) draft.edges.push(edge); }); },
    updateEdge,
    updateEdgeData: (id, data, settings) => {
      ensureActive(); const edge = edges.get(id); if (!edge) throw new Error(`Unknown edge '${id}'.`);
      const next = mergedData((edge as E & { data?: unknown }).data, resolveUpdate(edge, data), settings?.replace === true);
      proposeChanges({ edges: [{ type: 'update', id, patch: { data: next } as unknown as Partial<Omit<E, 'id'>> }] });
    },
    reconnectEdge: (id, connection, reconnectOptions = {}) => {
      ensureActive();
      const old = edges.get(id);
      if (!old) return false;
      if (!connection || typeof connection.source !== 'string' || !connection.source || typeof connection.target !== 'string' || !connection.target ||
          (connection.sourceHandle != null && typeof connection.sourceHandle !== 'string') || (connection.targetHandle != null && typeof connection.targetHandle !== 'string')) return false;
      if (!nodes.has(connection.source) || !nodes.has(connection.target)) return false;
      const sourceHandle = connection.sourceHandle || undefined; const targetHandle = connection.targetHandle || undefined;
      const nextId = reconnectOptions.shouldReplaceId === false ? id : `xy-edge__${connection.source}${sourceHandle ?? ''}-${connection.target}${targetHandle ?? ''}`;
      if (nextId !== id && edges.has(nextId)) return false;
      for (const edge of edges.values()) {
        const candidate = edge as E & { sourceHandle?: string | null; targetHandle?: string | null };
        if (edge.id !== id && edge.source === connection.source && edge.target === connection.target && (candidate.sourceHandle || undefined) === sourceHandle && (candidate.targetHandle || undefined) === targetHandle) return false;
      }
      const replacement = { ...copyRecord(old), id: nextId, source: connection.source, target: connection.target } as E & { sourceHandle?: string | null; targetHandle?: string | null };
      if (sourceHandle === undefined) delete replacement.sourceHandle; else replacement.sourceHandle = sourceHandle;
      if (targetHandle === undefined) delete replacement.targetHandle; else replacement.targetHandle = targetHandle;
      const changes: GraphChange<E>[] = nextId === id ? [{ type: 'replace', id, item: replacement }] : [{ type: 'remove', id }, { type: 'add', item: replacement }];
      const accepted = batch((draft, positions) => { draft.edges[positions.edges.get(id)!] = replacement; }, [{ collection: 'edges', changes }], undefined, true);
      const committed = edges.get(nextId);
      const applied = !!committed && equivalentSelection(committed, replacement) && (nextId === id || !edges.has(id));
      if (!accepted && (!applied || equivalentSelection(old, replacement))) return { status: 'cancelled' };
      return applied
        ? { status: 'committed', edge: copyRecord(committed!) }
        : { status: 'proposed', edge: copyRecord(replacement) };
    },
    removeEdge: (id) => { ensureActive(); const edge = edges.get(id); if (!edge || !edgeDeletable(edge)) return; proposeChanges({ edges: [{ type: 'remove', id }] }); },
    removeEdges: (input) => {
      ensureActive(); const before = revision; const result = typeof input === 'function' ? input(copyValue(current.edges, new WeakMap())) : input;
      ensureActive(); if (revision !== before) throw new Error('Graph state changed during edge removal; draft was not committed.');
      const ids = removalIds(result, 'Edge'); ensureActive(); if (revision !== before) throw new Error('Graph state changed during edge removal; draft was not committed.');
      const changes: GraphChange<E>[] = current.edges.filter(edge => ids.has(edge.id) && edgeDeletable(edge)).map(edge => ({ type: 'remove', id: edge.id }));
      ensureActive(); if (revision !== before) throw new Error('Graph state changed during edge removal; draft was not committed.');
      if (changes.length) proposeChanges({ edges: changes });
    },
    addSelectedNodes: (ids, settings) => changeSelection('nodes', ids, true, settings?.additive === true),
    addSelectedEdges: (ids, settings) => changeSelection('edges', ids, true, settings?.additive === true),
    removeSelectedNodes: (ids) => changeSelection('nodes', ids, false),
    removeSelectedEdges: (ids) => changeSelection('edges', ids, false),
    resetSelectedElements: () => { ensureActive(); if (options.elementsSelectable === false) return; changeSelection('nodes', undefined, false, true, true); changeSelection('edges', undefined, false); },
    batch: (change) => { batch(change); },
    sync: (snapshot, settings) => publish(snapshot, 'sync', settings?.source),
    proposeChanges: (changes, settings) => { proposeChanges(changes, undefined, false, false, false, settings?.source); },
    deleteElements,
    prepareDeletion,
    prepareReconnectionDeletion: (selection, replacements, addedNodes) => prepareDeletion(selection, undefined, replacements, addedNodes),
    subscribeProposals: (listener) => { ensureActive(); proposalListeners.add(listener); return () => { proposalListeners.delete(listener); }; },
    subscribeDeletion: (listener) => { ensureActive(); deletionListeners.add(listener); return () => { deletionListeners.delete(listener); }; },
    subscribeChanges: (listener) => { ensureActive(); changeListeners.add(listener); return () => { changeListeners.delete(listener); }; },
    subscribe: (selector, listener, equals = Object.is) => {
      ensureActive();
      let lastView = selectorView(current);
      let baseline = current;
      let previous = selector(lastView as unknown as GraphStateView<N, E>);
      const notify = (snapshot: GraphStateSnapshot<N, E>) => { const view = selectorView(snapshot, lastView, baseline); lastView = view; baseline = snapshot; const value = selector(view as unknown as GraphStateView<N, E>); if (!equals(value, previous)) { const old = previous; previous = value; listener(value, old); } };
      subscriptions.add(notify);
      return () => { subscriptions.delete(notify); };
    },
  };
  registerGuardedProposals(result, (changes, guard, measure) => proposeChanges(changes as {nodes?: GraphChange<N>[];edges?: GraphChange<E>[]}, undefined, false, false, false, undefined, guard, measure));
  return result;
}

