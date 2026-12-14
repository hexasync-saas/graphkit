import { equivalentSelection, type GraphDeletion, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { copyValue } from './graph-value.js';
import { planDeleteIntermediateNode, type PathConnection, type PathEditPlan } from './path-editing.js';

type Node = GraphStateNode & { deletable?: boolean; parentId?: string };
type Edge = GraphStateEdge & { deletable?: boolean; sourceHandle?: string | null; targetHandle?: string | null; controlPoints?: readonly { x: number; y: number }[] };
type Outcome = 'committed' | 'cancelled' | 'proposed' | 'partial';
const aborted = Symbol('aborted');
async function awaitHost<T>(value: T | Promise<T>, signal?: AbortSignal, lateError?: (error: unknown) => void): Promise<T | typeof aborted> {
  if (!signal) return value;
  const report = (error: unknown) => {
    let failure: unknown = error;
    if (lateError) { try { lateError(error); return; } catch (callbackFailure) { failure = new AggregateError([error, callbackFailure], 'Intermediate deletion error callback failed.'); } }
    try { if (typeof globalThis.reportError === 'function') globalThis.reportError(failure); else console.error('Intermediate deletion failed after cancellation:', failure); }
    catch (reportFailure) { console.error('Intermediate deletion error reporting failed:', failure, reportFailure); }
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    const cancel = () => { if (!settled) { settled = true; signal.removeEventListener('abort', cancel); resolve(aborted); } };
    signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) cancel();
    void Promise.resolve(value).then(result => { if (!settled) { settled = true; signal.removeEventListener('abort', cancel); resolve(result); } }, error => { if (settled) report(error); else { settled = true; signal.removeEventListener('abort', cancel); reject(error); } });
  });
}

