import type { GraphState, GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';
import { createPartialLassoIndex, type PartialLassoTarget } from './lasso-partial-index.js';
import { createWhiteboardLassoFullEvaluator, type WhiteboardPoint } from './whiteboard-geometry.js';
import { createLassoFullBoundary } from './lasso-full-boundary.js';
import { createIncrementalLassoPointIndex } from './lasso-point-index.js';
import { createIndexedLassoSideMembership } from './lasso-side-membership.js';
import type { WhiteboardSession } from './whiteboard-session.js';

/** Incremental visual deltas only; selection and final commit remain host-owned. */
export interface WhiteboardLassoPreviewDelta { readonly added: readonly string[]; readonly removed: readonly string[] }

/**
 * Opt-in advisory selection feedback. `targets` is called at gesture start on a
 * detached graph snapshot; its side effects are separate from the commit path.
 * Partial mode uses an interval index. Full mode shares incremental parity
 * boundary and point-query indexes across targets. Certified midpoint checks
 * cost O(P log P) per target; numeric fallback can still cost O(N * P²) in the
 * worst case. No result is used for final selection.
 */
export function bindWhiteboardLassoPreview<N extends GraphStateNode, E extends GraphStateEdge>(options: {
  session: WhiteboardSession;
  state: GraphState<N, E>;
  mode?: 'partial' | 'full';
  /** Override frame scheduling; omit to use browser animation frames where available. */
  frame?: { request(callback: () => void): number; cancel(handle: number): void; onError?(error: unknown): void };
  targets(snapshot: GraphStateSnapshot<N, E>): readonly PartialLassoTarget[];
  onChange(delta: WhiteboardLassoPreviewDelta): void;
}): { destroy(): void } {
  if (options.mode !== undefined && options.mode !== 'partial' && options.mode !== 'full') throw new TypeError('Invalid lasso preview mode.');
  const { session, state } = options;
  let active = false; let disposed = false; let generation = 0;
  let selected = new Set<string>(); let targets: PartialLassoTarget[] = []; let polygon: WhiteboardPoint[] = [];
  let index: ReturnType<typeof createPartialLassoIndex> | undefined;
  let boundary: ReturnType<typeof createLassoFullBoundary> | undefined; let pointIndex: ReturnType<typeof createIncrementalLassoPointIndex> | undefined; let processedPoints = 0;
  const frame = options.frame ?? (typeof globalThis.requestAnimationFrame === 'function' ? { request: (callback: () => void) => globalThis.requestAnimationFrame(callback), cancel: (handle: number) => globalThis.cancelAnimationFrame(handle) } : undefined);
  let pending: { handle?: number } | undefined;
  const clear = () => {
    generation++; const job = pending; pending = undefined;
    const removed = [...selected]; active = false; selected = new Set(); targets = []; polygon = []; index = undefined; boundary = undefined; pointIndex = undefined; processedPoints = 0;
    let failed = false; let failure: unknown;
    try { if (job?.handle !== undefined) frame?.cancel(job.handle); } catch (error) { failed = true; failure = error; }
    try { if (removed.length && !disposed) options.onChange({ added: [], removed }); }
    catch (error) { failure = failed ? new AggregateError([failure, error], 'Lasso preview cleanup failed.') : error; failed = true; }
    if (failed) throw failure;
  };
  const unsubscribeChanges = state.subscribeChanges(() => { if (!disposed && active) clear(); });
  const unsubscribeSession = session.subscribe(event => {
    if (disposed) return;
    if (event.type === 'end' || event.type === 'cancel') { clear(); return; }
    if (event.tool !== 'lasso') return;
    if (event.type === 'start') {
      const beforeClear = generation; clear();
      if (disposed || generation !== beforeClear + 1) return;
      active = true; const current = ++generation; const revision = state.getRevision?.();
      try {
        const supplied = options.targets(state.getSnapshot());
        if (!active || generation !== current) return;
        if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
        targets = supplied.map(target => ({ id: target.id, rect: { ...target.rect } }));
        // Both modes validate IDs and bounds consistently; only partial retains the index.
        const built = createPartialLassoIndex(targets);
        if (options.mode !== 'full') index = built; else { boundary = createLassoFullBoundary(); pointIndex = createIncrementalLassoPointIndex(); }
      } catch (error) {
        if (generation === current) clear();
        throw error;
      }
    }
    if (!active) return;
    const current = generation; const revision = state.getRevision?.();
    const publish = (added: readonly string[], removed: readonly string[]) => {
      if (disposed || !active || generation !== current) return;
      if (revision !== undefined && state.getRevision?.() !== revision) { clear(); return; }
      for (const id of removed) selected.delete(id);
      for (const id of added) selected.add(id);
      if (added.length || removed.length) options.onChange({ added: [...added], removed: [...removed] });
    };
    if (index) {
      const delta = index.append(event.point); publish(delta.added, delta.removed);
    } else {
      polygon.push({ ...event.point });
      const evaluate = () => {
        if (targets.length) while (processedPoints < polygon.length) { boundary!.append(polygon[processedPoints]!); pointIndex!.append(polygon[processedPoints]!); processedPoints++; }
        const sideBatch = pointIndex && createIndexedLassoSideMembership(pointIndex);
        const contains = targets.length ? createWhiteboardLassoFullEvaluator(polygon, boundary!, pointIndex, sideBatch) : undefined;
        const next = new Set(targets.filter(target => contains!(target.rect)).map(target => target.id));
        publish([...next].filter(id => !selected.has(id)), [...selected].filter(id => !next.has(id)));
      };
      if (!frame) evaluate();
      else if (!pending) {
        const job: { handle?: number } = {}; pending = job;
        try {
          job.handle = frame.request(() => {
            if (pending !== job) return; pending = undefined;
            if (disposed || !active || generation !== current) return;
            try { evaluate(); } catch (error) {
              let failure = error;
              try { if (active && generation === current) session.cancel(); } catch (cleanup) { failure = new AggregateError([error, cleanup], 'Lasso preview and cleanup failed.'); }
              if (options.frame?.onError) options.frame.onError(failure); else queueMicrotask(() => { throw failure; });
            }
          });
        } catch (error) { if (pending === job) pending = undefined; throw error; }
      }
    }
  });
  return { destroy() {
    if (disposed) return;
    const removed = [...selected]; disposed = true;
    let failed = false; let failure: unknown;
    const run = (action: () => void) => { try { action(); } catch (error) { failure = failed ? new AggregateError([failure, error], 'Lasso preview destroy failed.') : error; failed = true; } };
    run(unsubscribeSession); run(unsubscribeChanges); run(clear);
    if (removed.length) run(() => options.onChange({ added: [], removed }));
    if (failed) throw failure;
  } };
}
