import { equivalentSelection, type GraphReconnectConnection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';
import { type SourceConnection } from './source-add-policy.js';

type Input<T> = readonly T[] | ((current: T[]) => readonly T[]);
type Reason = 'invalid-node' | 'invalid-edge' | 'duplicate-id' | 'duplicate-connection' | 'invalid-connection';
export type SourceSetOutcome = 'committed' | 'proposed' | 'cancelled' | 'unchanged' | 'indeterminate' | 'invalid' | 'not-found' | 'unresolved';
export interface SourceSetResult { status: SourceSetOutcome; rejected: { index: number; reason: Reason }[] }

/** Source-style set/reconnect preparation; GraphState owns validation, proposals and commits.
 * When a validator is configured, the host must supply real internal-node availability.
 */
export function createWorkflowSourceSetReconnect<N extends GraphStateNode, E extends GraphStateEdge>(state: GraphState<N, E>, options: {
  defaultEdgeOptions?: Partial<E>;
  isNodeResolved?: (id: string) => boolean;
  isValidConnection?: (edge: Readonly<E>) => boolean;
} = {}) {
  const defaults = copyValue(options.defaultEdgeOptions ?? {}, new WeakMap());
  const copy = <T>(value: T) => copyValue(value, new WeakMap());
  function transaction(prepare: (before: ReturnType<typeof state.getSnapshot>) => { kind: 'nodes' | 'edges'; next: N[] | E[]; rejected: SourceSetResult['rejected']; blocked?: SourceSetOutcome }): SourceSetResult {
    let changed = false;
    const off = state.subscribeChanges(() => { changed = true; });
    try {
      const before = state.getSnapshot();
      const result = prepare(copy(before));
      if (changed || !equivalentSelection(state.getSnapshot(), before)) throw new Error('Graph changed during source set preparation.');
      if (result.blocked) return { status: result.blocked, rejected: result.rejected };
      if (equivalentSelection(before[result.kind], result.next)) return { status: 'unchanged', rejected: result.rejected };
      let notified = false;
      const offProposal = state.subscribeProposals(proposal => { if (proposal.collection === result.kind) notified = true; });
      try {
        state.batch(draft => {
          if (!equivalentSelection(draft, before)) throw new Error('Graph changed during source set preparation.');
          if (result.kind === 'nodes') draft.nodes = copy(result.next as N[]);
          else draft.edges = copy(result.next as E[]);
        });
      } finally { offProposal(); }
      const after = state.getSnapshot()[result.kind];
      const status = equivalentSelection(after, result.next) ? 'committed' : equivalentSelection(after, before[result.kind]) ? (notified ? 'proposed' : 'cancelled') : 'indeterminate';
      return { status, rejected: result.rejected };
    } finally { off(); }
  }
  function validate(edge: E, ids: ReadonlySet<string>): 'invalid-connection' | 'unresolved' | undefined {
    if (!options.isValidConnection) return;
    if (!ids.has(edge.source) || !ids.has(edge.target)) return;
    if (!options.isNodeResolved) return 'unresolved';
    if (!options.isNodeResolved(edge.source) || !options.isNodeResolved(edge.target)) return 'unresolved';
    return options.isValidConnection(copy(edge)) ? undefined : 'invalid-connection';
  }
  return {
    setNodes(input: Input<N>): SourceSetResult {
      return transaction(before => {
        const values = typeof input === 'function' ? input(copy(before.nodes)) : input;
        const result: N[] = []; const rejected: SourceSetResult['rejected'] = []; const ids = new Set<string>();
        for (const [index, node] of values.entries()) {
          if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !node.id || !('position' in node) || 'source' in node || 'target' in node) { rejected.push({ index, reason: 'invalid-node' }); continue; }
          if (ids.has(node.id)) { rejected.push({ index, reason: 'duplicate-id' }); continue; }
          ids.add(node.id); result.push(copy(node));
        }
        return { kind: 'nodes', next: result, rejected, blocked: rejected.some(item => item.reason === 'duplicate-id') ? 'invalid' : undefined };
      });
    },
    setEdges(input: Input<E | SourceConnection>): SourceSetResult {
      return transaction(before => {
        const values = typeof input === 'function' ? input(copy(before.edges)) : input;
        const result: E[] = []; const rejected: SourceSetResult['rejected'] = []; const ids = new Set<string>();
        const key = (edge: SourceConnection) => JSON.stringify([edge.source, edge.target, edge.sourceHandle || null, edge.targetHandle || null]);
        const existing = new Set(before.edges.map(edge => key(edge as E & SourceConnection)));
        const nodeIds = new Set(before.nodes.map(node => node.id));
        let unresolved = false;
        for (const [index, item] of values.entries()) {
          const reject = (reason: Reason) => rejected.push({ index, reason });
          if (!item || typeof item !== 'object' || typeof item.source !== 'string' || !item.source || typeof item.target !== 'string' || !item.target) { reject('invalid-edge'); continue; }
          const explicit = 'id' in item;
          if (!explicit && existing.has(key(item))) { reject('duplicate-connection'); continue; }
          const id = explicit ? item.id : `xy-edge__${item.source}${item.sourceHandle || ''}-${item.target}${item.targetHandle || ''}`;
          if (typeof id !== 'string' || !id) { reject('invalid-edge'); continue; }
          if (ids.has(id)) { reject('duplicate-id'); continue; }
          const edge = copy(explicit ? item : { ...defaults, ...item, id }) as E;
          const validity = validate(edge, nodeIds);
          if (validity === 'unresolved') { unresolved = true; continue; }
          if (validity) { reject(validity); continue; }
          ids.add(id); result.push(edge);
        }
        return { kind: 'edges', next: result, rejected, blocked: unresolved ? 'unresolved' : rejected.some(item => item.reason === 'duplicate-id') ? 'invalid' : undefined };
      });
    },
    reconnectEdge(oldEdge: E, connection: GraphReconnectConnection, shouldReplaceId = true): SourceSetResult {
      return transaction(before => {
        const base = { kind: 'edges' as const, next: before.edges, rejected: [] as SourceSetResult['rejected'] };
        const index = before.edges.findIndex(edge => edge.id === oldEdge.id);
        if (index < 0) return { ...base, blocked: 'not-found' };
        if (!connection || typeof connection.source !== 'string' || !connection.source || typeof connection.target !== 'string' || !connection.target) return { ...base, blocked: 'invalid', rejected: [{ index: 0, reason: 'invalid-edge' }] };
        const id = shouldReplaceId ? `xy-edge__${connection.source}${connection.sourceHandle || ''}-${connection.target}${connection.targetHandle || ''}` : oldEdge.id;
        if (before.edges.some((edge, i) => i !== index && edge.id === id)) return { ...base, blocked: 'invalid', rejected: [{ index: 0, reason: 'duplicate-id' }] };
        const edge = copy({ ...oldEdge, id, source: connection.source, target: connection.target, sourceHandle: connection.sourceHandle, targetHandle: connection.targetHandle }) as E;
        const validity = validate(edge, new Set(before.nodes.map(node => node.id)));
        if (validity === 'unresolved') return { ...base, blocked: 'unresolved' };
        if (validity) return { ...base, blocked: 'invalid', rejected: [{ index: 0, reason: validity }] };
        const next = [...before.edges]; next[index] = edge;
        return { ...base, next };
      });
    },
  };
}
