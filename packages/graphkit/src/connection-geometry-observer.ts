import type {
  WorkflowConnectionObservation,
  WorkflowObservedConnection,
} from './connection-observer.js';
import type { WorkflowConnectionHandle } from './connection.js';
import type { WorkflowInternalNode } from './graph-inspection.js';
import type { GraphStateNode } from './graph-state.js';
import { equivalentSelection } from './graph-state.js';
import { snapshotWorkflowEventData } from './graph-value.js';
import { type WorkflowHandleBounds } from './handles.js';
import type { Point, Side } from './routing/index.js';

export interface WorkflowConnectionGeometry<N extends GraphStateNode> {
  readonly inProgress: boolean;
  readonly isValid: boolean | null;
  readonly from: Point | null;
  readonly fromHandle: WorkflowHandleBounds | null;
  readonly fromPosition: Side | null;
  readonly fromNode: WorkflowInternalNode<N> | null;
  readonly to: Point | null;
  /** Endpoint in graph coordinates. */
  readonly toFlow: Point | null;
  readonly toHandle: WorkflowHandleBounds | null;
  readonly toPosition: Side | null;
  readonly toNode: WorkflowInternalNode<N> | null;
  /** Screen coordinates relative to the canvas pane; null if host geometry is unavailable. */
  readonly pointer: Point | null;
}
export interface WorkflowConnectionGeometrySource {
  get(): WorkflowObservedConnection;
  subscribe(
    listener: (event: WorkflowConnectionObservation) => void,
  ): () => void;
}
export interface WorkflowConnectionGeometryOptions<N extends GraphStateNode> {
  getInternalNode(id: string): WorkflowInternalNode<N> | undefined;
  screenToPane(point: Point): Point;
  flowToPane(point: Point): Point;
  /** Notify after node, handle or pane geometry changes; the host owns the underlying subscriptions. */
  subscribeGeometry?: (listener: () => void) => () => void;
}
const center = (handle: WorkflowHandleBounds): Point => ({
  x: handle.x + handle.width / 2,
  y: handle.y + handle.height / 2,
});
const opposite: Record<Side, Side> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};
const empty = <N extends GraphStateNode>(): WorkflowConnectionGeometry<N> => ({
  inProgress: false,
  isValid: null,
  from: null,
  fromHandle: null,
  fromPosition: null,
  fromNode: null,
  to: null,
  toFlow: null,
  toHandle: null,
  toPosition: null,
  toNode: null,
  pointer: null,
});
/** Combine observed session data with host-measured graph geometry without owning either. */
export function observeWorkflowConnectionGeometry<N extends GraphStateNode>(
  source: WorkflowConnectionGeometrySource,
  options: WorkflowConnectionGeometryOptions<N>,
) {
  if (
    !source ||
    typeof source.get !== 'function' ||
    typeof source.subscribe !== 'function' ||
    !options ||
    typeof options.getInternalNode !== 'function' ||
    typeof options.screenToPane !== 'function' ||
    typeof options.flowToPane !== 'function' ||
    (options.subscribeGeometry !== undefined &&
      typeof options.subscribeGeometry !== 'function')
  )
    throw new TypeError(
      'A connection source and geometry lookups are required.',
    );
  let destroyed = false;
  let version = 0;
  const listeners = new Set<
    (
      state: WorkflowConnectionGeometry<N>,
      event: WorkflowConnectionObservation | null,
    ) => void
  >();
  const read = (): WorkflowConnectionGeometry<N> => {
    const value = source.get();
    const session = value.session;
    if (!value.inProgress || !session) return empty();
    const resolve = (handle: WorkflowConnectionHandle | null) => {
      if (!handle) return { node: null, handle: null };
      const node = options.getInternalNode(handle.nodeId) ?? null;
      const list = node?.internals.handleBounds?.[handle.kind] ?? [];
      const bounds =
        handle.id === null
          ? list[0]
          : list.find((item) => item.id === handle.id);
      return { node, handle: bounds ?? null };
    };
    const start = resolve(session.start);
    const target = resolve(session.target);
    const isValid = session.isValid ?? null;
    const pointer = options.screenToPane({ ...session.pointer });
    if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y))
      throw new TypeError('Invalid pane coordinate.');
    const toFlow = isValid && target.handle ? center(target.handle) : value.to;
    const to =
      isValid && target.handle
        ? options.flowToPane(center(target.handle))
        : pointer;
    if (!to || !Number.isFinite(to.x) || !Number.isFinite(to.y))
      throw new TypeError('Invalid pane coordinate.');
    return {
      inProgress: true,
      isValid,
      from: start.handle ? center(start.handle) : null,
      fromHandle: start.handle,
      fromPosition: start.handle?.side ?? null,
      fromNode: start.node,
      to: { ...to },
      toFlow,
      toHandle: target.handle,
      toPosition:
        isValid && target.handle
          ? target.handle.side
          : start.handle
            ? opposite[start.handle.side]
            : null,
      toNode: target.node,
      pointer: { ...pointer },
    };
  };
  let current = read();
  const update = (event: WorkflowConnectionObservation | null, strict = false) => {
    if (destroyed) return;
    const previousVersion = version;
    let next: WorkflowConnectionGeometry<N>;
    try {
      next = read();
    } catch (error) {
      // An unmappable pointer (RangeError, e.g. a singular host transform) keeps the last geometry; only an explicit
      // refresh reports it.
      if (!strict && error instanceof RangeError) return;
      throw error;
    }
    if (destroyed || version !== previousVersion) return;
    if (equivalentSelection(next, current)) return;
    current = next;
    const revision = ++version;
    let failed = false;
    let failure: unknown;
    for (const listener of [...listeners])
      if (!destroyed && revision === version && listeners.has(listener))
        try {
          listener(
            snapshotWorkflowEventData(current),
            event
              ? { ...event, state: snapshotWorkflowEventData(event.state) }
              : null,
          );
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
          }
        }
    if (failed) throw failure;
  };
  const stop = source.subscribe((event) => update(event));
  let stopGeometry: (() => void) | undefined;
  try {
    stopGeometry = options.subscribeGeometry?.(() => update(null));
    if (stopGeometry !== undefined && typeof stopGeometry !== 'function')
      throw new TypeError('Geometry subscription must return cleanup.');
  } catch (error) {
    stop();
    throw error;
  }
  return {
    get: () => snapshotWorkflowEventData(current),
    subscribe(
      listener: (
        state: WorkflowConnectionGeometry<N>,
        event: WorkflowConnectionObservation | null,
      ) => void,
    ) {
      if (destroyed)
        throw new Error('Connection geometry observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh() {
      if (destroyed)
        throw new Error('Connection geometry observer is destroyed.');
      update(null, true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      stopGeometry?.();
      listeners.clear();
    },
  };
}
