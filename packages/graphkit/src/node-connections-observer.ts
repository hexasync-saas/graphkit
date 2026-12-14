import {
  equivalentSelection,
  type GraphState,
  type GraphStateEdge,
  type GraphStateNode,
} from './graph-state.js';
import {
  getNodeConnections,
  type InspectionConnection,
  type InspectionEdge,
  type NodeConnectionFilter,
} from './graph-inspection.js';

export interface WorkflowNodeConnectionsOptions {
  onConnect?: (connections: readonly InspectionConnection[]) => void;
  onDisconnect?: (connections: readonly InspectionConnection[]) => void;
}
export interface WorkflowNodeConnectionsObserver {
  get(): readonly InspectionConnection[];
  setFilter(filter: NodeConnectionFilter): void;
  subscribe(
    listener: (
      connections: readonly InspectionConnection[],
      previous: readonly InspectionConnection[],
    ) => void,
  ): () => void;
  destroy(): void;
}
const clone = (values: readonly InspectionConnection[]) =>
  values.map((value) => ({ ...value }));

interface NodeIndex {
  all: InspectionConnection[];
  source: InspectionConnection[];
  target: InspectionConnection[];
  sourceHandles: Map<string, InspectionConnection[]>;
  targetHandles: Map<string, InspectionConnection[]>;
}
interface ConnectionRegistry {
  read(filter: NodeConnectionFilter): readonly InspectionConnection[];
  add(id: string, callback: (revision: number) => void): () => void;
  revision(): number;
}
const registries = new WeakMap<object, ConnectionRegistry>();
function connectionRegistry<N extends GraphStateNode, E extends GraphStateEdge>(
  state: GraphState<N, E>,
): ConnectionRegistry {
  const existing = registries.get(state);
  if (existing) return existing;
  const callbacks = new Map<string, Set<(revision: number) => void>>();
  let revision = 0;
  const normalize = (
    edges: readonly InspectionEdge[],
  ): InspectionConnection[] =>
    edges.map((edge) => ({
      edgeId: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
    }));
  const build = (edges: readonly InspectionConnection[]) => {
    const index = new Map<string, NodeIndex>();
    const forNode = (id: string) => {
      let item = index.get(id);
      if (!item) {
        item = {
          all: [],
          source: [],
          target: [],
          sourceHandles: new Map(),
          targetHandles: new Map(),
        };
        index.set(id, item);
      }
      return item;
    };
    const addHandle = (
      map: Map<string, InspectionConnection[]>,
      id: string | null,
      edge: InspectionConnection,
    ) => {
      if (!id) return;
      const list = map.get(id) ?? [];
      list.push(edge);
      map.set(id, list);
    };
    for (const edge of edges) {
      const source = forNode(edge.source);
      source.all.push(edge);
      source.source.push(edge);
      addHandle(source.sourceHandles, edge.sourceHandle, edge);
      const target = forNode(edge.target);
      if (target !== source) target.all.push(edge);
      target.target.push(edge);
      addHandle(target.targetHandles, edge.targetHandle, edge);
    }
    return index;
  };
  let index = build(normalize(state.getSnapshot().edges));
  const select = (graph: { readonly edges: readonly InspectionEdge[] }) =>
    normalize(graph.edges);
  const stop = state.subscribe(
    select,
    (edges) => {
      const old = index;
      index = build(edges);
      const currentRevision = ++revision;
      const changed: { id: string; callback: (revision: number) => void }[] =
        [];
      for (const [id, group] of callbacks) {
        const a = old.get(id);
        const b = index.get(id);
        if (!equivalentSelection(a?.all ?? [], b?.all ?? []))
          for (const callback of group) changed.push({ id, callback });
      }
      let failure: unknown;
      let failed = false;
      for (const { id, callback } of changed)
        if (callbacks.get(id)?.has(callback))
          try {
            callback(currentRevision);
          } catch (error) {
            if (!failed) {
              failed = true;
              failure = error;
            }
          }
      if (failed) throw failure;
    },
    equivalentSelection,
  );
  let registry: ConnectionRegistry;
  registry = {
    revision: () => revision,
    read(filter) {
      const group = index.get(filter.nodeId);
      if (!group) return [];
      if (!filter.type) return group.all;
      const list = filter.type === 'source' ? group.source : group.target;
      if (!filter.handleId) return list;
      return (
        (filter.type === 'source'
          ? group.sourceHandles
          : group.targetHandles
        ).get(filter.handleId) ?? []
      );
    },
    add(id, callback) {
      let group = callbacks.get(id);
      if (!group) {
        group = new Set();
        callbacks.set(id, group);
      }
      const bound = group;
      bound.add(callback);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        bound.delete(callback);
        if (!bound.size && callbacks.get(id) === bound) callbacks.delete(id);
        if (!callbacks.size) {
          stop();
          if (registries.get(state) === registry) registries.delete(state);
        }
      };
    },
  };
  registries.set(state, registry);
  return registry;
}

