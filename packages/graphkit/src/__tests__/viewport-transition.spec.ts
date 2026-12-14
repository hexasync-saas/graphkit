import { describe, expect, it } from 'vitest';
import { createViewportController } from '../viewport-controller.js';
import { createWorkflowViewportTransition } from '../viewport-transition.js';

function clock() {
  let time = 0; let next = 0; const pending = new Map<number, (time: number) => void>();
  return { now: () => time, request: (callback: (time: number) => void) => { const id = ++next; pending.set(id, callback); return id; }, cancel: (id: unknown) => { pending.delete(id as number); }, tick: (value: number) => { time = value; const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach(callback => callback(time)); }, size: () => pending.size };
}

it.each([false, true])('settles both runs when a start listener replaces the transition (controlled=%s)', async controlled => {
  const timer = clock(); let controller: ReturnType<typeof createViewportController>;
  controller = createViewportController({ controlled, request: view => { if (controlled) controller.sync(view); return 'accept'; } });
  const runner = createWorkflowViewportTransition(controller, timer);
  let replacement: Promise<string> | undefined; let replaced = false;
  controller.subscribe(event => {
    if (event.type === 'start' && !replaced) {
      replaced = true;
      replacement = runner.start({ x: 20, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
    }
  });
  const first = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
  timer.tick(100);
  const result = await Promise.race([Promise.all([first, replacement!]), new Promise<string>(resolve => setTimeout(() => resolve('timeout'), 100))]);
  expect(result).toEqual(['cancelled', 'committed']); expect(controller.get().x).toBe(20); expect(timer.size()).toBe(0);
  runner.destroy(); controller.destroy();
});

it.each(['cancel', 'destroy'] as const)('settles a transition when a start listener calls %s', async action => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  controller.subscribe(event => { if (event.type === 'start') runner[action](); });
  const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
  expect(await Promise.race([result, new Promise<string>(resolve => setTimeout(() => resolve('timeout'), 100))])).toBe('cancelled');
  expect(controller.get().x).toBe(0); expect(timer.size()).toBe(0);
  runner.destroy(); controller.destroy();
});

it.each(['ease', 'interpolate'] as const)('reports a %s failure after starting a replacement', async phase => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const failure = new Error('host callback failed'); let replacement: Promise<string> | undefined;
  const fail = () => { replacement = runner.start({ x: 20, y: 0, zoom: 1 }); throw failure; };
  const first = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, ...(phase === 'ease' ? { ease: fail } : { interpolate: fail }) });
  timer.tick(50);
  await expect(first).rejects.toBe(failure); expect(await replacement).toBe('committed');
  expect(controller.get().x).toBe(20); expect(timer.size()).toBe(0); runner.destroy(); controller.destroy();
});

it.each(['cancel', 'destroy'] as const)('reports a callback failure after reentrant %s', async action => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const first = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, ease: () => { runner[action](); throw undefined; } });
  timer.tick(50); await expect(first).rejects.toBeUndefined(); expect(controller.get().x).toBe(0); expect(timer.size()).toBe(0);
  runner.destroy(); controller.destroy();
});

it('does not run an old interpolator after easing replaces its transition', async () => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  let replacement: Promise<string> | undefined; let interpolations = 0;
  const first = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, ease: () => { replacement = runner.start({ x: 20, y: 0, zoom: 1 }); return 0.5; }, interpolate: () => { interpolations++; return { x: 5, y: 0, zoom: 1 }; } });
  timer.tick(50); expect(await first).toBe('cancelled'); expect(await replacement).toBe('committed'); expect(interpolations).toBe(0); expect(controller.get().x).toBe(20);
  runner.destroy(); controller.destroy();
});

it.each([undefined, new Error('ease failed')])('reports both callback and cancel listener failures (callback=%s)', async failure => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const cleanup = new Error('cancel failed'); controller.subscribe(event => { if (event.type === 'cancel') throw cleanup; });
  const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, ease: () => { throw failure; } });
  timer.tick(50); const error = await result.catch(value => value);
  expect(error).toBeInstanceOf(AggregateError); expect(error.errors).toEqual([failure, cleanup]); expect(timer.size()).toBe(0);
  runner.destroy(); controller.destroy();
});

