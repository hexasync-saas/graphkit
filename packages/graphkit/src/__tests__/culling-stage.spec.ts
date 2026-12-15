import { expect, it, vi } from 'vitest';
import { awaitWorkflowCullingStage } from '../culling-stage.js';
it('aborts immediately and disposes a stage that arrives after cancellation', async () => {
  let finish!: (value: { dispose(): void }) => void; const stage = new Promise<{ dispose(): void }>(resolve => { finish = resolve; }); const controller = new AbortController(); const report = vi.fn();
  const waiting = awaitWorkflowCullingStage(stage, controller.signal, report); const reason = new Error('cancelled'); controller.abort(reason); await expect(waiting).rejects.toBe(reason);
  const dispose = vi.fn(); finish({ dispose }); await Promise.resolve(); expect(dispose).toHaveBeenCalledOnce(); expect(report).not.toHaveBeenCalled();
});
it('reports a late disposal failure and unexpected late stage rejection', async () => {
  let finish!: (value: { dispose(): void }) => void; const controller = new AbortController(); const report = vi.fn(); const failure = new Error('cleanup failed');
  const pending = awaitWorkflowCullingStage(new Promise<{ dispose(): void }>(resolve => { finish = resolve; }), controller.signal, report); controller.abort(); await expect(pending).rejects.toBe(controller.signal.reason); finish({ dispose: () => { throw failure; } }); await Promise.resolve(); expect(report).toHaveBeenCalledWith(failure);
  let reject!: (error: unknown) => void; const second = new AbortController(); const late = new Error('stage failed'); const waiting = awaitWorkflowCullingStage(new Promise<{ dispose(): void }>((_resolve, fail) => { reject = fail; }), second.signal, report); second.abort(); await expect(waiting).rejects.toBe(second.signal.reason); reject(late); await Promise.resolve(); expect(report).toHaveBeenCalledWith(late);
});
