import { interpolateZoom } from 'd3-interpolate';
import type { WorkflowViewport } from './persistence.js';
import type { ViewportController, ViewportOutcome } from './viewport-controller.js';

export interface WorkflowViewportScheduler {
  now(): number;
  /** Schedule one asynchronous callback using the same millisecond clock as now(). */
  request(callback: (time: number) => void): unknown;
  cancel(handle: unknown): void;
}
export interface WorkflowViewportTransitionOptions {
  duration?: number;
  ease?: (progress: number) => number;
  /** Vue Flow defaults to smooth zoom interpolation; custom functions use viewport coordinates. */
  interpolate?: 'smooth' | 'linear' | ((from: Readonly<WorkflowViewport>, to: Readonly<WorkflowViewport>, progress: number) => WorkflowViewport);
  /** Pane dimensions used by D3 zoom interpolation; required for animated built-in modes. */
  pane?: { width: number; height: number };
  /** The host resolves OS and design-system reduced motion preferences. */
  reducedMotion?: boolean;
}
export interface WorkflowViewportTransition {
  start(target: WorkflowViewport, options?: WorkflowViewportTransitionOptions): Promise<ViewportOutcome>;
  cancel(): void;
  /** Complete a running transition without further animation frames. */
  finishNow(): void;
  destroy(): void;
}

const cubic = (value: number) => { const t = value * 2; return t <= 1 ? t * t * t / 2 : ((t - 2) ** 3 + 2) / 2; };
/** Match d3-zoom's interpolation of the flow point under the pane center and visible width. */
function zoomInterpolator(from: WorkflowViewport, to: WorkflowViewport, pane: { width: number; height: number }, mode: 'smooth' | 'linear'): (t: number) => WorkflowViewport {
  const width = Math.max(pane.width, pane.height); const x = pane.width / 2; const y = pane.height / 2;
  const start: [number, number, number] = [(x - from.x) / from.zoom, (y - from.y) / from.zoom, width / from.zoom];
  const end: [number, number, number] = [(x - to.x) / to.zoom, (y - to.y) / to.zoom, width / to.zoom];
  const interpolate = mode === 'smooth' ? interpolateZoom(start, end) : (t: number) => start.map((value, i) => value * (1 - t) + end[i]! * t);
  return t => { const value = interpolate(t); const zoom = width / value[2]!; return { x: x - value[0]! * zoom, y: y - value[1]! * zoom, zoom }; };
}

