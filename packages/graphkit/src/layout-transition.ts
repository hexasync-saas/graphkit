import type { WorkflowViewportScheduler } from './viewport-transition.js';

/** A detached parent-relative geometry snapshot for a host-owned preview. */
export interface WorkflowLayoutPreviewGeometry { id: string; x: number; y: number; width: number; height: number }
export interface WorkflowLayoutPreviewResult { outcome: 'finished' | 'cancelled'; release(): void }
export interface WorkflowLayoutPreviewOptions {
  from: readonly WorkflowLayoutPreviewGeometry[];
  to: readonly WorkflowLayoutPreviewGeometry[];
  duration?: number;
  reducedMotion?: boolean;
  ease?: (progress: number) => number;
  signal?: AbortSignal;
  /** Check the captured graph revision, geometry policy and owning canvas session. */
  isCurrent(): boolean;
}

/**
 * Schedules temporary geometry only. It never makes a graph proposal or commit.
 * A finished preview remains visible until release; the owner checks validity,
 * commits its accepted plan, then releases it. Abort/error/cancel clear it.
 */
export function createWorkflowLayoutTransition(scheduler: WorkflowViewportScheduler, host: {
  preview(frame: readonly Readonly<WorkflowLayoutPreviewGeometry>[]): void;
  clear(): void;
}) {
  type Settlement = { value: WorkflowLayoutPreviewResult } | { error: unknown };
  type Job = { handle?: unknown; signal?: AbortSignal; onAbort?: () => void; shown: boolean; settled: boolean; frameDepth: number; settlement?: Settlement; resolve(value: WorkflowLayoutPreviewResult): void; reject(reason: unknown): void; finishToEnd?: () => void };
  let active: Job | undefined; let painted: Job | undefined; let destroyed = false; let generation = 0;
  const settle = (job: Job, result: Settlement) => {
    if (job.frameDepth) {
      if ('error' in result && job.settlement && 'error' in job.settlement) result = { error: new AggregateError([job.settlement.error, result.error], 'Layout preview callbacks failed.') };
      if (!job.settlement || 'error' in result) job.settlement = result;
      return;
    }
    job.settled = true;
    if ('error' in result) job.reject(result.error); else job.resolve(result.value);
  };
  const leaveFrame = (job: Job) => { job.frameDepth--; if (!job.frameDepth && job.settlement) { const result = job.settlement; job.settlement = undefined; settle(job, result); } };
  const close = (job: Job, reason: 'cancel' | 'error', initial?: unknown) => {
    if (active !== job) return;
    active = undefined;
    const failures: unknown[] = reason === 'error' ? [initial] : [];
    try { if (job.signal && job.onAbort) job.signal.removeEventListener('abort', job.onAbort); } catch (error) { failures.push(error); }
    if (job.handle !== undefined) try { scheduler.cancel(job.handle); } catch (error) { failures.push(error); }
    if (job.shown && painted === job) { painted = undefined; try { host.clear(); } catch (error) { failures.push(error); } }
    const failure = failures.length > 1 ? new AggregateError(failures, 'Layout preview and cleanup failed.') : failures[0];
    if (job.settled) { if (failures.length) throw failure; return; }
    if (failures.length) settle(job, { error: failure }); else settle(job, { value: { outcome: 'cancelled', release() {} } });
  };
  const snapshot = (items: readonly WorkflowLayoutPreviewGeometry[]) => {
    if (!Array.isArray(items)) throw new TypeError('Layout preview geometry must be an array.');
    const ids = new Set<string>();
    return items.map(item => {
      if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || ![item.x, item.y, item.width, item.height].every(Number.isFinite) || item.width < 0 || item.height < 0) throw new TypeError('Invalid layout preview geometry.');
      ids.add(item.id); return { id: item.id, x: item.x, y: item.y, width: item.width, height: item.height };
    });
  };
  return {
    start(options: WorkflowLayoutPreviewOptions): Promise<WorkflowLayoutPreviewResult> {
      if (destroyed) throw new Error('Layout preview is destroyed.');
      const beforeValidation = generation;
      if (!options || typeof options.isCurrent !== 'function' || (options.ease !== undefined && typeof options.ease !== 'function') || (options.reducedMotion !== undefined && typeof options.reducedMotion !== 'boolean')) throw new TypeError('Invalid layout preview options.');
      const duration = options.duration ?? 0;
      if (!Number.isFinite(duration) || duration < 0) throw new TypeError('Invalid layout preview duration.');
      const from = snapshot(options.from); const to = snapshot(options.to);
      if (from.length !== to.length || from.some((item, index) => item.id !== to[index]?.id)) throw new TypeError('Layout preview geometry IDs and order must match.');
      if (destroyed || generation !== beforeValidation) return Promise.resolve({ outcome: 'cancelled', release() {} });
      const attempt = ++generation;
      if (active) close(active, 'cancel');
      if (destroyed || generation !== attempt) return Promise.resolve({ outcome: 'cancelled', release() {} });
      if (options.signal?.aborted) return Promise.resolve({ outcome: 'cancelled', release() {} });
      if (destroyed || generation !== attempt) return Promise.resolve({ outcome: 'cancelled', release() {} });
      const start = scheduler.now(); if (!Number.isFinite(start)) throw new TypeError('Invalid layout preview clock.');
      if (destroyed || generation !== attempt) return Promise.resolve({ outcome: 'cancelled', release() {} });
      return new Promise<WorkflowLayoutPreviewResult>((resolve, reject) => {
        const job: Job = { resolve, reject, shown: false, settled: false, frameDepth: 0, signal: options.signal }; active = job;
        job.onAbort = () => close(job, 'cancel'); job.signal?.addEventListener('abort', job.onAbort, { once: true });
        if (job.signal?.aborted) { close(job, 'cancel'); return; }
        const frame = (time: number, force = false) => {
          if (active !== job) return; job.handle = undefined; job.frameDepth++;
          try {
            if (!Number.isFinite(time)) throw new TypeError('Invalid layout preview time.');
            if (!options.isCurrent() || job.signal?.aborted) { close(job, 'cancel'); return; }
            if (active !== job) return;
            const progress = force || duration === 0 || options.reducedMotion ? 1 : Math.max(0, Math.min(1, (time - start) / duration));
            if (active !== job) return;
            const eased = progress === 1 ? 1 : (options.ease?.(progress) ?? progress);
            if (active !== job) return;
            if (!Number.isFinite(eased)) throw new TypeError('Invalid layout preview easing.');
            const values = from.map((item, index) => {
              const end = to[index]!; const lerp = (a: number, b: number) => a * (1 - eased) + b * eased;
              const value = { id: item.id, x: lerp(item.x, end.x), y: lerp(item.y, end.y), width: lerp(item.width, end.width), height: lerp(item.height, end.height) };
              if (![value.x, value.y, value.width, value.height].every(Number.isFinite) || value.width < 0 || value.height < 0) throw new RangeError('Invalid interpolated layout geometry.');
              return Object.freeze(value);
            });
            job.shown = true; painted = job; host.preview(Object.freeze(values));
            if (active !== job) return;
            if (!options.isCurrent() || job.signal?.aborted) { close(job, 'cancel'); return; }
            if (active !== job) return;
            if (progress === 1) { settle(job, { value: { outcome: 'finished', release: () => close(job, 'cancel') } }); return; }
            let scheduling = true; let synchronous = false;
            const handle = scheduler.request(next => { if (scheduling) synchronous = true; else frame(next); }); scheduling = false;
            if (active !== job) { scheduler.cancel(handle); return; }
            job.handle = handle;
            if (synchronous) throw new Error('Layout preview scheduler must invoke frames asynchronously.');
          } catch (error) { if (active === job) close(job, 'error', error); else settle(job, { error }); }
          finally { leaveFrame(job); }
        };
        job.finishToEnd = () => {
          if (active !== job || job.settled) return; job.frameDepth++;
          try { if (job.handle !== undefined) scheduler.cancel(job.handle); job.handle = undefined; frame(start, true); }
          catch (error) { if (active === job) close(job, 'error', error); else settle(job, { error }); }
          finally { leaveFrame(job); }
        };
        if (duration === 0 || options.reducedMotion) frame(start);
        else {
          job.frameDepth++;
          try {
            let scheduling = true; let synchronous = false;
            const handle = scheduler.request(time => { if (scheduling) synchronous = true; else frame(time); }); scheduling = false;
            if (active !== job) { scheduler.cancel(handle); return; }
            job.handle = handle;
            if (synchronous) throw new Error('Layout preview scheduler must invoke frames asynchronously.');
          } catch (error) { if (active === job) close(job, 'error', error); else settle(job, { error }); }
          finally { leaveFrame(job); }
        }
      });
    },
    finishToEnd() { active?.finishToEnd?.(); },
    cancel() { generation++; if (active) close(active, 'cancel'); },
    destroy() { if (destroyed) return; destroyed = true; generation++; if (active) close(active, 'cancel'); },
  };
}
