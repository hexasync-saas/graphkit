import { createGraphState, type GraphChange } from './graph-state.js';

/** Ordered changes use the same semantics as GraphState.proposeChanges. */
export interface WorkflowChangeset<T extends { id: string }> extends Iterable<GraphChange<T>> {
  add(change: GraphChange<T> | readonly GraphChange<T>[]): void;
  /** Remove one queued change by object identity. */
  remove(change: GraphChange<T>): boolean;
  removeForElement(id: string): void;
  clear(): void;
  isEmpty(): boolean;
  getForElement(id: string): GraphChange<T>[];
  getByType<K extends GraphChange<T>['type']>(type: K): Extract<GraphChange<T>, { type: K }>[];
  getNewElements(): T[];
  toArray(): GraphChange<T>[];
  /** Apply atomically to detached data; an invalid operation throws and leaves the inputs unchanged. */
  applyTo(elements: readonly T[]): T[];
}

/** Composition, inspection and offline application of graph-state changes. */
export function createWorkflowChangeset<T extends { id: string }>(): WorkflowChangeset<T> {
  const changes: GraphChange<T>[] = [];
  const idOf = (change: GraphChange<T>) => change.type === 'add' ? change.item.id : change.id;
  return {
    add(change) { if (Array.isArray(change)) { const snapshot = [...change]; for (const item of snapshot) changes.push(item); } else changes.push(change as GraphChange<T>); },
    remove(change) { const index = changes.indexOf(change); if (index < 0) return false; changes.splice(index, 1); return true; },
    removeForElement(id) { for (let i = changes.length - 1; i >= 0; i--) if (idOf(changes[i]!) === id) changes.splice(i, 1); },
    clear() { changes.length = 0; },
    isEmpty: () => changes.length === 0,
    getForElement: (id) => changes.filter(change => idOf(change) === id),
    getByType: <K extends GraphChange<T>['type']>(type: K) => changes.filter((change): change is Extract<GraphChange<T>, { type: K }> => change.type === type),
    getNewElements: () => changes.flatMap(change => change.type === 'add' ? [change.item] : []),
    toArray: () => [...changes],
    *[Symbol.iterator]() { yield* changes; },
    applyTo(elements) {
      const state = createGraphState({ nodes: [...elements], edges: [] });
      try { state.proposeChanges({ nodes: changes }); return state.getSnapshot().nodes; }
      finally { state.destroy(); }
    },
  };
}
