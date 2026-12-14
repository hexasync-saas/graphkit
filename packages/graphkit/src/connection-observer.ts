import type {
  WorkflowConnectionSession,
  WorkflowConnectionSessionEvent,
  WorkflowConnectionSessionState,
} from './connection-session.js';
import { equivalentSelection } from './graph-state.js';
import { snapshotWorkflowEventData } from './graph-value.js';
import type { Point } from './routing/index.js';

export interface WorkflowObservedConnection {
  readonly inProgress: boolean;
  readonly session: WorkflowConnectionSessionState | null;
  /** Current screen pointer converted by the host using the current viewport. */
  readonly to: Point | null;
}
export interface WorkflowConnectionObservation {
  readonly state: WorkflowObservedConnection;
  readonly nativeEvent: Event | null;
  readonly outcome?: WorkflowConnectionSessionEvent['outcome'];
}
export interface WorkflowConnectionObserverOptions {
  screenToFlow(point: Point): Point;
  /** The host provides a viewport subscription when conversion can change independently of the pointer. */
  subscribeViewport?: (listener: () => void) => () => void;
}
/** Observe an owned session; the host owns viewport conversion and session lifetime. */
export function observeWorkflowConnection(
  session: WorkflowConnectionSession,
  options: WorkflowConnectionObserverOptions,
) {
  if (
    !options ||
    typeof options.screenToFlow !== 'function' ||
    (options.subscribeViewport !== undefined &&
      typeof options.subscribeViewport !== 'function')
  )
    throw new TypeError('A screen-to-flow converter is required.');
  let destroyed = false;
  let version = 0;
  const listeners = new Set<(event: WorkflowConnectionObservation) => void>();
  const read = (): WorkflowObservedConnection => {
    const state = session.getState();
    if (!state?.started) return { inProgress: false, session: null, to: null };
    const to = options.screenToFlow({ ...state.pointer });
    if (!to || !Number.isFinite(to.x) || !Number.isFinite(to.y))
      throw new TypeError('Invalid flow coordinate.');
    return { inProgress: true, session: state, to: { x: to.x, y: to.y } };
  };
  let current = read();
  const update = (
    nativeEvent: Event | null,
    outcome?: WorkflowConnectionSessionEvent['outcome'],
    strict = false,
  ) => {
    if (destroyed) return;
    let next: WorkflowObservedConnection;
    try {
      next = read();
    } catch (error) {
      // An unmappable pointer (RangeError, e.g. a singular host transform) keeps the last observation; only an
      // explicit refresh reports it.
      if (!strict && error instanceof RangeError) return;
      throw error;
    }
    if (equivalentSelection(next, current)) return;
    current = next;
    const revision = ++version;
    let failed = false;
    let failure: unknown;
    for (const listener of [...listeners])
      if (!destroyed && revision === version && listeners.has(listener))
        try {
          listener({
            state: snapshotWorkflowEventData(current),
            nativeEvent,
            ...(outcome && { outcome }),
          });
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
        }
    if (failed) throw failure;
  };
  const stop = session.subscribe((event) =>
    update(event.nativeEvent ?? null, event.outcome),
  );
  let stopViewport: (() => void) | undefined;
  try {
    stopViewport = options.subscribeViewport?.(() => update(null));
    if (stopViewport !== undefined && typeof stopViewport !== 'function')
      throw new TypeError('Viewport subscription must return cleanup.');
  } catch (error) {
    stop();
    throw error;
  }
  return {
    get: () => snapshotWorkflowEventData(current),
    subscribe(listener: (event: WorkflowConnectionObservation) => void) {
      if (destroyed) throw new Error('Connection observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh() {
      if (destroyed) throw new Error('Connection observer is destroyed.');
      update(null, undefined, true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      stopViewport?.();
      listeners.clear();
    },
  };
}
