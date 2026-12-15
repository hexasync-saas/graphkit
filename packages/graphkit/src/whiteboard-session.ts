import type { WhiteboardAnnotationStyle } from './whiteboard-style.js';

export type WhiteboardTool = 'select' | 'lasso' | 'erase' | 'freehand' | 'rectangle';
export type WhiteboardGestureTool = Exclude<WhiteboardTool, 'select'>;
export type WhiteboardOutcome = 'committed' | 'partial' | 'proposed' | 'cancelled';
export interface WhiteboardPoint { x: number; y: number }
export interface WhiteboardGesture { tool: WhiteboardGestureTool; points: WhiteboardPoint[]; additive: boolean }
export interface WhiteboardSessionEvent { type: 'start' | 'progress' | 'end' | 'cancel'; tool: WhiteboardGestureTool; point: WhiteboardPoint; additive: boolean; outcome?: WhiteboardOutcome | 'error' }
export interface WhiteboardSession {
  getTool(): WhiteboardTool;
  setTool(tool: WhiteboardTool): void;
  begin(point: WhiteboardPoint, options?: { additive?: boolean }): boolean;
  move(point: WhiteboardPoint): void;
  end(point?: WhiteboardPoint): Promise<WhiteboardOutcome>;
  cancel(): void;
  getState(): WhiteboardGesture | null;
  /** Detached style captured by a graph-backed whiteboard at gesture start, when available. */
  getAnnotationStyle?(): WhiteboardAnnotationStyle | undefined;
  subscribe(listener: (event: WhiteboardSessionEvent) => void): () => void;
  dispose(): void;
}

/** Host owns pointer capture, coordinate conversion, hit testing and graph commits.
 * onCommit must check signal.aborted after asynchronous confirmation and immediately
 * before mutating host state. Each callback is one complete gesture transaction. Cancellation
 * resolves end() immediately; host side effects already started cannot be rolled back. Unexpected
 * late errors are sent to onLateError while alive, or surfaced asynchronously when unavailable.
 */