/** Schedules host-owned viewport proposals; deferred frames never report a commit. */
export function createWorkflowViewportTransition(controller: ViewportController, scheduler: WorkflowViewportScheduler, onSession?: (session: number) => void): WorkflowViewportTransition {
  type Settlement = { outcome: ViewportOutcome } | { error: unknown };
  type Job = { session: number; handle?: unknown; resolve: (value: ViewportOutcome) => void; reject: (error: unknown) => void; finishNow?: () => void; frameDepth: number; settlement?: Settlement };
  let active: Job | undefined;
  let destroyed = false; let generation = 0;
  const settle = (job: Job, result: Settlement) => {
    if (job.frameDepth) {
      if ('error' in result && job.settlement && 'error' in job.settlement) result = { error: new AggregateError([job.settlement.error, result.error], 'Viewport transition callbacks failed.') };
      if (!job.settlement || 'error' in result) job.settlement = result;
      return;
    }
    if ('error' in result) job.reject(result.error); else job.resolve(result.outcome);
  };
  const finish = (job: NonNullable<typeof active>, outcome: ViewportOutcome, endSession: boolean) => {
    if (active !== job) return;
    active = undefined;
    const failures: unknown[] = [];
    try { if (job.handle !== undefined) scheduler.cancel(job.handle); } catch (error) { failures.push(error); }
    try { if (endSession) { if (outcome === 'cancelled') controller.cancel(job.session); else controller.end(job.session); } } catch (error) { failures.push(error); }
    if (failures.length) { settle(job, { error: failures.length === 1 ? failures[0] : new AggregateError(failures, 'Viewport transition cleanup failed.') }); return; }
    settle(job, { outcome });
  };
  const fail = (job: Job, error: unknown) => {
    if (active === job) {
      active = undefined;
      try { controller.cancel(job.session); }
      catch (cleanup) { error = new AggregateError([error, cleanup], 'Viewport transition and cleanup failed.'); }
    }
    settle(job, { error });
  };
  const leaveFrame = (job: Job) => {
    job.frameDepth--;
    if (!job.frameDepth && job.settlement) { const result = job.settlement; job.settlement = undefined; settle(job, result); }
  };
  const unsubscribe = controller.subscribe(event => {
    const job = active;
    if (job && event.session === job.session && (event.type === 'cancel' || event.type === 'end')) finish(job, 'cancelled', false);
  });
  return {
    start(target, options = {}) {
      if (destroyed) throw new Error('Viewport transition is disposed.');
      const duration = options.duration ?? 0;
      if (!Number.isFinite(duration) || duration < 0 || (options.ease !== undefined && typeof options.ease !== 'function') || (options.interpolate !== undefined && typeof options.interpolate !== 'function' && options.interpolate !== 'smooth' && options.interpolate !== 'linear')) throw new TypeError('Invalid viewport transition options.');
      const to = controller.normalize(target); const from = controller.get();
      const animated = duration > 0 && !options.reducedMotion;
      const pane = options.pane;
      if (animated && typeof options.interpolate !== 'function' && (!pane || !Number.isFinite(pane.width) || !Number.isFinite(pane.height) || pane.width <= 0 || pane.height <= 0)) throw new TypeError('A positive pane size is required for viewport interpolation.');
      const interpolator = typeof options.interpolate === 'function' ? (t: number) => (options.interpolate as Exclude<WorkflowViewportTransitionOptions['interpolate'], string | undefined>)(Object.freeze({ ...from }), Object.freeze({ ...to }), t) : animated ? zoomInterpolator(from, to, pane!, options.interpolate ?? 'smooth') : () => to;
      const attempt = ++generation;
      if (active) finish(active, 'cancelled', true);
      if (destroyed || generation !== attempt) return Promise.resolve('cancelled');
      const started = scheduler.now(); if (!Number.isFinite(started)) throw new TypeError('Invalid scheduler time.');
      if (destroyed || generation !== attempt) return Promise.resolve('cancelled');
      return new Promise<ViewportOutcome>((resolve, reject) => {
        let session: number;
        try { session = controller.begin(); } catch (error) { reject(error); return; }
        if (destroyed || generation !== attempt) {
          try { controller.cancel(session); } catch (error) { reject(error); return; }
          resolve('cancelled'); return;
        }
        const job: Job = { session, resolve, reject, frameDepth: 0 }; active = job;
        try { onSession?.(session); } catch (error) { fail(job, error); return; }
        const frame = (time: number, force = false) => {
          if (active !== job) return; job.handle = undefined; job.frameDepth++;
          try {
            if (!Number.isFinite(time)) throw new TypeError('Invalid scheduler time.');
            const progress = force || duration === 0 || options.reducedMotion ? 1 : Math.max(0, Math.min(1, (time - started) / duration));
            const eased = (options.ease ?? cubic)(progress);
            if (active !== job) return;
            if (!Number.isFinite(eased)) throw new TypeError('Invalid viewport transition easing.');
            const next = progress === 1 ? to : interpolator(eased);
            if (active !== job) return;
            const outcome = controller.propose(session, next);
            if (active !== job) return;
            if (outcome !== 'committed') { finish(job, outcome, true); return; }
            if (progress === 1) { finish(job, 'committed', true); return; }
            const handle = scheduler.request(frame);
            if (active === job) job.handle = handle; else scheduler.cancel(handle);
          } catch (error) { fail(job, error); }
          finally { leaveFrame(job); }
        };
        job.finishNow = () => {
          if (active !== job) return; job.frameDepth++;
          try { if (job.handle !== undefined) scheduler.cancel(job.handle); job.handle = undefined; frame(started, true); }
          catch (error) { fail(job, error); }
          finally { leaveFrame(job); }
        };
        if (duration === 0 || options.reducedMotion) frame(started); else {
          job.frameDepth++;
          try { const handle = scheduler.request(frame); if (active === job) job.handle = handle; else scheduler.cancel(handle); } catch (error) { fail(job, error); }
          finally { leaveFrame(job); }
        }
      });
    },
    cancel() { generation++; if (active) finish(active, 'cancelled', true); },
    finishNow() { active?.finishNow?.(); },
    destroy() { if (destroyed) return; destroyed = true; generation++; try { if (active) finish(active, 'cancelled', true); } finally { unsubscribe(); } },
  };
}