/** Delete an intermediate step and reconnect its neighbors through one prepared transaction. */
export async function executeDeleteIntermediateNode<N extends Node, E extends Edge>(state: GraphState<N, E>, options: {
  nodeId: string;
  createEdge: (incoming: Readonly<E>, outgoing: Readonly<E>, connection: Readonly<PathConnection>) => E;
  validate?: (connection: Readonly<PathConnection>) => boolean;
  invalidConnectionPolicy?: 'reject' | 'skip';
  confirm: (selection: Readonly<GraphDeletion<N, E>>) => boolean | Promise<boolean>;
  request: (plan: PathEditPlan<N, E>) => 'accept' | 'reject' | 'defer';
  commitMode?: 'accepted' | 'controlled'; signal?: AbortSignal;
  transact?: <T>(operation: () => T) => T; onLateError?: (error: unknown) => void;
}): Promise<Outcome> {
  if (options.commitMode !== undefined && options.commitMode !== 'accepted' && options.commitMode !== 'controlled') throw new TypeError('Invalid path deletion commit mode.');
  if (options.signal?.aborted) return 'cancelled';
  let changes = 0; const stop = state.subscribeChanges(() => { changes++; });
  try {
    const revision = state.getRevision?.(); const before = state.getSnapshot();
    const view = (graph: typeof before) => copyValue({ nodes: graph.nodes.map(node => ({ ...node })), edges: graph.edges.map(edge => ({ ...edge })) }, new WeakMap());
    const beforeView = view(before);
    const unchanged = () => !changes && (revision === undefined || state.getRevision?.() === revision) && equivalentSelection(state.getSnapshot(), before) && equivalentSelection(view(before), beforeView) && !changes && (revision === undefined || state.getRevision?.() === revision);
    const check = () => { if (!unchanged()) throw new Error('Graph changed during intermediate deletion.'); };
    const node = before.nodes.find(item => item.id === options.nodeId);
    if (!node) throw new Error('Intermediate node does not exist.');
    const incident = before.edges.filter(edge => edge.source === node.id || edge.target === node.id);
    if (!state.prepareDeletion) throw new Error('Intermediate deletion requires a prepared graph adapter.');
    const prepared = await awaitHost(state.prepareDeletion({ nodes: [node.id] }), options.signal, options.onLateError);
    if (prepared === aborted || options.signal?.aborted) return 'cancelled';
    check(); if (!prepared) return 'cancelled';
    if (!prepared.commitPathEdit) throw new Error('Intermediate deletion requires an atomic path-edit adapter.');
    const nodes = new Map(before.nodes.map(item => [item.id, item])); const edges = new Map(before.edges.map(item => [item.id, item]));
    const nodeIds = new Set<string>(); const edgeIds = new Set<string>();
    for (const item of prepared.selection.nodes) { const actual = nodes.get(item.id); if (!actual || actual.deletable === false || nodeIds.has(item.id)) throw new Error('Prepared path deletion contains an invalid or protected node.'); nodeIds.add(item.id); }
    for (const item of prepared.selection.edges) { const actual = edges.get(item.id); if (!actual || actual.deletable === false || edgeIds.has(item.id)) throw new Error('Prepared path deletion contains an invalid or protected edge.'); edgeIds.add(item.id); }
    if (!nodeIds.has(node.id) || incident.some(edge => !edgeIds.has(edge.id))) throw new Error('Intermediate deletion requires the node and every incident edge; a protected or excluded incident edge remains.');
    for (const edge of before.edges) if ((nodeIds.has(edge.source) || nodeIds.has(edge.target)) && !edgeIds.has(edge.id)) throw new Error('Cannot delete a node while an incident edge remains.');
    for (const item of before.nodes) if (item.parentId && nodeIds.has(item.parentId) && !nodeIds.has(item.id)) throw new Error('Cannot delete a parent while a child remains.');
    check();
    const plan = planDeleteIntermediateNode(before, { nodeId: node.id, createEdge: options.createEdge, validate: options.validate, invalidConnectionPolicy: options.invalidConnectionPolicy });
    const incidentIds = new Set(incident.map(edge => edge.id));
    const after = { nodes: plan.after.nodes.filter(item => !nodeIds.has(item.id)), edges: plan.after.edges.filter(edge => !edgeIds.has(edge.id) || incidentIds.has(edge.id)) };
    for (const edge of after.edges) if (nodeIds.has(edge.source) || nodeIds.has(edge.target)) throw new Error('Hook-transformed deletion removes a reconnection endpoint.');
    const afterView = view(after);
    const checkPlan = () => { check(); if (!equivalentSelection(view(after), afterView)) throw new Error('Intermediate deletion plan changed while awaiting approval.'); check(); };
    checkPlan();
    const selection = copyValue({ nodes: [...nodeIds].map(id => nodes.get(id)!), edges: [...edgeIds].map(id => edges.get(id)!) }, new WeakMap());
    const confirmed: unknown = await awaitHost(options.confirm(selection), options.signal, options.onLateError);
    if (confirmed === aborted || options.signal?.aborted) return 'cancelled';
    if (typeof confirmed !== 'boolean') throw new TypeError('Intermediate deletion confirmation must return a boolean.');
    if (!confirmed) return 'cancelled'; checkPlan();
    const decision = options.request(copyValue({ before, after }, new WeakMap())); checkPlan();
    if (options.signal?.aborted || decision === 'reject') return 'cancelled';
    if (decision === 'defer') return 'proposed';
    if (decision !== 'accept') throw new TypeError('Invalid intermediate deletion decision.');
    let called = false; let closed = false; let actual: ReturnType<NonNullable<typeof prepared.commitPathEdit>> | undefined;
    const operation = () => { if (closed || called) throw new Error('Intermediate transaction must execute exactly once synchronously.'); called = true; actual = prepared.commitPathEdit!(after, options.commitMode ?? 'accepted', () => !options.signal?.aborted); return actual; };
    try {
      const result = options.transact ? options.transact(operation) : operation();
      if (!called || result !== actual || !result) throw new Error('Invalid intermediate transaction result.');
      if (options.signal?.aborted) { if (unchanged()) return 'cancelled'; throw new Error('Intermediate deletion was cancelled after host changes; host changes were not rolled back.'); }
      return result.status;
    } catch (error) {
      if (options.signal?.aborted) { if (unchanged()) return 'cancelled'; throw new Error('Intermediate deletion was cancelled after host changes; host changes were not rolled back.', { cause: error }); }
      throw error;
    } finally { closed = true; }
  } finally { stop(); }
}
