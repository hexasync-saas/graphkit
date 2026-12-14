/** Await a host stage without making cancellation depend on host cooperation. */
export function awaitWorkflowCullingStage<T extends { dispose(): void }>(
  pending: PromiseLike<T> | T,
  signal: AbortSignal,
  reportLateFailure: (error: unknown) => void,
): Promise<T> {
  const report = (error: unknown) => {
    try { reportLateFailure(error); } catch (failure) { queueMicrotask(() => { throw failure; }); }
  };
  return new Promise<T>((resolve, reject) => {
    let settled = false; let aborted = false;
    const cleanup = () => signal.removeEventListener('abort', abort);
    const abort = () => { if (settled) return; settled = true; aborted = true; cleanup(); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    Promise.resolve(pending).then(stage => {
      if (aborted) { try { stage?.dispose(); } catch (error) { report(error); } return; }
      if (settled) return; settled = true; cleanup(); resolve(stage);
    }, error => {
      if (aborted) { if (error !== signal.reason) report(error); return; }
      if (settled) return; settled = true; cleanup(); reject(error);
    });
  });
}
