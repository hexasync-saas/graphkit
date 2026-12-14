import { expect, it, vi } from 'vitest';
import { createWorkflowLayoutTransition } from '../layout-transition.js';

function scheduler() {
  let now = 0; let next = 0; const frames = new Map<number, (time: number) => void>();
  return { now: () => now, request: (callback: (time: number) => void) => { const id = ++next; frames.set(id, callback); return id; }, cancel: (id: unknown) => { frames.delete(id as number); }, tick: (time: number) => { now = time; const ready = [...frames.values()]; frames.clear(); for (const frame of ready) frame(time); }, get pending() { return frames.size; } };
}
const from = [{ id: 'a', x: 0, y: 0, width: 40, height: 20 }];
const to = [{ id: 'a', x: 100, y: 80, width: 80, height: 40 }];

for (const duration of [0, 100]) it(`reports a reentrant preview failure without cancelling the replacement (duration ${duration})`, async () => {
  const clock = scheduler(); const failure = new Error('preview failed'); const clear = vi.fn(); let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined;
  let first = true;
  const transition = createWorkflowLayoutTransition(clock, { preview: () => { if (first) { first = false; replacement = transition.start({ from, to, isCurrent: () => true }); throw failure; } }, clear });
  const pending = transition.start({ from, to, duration, isCurrent: () => true }); if (duration) clock.tick(50);
  await expect(pending).rejects.toBe(failure); const next = await replacement!; expect(next.outcome).toBe('finished');
  expect(clear).toHaveBeenCalledTimes(1); next.release(); expect(clear).toHaveBeenCalledTimes(2); transition.destroy();
});

it('preserves an error after reentrant cancellation and reports cleanup failure', async () => {
  const clock = scheduler(); const failure = new Error('preview failed'); const cleanup = new Error('clear failed');
  const transition = createWorkflowLayoutTransition(clock, { preview: () => { transition.cancel(); throw failure; }, clear: () => { throw cleanup; } });
  const pending = transition.start({ from, to, duration: 100, isCurrent: () => true }); clock.tick(50);
  await expect(pending).rejects.toMatchObject({ errors: [cleanup, failure] }); transition.destroy();
});

for (const callback of ['ease', 'isCurrent'] as const) it(`reports a reentrant ${callback} failure including undefined`, async () => {
  const clock = scheduler(); let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined;
  const transition = createWorkflowLayoutTransition(clock, { preview: () => {}, clear: () => {} });
  const fail = (): never => { replacement = transition.start({ from, to, isCurrent: () => true }); throw undefined; };
  const pending = transition.start({ from, to, duration: 100, isCurrent: callback === 'isCurrent' ? fail : () => true, ...(callback === 'ease' ? { ease: fail } : {}) });
  clock.tick(50); let rejected = false;
  try { await pending; } catch (error) { rejected = true; expect(error).toBeUndefined(); }
  expect(rejected).toBe(true); const next = await replacement!; expect(next.outcome).toBe('finished'); next.release(); transition.destroy();
});

it('does not orphan a replacement started during cleanup of the previous preview', async () => {
  const clock = scheduler(); let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined; let reenter = false;
  const transition = createWorkflowLayoutTransition(clock, { preview: () => {}, clear: () => { if (reenter) { reenter = false; replacement = transition.start({ from, to, isCurrent: () => true }); } } });
  const first = await transition.start({ from, to, isCurrent: () => true }); reenter = true;
  expect((await transition.start({ from, to, isCurrent: () => true })).outcome).toBe('cancelled');
  const next = await replacement!; expect(next.outcome).toBe('finished'); first.release(); next.release(); transition.destroy();
});

it('does not orphan a replacement started by the scheduler clock', async () => {
  const clock = scheduler(); let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined; let reenter = true;
  const transition = createWorkflowLayoutTransition({ ...clock, now: () => { if (reenter) { reenter = false; replacement = transition.start({ from, to, isCurrent: () => true }); } return 0; } }, { preview: () => {}, clear: () => {} });
  expect((await transition.start({ from, to, isCurrent: () => true })).outcome).toBe('cancelled');
  const next = await replacement!; expect(next.outcome).toBe('finished'); next.release(); transition.destroy();
});

it('does not clear a replacement preview started while cancelling the previous frame', async () => {
  const clock = scheduler(); let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined; let reenter = false; let visible: number | undefined;
  const transition = createWorkflowLayoutTransition({ ...clock, cancel: handle => { clock.cancel(handle); if (reenter) { reenter = false; replacement = transition.start({ from, to, isCurrent: () => true }); } } }, { preview: frame => { visible = frame[0]!.x; }, clear: () => { visible = undefined; } });
  const first = transition.start({ from, to, duration: 100, isCurrent: () => true }); clock.tick(10); expect(visible).toBe(10);
  reenter = true; transition.cancel(); expect((await first).outcome).toBe('cancelled');
  const next = await replacement!; expect(next.outcome).toBe('finished'); expect(visible).toBe(100); next.release(); expect(visible).toBeUndefined(); transition.destroy();
});

