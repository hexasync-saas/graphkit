import {
  equivalentSelection,
  type GraphState,
  type GraphStateEdge,
  type GraphStateNode,
} from './graph-state.js';
import { copyValue } from './graph-value.js';

export interface WorkflowGraphItemData {
  readonly id: string;
  readonly type: unknown;
  readonly data: unknown;
}
export type WorkflowGraphDataValue =
  | WorkflowGraphItemData
  | readonly WorkflowGraphItemData[]
  | null;
export interface WorkflowGraphDataObserverOptions {
  /** Opt into source-style identity notifications; requires GraphState dataIdentity: 'source'. */
  equality?: 'structural' | 'source';
}
export interface WorkflowGraphDataObserver {
  get(): WorkflowGraphDataValue;
  setIds(ids: string | readonly string[]): void;
  subscribe(
    listener: (
      value: WorkflowGraphDataValue,
      previous: WorkflowGraphDataValue,
    ) => void,
  ): () => void;
  destroy(): void;
}
const detached = <T>(value: T): T => copyValue(value, new WeakMap());

type DataKind = 'nodes' | 'edges';
type DataIndex = Record<DataKind, Map<string, WorkflowGraphItemData>>;
interface RegistryBinding {
  setIds(ids: string | readonly string[]): void;
  dispose(): void;
}
interface DataRegistry {
  add(
    kind: DataKind,
    ids: string | readonly string[],
    notify: () => void,
  ): RegistryBinding;
}
const registries = new WeakMap<object, DataRegistry>();

/** Share graph projection and reverse lookup between all observers of one graph. */
function registryFor<N extends GraphStateNode, E extends GraphStateEdge>(
  state: GraphState<N, E>,
): DataRegistry {
  const existing = registries.get(state);
  if (existing) return existing;
  const watchers: Record<DataKind, Map<string, Set<() => void>>> = {
    nodes: new Map(),
    edges: new Map(),
  };
  const project = (
    item: { id: string; type?: unknown; data?: unknown },
    kind: DataKind,
  ): WorkflowGraphItemData => ({
    id: item.id,
    type: item.type,
    data: kind === 'edges' ? (item.data ?? null) : item.data,
  });
  const select = (graph: {
    readonly nodes: readonly { id: string; type?: unknown; data?: unknown }[];
    readonly edges: readonly { id: string; type?: unknown; data?: unknown }[];
  }) => ({
    nodes: graph.nodes.map((item) => project(item, 'nodes')),
    edges: graph.edges.map((item) => project(item, 'edges')),
  });
  const index = (value: {
    nodes: readonly WorkflowGraphItemData[];
    edges: readonly WorkflowGraphItemData[];
  }): DataIndex => ({
    nodes: new Map(value.nodes.map((item) => [item.id, item])),
    edges: new Map(value.edges.map((item) => [item.id, item])),
  });
  let current = index(select(state.getSnapshot()));
  let count = 0;
  const stop = state.subscribe(
    select,
    (value) => {
      const next = index(value);
      const affected = new Set<() => void>();
      for (const kind of ['nodes', 'edges'] as const) {
        const previous = current[kind];
        const updated = next[kind];
        for (const id of new Set([...previous.keys(), ...updated.keys()])) {
          if (!equivalentSelection(previous.get(id), updated.get(id))) {
            for (const callback of watchers[kind].get(id) ?? [])
              affected.add(callback);
          }
        }
      }
      current = next;
      let failed = false;
      let failure: unknown;
      for (const callback of affected) {
        try {
          callback();
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
        }
      }
      if (failed) throw failure;
    },
    equivalentSelection,
  );
  let registry: DataRegistry;
  registry = {
    add(kind, initial, notify) {
      count++;
      let active = true;
      let keys = new Set<string>();
      const setIds = (ids: string | readonly string[]) => {
        const next = new Set(typeof ids === 'string' ? [ids] : ids);
        for (const id of keys)
          if (!next.has(id)) {
            const bucket = watchers[kind].get(id);
            bucket?.delete(notify);
            if (!bucket?.size) watchers[kind].delete(id);
          }
        for (const id of next)
          if (!keys.has(id)) {
            let bucket = watchers[kind].get(id);
            if (!bucket) {
              bucket = new Set();
              watchers[kind].set(id, bucket);
            }
            bucket.add(notify);
          }
        keys = next;
      };
      setIds(initial);
      return {
        setIds,
        dispose() {
          if (!active) return;
          active = false;
          setIds([]);
          if (--count === 0) {
            stop();
            if (registries.get(state) === registry) registries.delete(state);
          }
        },
      };
    },
  };
  registries.set(state, registry);
  return registry;
}

