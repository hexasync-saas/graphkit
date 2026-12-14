/** A dedicated host-created worker, terminated by the caller after one hit test. */
export interface WhiteboardHitWorker {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: (event: Event) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'error' | 'messageerror', listener: (event: Event) => void): void;
}
/**
 * Execute one host-defined hit-test job in a dedicated worker. The host supplies
 * the worker and payload; the worker posts `{ hit: boolean }` or signals an
 * error. This adapter does not infer geometry or prescribe a bundler. A signal
 * abort terminates the worker, including a currently running calculation.
 */
export function runWhiteboardHitInWorker(factory: () => WhiteboardHitWorker, job: unknown, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const cancelled = () => new DOMException('Whiteboard hit test cancelled.', 'AbortError');
    if (signal.aborted) { reject(cancelled()); return; }
    let worker: WhiteboardHitWorker;
    try { worker = factory(); } catch (error) { reject(error); return; }
    let settled = false;
    let posting = false;
    let registering = true;
    let deferred: { ok: boolean; value: unknown } | undefined;
    const takeDeferred = () => deferred;
    const finish = (ok: boolean, value: unknown) => {
      // A host adapter may dispatch synchronously inside postMessage. Do not
      // report success until postMessage itself has returned without throwing.
      if (registering || posting) { deferred ??= { ok, value }; return; }
      if (settled) return; settled = true;
      let hasFailure = !ok; let failure = value;
      const cleanup = (action: () => void) => { try { action(); } catch (error) { failure = hasFailure ? new AggregateError([failure, error], 'Whiteboard worker cleanup failed.') : error; hasFailure = true; } };
      cleanup(() => signal.removeEventListener('abort', abort));
      cleanup(() => worker.removeEventListener('message', message));
      cleanup(() => worker.removeEventListener('error', failed));
      cleanup(() => worker.removeEventListener('messageerror', failed));
      cleanup(() => worker.terminate());
      if (hasFailure) reject(failure); else resolve(value as boolean);
    };
    const abort = () => finish(false, cancelled());
    const message = (event: MessageEvent) => {
      try {
        const value: unknown = event.data;
        const hit: unknown = value && typeof value === 'object' ? (value as { hit?: unknown }).hit : undefined;
        if (typeof hit !== 'boolean') { finish(false, new TypeError('Whiteboard worker must return { hit: boolean }.')); return; }
        finish(true, hit);
      } catch (error) { finish(false, error); }
    };
    const failed = (event: Event) => finish(false, new Error(`Whiteboard worker ${event.type}.`));
    try {
      worker.addEventListener('message', message); worker.addEventListener('error', failed); worker.addEventListener('messageerror', failed);
      signal.addEventListener('abort', abort, { once: true });
      registering = false;
      const duringRegistration = takeDeferred();
      if (signal.aborted) abort(); else if (duringRegistration) finish(duringRegistration.ok, duringRegistration.value); else {
        posting = true;
        try { worker.postMessage(job); } finally { posting = false; }
        const duringPost = takeDeferred();
        if (signal.aborted) abort(); else if (duringPost) finish(duringPost.ok, duringPost.value);
      }
    } catch (error) { registering = false; finish(false, error); }
  });
}
