import { deserializeWorkflowGraph, serializeWorkflowGraph, type SerializableWorkflowNode, type WorkflowGraphDocument } from './graph-serialization.js';
import type { GraphStateEdge } from './graph-state.js';

/** The host supplies the storage medium and owns its key and lifecycle. */
export interface WorkflowPersistenceHost {
  load(): string | null | Promise<string | null>;
  /** A null value removes the stored state. */
  save(value: string | null): void | Promise<void>;
}

export interface WorkflowPosition { id: string; x: number; y: number }
export interface WorkflowViewport { x: number; y: number; zoom: number }
export interface WorkflowPresentation { positions: WorkflowPosition[]; viewport: WorkflowViewport }
export interface WorkflowPersistence {
  save(state: WorkflowPresentation): Promise<void>;
  restore(): Promise<WorkflowPresentation | null>;
  reset(): Promise<void>;
  /** Persist the complete versioned graph, including group expanded state, and viewport. */
  saveGraph<N extends SerializableWorkflowNode, E extends GraphStateEdge>(graph: { readonly nodes: readonly N[]; readonly edges: readonly E[] }, viewport: WorkflowViewport): Promise<void>;
  restoreGraph<N extends SerializableWorkflowNode = SerializableWorkflowNode, E extends GraphStateEdge = GraphStateEdge>(): Promise<WorkflowGraphDocument<N, E> | null>;
}

function parsePresentation(value: unknown): WorkflowPresentation {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid workflow presentation.');
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || !Array.isArray(data.positions) || !data.viewport || typeof data.viewport !== 'object') {
    throw new TypeError('Invalid workflow presentation document.');
  }
  const seen = new Set<string>();
  const positions = data.positions.map((item: unknown): WorkflowPosition => {
    if (!item || typeof item !== 'object') throw new TypeError('Invalid workflow node position.');
    const position = item as Record<string, unknown>;
    if (typeof position.id !== 'string' || !position.id || seen.has(position.id) || typeof position.x !== 'number' || !Number.isFinite(position.x) || typeof position.y !== 'number' || !Number.isFinite(position.y)) {
      throw new TypeError('Invalid or duplicate workflow node position.');
    }
    seen.add(position.id);
    return { id: position.id, x: position.x, y: position.y };
  });
  const viewport = data.viewport as Record<string, unknown>;
  if (typeof viewport.x !== 'number' || !Number.isFinite(viewport.x) || typeof viewport.y !== 'number' || !Number.isFinite(viewport.y) || typeof viewport.zoom !== 'number' || !Number.isFinite(viewport.zoom) || viewport.zoom <= 0) {
    throw new TypeError('Invalid workflow viewport.');
  }
  return { positions, viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom } };
}

/** Serializes operations in invocation order. Storage errors are returned to the caller unchanged. */
export function createWorkflowPersistence(host: WorkflowPersistenceHost): WorkflowPersistence {
  let previous: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(operation: () => T | Promise<T>): Promise<T> => {
    const result = previous.then(operation);
    previous = result.catch(() => undefined);
    return result;
  };
  return {
    save: async (state) => {
      const snapshot = parsePresentation({ version: 1, ...state });
      const serialized = JSON.stringify({ version: 1, ...snapshot });
      return enqueue(() => host.save(serialized));
    },
    restore: () => enqueue(async () => {
      const serialized = await host.load();
      return serialized === null ? null : parsePresentation(JSON.parse(serialized) as unknown);
    }),
    reset: () => enqueue(() => host.save(null)),
    saveGraph: async (graph, viewport) => {
      const serialized = serializeWorkflowGraph(graph, viewport);
      return enqueue(() => host.save(serialized));
    },
    restoreGraph: () => enqueue(async () => {
      const serialized = await host.load();
      return serialized === null ? null : deserializeWorkflowGraph(serialized);
    }),
  };
}
