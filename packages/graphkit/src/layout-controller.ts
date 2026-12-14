import { graphChangeSignal } from './graph-change-signal.js';
import { copyValue } from './graph-value.js';
import type { WorkflowLayoutPreviewResult } from './layout-transition.js';
import { equivalentSelection, type GraphState, type GraphStateSnapshot } from './graph-state.js';
import { applyPathEdit, type PathEditPlan } from './path-editing.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from './canvas.js';

export interface WorkflowLayoutPosition { id: string; position: { x: number; y: number }; width?: number; height?: number }
export type WorkflowLayoutAdapter = (input: GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>, context: { signal: AbortSignal; direction: 'down' | 'right' }) => readonly WorkflowLayoutPosition[] | Promise<readonly WorkflowLayoutPosition[]>;
export type WorkflowLayoutOutcome = 'committed' | 'cancelled' | 'proposed';
export interface WorkflowLayoutControllerOptions {
  state: GraphState<WorkflowCanvasNode, WorkflowCanvasEdge>;
  adapters: Readonly<Record<string, WorkflowLayoutAdapter>>;
  request(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): 'accept' | 'reject' | 'defer';
  /** Optional host-owned commit strategy, e.g. controlled graph proposals. */
  apply?(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): WorkflowLayoutOutcome;
  /** Unexpected late errors after cancellation reach this callback, or surface asynchronously when absent. Late errors after disposal are ignored. */
  onError?(error: unknown, adapter: string): void;
  onApplied?(event: { adapter: string; direction: 'down' | 'right' }): void;
  /** Optional host-owned geometry preview. It must not mutate graph state. */
  preview?(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>, context: { signal: AbortSignal; isCurrent(): boolean }): Promise<WorkflowLayoutPreviewResult>;
  /** Wrap the final synchronous graph commit in a host history transaction. */
  transact?(operation: () => WorkflowLayoutOutcome): WorkflowLayoutOutcome;
}
/** Coordinates asynchronous layout with graph revisions and host-controlled transactions. */
export function createWorkflowLayoutController(options: WorkflowLayoutControllerOptions) {
  let revision = 0; let generation = 0; let disposed = false; let active: AbortController | undefined;
  const unsubscribe = options.state.subscribeChanges(graphChangeSignal(() => { revision++; active?.abort(); }));
  const stop = () => { const previous = active; active = undefined; previous?.abort(); };
  return {
    async run(name: string, settings: { fallback?: string; direction?: 'down' | 'right' } = {}): Promise<WorkflowLayoutOutcome> {
      if (disposed) throw new Error('Layout controller is disposed.');
      const adapter = options.adapters[name]; if (!adapter) throw new Error(`Unknown layout adapter '${name}'.`);
      const fallback = settings.fallback === undefined ? undefined : options.adapters[settings.fallback];
      if (settings.fallback !== undefined && !fallback) throw new Error(`Unknown layout adapter '${settings.fallback}'.`);
      const attempt = ++generation; stop();
      if (disposed || generation !== attempt) return 'cancelled';
      const controller = new AbortController(); active = controller;
      let before: GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
      try { before = options.state.getSnapshot(); } catch (error) { if (active === controller) active = undefined; throw error; }
      if (disposed || active !== controller || controller.signal.aborted) return 'cancelled';
      const atRevision = revision;
      const current = () => !disposed && active === controller && !controller.signal.aborted && revision === atRevision;
      const valid = () => {
        if (!current()) return false;
        const snapshot = options.state.getSnapshot();
        if (!current()) return false;
        const unchanged = equivalentSelection(snapshot, before);
        return unchanged && current();
      };
      const cancelled = Symbol('cancelled layout');
      const reportLate = (error: unknown, adapter: string) => {
        if (disposed || error === controller.signal.reason || (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')) return;
        if (!options.onError) { queueMicrotask(() => { throw error; }); return; }
        try { options.onError(error, adapter); } catch (reportError) { queueMicrotask(() => { throw reportError; }); }
      };
      const waitFor = <T>(pending: PromiseLike<T> | T, adapter: string, lateValue?: (value: T) => void): Promise<T | typeof cancelled> => new Promise((resolve, reject) => {
        let settled = false;
        const abort = () => { if (settled) return; settled = true; controller.signal.removeEventListener('abort', abort); resolve(cancelled); };
        controller.signal.addEventListener('abort', abort, { once: true }); if (controller.signal.aborted) abort();
        Promise.resolve(pending).then(value => {
          if (settled) { try { lateValue?.(value); } catch (error) { reportLate(error, adapter); } return; }
          settled = true; controller.signal.removeEventListener('abort', abort); resolve(value);
        }, error => {
          if (settled) { reportLate(error, adapter); return; }
          settled = true; controller.signal.removeEventListener('abort', abort); reject(error);
        });
      });
      const call = async (method: WorkflowLayoutAdapter, adapterName: string) => {
        const input = options.state.getSnapshot();
        if (disposed || active !== controller || controller.signal.aborted || revision !== atRevision) throw controller.signal.reason;
        const result = await waitFor(method(input, { signal: controller.signal, direction: settings.direction ?? 'down' }), adapterName);
        if (result === cancelled) throw controller.signal.reason;
        if (!Array.isArray(result)) throw new TypeError('Layout adapter must return positions.');
        const existing = new Set(before.nodes.map(node => node.id)); const positions = new Map<string, WorkflowLayoutPosition>();
        for (const entry of result) {
          if (!entry || !existing.has(entry.id) || positions.has(entry.id) || !Number.isFinite(entry.position?.x) || !Number.isFinite(entry.position?.y)) throw new TypeError('Layout adapter returned invalid positions.');
          if ((entry.width !== undefined && (!Number.isFinite(entry.width) || entry.width < 0)) || (entry.height !== undefined && (!Number.isFinite(entry.height) || entry.height < 0))) throw new TypeError('Layout adapter returned invalid dimensions.');
          positions.set(entry.id, { id: entry.id, position: { x: entry.position.x, y: entry.position.y }, ...(entry.width === undefined ? {} : { width: entry.width }), ...(entry.height === undefined ? {} : { height: entry.height }) });
        }
        return positions;
      };
      const transact = (operation: () => WorkflowLayoutOutcome): WorkflowLayoutOutcome => {
        if (!options.transact) return valid() ? operation() : 'cancelled';
        let active = true; let called = false; let completed = false; let result: WorkflowLayoutOutcome | undefined; let failure: unknown;
        const guarded = () => { if (!active || called) throw new Error('Layout transaction must execute once synchronously.'); called = true; try { result = valid() ? operation() : 'cancelled'; completed = true; return result; } catch (error) { failure = error; throw error; } };
        try { const outcome = options.transact(guarded); if (called && !completed) throw failure; if (!called || outcome !== result) throw new Error('Layout transaction must return its synchronous operation outcome.'); return outcome; } finally { active = false; }
      };
      try {
        let positions: Map<string, WorkflowLayoutPosition>;
        let appliedAdapter = name;
        try { positions = await call(adapter, name); }
        catch (error) {
          if (!valid()) { reportLate(error, name); return 'cancelled'; }
          options.onError?.(error, name);
          if (!valid()) return 'cancelled';
          if (!fallback) throw error;
          try { positions = await call(fallback, settings.fallback!); }
          catch (fallbackError) { if (!valid()) { reportLate(fallbackError, settings.fallback!); return 'cancelled'; } throw fallbackError; }
          appliedAdapter = settings.fallback!;
        }
        if (!valid()) return 'cancelled';
        const after = { ...before, nodes: before.nodes.map(node => { const value = positions.get(node.id); return value ? { ...node, position: value.position, ...(value.width === undefined ? {} : { width: value.width }), ...(value.height === undefined ? {} : { height: value.height }) } : node; }) };
        let outcome: WorkflowLayoutOutcome;
        if (options.preview) {
          const proposal = copyValue({ before, after }, new WeakMap());
          if (!current()) return 'cancelled';
          const decision = options.request(proposal);
          if (!valid()) return 'cancelled';
          if (decision === 'reject') return 'cancelled';
          if (decision === 'defer') return 'proposed';
          if (decision !== 'accept') throw new TypeError('Invalid path edit decision.');
          let lease: WorkflowLayoutPreviewResult | undefined;
          const release = () => { const current = lease; lease = undefined; current?.release(); };
          try {
            const previewPlan = copyValue({ before, after }, new WeakMap());
            if (!current()) return 'cancelled';
            let pendingPreview: Promise<WorkflowLayoutPreviewResult>;
            try { pendingPreview = options.preview(previewPlan, { signal: controller.signal, isCurrent: valid }); }
            catch (error) { if (!current()) { reportLate(error, appliedAdapter); return 'cancelled'; } throw error; }
            const result = await waitFor(pendingPreview, appliedAdapter, late => { if (late && typeof late.release === 'function') late.release(); });
            if (result === cancelled) return 'cancelled';
            lease = result;
            if (!lease || (lease.outcome !== 'finished' && lease.outcome !== 'cancelled') || typeof lease.release !== 'function') throw new TypeError('Invalid layout preview result.');
            if (lease.outcome !== 'finished' || !valid()) return 'cancelled';
            release();
            if (!valid()) return 'cancelled';
            const commit = () => { if (!options.apply) return applyPathEdit(options.state, { before, after }, () => valid() ? 'accept' : 'reject'); const plan = copyValue({ before, after }, new WeakMap()); return current() ? options.apply(plan) : 'cancelled'; };
            outcome = transact(commit);
          } catch (error) { try { release(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Layout preview and cleanup failed.'); } throw error; }
          finally { release(); }
        } else if (options.apply) {
          const proposal = copyValue({ before, after }, new WeakMap());
          if (!current()) return 'cancelled';
          const decision = options.request(proposal);
          if (!valid()) return 'cancelled';
          if (decision === 'reject') return 'cancelled';
          if (decision === 'defer') return 'proposed';
          if (decision !== 'accept') throw new TypeError('Invalid path edit decision.');
          outcome = transact(() => { const plan = copyValue({ before, after }, new WeakMap()); return current() ? options.apply!(plan) : 'cancelled'; });
        } else {
          const commit = () => applyPathEdit(options.state, { before, after }, plan => { if (!valid()) return 'reject'; const decision = options.request(plan); return valid() ? decision : 'reject'; });
          outcome = transact(commit);
        }
        if (!['committed', 'cancelled', 'proposed'].includes(outcome)) throw new TypeError('Invalid layout application outcome.');
        if (outcome === 'committed') {
          const ownsCommit = () => !disposed && active === controller;
          if (!ownsCommit()) throw new Error('Graph changed during layout commit.');
          const committed = options.state.getSnapshot();
          if (!ownsCommit() || !equivalentSelection(committed, after) || !ownsCommit()) throw new Error('Graph changed during layout commit.');
          options.onApplied?.({ adapter: appliedAdapter, direction: settings.direction ?? 'down' });
        }
        return outcome;
      } finally { if (active === controller) active = undefined; }
    },
    cancel() { if (!disposed) { generation++; stop(); } },
    dispose() { if (disposed) return; disposed = true; generation++; stop(); unsubscribe(); },
  };
}
