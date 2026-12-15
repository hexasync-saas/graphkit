import { connectionValidationAccepted } from './connection-validation.js';
import { resolveWorkflowConnection, type WorkflowConnection, type WorkflowConnectionHandle, type WorkflowConnectionValidation } from './connection.js';
import type { Point } from './routing/index.js';
import { snapshotWorkflowEventData } from './graph-value.js';

export interface WorkflowReconnect { readonly edgeId: string; readonly endpoint: 'source' | 'target' }
/** The host supplies the actual event and, for reconnection, an immutable edge snapshot. */
export interface WorkflowConnectionSessionMetadata {
  readonly nativeEvent?: Event | null;
  /** @internal Touch compatibility preserves the original start event. */
  readonly sourceTouch?: boolean;
  /** @internal Identifies the gesture across synchronous callbacks. */
  readonly internalToken?: symbol;
  readonly instance?: symbol;
  readonly originalEdge?: unknown;
}
export type WorkflowConnectionCommit = 'committed' | 'proposed' | 'cancelled';
export interface WorkflowConnectionSessionState {
  readonly input: 'pointer' | 'click';
  readonly start: WorkflowConnectionHandle;
  readonly origin: Point;
  readonly pointer: Point;
  readonly target: WorkflowConnectionHandle | null;
  readonly connection: WorkflowConnection | null;
  readonly started: boolean;
  readonly reconnect?: WorkflowReconnect;
  /** Null means no target has been validated. Independent of the host commit outcome. */
  readonly isValid?: boolean | null;
  readonly instance?: symbol;
  readonly originalEdge?: unknown;
}
export type WorkflowConnectionSessionEvent = {
  readonly type: 'connectStart' | 'reconnectStart' | 'connectionProgress' | 'connect' | 'reconnect' | 'connectEnd' | 'reconnectEnd' | 'clickConnectStart' | 'clickConnectEnd';
  readonly state: WorkflowConnectionSessionState;
  readonly nativeEvent?: Event | null;
  readonly instance?: symbol;
  readonly originalEdge?: unknown;
  readonly isValid?: boolean | null;
  readonly outcome?: WorkflowConnectionCommit | 'invalid' | 'cancelled' | 'error';
};
export interface WorkflowConnectionSessionOptions extends WorkflowConnectionValidation {
  /** Pointer movement in screen pixels required to start. */
  dragThreshold?: number;
  /** The host applies or proposes the change and reports its actual outcome. */
  onCommit(connection: Readonly<WorkflowConnection>, reconnect?: Readonly<WorkflowReconnect>): WorkflowConnectionCommit;
}
export interface WorkflowConnectionSession {
  beginPointer(start: WorkflowConnectionHandle, point: Point, reconnect?: WorkflowReconnect, metadata?: WorkflowConnectionSessionMetadata): boolean;
  movePointer(point: Point, target?: WorkflowConnectionHandle | null, metadata?: WorkflowConnectionSessionMetadata): void;
  endPointer(point: Point, target?: WorkflowConnectionHandle | null, metadata?: WorkflowConnectionSessionMetadata): void;
  /** @internal Finish with the last validated pointer target. */
  endPointerCached(metadata?: WorkflowConnectionSessionMetadata): void;
  beginClick(start: WorkflowConnectionHandle, point: Point, reconnect?: WorkflowReconnect, metadata?: WorkflowConnectionSessionMetadata): boolean;
  click(handle: WorkflowConnectionHandle, point: Point, metadata?: WorkflowConnectionSessionMetadata): void;
  cancel(metadata?: WorkflowConnectionSessionMetadata): void;
  /** End the active gesture after a host-side asynchronous failure. */
  fail(metadata?: WorkflowConnectionSessionMetadata): void;
  getState(): WorkflowConnectionSessionState | null;
  /** @internal Identifies the current gesture without exposing its mutable state. */
  getGestureToken(): symbol | undefined;
  subscribe(listener: (event: WorkflowConnectionSessionEvent) => void): () => void;
  dispose(): void;
}

