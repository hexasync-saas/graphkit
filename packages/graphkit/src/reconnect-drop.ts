import { equivalentSelection, type GraphDeletion, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';
import { planGhostCleanup, planReconnectDrop } from './connection-plans.js';
import type { PathEditPlan } from './path-editing.js';

type Node = GraphStateNode & { deletable?: boolean; parentId?: string };
type Edge = GraphStateEdge & { deletable?: boolean };
type Decision = 'accept' | 'reject' | 'defer';
type Outcome = 'cancelled' | 'proposed' | 'partial' | 'committed';
const aborted = Symbol('aborted');
function reportLateFailure(error: unknown, callback?: (error: unknown) => void): void {
  let reported: unknown = error;
  if (callback) {
    try { callback(error); return; }
    catch (failure) { reported = new AggregateError([error, failure], 'Reconnect late-error callback failed.'); }
  }
  try {
    if (typeof globalThis.reportError === 'function') globalThis.reportError(reported);
    else console.error('Reconnect deletion failed after cancellation:', reported);
  } catch (reportFailure) {
    console.error('Reconnect deletion error reporting failed:', reported, reportFailure);
  }
}
async function waitForHost<T>(value: T | Promise<T>, signal?: AbortSignal, onLateError?: (error: unknown) => void): Promise<T | typeof aborted> {
  if (!signal) return value;
  if (signal.aborted) { void Promise.resolve(value).catch(error => reportLateFailure(error, onLateError)); return aborted; }
  return new Promise((resolve, reject) => {
    let done = false;
    const cancel = () => { if (!done) { done = true; resolve(aborted); } };
    signal.addEventListener('abort', cancel, { once: true });
    void Promise.resolve(value).then(result => { if (!done) { done = true; signal.removeEventListener('abort', cancel); resolve(result); } }, error => {
      if (!done) { done = true; signal.removeEventListener('abort', cancel); reject(error); }
      else reportLateFailure(error, onLateError);
    });
    if (signal.aborted) cancel();
  });
}

/** Execute an explicitly enabled empty reconnect drop through the graph deletion policy.
 * The host confirms the complete, hook-transformed selection. Abort cancels pending work;
 * host callbacks already invoked remain responsible for their own side effects.
 */
export interface ReconnectDeletionOptions<N extends Node, E extends Edge> {
  edgeId: string; reason: 'empty' | 'invalid-target' | 'cancelled' | 'error'; deleteOnEmpty: boolean;
  ghostIds?: readonly string[]; isGhost: (node: Readonly<N>) => boolean;
  confirm: (selection: Readonly<GraphDeletion<N, E>>) => boolean | Promise<boolean>;
  request: (plan: PathEditPlan<N, E>) => Decision;
  commitMode?: 'accepted' | 'controlled'; signal?: AbortSignal;
  transact?: <T>(operation: () => T) => T; onLateError?: (error: unknown) => void;
}
export function executeReconnectDrop<N extends Node, E extends Edge>(state: GraphState<N, E>, options: ReconnectDeletionOptions<N, E>): Promise<Outcome> {
  return executeReconnectDeletion(state, options);
}
/** Atomically reconnect an edge while deleting unused temporary endpoints. */
export function executeReconnectWithGhostCleanup<N extends Node, E extends Edge>(state: GraphState<N, E>, replacement: E, options: Omit<ReconnectDeletionOptions<N, E>, 'edgeId' | 'reason' | 'deleteOnEmpty'> & { addedNodes?: readonly N[] }): Promise<Outcome> {
  return executeReconnectDeletion(state, { ...options, edgeId: replacement.id, reason: 'empty', deleteOnEmpty: true }, replacement, options.addedNodes);
}
async function executeReconnectDeletion<N extends Node, E extends Edge>(state: GraphState<N, E>, options: ReconnectDeletionOptions<N, E>, replacement?: E, addedNodes: readonly N[] = []): Promise<Outcome> {
  if (options.commitMode !== undefined && options.commitMode !== 'accepted' && options.commitMode !== 'controlled') throw new TypeError('Invalid reconnect drop commit mode.');
  if (options.signal?.aborted) return 'cancelled';
  let changes = 0; const unsubscribe = state.subscribeChanges(() => { changes++; });
  try {
    const revision = state.getRevision?.(); const before = state.getSnapshot();
    replacement = replacement && copyValue(replacement, new WeakMap());
    addedNodes = copyValue(addedNodes, new WeakMap());
    const inputView = () => copyValue({ replacement: replacement ? { ...replacement } : undefined, nodes: addedNodes.map(node => ({ ...node })) }, new WeakMap());
    const originalInputs = inputView();
    const unchanged = () => {
      if (changes || (revision !== undefined && state.getRevision?.() !== revision)) return false;
      const equal = equivalentSelection(before, state.getSnapshot()) && equivalentSelection(originalInputs, inputView());
      return equal && !changes && (revision === undefined || state.getRevision?.() === revision);
    };
    const assertUnchanged = () => { if (!unchanged()) throw new Error('Graph changed during reconnect deletion.'); };
    if (replacement ? !before.edges.some(edge => edge.id === options.edgeId) : !planReconnectDrop(before, options.edgeId, options.reason, options.deleteOnEmpty)) return 'cancelled';
    const ghostIds = (options.ghostIds ?? []).filter(id => planGhostCleanup(before, id, [options.edgeId], options.isGhost));
    assertUnchanged();
    if (replacement ? !state.prepareReconnectionDeletion : !state.prepareDeletion) throw new Error('Reconnect deletion requires a prepared deletion adapter.');
    const preparation = replacement ? state.prepareReconnectionDeletion!({ nodes: ghostIds }, [replacement], addedNodes) : state.prepareDeletion!({ nodes: ghostIds, edges: [options.edgeId] });
    const prepared = await waitForHost(preparation, options.signal, options.onLateError);
    if (prepared === aborted || options.signal?.aborted) return 'cancelled';
    assertUnchanged();
    if (!prepared) return 'cancelled';
    if (typeof prepared.commitPreservingIncidentEdges !== 'function' || (options.commitMode !== 'controlled' && typeof prepared.commitAcceptedPreservingIncidentEdges !== 'function')) throw new Error('Reconnect deletion requires incident-edge protection.');
    const nodes = new Map(before.nodes.map(node => [node.id, node])); const edges = new Map(before.edges.map(edge => [edge.id, edge]));
    const nodeIds = new Set<string>(); const edgeIds = new Set<string>();
    for (const node of prepared.selection.nodes) { const actual = nodes.get(node.id); if (!actual || actual.deletable === false || nodeIds.has(node.id)) throw new Error('Prepared reconnect deletion contains an invalid or protected node.'); nodeIds.add(node.id); }
    for (const edge of prepared.selection.edges) { const actual = edges.get(edge.id); if (!actual || actual.deletable === false || edgeIds.has(edge.id)) throw new Error('Prepared reconnect deletion contains an invalid or protected edge.'); edgeIds.add(edge.id); }
    for (const originalEdge of before.edges) { const edge = replacement?.id === originalEdge.id ? replacement : originalEdge; if ((nodeIds.has(edge.source) || nodeIds.has(edge.target)) && !edgeIds.has(edge.id)) throw new Error('Cannot delete a node while an incident edge remains.'); }
    for (const node of before.nodes) if (node.parentId && nodeIds.has(node.parentId) && !nodeIds.has(node.id)) throw new Error('Cannot delete a parent while a child remains.');
    if (!nodeIds.size && !edgeIds.size && !replacement) return 'cancelled';
    const selection = copyValue({ nodes: [...nodeIds].map(id => nodes.get(id)!), edges: [...edgeIds].map(id => edges.get(id)!) }, new WeakMap());
    assertUnchanged();
    const confirmed: unknown = await waitForHost(options.confirm(selection), options.signal, options.onLateError);
    if (confirmed === aborted || options.signal?.aborted) return 'cancelled';
    if (typeof confirmed !== 'boolean') throw new TypeError('Reconnect deletion confirmation must return a boolean.');
    if (!confirmed) return 'cancelled';
    assertUnchanged();
    const plan = copyValue({ before, after: { nodes: [...before.nodes.filter(node => !nodeIds.has(node.id)), ...addedNodes], edges: before.edges.filter(edge => !edgeIds.has(edge.id)).map(edge => replacement?.id === edge.id ? replacement : edge) } }, new WeakMap());
    const decision = options.request(plan);
    assertUnchanged();
    if (options.signal?.aborted || decision === 'reject') return 'cancelled';
    if (decision === 'defer') return 'proposed';
    if (decision !== 'accept') throw new TypeError('Invalid reconnect deletion decision.');
    let called = false; let closed = false; let actual: ReturnType<typeof prepared.commit> | undefined;
    const commit = () => {
      if (closed || called) throw new Error('Reconnect transaction must execute exactly once synchronously.');
      called = true;
      const cancelled = () => { if (options.signal?.aborted) throw aborted; };
      try {
        cancelled();
        actual = options.commitMode === 'controlled' ? prepared.commitPreservingIncidentEdges!(cancelled) : prepared.commitAcceptedPreservingIncidentEdges!(cancelled);
      } catch (error) {
        if (error !== aborted) throw error;
        if (!equivalentSelection(before, state.getSnapshot())) throw new Error('Graph changed during cancelled reconnect deletion; host changes were not rolled back.');
        actual = { nodes: [], edges: [], proposed: selection, status: 'cancelled' };
      }
      return actual;
    };
    let result: ReturnType<typeof prepared.commit>;
    try { result = options.transact ? options.transact(commit) : commit(); }
    finally { closed = true; }
    if (!called || result !== actual || !result || typeof result !== 'object' || !['committed', 'proposed', 'partial', 'cancelled'].includes(result.status)) throw new Error('Invalid reconnect transaction result.');
    return result.status;
  } finally { unsubscribe(); }
}