it('cleans up the session even if cancelling a scheduled frame throws', async () => {
  const timer = clock(); const failure = new Error('scheduler cancel failed');
  const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, { ...timer, cancel: () => { throw failure; } });
  const events: string[] = []; controller.subscribe(event => events.push(event.type));
  const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
  runner.cancel(); await expect(result).rejects.toBe(failure); expect(events).toEqual(['start', 'cancel']);
  runner.destroy(); controller.destroy();
});

it('reports scheduler and session cleanup errors together, including undefined', async () => {
  const timer = clock(); const controller = createViewportController(); const failure = new Error('cancel listener failed');
  const runner = createWorkflowViewportTransition(controller, { ...timer, cancel: () => { throw undefined; } });
  controller.subscribe(event => { if (event.type === 'cancel') throw failure; });
  const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
  runner.cancel(); const error = await result.catch(value => value); expect(error).toBeInstanceOf(AggregateError); expect(error.errors).toEqual([undefined, failure]);
  runner.destroy(); controller.destroy();
});

it.each(['request', 'finishNow'] as const)('reports %s and cancel listener errors', async mode => {
  const timer = clock(); const controller = createViewportController(); const failure = new Error(`${mode} failed`); const cleanup = new Error('cancel failed');
  const runner = createWorkflowViewportTransition(controller, { ...timer, ...(mode === 'request' ? { request: () => { throw failure; } } : { cancel: () => { throw failure; } }) });
  controller.subscribe(event => { if (event.type === 'cancel') throw cleanup; });
  const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
  if (mode === 'finishNow') runner.finishNow();
  const error = await result.catch(value => value); expect(error).toBeInstanceOf(AggregateError); expect(error.errors).toEqual([failure, cleanup]);
  runner.destroy(); controller.destroy();
});

it('keeps a replacement started by a failing cancellation listener', async () => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const failure = new Error('ease failed'); const cleanup = new Error('cancel failed'); let replacement: Promise<string> | undefined;
  controller.subscribe(event => { if (event.type === 'cancel') { replacement = runner.start({ x: 20, y: 0, zoom: 1 }); throw cleanup; } });
  const first = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, ease: () => { throw failure; } });
  timer.tick(50); const error = await first.catch(value => value); expect(error).toBeInstanceOf(AggregateError); expect(error.errors).toEqual([failure, cleanup]);
  expect(await replacement).toBe('committed'); expect(controller.get().x).toBe(20); runner.destroy(); controller.destroy();
});
describe('viewport transitions', () => {
  it('interpolates with cubic easing and finishes exactly at the bounded target', async () => {
    const timer = clock(); const controller = createViewportController({ maxZoom: 2 }); const runner = createWorkflowViewportTransition(controller, timer);
    const result = runner.start({ x: 100, y: 50, zoom: 4 }, { duration: 100, interpolate: 'linear', pane: { width: 100, height: 100 } }); timer.tick(25);
    expect(controller.get().x).toBeCloseTo(3.225806451612904); expect(controller.get().y).toBeCloseTo(1.612903225806452); expect(controller.get().zoom).toBeCloseTo(1.032258064516129); timer.tick(100);
    expect(await result).toBe('committed'); expect(controller.get()).toEqual({ x: 100, y: 50, zoom: 2 }); expect(timer.size()).toBe(0); runner.destroy(); controller.destroy();
  });
  it('uses custom interpolation/easing and bypasses motion when requested', async () => {
    const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
    let calls = 0; const result = runner.start({ x: 10, y: 0, zoom: 1 }, { duration: 100, ease: t => t, interpolate: (from, to, t) => { calls++; return { x: from.x + (to.x - from.x) * t, y: 0, zoom: 1 }; } });
    timer.tick(50); expect(controller.get().x).toBe(5); timer.tick(100); expect(await result).toBe('committed'); expect(calls).toBe(1);
    expect(await runner.start({ x: 20, y: 0, zoom: 1 }, { duration: 300, reducedMotion: true })).toBe('committed'); expect(timer.size()).toBe(0); expect(controller.get().x).toBe(20); runner.destroy(); controller.destroy();
  });
  it('reports deferred and rejected controlled frames without false completion', async () => {
    const timer = clock(); const controller = createViewportController({ controlled: true }); const runner = createWorkflowViewportTransition(controller, timer);
    expect(await runner.start({ x: 50, y: 0, zoom: 1 })).toBe('proposed'); expect(controller.get().x).toBe(0); runner.destroy(); controller.destroy();
    const denied = createViewportController({ request: () => 'reject' }); const other = createWorkflowViewportTransition(denied, timer);
    expect(await other.start({ x: 1, y: 0, zoom: 1 })).toBe('cancelled'); expect(denied.get().x).toBe(0); other.destroy(); denied.destroy();
  });
  it('cancels replaced, externally interrupted and destroyed runs without stale frames', async () => {
    const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
    const first = runner.start({ x: 100, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } }); const second = runner.start({ x: 50, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } });
    expect(await first).toBe('cancelled'); timer.tick(50); controller.sync({ x: 80, y: 0, zoom: 1 }); expect(await second).toBe('cancelled'); timer.tick(100); expect(controller.get().x).toBe(80);
    const third = runner.start({ x: 0, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 } }); runner.destroy(); expect(await third).toBe('cancelled'); expect(timer.size()).toBe(0); controller.destroy();
  });
  it('propagates frame errors, cancels the session and permits subsequent runs', async () => {
    const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
    const failure = runner.start({ x: 2, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, ease: () => NaN }); timer.tick(10); await expect(failure).rejects.toThrow(/easing/i);
    expect(await runner.start({ x: 3, y: 0, zoom: 1 })).toBe('committed'); runner.destroy(); controller.destroy();
  });
});

