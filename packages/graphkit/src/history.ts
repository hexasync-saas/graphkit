import { createGraphState, equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot } from './graph-state.js';
import { copyValue } from './graph-value.js';

export type WorkflowHistoryDecision = 'accept' | 'reject' | 'defer';
export type WorkflowHistoryOutcome = 'committed' | 'cancelled' | 'proposed' | 'empty';
export interface WorkflowHistoryRequest<N extends GraphStateNode, E extends GraphStateEdge> {
  direction: 'undo' | 'redo';
  /** Pass this opaque token as GraphState.sync's source when accepting a deferred request. */
  proposalId: symbol;
  before: GraphStateSnapshot<N, E>;
  after: GraphStateSnapshot<N, E>;
}
interface Entry<N extends GraphStateNode, E extends GraphStateEdge> { before: GraphStateSnapshot<N, E>; after: GraphStateSnapshot<N, E>; beforeRuntime?: Set<string>; afterRuntime?: Set<string> }
export interface WorkflowHistory<N extends GraphStateNode, E extends GraphStateEdge> {
  begin(): void;
  commit(): boolean;
  cancel(): void;
  undo(request: (request: WorkflowHistoryRequest<N, E>) => WorkflowHistoryDecision): WorkflowHistoryOutcome;
  redo(request: (request: WorkflowHistoryRequest<N, E>) => WorkflowHistoryDecision): WorkflowHistoryOutcome;
  /** Cancel a still-pending deferred proposal; stale tokens return false. */
  cancelPending(proposalId: symbol): boolean;
  getStatus(): { canUndo: boolean; canRedo: boolean; recording: boolean };
  clear(): void;
  dispose(): void;
}

/**
 * Host opens a transaction around a single gesture and commits only after the graph
 * has actually changed. Changes between begin/commit belong to that gesture; the
 * host must cancel it if an unrelated external update interrupts the gesture.
 * Outside a transaction, external changes invalidate history to avoid stale writes.
 * Opaque host objects retain graph-state's reference semantics.
 */