/** Observe committed connections using the same filter semantics as getNodeConnections. */
export function observeWorkflowNodeConnections<
  N extends GraphStateNode,
  E extends GraphStateEdge,
>(
  state: GraphState<N, E>,
  initial: NodeConnectionFilter,
  options: WorkflowNodeConnectionsOptions = {},
): WorkflowNodeConnectionsObserver {
  const check = (filter: NodeConnectionFilter) => {
    if (
      !filter ||
      typeof filter.nodeId !== 'string' ||
      (filter.type !== undefined &&
        filter.type !== 'source' &&
        filter.type !== 'target') ||
      (filter.handleId !== undefined &&
        filter.handleId !== null &&
        typeof filter.handleId !== 'string')
    )
      throw new TypeError('Invalid node connection filter.');
  };
  check(initial);
  if (
    (options.onConnect !== undefined &&
      typeof options.onConnect !== 'function') ||
    (options.onDisconnect !== undefined &&
      typeof options.onDisconnect !== 'function')
  )
    throw new TypeError('Invalid connection callback.');
  let filter = { ...initial };
  let destroyed = false;
  let version = 0;
  const listeners = new Set<
    (
      connections: readonly InspectionConnection[],
      previous: readonly InspectionConnection[],
    ) => void
  >();
  const registry = connectionRegistry(state);
  let current = clone(registry.read(filter));
  const update = (value: readonly InspectionConnection[]) => {
    if (destroyed || equivalentSelection(value, current)) return;
    const previous = current;
    current = clone(value);
    const revision = ++version;
    const oldById = new Map(previous.map((item) => [item.edgeId, item]));
    const newById = new Map(current.map((item) => [item.edgeId, item]));
    const removed = previous.filter(
      (item) => !equivalentSelection(item, newById.get(item.edgeId)),
    );
    const added = current.filter(
      (item) => !equivalentSelection(item, oldById.get(item.edgeId)),
    );
    let failed = false;
    let failure: unknown;
    const run = (action: () => void) => {
      try {
        action();
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    };
    if (removed.length && options.onDisconnect)
      run(() => options.onDisconnect!(clone(removed)));
    if (!destroyed && version === revision && added.length && options.onConnect)
      run(() => options.onConnect!(clone(added)));
    for (const listener of [...listeners])
      if (!destroyed && version === revision && listeners.has(listener))
        run(() => listener(clone(current), clone(previous)));
    if (failed) throw failure;
  };
  let suppressedRevision = -1;
  const refresh = (revision: number) => {
    if (revision !== suppressedRevision) update(registry.read(filter));
  };
  let stop = registry.add(filter.nodeId, refresh);
  return {
    get: () => clone(current),
    setFilter(next) {
      if (destroyed) throw new Error('Node connection observer is destroyed.');
      check(next);
      const oldId = filter.nodeId;
      filter = { ...next };
      suppressedRevision = registry.revision();
      if (oldId !== filter.nodeId) {
        const previousStop = stop;
        stop = registry.add(filter.nodeId, refresh);
        previousStop();
      }
      update(getNodeConnections(state.getSnapshot().edges, filter));
    },
    subscribe(listener) {
      if (destroyed) throw new Error('Node connection observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      listeners.clear();
    },
  };
}