it('completes controlled transitions only when the host synchronously accepts each frame', async () => {
  const timer = clock(); let controller: ReturnType<typeof createViewportController>;
  controller = createViewportController({ controlled: true, request: view => { controller.sync(view); return 'accept'; } });
  const runner = createWorkflowViewportTransition(controller, timer); const result = runner.start({ x: 20, y: 0, zoom: 1 }, { duration: 100, pane: { width: 100, height: 100 }, interpolate: 'linear' });
  timer.tick(50); expect(controller.get().x).toBe(10); timer.tick(100); expect(await result).toBe('committed'); expect(controller.get().x).toBe(20);
  runner.destroy(); controller.destroy();
});


it('matches d3 zoom interpolation around the pane center by default', async () => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const result = runner.start({ x: 100, y: 50, zoom: 2 }, { duration: 100, pane: { width: 100, height: 100 } });
  timer.tick(50); expect(controller.get().x).toBeCloseTo(50); expect(controller.get().y).toBeCloseTo(34.92443277111181); expect(controller.get().zoom).toBeCloseTo(.9045340337332911);
  timer.tick(100); expect(await result).toBe('committed'); expect(controller.get()).toEqual({ x: 100, y: 50, zoom: 2 }); runner.destroy(); controller.destroy();
});

it('requires a valid pane for built-in animated modes without interrupting an active run', async () => {
  const timer = clock(); const controller = createViewportController(); const runner = createWorkflowViewportTransition(controller, timer);
  const pending = runner.start({ x: 20, y: 0, zoom: 1 }, { duration: 100, pane: { width: 200, height: 100 } });
  expect(() => runner.start({ x: 5, y: 0, zoom: 1 }, { duration: 100 })).toThrow(/pane/i);
  expect(() => runner.start({ x: 5, y: 0, zoom: 1 }, { duration: 100, pane: { width: 0, height: 100 } })).toThrow(/pane/i);
  timer.tick(100); expect(await pending).toBe('committed'); runner.destroy(); controller.destroy();
});