export function createWorkflowHistory<N extends GraphStateNode, E extends GraphStateEdge>(state: GraphState<N, E>, options?: { measurementSource?: symbol }): WorkflowHistory<N, E> {
  const copy = (snapshot: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> => {
    const temp = createGraphState(snapshot);
    try { return temp.getSnapshot(); } finally { temp.destroy(); }
  };
  // Selection is transient UI state, not an editable graph transaction. Ignore it
  // for stale checks and carry the live selection onto records that still exist.
  const withoutSelection = (snapshot: GraphStateSnapshot<N, E>, omitMeasurements = false) => {
    const strip = <T extends { id: string }>(item: T) => {
      const { selected: _selected, ...rest } = item as T & { selected?: unknown };
      return rest;
    };
    return { nodes: snapshot.nodes.map(item => { const node = strip(item) as typeof item & { measured?: unknown }; if (omitMeasurements) delete node.measured; return node; }), edges: snapshot.edges.map(strip) };
  };
  const sameGraph = (a: GraphStateSnapshot<N, E>, b: GraphStateSnapshot<N, E>) => equivalentSelection(withoutSelection(a), withoutSelection(b));
  const measurements = new Map<string, unknown>();
  const intrinsic = (item: N) => { const { measured: _measured, selected: _selected, position: _position, ...rest } = item as N & { measured?: unknown; selected?: unknown; position?: unknown }; return rest; };
  const sameLiveGraph = (actual: GraphStateSnapshot<N, E>, expected: GraphStateSnapshot<N, E>) => {
    if (!options?.measurementSource) return sameGraph(actual, expected);
    const normalized = withoutSelection(actual); const reference = withoutSelection(expected); const byId = new Map(reference.nodes.map(item => [item.id, item]));
    for (const node of normalized.nodes) { const prior = byId.get(node.id) as (typeof node & { measured?: unknown }) | undefined; const value = node as typeof node & { measured?: unknown }; if (!prior || !measurements.has(node.id) || !equivalentSelection(value.measured, measurements.get(node.id))) continue; if (Object.hasOwn(prior, 'measured')) value.measured = prior.measured; else delete value.measured; }
    return equivalentSelection(normalized, reference);
  };
  const preserveSelection = (target: GraphStateSnapshot<N, E>, current: GraphStateSnapshot<N, E>, runtime?: ReadonlySet<string>): GraphStateSnapshot<N, E> => {
    const merge = <T extends { id: string }>(records: T[], live: T[]): T[] => {
      const byId = new Map(live.map(item => [item.id, item]));
      return records.map(item => {
        const result = { ...item } as T & { selected?: boolean };
        const existing = byId.get(item.id) as (T & { selected?: boolean }) | undefined;
        if (existing && Object.prototype.hasOwnProperty.call(existing, 'selected')) result.selected = existing.selected;
        else delete result.selected;
        return result;
      });
    };
    const nodes = merge(target.nodes, current.nodes);
    if (options?.measurementSource) {
      const live = new Map(current.nodes.map(item => [item.id, item]));
      for (let i = 0; i < nodes.length; i++) {
        const item = nodes[i] as N & { measured?: unknown }; const existing = live.get(item.id) as (N & { measured?: unknown }) | undefined;
        if (!runtime?.has(item.id)) continue;
        if (existing && equivalentSelection(intrinsic(item), intrinsic(existing))) { if (measurements.has(item.id) && equivalentSelection(existing.measured, measurements.get(item.id))) item.measured = existing.measured; }
        else delete item.measured;
      }
    }
    return { nodes, edges: merge(target.edges, current.edges) };
  };
  const undoStack: Entry<N, E>[] = [];
  const redoStack: Entry<N, E>[] = [];
  let start: GraphStateSnapshot<N, E> | undefined; let startMeasurements: Map<string, unknown> | undefined; let transactionMeasurements = new Map<string, unknown>(); let authoredMeasurements = new Set<string>(); let authoredValues = new Map<string, { present: boolean; value: unknown }>();
  const expectedEvents: Entry<N, E>[] = [];
  let unexpected = false;
  let busy = false;
  let disposed = false;
  let revision = 0;
  let measurementRevision = 0;
  let pending: { id: symbol; direction: 'undo' | 'redo'; entry: Entry<N, E>; before: GraphStateSnapshot<N, E>; after: GraphStateSnapshot<N, E> } | undefined;
  const ensure = () => { if (disposed) throw new Error('History has been disposed.'); };
  const reset = () => { undoStack.length = 0; redoStack.length = 0; pending = undefined; };
  const unsubscribe = state.subscribeChanges(event => {
    if (equivalentSelection(withoutSelection(event.before), withoutSelection(event.after))) return;
    if (options?.measurementSource && event.origin === 'mutation' && event.sources.length > 0 && event.sources.every(source => source === options.measurementSource) && equivalentSelection(withoutSelection(event.before, true), withoutSelection(event.after, true))) { measurementRevision++; for (const change of event.nodes.updated) { const item = change.after as N & { measured?: unknown }; if (Object.hasOwn(item, 'measured')) { const value = copyValue(item.measured, new WeakMap()); measurements.set(item.id, value); if (start) transactionMeasurements.set(item.id, value); } else { measurements.delete(item.id); if (start) transactionMeasurements.delete(item.id); } } pending = undefined; return; }
    if (options?.measurementSource) {
      if (start) {
        const authored = event.nodeMutations ? new Set(event.nodeMutations.filter(item => item.kind !== 'other').map(item => item.id)) : new Set([...event.nodes.added.map(item => item.id), ...event.nodes.removed.map(item => item.id), ...event.nodes.updated.map(item => item.after.id)]);
        if (authored.size) { const latest = new Map(event.after.nodes.map(item => [item.id, item])); for (const id of authored) { authoredMeasurements.add(id); transactionMeasurements.delete(id); const item = latest.get(id) as (N & { measured?: unknown }) | undefined; if (item) authoredValues.set(id, { present: Object.hasOwn(item, 'measured'), value: copyValue(item.measured, new WeakMap()) }); else authoredValues.delete(id); } }
      }
      for (const item of [...event.nodes.removed, ...event.nodes.added]) measurements.delete(item.id);
      for (const change of event.nodes.updated) { const before = change.before as N & { measured?: unknown }; const after = change.after as N & { measured?: unknown }; if (event.origin === 'sync' && start) authoredMeasurements.add(after.id); if (!equivalentSelection(before.measured, after.measured) || Object.hasOwn(before, 'measured') !== Object.hasOwn(after, 'measured')) { if (start) authoredValues.set(after.id, { present: Object.hasOwn(after, 'measured'), value: copyValue(after.measured, new WeakMap()) }); measurements.delete(after.id); } else if (!equivalentSelection(intrinsic(before), intrinsic(after))) measurements.delete(after.id); }
    }
    revision++;
    const proposal = pending;
    if (proposal) {
      pending = undefined;
      const source = proposal.direction === 'undo' ? undoStack : redoStack;
      const destination = proposal.direction === 'undo' ? redoStack : undoStack;
      if (event.origin === 'sync' && event.sources.includes(proposal.id) && source.at(-1) === proposal.entry && sameGraph(event.before, proposal.before) && sameGraph(event.after, proposal.after) && sameGraph(state.getSnapshot(), proposal.after)) {
        source.pop(); destination.push(proposal.entry); return;
      }
      reset(); return;
    }
    const expected = expectedEvents[0];
    if (expected && sameGraph(event.before, expected.before) && sameGraph(event.after, expected.after)) {
      expectedEvents.shift();
    } else if (busy) {
      unexpected = true;
      reset();
    } else if (!start) reset();
  });
  const travel = (direction: 'undo' | 'redo', request: (request: WorkflowHistoryRequest<N, E>) => WorkflowHistoryDecision): WorkflowHistoryOutcome => {
    ensure();
    if (busy || start) throw new Error('History transaction is already active.');
    pending = undefined;
    const source = direction === 'undo' ? undoStack : redoStack;
    const destination = direction === 'undo' ? redoStack : undoStack;
    const entry = source[source.length - 1];
    if (!entry) return 'empty';
    const current = state.getSnapshot();
    const before = direction === 'undo' ? entry.after : entry.before;
    const runtime = direction === 'undo' ? entry.beforeRuntime : entry.afterRuntime;
    let after = preserveSelection(direction === 'undo' ? entry.before : entry.after, current, runtime);
    if (!sameLiveGraph(current, before)) { reset(); throw new Error('Graph changed before history operation.'); }
    busy = true; unexpected = false;
    try {
      const expectedRevision = revision; const expectedMeasurementRevision = measurementRevision;
      const proposalId = Symbol(`workflow-history-${direction}`);
      const decision = request({ direction, proposalId, before: copy(current), after: copy(after) });
      if (measurementRevision !== expectedMeasurementRevision) throw new Error('Graph measurement changed during history operation.');
      if (revision !== expectedRevision || !sameLiveGraph(state.getSnapshot(), before)) {
        reset(); throw new Error('Graph changed during history operation.');
      }
      if (decision === 'reject') return 'cancelled';
      if (decision === 'defer') { pending = { id: proposalId, direction, entry, before: current, after }; return 'proposed'; }
      if (decision !== 'accept') throw new TypeError('Invalid history decision.');
      // The host may change selection while deciding; preserve the latest UI state.
      after = preserveSelection(direction === 'undo' ? entry.before : entry.after, state.getSnapshot(), runtime);
      const expected = { before: state.getSnapshot(), after };
      expectedEvents.push(expected);
      let failure: unknown;
      let failed = false;
      try { state.sync(after); } catch (error) { failure = error; failed = true; }
      const matches = !unexpected && sameGraph(state.getSnapshot(), after);
      if (matches) { if (runtime) for (const node of after.nodes) if (runtime.has(node.id) && !Object.hasOwn(node, 'measured')) measurements.set(node.id, undefined); source.pop(); destination.push(entry); } else if (unexpected || !sameLiveGraph(state.getSnapshot(), before)) reset();
      if (!matches) { const index = expectedEvents.indexOf(expected); if (index !== -1) expectedEvents.splice(index, 1); }
      if (failed) throw failure;
      if (!matches) throw new Error('Graph changed during history commit.');
      return 'committed';
    } finally { busy = false; }
  };
  return {
    begin() { ensure(); if (busy || start) throw new Error('History transaction is already active.'); pending = undefined; start = state.getSnapshot(); startMeasurements = new Map(measurements); transactionMeasurements = new Map(); authoredMeasurements = new Set(); authoredValues = new Map(); },
    commit() { ensure(); if (busy || !start) throw new Error('No active history transaction.'); const before = start; start = undefined; const liveAfter = state.getSnapshot(); const after = copy(liveAfter); for (const node of after.nodes) { const authored = authoredValues.get(node.id); if (!authored) continue; if (authored.present) (node as N & { measured?: unknown }).measured = authored.value; else delete (node as N & { measured?: unknown }).measured; } const runtime = (snapshot: GraphStateSnapshot<N, E>, values: ReadonlyMap<string, unknown>) => new Set(snapshot.nodes.filter(node => values.has(node.id) && equivalentSelection((node as N & { measured?: unknown }).measured, values.get(node.id))).map(node => node.id)); const beforeRuntime = runtime(before, startMeasurements ?? new Map()); const afterRuntime = runtime(after, measurements); for (const values of [startMeasurements ?? new Map(), transactionMeasurements]) for (const id of runtime(after, values)) if (!authoredMeasurements.has(id)) afterRuntime.add(id); for (const id of authoredValues.keys()) { beforeRuntime.delete(id); afterRuntime.delete(id); } startMeasurements = undefined; transactionMeasurements.clear(); const changed = authoredValues.size ? !sameGraph(before, after) : !sameLiveGraph(liveAfter, before); authoredValues.clear(); if (!changed) return false; undoStack.push({ before, after, beforeRuntime, afterRuntime }); redoStack.length = 0; return true; },
    cancel() { ensure(); if (busy || !start) throw new Error('No active history transaction.'); const before = start; start = undefined; startMeasurements = undefined; transactionMeasurements.clear(); authoredValues.clear(); if (!sameLiveGraph(state.getSnapshot(), before)) reset(); },
    undo: request => travel('undo', request),
    redo: request => travel('redo', request),
    cancelPending(proposalId) { ensure(); if (pending?.id !== proposalId) return false; pending = undefined; return true; },
    getStatus() { ensure(); return { canUndo: undoStack.length > 0, canRedo: redoStack.length > 0, recording: !!start }; },
    clear() { ensure(); if (busy || start) throw new Error('History transaction is already active.'); reset(); },
    dispose() { if (disposed) return; if (busy) throw new Error('History transaction is already active.'); disposed = true; unsubscribe(); reset(); expectedEvents.length = 0; measurements.clear(); start = undefined; startMeasurements = undefined; transactionMeasurements.clear(); authoredMeasurements.clear(); authoredValues.clear(); },
  };
}