/** Host owns hit testing, pointer capture and auto-pan. One session tracks at most one active gesture. */
export function createWorkflowConnectionSession(options: WorkflowConnectionSessionOptions): WorkflowConnectionSession {
  const threshold = options.dragThreshold ?? 1;
  if (!Number.isFinite(threshold) || threshold < 0 || typeof options.onCommit !== 'function') throw new TypeError('A nonnegative threshold and commit callback are required.');
  let state: WorkflowConnectionSessionState | null = null;
  let disposed = false; let sourceTouchStartEvent: Event | null | undefined; let gestureToken: symbol | undefined;
  const listeners = new Set<(event: WorkflowConnectionSessionEvent) => void>();
  const ensureActive = () => { if (disposed) throw new Error('Connection session is disposed.'); };
  const pointCopy = (point: Point) => {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Invalid pointer position.');
    return { x: point.x, y: point.y };
  };
  const resolve = (start: WorkflowConnectionHandle, end: WorkflowConnectionHandle, input: 'pointer' | 'click', reconnect?: WorkflowReconnect) => {
    const connection = resolveWorkflowConnection(start, end, { mode: options.mode });
    if (!connection) return null;
    // Reconnection fixes the opposite endpoint even when loose handles have the same kind.
    const oriented = reconnect ? (reconnect.endpoint === 'source'
      ? { source: end.nodeId, sourceHandle: end.id, target: start.nodeId, targetHandle: start.id }
      : { source: start.nodeId, sourceHandle: start.id, target: end.nodeId, targetHandle: end.id }) : connection;
    const validate = (input === 'pointer' ? start.validate : end.validate) ?? options.validate;
    return connectionValidationAccepted(validate?.(Object.freeze({ ...oriented }))) ? oriented : null;
  };
  // Copy each delivery independently, including mutable collections and cycles.
  const copyEdge = snapshotWorkflowEventData;
  const clone = (value: WorkflowConnectionSessionState): WorkflowConnectionSessionState => ({ ...value, ...(value.originalEdge !== undefined && { originalEdge: copyEdge(value.originalEdge) }), start: { ...value.start }, origin: { ...value.origin }, pointer: { ...value.pointer }, target: value.target && { ...value.target }, connection: value.connection && { ...value.connection }, ...(value.reconnect && { reconnect: { ...value.reconnect } }) });
  const throwFailures = (failures: unknown[], message: string) => {
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, message);
  };
  const emit = (type: WorkflowConnectionSessionEvent['type'], snapshot: WorkflowConnectionSessionState, outcome?: WorkflowConnectionSessionEvent['outcome'], nativeEvent?: Event | null) => {
    const failures: unknown[] = [];
    for (const listener of [...listeners]) if (!disposed && listeners.has(listener)) {
      try { const detached = clone(snapshot); listener({ type, state: detached, nativeEvent: nativeEvent ?? null, isValid: snapshot.isValid ?? null, ...(snapshot.instance !== undefined && { instance: snapshot.instance }), ...(detached.originalEdge !== undefined && { originalEdge: detached.originalEdge }), ...(outcome && { outcome }) }); } catch (error) { failures.push(error); }
    }
    throwFailures(failures, 'Connection subscribers failed.');
  };
  const emitEnd = (snapshot: WorkflowConnectionSessionState, outcome: WorkflowConnectionSessionEvent['outcome'], nativeEvent?: Event | null) => {
    if (snapshot.input !== 'click' && !snapshot.started) return;
    const failures: unknown[] = [];
    try { emit(snapshot.input === 'click' ? 'clickConnectEnd' : 'connectEnd', snapshot, outcome, nativeEvent); } catch (error) { failures.push(error); }
    if (snapshot.reconnect && !disposed) try { emit('reconnectEnd', snapshot, outcome, nativeEvent); } catch (error) { failures.push(error); }
    throwFailures(failures, 'Connection end notifications failed.');
  };
  // End only the failing gesture; a callback may already have cancelled it and begun another.
  const failCurrent = (expected: WorkflowConnectionSessionState, snapshot: WorkflowConnectionSessionState, failure: unknown, nativeEvent?: Event | null): never => {
    if (state === expected) {
      state = null; sourceTouchStartEvent = undefined; gestureToken = undefined;
      try { if (!disposed) emitEnd(snapshot, 'error', nativeEvent); }
      catch (endError) { throw new AggregateError([failure, endError], 'Connection gesture and cleanup both failed.'); }
    }
    throw failure;
  };
  const finish = (snapshot: WorkflowConnectionSessionState, nativeEvent?: Event | null) => {
    // Clear before callbacks so a host can safely start a later gesture reentrantly.
    state = null; sourceTouchStartEvent = undefined; gestureToken = undefined;
    let outcome: WorkflowConnectionSessionEvent['outcome'] = 'invalid';
    let failure: unknown; let failed = false;
    try {
      if (snapshot.connection) {
        const result = options.onCommit(Object.freeze({ ...snapshot.connection }), snapshot.reconnect && Object.freeze({ ...snapshot.reconnect }));
        if (result !== 'committed' && result !== 'proposed' && result !== 'cancelled') throw new TypeError('Connection commit must report committed, proposed or cancelled.');
        outcome = result;
        if (result !== 'cancelled' && !disposed) emit(snapshot.reconnect ? 'reconnect' : 'connect', snapshot, result, nativeEvent);
      }
    } catch (error) { outcome = 'error'; failure = error; failed = true; }
    try { if (!disposed) emitEnd(snapshot, outcome, nativeEvent); } catch (error) { if (failed) failure = new AggregateError([failure, error], 'Connection commit and cleanup both failed.'); else { failure = error; failed = true; } }
    if (failed) throw failure;
  };
  const begin = (input: 'pointer' | 'click', start: WorkflowConnectionHandle, point: Point, reconnect?: WorkflowReconnect, metadata?: WorkflowConnectionSessionMetadata) => {
    ensureActive();
    if (state) throw new Error('A connection gesture is already active.');
    const origin = pointCopy(point);
    if (!start.nodeId || start.canStart === false) return false;
    if (reconnect && (!reconnect.edgeId || !['source', 'target'].includes(reconnect.endpoint))) throw new TypeError('Invalid reconnection identity.');
    const next: WorkflowConnectionSessionState = { input, start: { ...start }, origin, pointer: { ...origin }, target: null, connection: null, started: input === 'click' || threshold === 0, isValid: null, ...(metadata?.instance !== undefined && { instance: metadata.instance }), ...(reconnect && metadata?.originalEdge !== undefined && { originalEdge: copyEdge(metadata.originalEdge) }), ...(reconnect && { reconnect: { ...reconnect } }) };
    state = next; gestureToken = metadata?.internalToken; sourceTouchStartEvent = input === 'pointer' && metadata?.sourceTouch ? metadata.nativeEvent ?? null : undefined;
    try {
      if (input === 'click') { emit('clickConnectStart', next, undefined, metadata?.nativeEvent); if (state === next && next.reconnect && !disposed) emit('reconnectStart', next, undefined, metadata?.nativeEvent); }
      else if (next.started) { emit('connectStart', next, undefined, metadata?.nativeEvent); if (state === next && next.reconnect && !disposed) emit('reconnectStart', next, undefined, metadata?.nativeEvent); }
    } catch (error) { failCurrent(next, next, error, metadata?.nativeEvent); }
    return true;
  };
  const progress = (point: Point, target?: WorkflowConnectionHandle | null, metadata?: WorkflowConnectionSessionMetadata) => {
    ensureActive();
    if (!state) throw new Error('No connection is active.');
    const old = state; const pointer = pointCopy(point);
    let started = old.started;
    if (!started && Math.hypot(pointer.x - old.origin.x, pointer.y - old.origin.y) > threshold) started = true;
    let next: WorkflowConnectionSessionState = { ...old, pointer, target: target ? { ...target } : null, connection: null, started, isValid: null };
    state = next;
    try {
      if (started && !old.started) { emit('connectStart', next, undefined, sourceTouchStartEvent === undefined ? metadata?.nativeEvent : sourceTouchStartEvent); if (state !== next || disposed) return; if (next.reconnect) emit('reconnectStart', next, undefined, sourceTouchStartEvent === undefined ? metadata?.nativeEvent : sourceTouchStartEvent); }
      if (state !== next || disposed || !started) return;
      const resolved = target ? resolve(next.start, target, next.input, next.reconnect) : null;
      const connection = old.input === 'click' && resolved?.source === resolved?.target ? null : resolved;
      if (state !== next || disposed) return;
      next = { ...next, connection, isValid: target ? resolved !== null : null }; state = next;
      emit('connectionProgress', next, undefined, metadata?.nativeEvent);
    } catch (error) { failCurrent(next, next, error, metadata?.nativeEvent); }
  };
  return {
    beginPointer: (start, point, reconnect, metadata) => begin('pointer', start, point, reconnect, metadata),
    beginClick: (start, point, reconnect, metadata) => begin('click', start, point, reconnect, metadata),
    movePointer: progress,
    endPointer(point, target, metadata) {
      ensureActive();
      if (!state || state.input !== 'pointer') throw new Error('No pointer connection is active.');
      const old = state; const pointer = pointCopy(point);
      try {
        const connection = old.started && target ? resolve(old.start, target, 'pointer', old.reconnect) : null;
        if (state !== old || disposed) return;
        const next = { ...old, pointer, target: target ? { ...target } : null, connection, isValid: old.started && target ? connection !== null : null };
        finish(next, metadata?.nativeEvent);
      } catch (error) { failCurrent(old, { ...old, pointer, target: target ? { ...target } : null, connection: null, isValid: null }, error, metadata?.nativeEvent); }
    },
    endPointerCached(metadata) {
      ensureActive();
      if (!state || state.input !== 'pointer') throw new Error('No pointer connection is active.');
      finish(state, metadata?.nativeEvent);
    },
    click(handle, point, metadata) {
      ensureActive();
      if (!state) { begin('click', handle, point, undefined, metadata); return; }
      if (state.input !== 'click') throw new Error('A pointer connection is active.');
      const old = state; const pointer = pointCopy(point);
      if (handle.canEnd === false) return;
      try {
        const resolved = resolve(old.start, handle, 'click', old.reconnect);
        if (state !== old || disposed) return;
        // Vue Flow click-to-connect rejects a same-node connection; pointer connections may form loops.
        const connection = resolved && resolved.source !== resolved.target ? resolved : null;
        finish({ ...old, pointer, target: { ...handle }, connection, isValid: resolved !== null }, metadata?.nativeEvent);
      } catch (error) { failCurrent(old, { ...old, pointer, target: { ...handle }, connection: null, isValid: null }, error, metadata?.nativeEvent); }
    },
    cancel(metadata) { ensureActive(); if (!state) return; const old = state; state = null; sourceTouchStartEvent = undefined; gestureToken = undefined; emitEnd(old, 'cancelled', metadata?.nativeEvent); },
    fail(metadata) { ensureActive(); if (!state) return; const old = state; state = null; sourceTouchStartEvent = undefined; gestureToken = undefined; emitEnd(old, 'error', metadata?.nativeEvent); },
    getState: () => state && clone(state),
    getGestureToken: () => gestureToken,
    subscribe(listener) { ensureActive(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    dispose() { if (disposed) return; disposed = true; state = null; sourceTouchStartEvent = undefined; gestureToken = undefined; listeners.clear(); },
  };
}
