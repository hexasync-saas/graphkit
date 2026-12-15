import { equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';

export type SourceAddRejection = 'invalid-node' | 'invalid-edge' | 'duplicate-id' | 'duplicate-connection' | 'invalid-connection';
export interface SourceAddResult {
  /** Count prepared for the proposal; status describes what happened before return. */
  proposed: number;
  status: 'empty' | 'cancelled' | 'proposed' | 'partial' | 'committed';
  rejected: { index: number; reason: SourceAddRejection }[];
}
export type SourceAddInput<T> = T | readonly T[] | ((current: T[]) => T | readonly T[]);
export interface SourceConnection { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }
/** Check matching directed endpoints and handles without adding, removing or rejecting any edge. */
export function connectionExists(connection: SourceConnection, edges: readonly SourceConnection[]): boolean {
  return edges.some(edge => edge.source === connection.source && edge.target === connection.target &&
    (edge.sourceHandle === connection.sourceHandle || (!edge.sourceHandle && !connection.sourceHandle)) &&
    (edge.targetHandle === connection.targetHandle || (!edge.targetHandle && !connection.targetHandle)));
}

export interface SourceAddOptions<E extends GraphStateEdge> {
  defaultEdgeOptions?: Partial<E>;
  isValidConnection?: (edge: Readonly<E>) => boolean;
}

/** Optional Vue Flow-style add preparation. GraphState remains responsible for commits and controlled proposals.
 * Rejections are returned explicitly, including collisions forbidden by GraphState's unique-ID invariant.
 * Explicit edges retain their properties and may be parallel; defaults and endpoint dedup apply only to connections.
 */
export function createWorkflowSourceAddPolicy<N extends GraphStateNode, E extends GraphStateEdge>(state: GraphState<N, E>, options: SourceAddOptions<E> = {}) {
  const defaults = copyValue(options.defaultEdgeOptions ?? {}, new WeakMap());
  const run = <T>(kind: 'nodes' | 'edges', input: SourceAddInput<T>): SourceAddResult => {
    const baseline = state.getSnapshot();
    let changed = false;
    const unsubscribe = state.subscribeChanges(() => { changed = true; });
    try {
      const current = copyValue(baseline[kind], new WeakMap()) as unknown as T[];
      const value = typeof input === 'function' ? (input as (current: T[]) => T | readonly T[])(current) : input;
      const candidates = Array.isArray(value) ? value : [value];
      const rejected: SourceAddResult['rejected'] = [];
      const accepted: (N | E)[] = [];
      const ids = new Set(baseline[kind].map(item => item.id));
      const nodeIds = new Set(baseline.nodes.map(node => node.id));
      const connectionKey = (source: unknown, target: unknown, sourceHandle: unknown, targetHandle: unknown) => JSON.stringify([source, target, sourceHandle || null, targetHandle || null]);
      const existingConnections = new Set(baseline.edges.map(edge => {
        const handles = edge as E & { sourceHandle?: unknown; targetHandle?: unknown };
        return connectionKey(edge.source, edge.target, handles.sourceHandle, handles.targetHandle);
      }));
      candidates.forEach((candidate, index) => {
        const reject = (reason: SourceAddRejection) => { rejected.push({ index, reason }); };
        if (!candidate || typeof candidate !== 'object') return reject(kind === 'nodes' ? 'invalid-node' : 'invalid-edge');
        const record = candidate as Record<string, unknown>;
        if (kind === 'nodes') {
          if (!('id' in record) || !('position' in record) || 'source' in record || 'target' in record || typeof record.id !== 'string' || !record.id) return reject('invalid-node');
          if (ids.has(record.id)) return reject('duplicate-id');
          ids.add(record.id);
          accepted.push(copyValue(candidate, new WeakMap()) as N);
          return;
        }
        const explicit = 'id' in record && 'source' in record && 'target' in record;
        if (typeof record.source !== 'string' || !record.source || typeof record.target !== 'string' || !record.target) return reject('invalid-edge');
        if (!explicit && [record.sourceHandle, record.targetHandle].some(handle => handle != null && typeof handle !== 'string')) return reject('invalid-edge');
        const source = record.source; const target = record.target;
        if (!explicit && existingConnections.has(connectionKey(source, target, record.sourceHandle, record.targetHandle))) return reject('duplicate-connection');
        const id = explicit ? record.id : `xy-edge__${source}${record.sourceHandle || ''}-${target}${record.targetHandle || ''}`;
        if (typeof id !== 'string' || !id) return reject('invalid-edge');
        if (ids.has(id)) return reject('duplicate-id');
        const edge = copyValue(explicit ? candidate : { ...defaults, ...record, id }, new WeakMap()) as E;
        if (nodeIds.has(source) && nodeIds.has(target) && options.isValidConnection && !options.isValidConnection(copyValue(edge, new WeakMap()))) return reject('invalid-connection');
        ids.add(id);
        accepted.push(edge);
      });
      if (changed || !equivalentSelection(state.getSnapshot(), baseline)) throw new Error('Graph changed during source add preparation.');
      if (!accepted.length) return { proposed: 0, status: 'empty', rejected };
      const acceptedIds = new Set(accepted.map(item => item.id));
      let notified = false;
      const offProposal = state.subscribeProposals(proposal => {
        if (proposal.collection === kind && proposal.changes.some(change => change.type === 'add' && acceptedIds.has(change.item.id))) notified = true;
      });
      try {
        state.batch(draft => {
          if (!equivalentSelection(draft, baseline)) throw new Error('Graph changed during source add preparation.');
          if (kind === 'nodes') for (const node of accepted as N[]) draft.nodes.push(node);
          else for (const edge of accepted as E[]) draft.edges.push(edge);
        });
      } finally { offProposal(); }
      const after = new Map(state.getSnapshot()[kind].map(item => [item.id, item]));
      const committed = accepted.filter(item => equivalentSelection(after.get(item.id), item)).length;
      const status = committed === accepted.length ? 'committed' : committed > 0 ? 'partial' : notified ? 'proposed' : 'cancelled';
      return { proposed: accepted.length, status, rejected };
    } finally { unsubscribe(); }
  };
  return {
    addNodes: (input: SourceAddInput<N>) => run('nodes', input),
    addEdges: (input: SourceAddInput<E | SourceConnection>) => run('edges', input),
  };
}