/** Observe committed item data in requested order, omitting missing ids. */
function observe<N extends GraphStateNode, E extends GraphStateEdge>(
  state: GraphState<N, E>,
  kind: DataKind,
  initial: string | readonly string[],
  options: WorkflowGraphDataObserverOptions = {},
): WorkflowGraphDataObserver {
  if (options.equality !== undefined && options.equality !== 'structural' && options.equality !== 'source') throw new TypeError('Invalid graph data observer equality.');
  if (options.equality === 'source' && (!state.getDataIdentity || !state.subscribeDataIdentities)) throw new Error("Source identity requires GraphState dataIdentity: 'source'.");
  const validate = (ids: string | readonly string[]) => {
    if (
      typeof ids !== 'string' &&
      (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string'))
    )
      throw new TypeError(
        'Graph data ids must be a string or array of strings.',
      );
  };
  validate(initial);
  let ids: string | readonly string[] =
    typeof initial === 'string' ? initial : [...initial];
  let destroyed = false;
  let version = 0;
  const listeners = new Set<
    (value: WorkflowGraphDataValue, previous: WorkflowGraphDataValue) => void
  >();
  const fromLookup = (): WorkflowGraphDataValue => {
    const read = (id: string): WorkflowGraphItemData | undefined => {
      const item: { id: string; type?: unknown; data?: unknown } | undefined =
        kind === 'nodes' ? state.getNode(id) : state.getEdge(id);
      return item
        ? {
            id: item.id,
            type: item.type,
            data: kind === 'edges' ? (item.data ?? null) : item.data,
          }
        : undefined;
    };
    if (typeof ids === 'string') return read(ids) ?? null;
    return ids.flatMap((id) => {
      const item = read(id);
      return item ? [item] : [];
    });
  };
  let current = detached(fromLookup());
  const update = (value: WorkflowGraphDataValue, force = false) => {
    if (destroyed || (!force && equivalentSelection(value, current))) return;
    const old = current;
    current = detached(value);
    const revision = ++version;
    let failed = false;
    let failure: unknown;
    for (const listener of [...listeners])
      if (!destroyed && revision === version && listeners.has(listener)) {
        try {
          listener(detached(current), detached(old));
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
        }
      }
    if (failed) throw failure;
  };
  const readTokens = () => (typeof ids === 'string' ? [ids] : ids).map(id => {
    const value = state.getDataIdentity?.(kind, id);
    return value ? (kind === 'nodes' ? value.data : value.record) : undefined;
  });
  let tokens: (symbol | undefined)[] = [];
  const binding = registryFor(state).add(kind, ids, () => {
    if (!destroyed) {
      // A value-changing commit is delivered before its identity notification.
      // Advance the identity baseline first so a reentrant commit cannot make
      // that later notification repeat a value already delivered.
      if (options.equality === 'source') tokens = readTokens();
      update(fromLookup());
    }
  });
  let stopIdentity: (() => void) | undefined;
  try {
    if (options.equality === 'source') {
      tokens = readTokens();
      stopIdentity = state.subscribeDataIdentities!(changes => {
        if (destroyed) return;
        const observed = new Set(typeof ids === 'string' ? [ids] : ids);
        if (!changes[kind].some(id => observed.has(id))) return;
        const next = readTokens();
        const changed = next.length !== tokens.length || next.some((token, index) => token !== tokens[index]);
        tokens = next;
        if (changed) update(fromLookup(), true);
      });
    }
  } catch (error) {
    binding.dispose();
    throw error;
  }
  return {
    get: () => detached(current),
    setIds(next) {
      if (destroyed) throw new Error('Graph data observer is destroyed.');
      validate(next);
      ids = typeof next === 'string' ? next : [...next];
      binding.setIds(ids);
      if (options.equality === 'source') tokens = readTokens();
      update(fromLookup());
    },
    subscribe(listener) {
      if (destroyed) throw new Error('Graph data observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopIdentity?.();
      binding.dispose();
      listeners.clear();
    },
  };
}
export function observeWorkflowNodesData<
  N extends GraphStateNode,
  E extends GraphStateEdge,
>(
  state: GraphState<N, E>,
  ids: string | readonly string[],
  options?: WorkflowGraphDataObserverOptions,
): WorkflowGraphDataObserver {
  return observe(state, 'nodes', ids, options);
}
export function observeWorkflowEdgesData<
  N extends GraphStateNode,
  E extends GraphStateEdge,
>(
  state: GraphState<N, E>,
  ids: string | readonly string[],
  options?: WorkflowGraphDataObserverOptions,
): WorkflowGraphDataObserver {
  return observe(state, 'edges', ids, options);
}
