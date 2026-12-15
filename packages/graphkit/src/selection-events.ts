import { createGraphState, type GraphStateEdge, type GraphStateNode, type GraphStateSnapshot } from './graph-state.js';

export type WorkflowSelectionGestureKind = 'box' | 'drag';
export type WorkflowSelectionOutcome = 'committed' | 'proposed' | 'cancelled';
export interface WorkflowSelectionGestureEvent<N extends GraphStateNode, E extends GraphStateEdge> {
  readonly kind: WorkflowSelectionGestureKind;
  readonly phase: 'start' | 'progress' | 'end' | 'cancel';
  /** The host's current committed selection; it is never inferred from a proposal. */
  readonly selection: GraphStateSnapshot<N, E>;
  /** Optional proposed result, including in controlled mode before host synchronization. */
  readonly proposal?: GraphStateSnapshot<N, E>;
  readonly nativeEvent: Event | null;
  readonly outcome?: WorkflowSelectionOutcome;
}
export interface WorkflowSelectionGesturePublisher<N extends GraphStateNode, E extends GraphStateEdge> {
  subscribe(listener: (event: WorkflowSelectionGestureEvent<N, E>) => void): () => void;
  /** A reentrant queued event can be observed by a listener added before the queue drains. */
  canSkipUnobservedProgress(): boolean;
  start(kind: WorkflowSelectionGestureKind, selection: GraphStateSnapshot<N, E>, nativeEvent: Event | null): symbol | undefined;
  progress(token: symbol, selection: GraphStateSnapshot<N, E>, nativeEvent: Event | null, proposal?: GraphStateSnapshot<N, E>): boolean;
  end(token: symbol, selection: GraphStateSnapshot<N, E>, outcome: WorkflowSelectionOutcome, nativeEvent: Event | null, proposal?: GraphStateSnapshot<N, E>): boolean;
  destroy(): void;
}

/**
 * Publish host-supplied selection gesture states. The host decides thresholds, proposals and
 * commit outcome. A stale token cannot finish a newer gesture; queued notifications stay ordered
 * across reentrant listeners. Plain graph data is detached per listener using graph-state's copy
 * contract; opaque host objects and the native event retain their original identities.
 */
export function createWorkflowSelectionGesturePublisher<N extends GraphStateNode, E extends GraphStateEdge>(): WorkflowSelectionGesturePublisher<N, E> {
  const listeners = new Set<(event: WorkflowSelectionGestureEvent<N, E>) => void>();
  let destroyed = false; let active: { token: symbol; kind: WorkflowSelectionGestureKind } | undefined;
  let delivering = false; const queue: (WorkflowSelectionGestureEvent<N, E> | undefined)[] = [];
  const copy = (selection: GraphStateSnapshot<N, E>): GraphStateSnapshot<N, E> => {
    const state = createGraphState<N, E>(selection);
    try { return state.getSnapshot(); } finally { state.destroy(); }
  };
  const detach = (event: WorkflowSelectionGestureEvent<N, E>): WorkflowSelectionGestureEvent<N, E> => ({ ...event, selection: copy(event.selection), ...(event.proposal ? { proposal: copy(event.proposal) } : {}) });
  const publish = (event: WorkflowSelectionGestureEvent<N, E>) => {
    queue.push(detach(event)); if (delivering) return;
    delivering = true; const failures: unknown[] = [];
    try {
      for (let index = 0; index < queue.length && !destroyed; index++) {
        const current = queue[index]!; queue[index] = undefined;
        for (const listener of [...listeners]) if (!destroyed && listeners.has(listener)) {
          try { listener(detach(current)); } catch (error) { failures.push(error); }
        }
      }
    } finally { queue.length = 0; delivering = false; }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Selection gesture listeners failed.');
  };
  const failCurrent = (token: symbol, selection: GraphStateSnapshot<N, E>, nativeEvent: Event | null, failure: unknown): never => {
    if (!destroyed && active?.token === token) {
      const { kind } = active; active = undefined;
      try { publish({ kind, phase: 'cancel', selection, nativeEvent, outcome: 'cancelled' }); }
      catch (endError) { throw new AggregateError([failure, endError], 'Selection gesture and cancellation failed.'); }
    }
    throw failure;
  };
  return {
    subscribe(listener) { if (destroyed) throw new Error('Selection publisher is disposed.'); listeners.add(listener); return () => { listeners.delete(listener); }; },
    canSkipUnobservedProgress: () => !destroyed && !delivering && listeners.size === 0,
    start(kind, selection, nativeEvent) {
      if (destroyed) throw new Error('Selection publisher is disposed.');
      if (kind !== 'box' && kind !== 'drag') throw new TypeError('Invalid selection gesture kind.');
      if (active) throw new Error('A selection gesture is already active.');
      const token = Symbol('selection-gesture'); active = { token, kind };
      try { publish({ kind, phase: 'start', selection, nativeEvent }); }
      catch (error) { failCurrent(token, selection, nativeEvent, error); }
      return !destroyed && active?.token === token ? token : undefined;
    },
    progress(token, selection, nativeEvent, proposal) {
      if (destroyed || active?.token !== token) return false;
      try { publish({ kind: active.kind, phase: 'progress', selection, nativeEvent, ...(proposal ? { proposal } : {}) }); }
      catch (error) { failCurrent(token, selection, nativeEvent, error); }
      return !destroyed;
    },
    end(token, selection, outcome, nativeEvent, proposal) {
      if (destroyed || active?.token !== token) return false;
      if (!['committed', 'proposed', 'cancelled'].includes(outcome)) throw new TypeError('Invalid selection outcome.');
      const { kind } = active; active = undefined;
      publish({ kind, phase: outcome === 'cancelled' ? 'cancel' : 'end', selection, nativeEvent, outcome, ...(proposal ? { proposal } : {}) }); return !destroyed;
    },
    destroy() { if (destroyed) return; destroyed = true; active = undefined; listeners.clear(); queue.length = 0; },
  };
}
