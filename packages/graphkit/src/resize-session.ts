import { planResizeAxisFrame } from './resize-axis-planner.js';

export interface WorkflowResizeRect { x: number; y: number; width: number; height: number }
export type WorkflowResizeHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';
export interface WorkflowResizeConstraints {
  minWidth?: number; maxWidth?: number; minHeight?: number; maxHeight?: number;
  keepAspectRatio?: boolean;
  /** Use Vue Flow's opposite-corner anchor for aspect-locked edge handles. */
  aspectRatioAnchor?: 'legacy' | 'vue-flow';
  /** Bounding rectangle in the same coordinate system as the node. */
  extent?: WorkflowResizeRect;
}
export type WorkflowResizeOutcome = 'committed' | 'proposed' | 'cancelled' | 'error';
export type WorkflowResizeDirection = readonly [-1 | 0 | 1, -1 | 0 | 1];
export interface WorkflowResizeAxisContext { axis: 'horizontal' | 'vertical'; origin: readonly [number, number]; constrainedChildren: readonly WorkflowResizeRect[]; expandParent?: boolean; preserveChildren?: boolean; bounds?: { left: number; top: number; right: number; bottom: number } }
export interface WorkflowResizeState { id: string; initial: WorkflowResizeRect; rect: WorkflowResizeRect; handle: WorkflowResizeHandle; axisPlan?: { initial: WorkflowResizeRect; childOffset: { x: number; y: number }; extentAdjusted: boolean; childAdjusted: boolean } }
export interface WorkflowResizeEvent { type: 'resizeStart' | 'resize' | 'resizeEnd'; state: WorkflowResizeState; outcome?: WorkflowResizeOutcome; direction?: WorkflowResizeDirection; nativeEvent?: Event }