it('does not render an old frame after its easing starts a replacement', async () => {
  const clock = scheduler(); const rendered: number[] = []; let replacement: ReturnType<ReturnType<typeof createWorkflowLayoutTransition>['start']> | undefined;
  const transition = createWorkflowLayoutTransition(clock, { preview: frame => { rendered.push(frame[0]!.x); }, clear: () => {} });
  const first = transition.start({ from, to, duration: 100, isCurrent: () => true, ease: () => { replacement = transition.start({ from, to, isCurrent: () => true }); return .5; } });
  clock.tick(10); expect((await first).outcome).toBe('cancelled'); const next = await replacement!;
  expect(next.outcome).toBe('finished'); expect(rendered).toEqual([100]); next.release(); transition.destroy();
});

it('previews detached intermediate geometry and holds the last frame until its lease is released', async () => {
  const clock = scheduler(); const preview = vi.fn(); const clear = vi.fn();
  const transition = createWorkflowLayoutTransition(clock, { preview, clear });
  const done = transition.start({ from, to, duration: 100, isCurrent: () => true });
  clock.tick(50); expect(preview).toHaveBeenLastCalledWith([{ id: 'a', x: 50, y: 40, width: 60, height: 30 }]);
  clock.tick(100); const result = await done; expect(result.outcome).toBe('finished');
  expect(preview).toHaveBeenLastCalledWith(to); expect(clear).not.toHaveBeenCalled();
  result.release(); result.release(); expect(clear).toHaveBeenCalledTimes(1); transition.destroy();
});

it('cancels on abort or stale state and prevents an old lease from clearing a newer preview', async () => {
  const clock = scheduler(); const preview = vi.fn(); const clear = vi.fn(); const transition = createWorkflowLayoutTransition(clock, { preview, clear });
  const first = await transition.start({ from, to, reducedMotion: true, duration: 100, isCurrent: () => true });
  const abort = new AbortController(); const second = transition.start({ from, to, duration: 100, signal: abort.signal, isCurrent: () => true });
  expect(clear).toHaveBeenCalledTimes(1); clock.tick(10); first.release(); expect(clear).toHaveBeenCalledTimes(1);
  abort.abort(); expect((await second).outcome).toBe('cancelled'); expect(clear).toHaveBeenCalledTimes(2); expect(clock.pending).toBe(0);
  const stale = transition.start({ from, to, duration: 10, isCurrent: () => false }); clock.tick(20); expect((await stale).outcome).toBe('cancelled'); expect(clear).toHaveBeenCalledTimes(2);
  transition.destroy();
});

it('reports both preview and cleanup failures, and never reports a finished preview', async () => {
  const error = new Error('preview'); const cleanup = new Error('cleanup'); const clock = scheduler();
  const transition = createWorkflowLayoutTransition(clock, { preview: () => { throw error; }, clear: () => { throw cleanup; } });
  const done = transition.start({ from, to, duration: 10, isCurrent: () => true }); clock.tick(5);
  await expect(done).rejects.toMatchObject({ errors: [error, cleanup] }); transition.destroy();
});

it('cancels a reentrant preview and rejects malformed geometry without altering the previous lease', async () => {
  const clock = scheduler(); const clear = vi.fn(); let cancel = false;
  const transition = createWorkflowLayoutTransition(clock, { preview: () => { if (cancel) transition.cancel(); }, clear });
  const first = await transition.start({ from, to, reducedMotion: true, isCurrent: () => true });
  expect(() => transition.start({ from, to: [{ ...to[0]!, id: 'different' }], isCurrent: () => true })).toThrow(/IDs and order/);
  expect(clear).not.toHaveBeenCalled(); first.release(); expect(clear).toHaveBeenCalledTimes(1);
  cancel = true; const next = transition.start({ from, to, duration: 10, isCurrent: () => true }); clock.tick(5);
  expect((await next).outcome).toBe('cancelled'); expect(clear).toHaveBeenCalledTimes(2); transition.destroy();
});

it('finishes the current preview immediately and keeps its lease until released', async () => {
  const clock=scheduler(), preview=vi.fn(), clear=vi.fn();const transition=createWorkflowLayoutTransition(clock,{preview,clear});
  const pending=transition.start({from,to,duration:100,isCurrent:()=>true});clock.tick(30);transition.finishToEnd();const result=await pending;
  expect(result.outcome).toBe('finished');expect(preview).toHaveBeenLastCalledWith(to);expect(clock.pending).toBe(0);expect(clear).not.toHaveBeenCalled();
  transition.finishToEnd();result.release();expect(clear).toHaveBeenCalledOnce();transition.destroy();
});
it('honors stale state and reports preview failures when finishing early', async () => {
  const clock=scheduler(), clear=vi.fn();let valid=true;let failure=false;const transition=createWorkflowLayoutTransition(clock,{preview:()=>{if(failure)throw new Error('preview failed');},clear});
  const stale=transition.start({from,to,duration:100,isCurrent:()=>valid});valid=false;transition.finishToEnd();expect((await stale).outcome).toBe('cancelled');
  valid=true;failure=true;const failed=transition.start({from,to,duration:100,isCurrent:()=>valid});transition.finishToEnd();await expect(failed).rejects.toThrow(/preview failed/);expect(clear).toHaveBeenCalledOnce();transition.destroy();
});