export function createWorkflowWhiteboardSession(options: { onCommit: (gesture: WhiteboardGesture, signal: AbortSignal) => WhiteboardOutcome | Promise<WhiteboardOutcome>; onLateError?: (error: unknown) => void }): WhiteboardSession {
  if (!options || typeof options.onCommit !== 'function' || (options.onLateError !== undefined && typeof options.onLateError !== 'function')) throw new TypeError('A whiteboard commit callback is required.');
  const tools: readonly WhiteboardTool[] = ['select', 'lasso', 'erase', 'freehand', 'rectangle'];
  const listeners = new Set<(event: WhiteboardSessionEvent) => void>();
  let tool: WhiteboardTool = 'select';
  let active: WhiteboardGesture | null = null;
  let pending: { gesture: WhiteboardGesture; controller: AbortController } | null = null;
  let disposed = false;
  const ensure = () => { if (disposed) throw new Error('Whiteboard session is disposed.'); };
  const copyPoint = (point: WhiteboardPoint): WhiteboardPoint => {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Whiteboard coordinates must be finite.');
    return { x: point.x, y: point.y };
  };
  const clone = (gesture: WhiteboardGesture): WhiteboardGesture => ({ tool: gesture.tool, points: gesture.points.map(copyPoint), additive: gesture.additive });
  const emit = (type: WhiteboardSessionEvent['type'], gesture: WhiteboardGesture, outcome?: WhiteboardSessionEvent['outcome']) => {
    const point = gesture.points[gesture.points.length - 1]!;
    const failures: unknown[] = [];
    for (const listener of [...listeners]) if (!disposed && listeners.has(listener)) {
      if ((type === 'start' || type === 'progress') && active !== gesture) break;
      try { listener({ type, tool: gesture.tool, point: { ...point }, additive: gesture.additive, ...(outcome ? { outcome } : {}) }); }
      catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Whiteboard subscribers failed.');
  };
  const cancel = () => {
    const previous = active; const finishing = pending;
    active = null; pending = null; finishing?.controller.abort();
    let failure: unknown; let failed = false;
    if (previous) try { emit('cancel', previous, 'cancelled'); } catch (error) { failed = true; failure = error; }
    if (finishing) try { emit('cancel', finishing.gesture, 'cancelled'); } catch (error) { if (failed) failure = new AggregateError([failure, error], 'Whiteboard cancellation failed.'); else { failed = true; failure = error; } }
    if (failed) throw failure;
  };
  const finish = (finished: NonNullable<typeof pending>, result: unknown, failure?: { error: unknown }): WhiteboardOutcome => {
    if (pending !== finished || disposed) return 'cancelled';
    pending = null;
    let error = failure?.error; let failed = !!failure;
    if (!failed && result !== 'committed' && result !== 'partial' && result !== 'proposed' && result !== 'cancelled') { failed = true; error = new TypeError('Invalid whiteboard commit outcome.'); }
    try { emit('end', finished.gesture, failed ? 'error' : result as WhiteboardOutcome); }
    catch (notificationError) { error = failed ? new AggregateError([error, notificationError], 'Whiteboard commit and notification failed.') : notificationError; failed = true; }
    if (failed) throw error;
    return result as WhiteboardOutcome;
  };
  const reportLate = (error: unknown, signal: AbortSignal) => {
    if (error === signal.reason || (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')) return;
    if (!disposed && options.onLateError) { try { options.onLateError(error); } catch (failure) { queueMicrotask(() => { throw failure; }); } }
    else queueMicrotask(() => { throw error; });
  };
  const session: WhiteboardSession = {
    getTool() { ensure(); return tool; },
    setTool(next) { ensure(); if (!tools.includes(next)) throw new TypeError('Unknown whiteboard tool.'); if (next !== tool) { tool = next; cancel(); } },
    begin(point, settings = {}) {
      ensure(); const initial = copyPoint(point); if (tool === 'select') return false;
      if (active) throw new Error('A whiteboard gesture is already active.');
      if (pending) { cancel(); ensure(); if (active) throw new Error('A whiteboard gesture is already active.'); if ((tool as WhiteboardTool) === 'select') return false; }
      const gesture: WhiteboardGesture = { tool, points: [initial], additive: !!settings.additive }; active = gesture;
      try { emit('start', gesture); } catch (error) {
        try { if (active === gesture) cancel(); }
        catch (cleanup) { throw new AggregateError([error, cleanup], 'Whiteboard start and cleanup failed.'); }
        throw error;
      }
      return active === gesture;
    },
    move(point) {
      ensure(); const next = copyPoint(point); if (!active) throw new Error('No whiteboard gesture is active.');
      const gesture = active; const previous = gesture.points[gesture.points.length - 1]!;
      if (previous.x === next.x && previous.y === next.y) return;
      if (gesture.tool === 'rectangle' && gesture.points.length > 1) gesture.points[1] = next; else gesture.points.push(next);
      try { emit('progress', gesture); } catch (error) { try { if (active === gesture) cancel(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Whiteboard progress and cleanup failed.'); } throw error; }
    },
    end(point) {
      ensure(); if (!active) throw new Error('No whiteboard gesture is active.');
      const gesture = active;
      if (point) session.move(point);
      // Progress listeners can cancel the old gesture and begin another one.
      // That replacement must not be committed by the old end operation.
      if (active !== gesture) return Promise.resolve('cancelled');
      active = null;
      const finished = { gesture, controller: new AbortController() }; pending = finished;
      let result: WhiteboardOutcome | Promise<WhiteboardOutcome>;
      try { result = options.onCommit(clone(gesture), finished.controller.signal); }
      catch (error) {
        if (pending !== finished || disposed) { queueMicrotask(() => reportLate(error, finished.controller.signal)); return Promise.resolve('cancelled'); }
        try { return Promise.resolve(finish(finished, undefined, { error })); } catch (failure) { return Promise.reject(failure); }
      }
      if (typeof result === 'string') {
        try { return Promise.resolve(finish(finished, result)); } catch (error) { return Promise.reject(error); }
      }
      return new Promise<WhiteboardOutcome>((resolve, reject) => {
        const signal = finished.controller.signal; let settled = false;
        const cleanup = () => signal.removeEventListener('abort', abort);
        const abort = () => { if (settled) return; settled = true; cleanup(); resolve('cancelled'); };
        signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
        Promise.resolve(result).then(value => {
          if (settled) return; settled = true; cleanup();
          try { resolve(finish(finished, value)); } catch (error) { reject(error); }
        }, error => {
          if (settled) {
            reportLate(error, signal);
            return;
          }
          settled = true; cleanup(); try { resolve(finish(finished, undefined, { error })); } catch (failure) { reject(failure); }
        });
      });
    },
    cancel() { ensure(); cancel(); },
    getState() { ensure(); return active && clone(active); },
    subscribe(listener) { ensure(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    dispose() { if (disposed) return; try { cancel(); } finally { disposed = true; listeners.clear(); } },
  };
  return session;
}