/** The delta is measured from the gesture origin in flow coordinates, for pointer or keyboard use. */
export function resizeWorkflowRect(rect: WorkflowResizeRect, handle: WorkflowResizeHandle, delta: { x: number; y: number }, constraints: WorkflowResizeConstraints = {}): WorkflowResizeRect {
  const finiteRect = (value: WorkflowResizeRect) => value && [value.x, value.y, value.width, value.height, value.x + value.width, value.y + value.height].every(Number.isFinite) && value.width >= 0 && value.height >= 0;
  if (!finiteRect(rect) || !delta || !Number.isFinite(delta.x) || !Number.isFinite(delta.y) || !['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].includes(handle)) throw new TypeError('Invalid resize geometry.');
  const minW = constraints.minWidth ?? 0; const minH = constraints.minHeight ?? 0;
  let maxW = constraints.maxWidth ?? Number.MAX_VALUE; let maxH = constraints.maxHeight ?? Number.MAX_VALUE;
  if (![minW, minH, maxW, maxH].every(Number.isFinite) || minW < 0 || minH < 0 || maxW < minW || maxH < minH) throw new TypeError('Invalid resize constraints.');
  if (constraints.aspectRatioAnchor !== undefined && constraints.aspectRatioAnchor !== 'legacy' && constraints.aspectRatioAnchor !== 'vue-flow') throw new TypeError('Invalid aspect ratio anchor.');
  const handleWest = handle.includes('w'); const handleNorth = handle.includes('n');
  const horizontal = handleWest || handle.includes('e'); const vertical = handleNorth || handle.includes('s');
  const sourceAnchor = constraints.keepAspectRatio && constraints.aspectRatioAnchor === 'vue-flow';
  const west = handleWest || !!(sourceAnchor && !horizontal && handleNorth);
  const north = handleNorth || !!(sourceAnchor && !vertical && handleWest);
  const extent = constraints.extent;
  if (extent) {
    if (!finiteRect(extent) || rect.x < extent.x || rect.y < extent.y || rect.x + rect.width > extent.x + extent.width || rect.y + rect.height > extent.y + extent.height) throw new TypeError('Invalid resize extent.');
    maxW = Math.min(maxW, west ? rect.x + rect.width - extent.x : extent.x + extent.width - rect.x);
    maxH = Math.min(maxH, north ? rect.y + rect.height - extent.y : extent.y + extent.height - rect.y);
  }
  if (maxW < minW || maxH < minH) throw new RangeError('Resize constraints cannot fit the extent.');
  let width = horizontal ? rect.width + (west ? -delta.x : delta.x) : rect.width;
  let height = vertical ? rect.height + (north ? -delta.y : delta.y) : rect.height;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  if (constraints.keepAspectRatio) {
    if (rect.width === 0 || rect.height === 0) throw new RangeError('Aspect ratio is undefined for a zero-sized rectangle.');
    const ratio = rect.width / rect.height;
    const lower = Math.max(minW, minH * ratio); const upper = Math.min(maxW, maxH * ratio);
    if (!Number.isFinite(ratio) || lower > upper) throw new RangeError('Aspect ratio cannot satisfy resize constraints.');
    const byHeight = height * ratio;
    width = clamp(!horizontal ? byHeight : !vertical ? width : sourceAnchor ? Math.max(width, byHeight) : Math.abs(width - rect.width) >= Math.abs(byHeight - rect.width) ? width : byHeight, lower, upper);
    height = width / ratio;
  } else { width = horizontal ? clamp(width, minW, maxW) : rect.width; height = vertical ? clamp(height, minH, maxH) : rect.height; }
  const result = { x: west ? rect.x + rect.width - width : rect.x, y: north ? rect.y + rect.height - height : rect.y, width, height };
  if (!finiteRect(result)) throw new RangeError('Resize exceeds finite coordinates.');
  return result;
}

export function createWorkflowResizeSession(options: { shouldResize?: (rect: Readonly<WorkflowResizeRect>, state: Readonly<WorkflowResizeState>, direction: WorkflowResizeDirection, nativeEvent?: Event) => boolean | void; onCommit: (state: Readonly<WorkflowResizeState>, nativeEvent?: Event) => Exclude<WorkflowResizeOutcome, 'error'> }) {
  if (!options || typeof options.onCommit !== 'function') throw new TypeError('A resize commit callback is required.');
  let state: WorkflowResizeState | null = null; let constraints: WorkflowResizeConstraints = {}; let axisContext: WorkflowResizeAxisContext | undefined; let axisChildBounds: { left: number; top: number; right: number; bottom: number } | undefined; let disposed = false;
  const listeners = new Set<(event: WorkflowResizeEvent) => void>();
  const clone = (value: WorkflowResizeState): WorkflowResizeState => ({ ...value, initial: { ...value.initial }, rect: { ...value.rect }, ...(value.axisPlan ? { axisPlan: { ...value.axisPlan, initial: { ...value.axisPlan.initial }, childOffset: { ...value.axisPlan.childOffset } } } : {}) });
  const active = () => { if (disposed) throw new Error('Resize session is disposed.'); };
  const pendingEvents: { type: WorkflowResizeEvent['type']; value: WorkflowResizeState; outcome?: WorkflowResizeOutcome; direction?: WorkflowResizeDirection; nativeEvent?: Event }[] = [];
  let dispatching = false;
  const emit = (type: WorkflowResizeEvent['type'], value: WorkflowResizeState, outcome?: WorkflowResizeOutcome, direction?: WorkflowResizeDirection, nativeEvent?: Event) => {
    pendingEvents.push({ type, value, outcome, direction, nativeEvent });
    if (dispatching) return;
    dispatching = true; const failures: unknown[] = [];
    try {
      for (let index = 0; index < pendingEvents.length && !disposed; index++) {
        const event = pendingEvents[index]!;
        for (const listener of [...listeners]) if (listeners.has(listener) && !disposed && (event.type !== 'resize' || state === event.value)) {
          try { listener({ type: event.type, state: clone(event.value), ...(event.outcome ? { outcome: event.outcome } : {}), ...(event.direction ? { direction: [...event.direction] as WorkflowResizeDirection } : {}), ...(event.nativeEvent ? { nativeEvent: event.nativeEvent } : {}) }); }
          catch (error) { failures.push(error); }
        }
      }
    } finally { pendingEvents.length = 0; dispatching = false; }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Resize listeners failed.');
  };
  const failCurrent = (expected: WorkflowResizeState, error: unknown, nativeEvent?: Event): never => {
    if (state === expected) {
      state = null;
      try { if (!disposed) emit('resizeEnd', expected, 'error', undefined, nativeEvent); }
      catch (endError) { throw new AggregateError([error, endError], 'Resize and end notification failed.'); }
    }
    throw error;
  };
  return {
    begin(id: string, initial: WorkflowResizeRect, handle: WorkflowResizeHandle, limits: WorkflowResizeConstraints = {}, nativeEvent?: Event, axis?: WorkflowResizeAxisContext) {
      active(); if (state) throw new Error('A resize is already active.'); if (!id) throw new TypeError('A node id is required.');
      resizeWorkflowRect(initial, handle, { x: 0, y: 0 }, limits);
      if (axis && (!['horizontal', 'vertical'].includes(axis.axis) || !Array.isArray(axis.origin) || axis.origin.length !== 2 || !axis.origin.every(Number.isFinite) || !Array.isArray(axis.constrainedChildren) || axis.constrainedChildren.some(child => !child || ![child.x, child.y, child.width, child.height, child.x + child.width, child.y + child.height].every(Number.isFinite) || child.width < 0 || child.height < 0) || (axis.bounds && (![axis.bounds.left, axis.bounds.top, axis.bounds.right, axis.bounds.bottom].every(value => typeof value === 'number' && !Number.isNaN(value)) || axis.bounds.left > axis.bounds.right || axis.bounds.top > axis.bounds.bottom || axis.bounds.left === Infinity || axis.bounds.top === Infinity || axis.bounds.right === -Infinity || axis.bounds.bottom === -Infinity)))) throw new TypeError('Invalid resize axis context.');
      constraints = { ...limits, ...(limits.extent ? { extent: { ...limits.extent } } : {}) };
      axisChildBounds = undefined;
      if (axis) for (const child of axis.constrainedChildren) {
        if (!axisChildBounds) axisChildBounds = { left: child.x, top: child.y, right: child.x + child.width, bottom: child.y + child.height };
        else { axisChildBounds.left = Math.min(axisChildBounds.left, child.x); axisChildBounds.top = Math.min(axisChildBounds.top, child.y); axisChildBounds.right = Math.max(axisChildBounds.right, child.x + child.width); axisChildBounds.bottom = Math.max(axisChildBounds.bottom, child.y + child.height); }
      }
      axisContext = axis && { ...axis, ...(axis.bounds ? { bounds: { ...axis.bounds } } : {}), origin: [...axis.origin] as [number, number], constrainedChildren: [] };
      const next = { id, initial: { ...initial }, rect: { ...initial }, handle, ...(axis ? { axisPlan: { initial: { ...initial }, childOffset: { x: 0, y: 0 }, extentAdjusted: false, childAdjusted: false } } : {}) }; state = next;
      try { emit('resizeStart', next, undefined, undefined, nativeEvent); } catch (error) { failCurrent(next, error, nativeEvent); }
    },
    move(delta: { x: number; y: number }, nativeEvent?: Event) {
      active(); if (!state) throw new Error('No resize is active.');
      const previous = state; let owned = previous;
      try {
        if (!delta || !Number.isFinite(delta.x) || !Number.isFinite(delta.y)) throw new TypeError('Invalid resize geometry.');
        const planned = axisContext && previous.axisPlan ? planResizeAxisFrame({ initial: previous.axisPlan.initial, reference: previous.initial, previous: previous.rect, childOffset: previous.axisPlan.childOffset, delta, handle: previous.handle, axis: axisContext.axis, origin: axisContext.origin, constraints, constrainedChildren: axisContext.constrainedChildren, constrainedBounds: axisChildBounds, expandParent: axisContext.expandParent, preserveChildren: axisContext.preserveChildren, bounds: axisContext.bounds }) : undefined;
        if (axisContext && !planned) return { ...previous.rect };
        if (planned && (![planned.rect.x, planned.rect.y, planned.rect.width, planned.rect.height, planned.rect.x + planned.rect.width, planned.rect.y + planned.rect.height, planned.initial.x, planned.initial.y, planned.childOffset.x, planned.childOffset.y].every(Number.isFinite) || planned.rect.width < 0 || planned.rect.height < 0)) throw new RangeError('Resize exceeds finite coordinates.');
        const rect = planned?.rect ?? resizeWorkflowRect(previous.initial, previous.handle, delta, constraints);
        if (!axisContext && Object.keys(rect).every((key) => rect[key as keyof WorkflowResizeRect] === previous.rect[key as keyof WorkflowResizeRect])) return { ...rect };
        const sign = (value: number): -1 | 0 | 1 => value > 0 ? 1 : value < 0 ? -1 : 0;
        const direction: WorkflowResizeDirection = [sign((rect.width - previous.rect.width) * (previous.handle.includes('w') ? -1 : 1)), sign((rect.height - previous.rect.height) * (previous.handle.includes('n') ? -1 : 1))];
        if (options.shouldResize?.({ ...rect }, clone(previous), [...direction], nativeEvent) === false || state !== previous || disposed) return state && state.initial === previous.initial ? { ...state.rect } : null;
        owned = { ...previous, rect, ...(planned ? { axisPlan: { initial: planned.initial, childOffset: planned.childOffset, extentAdjusted: planned.extentAdjusted, childAdjusted: planned.childAdjusted } } : {}) }; state = owned; emit('resize', owned, undefined, direction, nativeEvent); return state && state.initial === previous.initial ? { ...state.rect } : null;
      } catch (error) { return failCurrent(owned, error, nativeEvent); }
    },
    end(nativeEvent?: Event) {
      active(); if (!state) throw new Error('No resize is active.'); const finished = state; state = null;
      let outcome: WorkflowResizeOutcome = 'error'; let failure: unknown; let failed = false;
      try { outcome = options.onCommit(clone(finished), nativeEvent); if (!['committed', 'proposed', 'cancelled'].includes(outcome)) throw new TypeError('Invalid resize commit outcome.'); }
      catch (error) { outcome = 'error'; failed = true; failure = error; }
      try { if (!disposed) emit('resizeEnd', finished, outcome, undefined, nativeEvent); } catch (error) {
        failure = failed ? new AggregateError([failure, error], 'Resize commit and end notification failed.') : error;
        failed = true;
      }
      if (failed) throw failure; return outcome;
    },
    cancel(nativeEvent?: Event) { active(); if (!state) return; const old = state; state = null; emit('resizeEnd', old, 'cancelled', undefined, nativeEvent); },
    getState() { return state && clone(state); },
    subscribe(listener: (event: WorkflowResizeEvent) => void) { active(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    dispose() { if (disposed) return; state = null; disposed = true; listeners.clear(); },
  };
}
