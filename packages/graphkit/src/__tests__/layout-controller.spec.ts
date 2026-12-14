import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowLayoutController } from '../layout-controller.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

const graph = () => createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:20,y:20}}],edges:[{id:'e',source:'a',target:'b'}]});
it.each(['cancel', 'run'] as const)('preserves a replacement started by an abort listener during %s', async action => {
  const state = graph(); let replacement: Promise<string> | undefined; const outer = vi.fn(() => [{ id: 'a', position: { x: 80, y: 0 } }]);
  const controller = createWorkflowLayoutController({ state, adapters: {
    slow(_input, { signal }) { signal.addEventListener('abort', () => { replacement = controller.run('replacement'); }); return new Promise(() => {}); },
    replacement: () => [{ id: 'a', position: { x: 40, y: 0 } }], outer,
  }, request: () => 'accept' });
  try {
    const old = controller.run('slow');
    const superseded = action === 'run' ? controller.run('outer') : (controller.cancel(), undefined);
    expect(await old).toBe('cancelled'); if (superseded) expect(await superseded).toBe('cancelled');
    expect(await replacement).toBe('committed'); expect(state.getNode('a')?.position.x).toBe(40); expect(outer).not.toHaveBeenCalled();
  } finally { controller.dispose(); state.destroy(); }
});
it.each([1, 2])('does not launch an adapter after snapshot %s starts a replacement layout', async trigger => {
  const state = graph(); const original = state.getSnapshot.bind(state); const outer = vi.fn(() => []); let replacement: Promise<string> | undefined; let reads = 0;
  const controller = createWorkflowLayoutController({ state, adapters: { outer, replacement: () => [{ id: 'a', position: { x: 40, y: 0 } }] }, request: () => 'accept' });
  state.getSnapshot = () => { if (++reads === trigger) replacement = controller.run('replacement'); return original(); };
  try { expect(await controller.run('outer')).toBe('cancelled'); expect(await replacement).toBe('committed'); expect(outer).not.toHaveBeenCalled(); }
  finally { controller.dispose(); state.destroy(); }
});
it('does not launch a new layout after an abort listener disposes the controller', async () => {
  const state = graph(); const next = vi.fn(() => []);
  const controller = createWorkflowLayoutController({ state, adapters: {
    slow(_input, { signal }) { signal.addEventListener('abort', () => controller.dispose()); return new Promise(() => {}); }, next,
  }, request: () => 'accept' });
  try { const old = controller.run('slow'); expect(await controller.run('next')).toBe('cancelled'); expect(await old).toBe('cancelled'); expect(next).not.toHaveBeenCalled(); }
  finally { controller.dispose(); state.destroy(); }
});
it.each(['snapshot', 'comparison'] as const)('does not apply a cancelled layout after reentry during %s', async stage => {
  const state = graph(); const original = state.getSnapshot.bind(state); let armed = false; const apply = vi.fn(() => 'cancelled' as const);
  const controller = createWorkflowLayoutController({ state, adapters: { sample: () => [{ id: 'a', position: { x: 10, y: 0 } }] }, request: () => 'accept', apply,
    transact(operation) { armed = true; return operation(); } });
  state.getSnapshot = () => {
    const value = original(); if (!armed) return value; armed = false;
    if (stage === 'snapshot') controller.cancel();
    else { const node = value.nodes[0]!; const position = node.position; Object.defineProperty(node, 'position', { enumerable: true, get() { controller.cancel(); return position; } }); }
    return value;
  };
  try { expect(await controller.run('sample')).toBe('cancelled'); expect(apply).not.toHaveBeenCalled(); }
  finally { controller.dispose(); state.destroy(); }
});
it('does not report an applied event when snapshot reentry cancels after commit', async () => {
  const state = graph(); const original = state.getSnapshot.bind(state); let armed = false; const onApplied = vi.fn();
  const controller = createWorkflowLayoutController({ state, adapters: { sample: () => [{ id: 'a', position: { x: 10, y: 0 } }] }, request: () => 'accept', onApplied,
    apply() { state.updateNode('a', { position: { x: 10, y: 0 } }); armed = true; return 'committed'; } });
  state.getSnapshot = () => { if (armed) { armed = false; controller.cancel(); } return original(); };
  try { await expect(controller.run('sample')).rejects.toThrow('Graph changed during layout commit'); expect(onApplied).not.toHaveBeenCalled(); expect(state.getNode('a')?.position.x).toBe(10); }
  finally { controller.dispose(); state.destroy(); }
});
it.each(['unexpected', 'abort'] as const)('surfaces a late %s adapter failure only when unexpected and no error handler exists', async kind => {
  const state = graph(); const queued: VoidFunction[] = []; const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { queued.push(callback); });
  let reject!: (error: unknown) => void;
  const controller = createWorkflowLayoutController({ state, adapters: { slow: () => new Promise((_resolve, fail) => { reject = fail; }) }, request: () => 'accept' });
  const failure = kind === 'abort' ? new DOMException('Cancelled', 'AbortError') : new Error('Late adapter failure');
  try {
    const pending = controller.run('slow'); controller.cancel(); expect(await pending).toBe('cancelled');
    reject(failure); await Promise.resolve(); await Promise.resolve();
    if (kind === 'abort') expect(queued).toHaveLength(0);
    else { expect(queued).toHaveLength(1); expect(queued[0]).toThrow(failure); }
  } finally { queue.mockRestore(); controller.dispose(); state.destroy(); }
});
it.each(['error', 'undefined', 'abort'] as const)('reports a synchronous %s after adapter cancellation exactly once', async kind => {
  const state = graph(); const reported: unknown[] = []; const failure = kind === 'error' ? new Error('Adapter failed') : kind === 'abort' ? new DOMException('Cancelled', 'AbortError') : undefined;
  let controller: ReturnType<typeof createWorkflowLayoutController>;
  controller = createWorkflowLayoutController({ state, adapters: { slow() { controller.cancel(); throw failure; } }, request: () => 'accept', onError: error => { reported.push(error); } });
  try { expect(await controller.run('slow')).toBe('cancelled'); expect(reported).toEqual(kind === 'abort' ? [] : [failure]); }
  finally { controller.dispose(); state.destroy(); }
});

it('reports a synchronous adapter failure without cancelling its reentrant replacement', async () => {
  const state = graph(); const failure = new Error('old adapter failed'); const reported: unknown[] = []; let replacement: Promise<string> | undefined;
  let controller: ReturnType<typeof createWorkflowLayoutController>;
  controller = createWorkflowLayoutController({ state, adapters: { old() { replacement = controller.run('new'); throw failure; }, new: () => [{ id: 'a', position: { x: 40, y: 0 } }] }, request: () => 'accept', onError: error => { reported.push(error); } });
  try { expect(await controller.run('old')).toBe('cancelled'); expect(await replacement).toBe('committed'); expect(reported).toEqual([failure]); expect(state.getNode('a')?.position.x).toBe(40); }
  finally { controller.dispose(); state.destroy(); }
});
it.each(['cancel', 'dispose', 'replacement'] as const)('settles a pending fallback after %s and reports unexpected late errors', async interruption => {
  const state = graph(); const primary = new Error('Primary failed'); const late = new Error('Fallback failed late'); const reported: unknown[] = [];
  let started!: () => void; const ready = new Promise<void>(resolve => { started = resolve; }); let reject!: (error: unknown) => void;
  const controller = createWorkflowLayoutController({ state, adapters: {
    primary() { throw primary; }, fallback() { started(); return new Promise((_resolve, fail) => { reject = fail; }); },
    replacement: () => [{ id: 'a', position: { x: 40, y: 0 } }],
  }, request: () => 'accept', onError: error => { reported.push(error); } });
  try {
    const pending = controller.run('primary', { fallback: 'fallback' }); await ready;
    const replacement = interruption === 'replacement' ? controller.run('replacement') : undefined;
    if (interruption === 'cancel') controller.cancel(); else if (interruption === 'dispose') controller.dispose();
    expect(await pending).toBe('cancelled'); if (replacement) expect(await replacement).toBe('committed');
    reject(late); await Promise.resolve(); await Promise.resolve();
    expect(reported).toEqual(interruption === 'dispose' ? [primary] : [primary, late]);
    if (replacement) expect(state.getNode('a')?.position.x).toBe(40);
  } finally { controller.dispose(); state.destroy(); }
});
it.each(['abort', 'error'] as const)('handles synchronous preview %s after cancellation', async kind => {
  const state = graph(); const failure = new Error('Preview failed'); const reported: unknown[] = [];
  let controller: ReturnType<typeof createWorkflowLayoutController>;
  controller = createWorkflowLayoutController({ state, adapters: { layout: () => [] }, request: () => 'accept', onError: error => { reported.push(error); },
    preview(_plan, { signal }) { controller.cancel(); throw kind === 'abort' ? signal.reason : failure; } });
  try { expect(await controller.run('layout')).toBe('cancelled'); expect(reported).toEqual(kind === 'error' ? [failure] : []); }
  finally { controller.dispose(); state.destroy(); }
});
it.each(['reject', 'release'] as const)('surfaces a late preview %s failure without an error handler', async kind => {
  const state = graph(); const queued: VoidFunction[] = []; const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { queued.push(callback); });
  let started!: () => void; const ready = new Promise<void>(resolve => { started = resolve; });
  let finish!: (result: { outcome: 'finished'; release(): void }) => void; let reject!: (error: unknown) => void;
  const controller = createWorkflowLayoutController({ state, adapters: { layout: () => [] }, request: () => 'accept',
    preview: () => { started(); return new Promise((resolve, fail) => { finish = resolve; reject = fail; }); } });
  const failure = new Error('Late preview failure');
  try {
    const pending = controller.run('layout'); await ready; controller.cancel(); expect(await pending).toBe('cancelled');
    if (kind === 'reject') reject(failure); else finish({ outcome: 'finished', release() { throw failure; } });
    await Promise.resolve(); await Promise.resolve(); expect(queued).toHaveLength(1); expect(queued[0]).toThrow(failure);
  } finally { queue.mockRestore(); controller.dispose(); state.destroy(); }
});
it('does not apply after copying opaque host data cancels the layout', async () => {
  class HostData {} let armed = false; let prepare = false;
  const data = new Proxy(new HostData(), { getPrototypeOf(target) { if (armed) { armed = false; controller.cancel(); } return Reflect.getPrototypeOf(target); } });
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data }], edges: [] });
  const original = state.getSnapshot.bind(state); const apply = vi.fn(() => 'cancelled' as const);
  const controller = createWorkflowLayoutController({ state, adapters: { sample: () => [{ id: 'a', position: { x: 10, y: 0 } }] }, request: () => 'accept', apply,
    transact(operation) { prepare = true; return operation(); } });
  state.getSnapshot = () => { const value = original(); if (prepare) { prepare = false; armed = true; } return value; };
  try { expect(await controller.run('sample')).toBe('cancelled'); expect(apply).not.toHaveBeenCalled(); }
  finally { controller.dispose(); state.destroy(); }
});
describe('layout controller', () => {
  it('emits applied only after the accepted graph is committed', async () => {
    const state=graph(); const events:string[]=[]; let decision:'accept'|'reject'='reject';
    const controller=createWorkflowLayoutController({state,adapters:{sample:async()=>[{id:'a',position:{x:11,y:12}}]},request:()=>decision,onApplied:event=>{events.push(`${event.adapter}:${state.getNode('a')?.position.x}`)}});
    expect(await controller.run('sample')).toBe('cancelled'); expect(events).toEqual([]); decision='accept'; expect(await controller.run('sample')).toBe('committed'); expect(events).toEqual(['sample:11']); controller.dispose(); state.destroy();
  });
  it('commits parent frame dimensions together with positions', async () => {
    const state=graph(); const controller=createWorkflowLayoutController({state,adapters:{grow:async()=>[{id:'a',position:{x:4,y:8},width:240,height:160}]},request:()=> 'accept'});
    expect(await controller.run('grow')).toBe('committed'); expect(state.getNode('a')).toMatchObject({position:{x:4,y:8},width:240,height:160}); controller.dispose(); state.destroy();
  });
  it('rejects stale results when a newer layout completes first', async () => {
    const state = graph(); let finish!: (value: {id:string;position:{x:number;y:number}}[]) => void;
    const slow = vi.fn(() => new Promise<{id:string;position:{x:number;y:number}}[]>(resolve => { finish = resolve; }));
    const controller = createWorkflowLayoutController({state, adapters:{slow,fast:async () => [{id:'a',position:{x:100,y:20}}]}, request:()=>'accept'});
    const old = controller.run('slow'); expect(await controller.run('fast')).toBe('committed'); finish([{id:'a',position:{x:1,y:1}}]);
    expect(await old).toBe('cancelled'); expect(state.getNode('a')?.position).toEqual({x:100,y:20}); controller.dispose(); state.destroy();
  });
  it('does not report success when a listener replaces the graph during commit', async () => {
    const state = graph(); const applied = vi.fn(); let changed = false;
    state.subscribeChanges(() => { if (!changed) { changed = true; state.updateNode('b', { position:{x:91,y:92} }); } });
    const controller = createWorkflowLayoutController({state, adapters:{fast:async()=>[{id:'a',position:{x:4,y:5}}]},request:()=> 'accept',onApplied:applied});
    await expect(controller.run('fast')).rejects.toThrow(/Graph changed during (?:path edit|layout) commit/);
    expect(applied).not.toHaveBeenCalled();
    expect(state.getNode('a')?.position).toEqual({x:4,y:5});
    expect(state.getNode('b')?.position).toEqual({x:91,y:92}); controller.dispose(); state.destroy();
  });
  it('rejects an externally changed graph and honors host rejection or defer', async () => {
    const state = graph(); let finish!: (value:{id:string;position:{x:number;y:number}}[]) => void; let decision:'accept'|'reject'|'defer'='accept';
    const controller = createWorkflowLayoutController({state, adapters:{slow:()=>new Promise(resolve=>{finish=resolve}), fast:async()=>[{id:'a',position:{x:4,y:5}}]},request:()=>decision});
    const pending = controller.run('slow'); state.updateNode('b',{position:{x:50,y:50}}); finish([{id:'a',position:{x:8,y:8}}]); expect(await pending).toBe('cancelled');
    decision='reject'; expect(await controller.run('fast')).toBe('cancelled'); decision='defer'; expect(await controller.run('fast')).toBe('proposed'); expect(state.getNode('a')?.position).toEqual({x:0,y:0}); controller.dispose(); state.destroy();
  });
  it('does not commit if the host cancels reentrantly during its decision', async () => {
    const state = graph();
    const controller = createWorkflowLayoutController({state, adapters:{fast:async()=>[{id:'a',position:{x:4,y:5}}]},request:()=>{controller.cancel(); return 'accept';}});
    expect(await controller.run('fast')).toBe('cancelled'); expect(state.getNode('a')?.position).toEqual({x:0,y:0}); controller.dispose(); state.destroy();
  });
  it('aborts pending work on disposal and does not commit late results', async () => {
    const state = graph(); let finish!: (value: {id:string;position:{x:number;y:number}}[]) => void; let signal!: AbortSignal;
    const controller = createWorkflowLayoutController({state, adapters:{slow:(_input, context)=>{signal=context.signal; return new Promise(resolve=>{finish=resolve})}},request:()=> 'accept'});
    const pending=controller.run('slow'); controller.dispose(); expect(signal.aborted).toBe(true); finish([{id:'a',position:{x:10,y:10}}]);
    expect(await pending).toBe('cancelled'); expect(state.getNode('a')?.position).toEqual({x:0,y:0}); state.destroy();
  });
  it('isolates adapter input and reports invalid result before a valid fallback', async () => {
    const state=graph(); const errors:unknown[]=[];
    const controller=createWorkflowLayoutController({state,adapters:{broken:async input=>{input.nodes[0]!.position.x=123; return [{id:'missing',position:{x:0,y:0}}]},fallback:async input=>{expect(input.nodes[0]!.position.x).toBe(0);return [{id:'b',position:{x:6,y:7}}]}},request:()=> 'accept',onError:error=>errors.push(error)});
    expect(await controller.run('broken',{fallback:'fallback'})).toBe('committed'); expect(errors).toHaveLength(1); expect(state.getNode('a')?.position.x).toBe(0); expect(state.getNode('b')?.position).toEqual({x:6,y:7}); controller.dispose(); state.destroy();
  });
  it('reports failure before running a fallback and preserves input data', async () => {
    const state=graph(); const events:string[]=[];
    const controller=createWorkflowLayoutController({state, adapters:{fail:async()=>{throw new Error('bad')},fallback:async()=>{events.push('fallback');return [{id:'a',position:{x:9,y:7}}]}},request:()=> 'accept', onError:()=>events.push('error')});
    expect(await controller.run('fail',{fallback:'fallback'})).toBe('committed'); expect(events).toEqual(['error','fallback']); expect(state.getNode('a')).toMatchObject({label:'A',position:{x:9,y:7}}); controller.dispose(); state.destroy();
  });
});

it('requests once, leaves graph unchanged during preview and commits one accepted result', async () => {
  const state = graph(); const request = vi.fn(() => 'accept' as const); let finish!: (result: { outcome: 'finished'; release(): void }) => void; const release = vi.fn();
  const preview = vi.fn(() => new Promise<{ outcome: 'finished'; release(): void }>(resolve => { finish = resolve; }));
  const transact = vi.fn((operation: () => 'committed' | 'cancelled' | 'proposed') => operation());
  const controller = createWorkflowLayoutController({ state, adapters: { sample: async () => [{ id: 'a', position: { x: 10, y: 12 } }] }, request, preview, transact });
  const before = state.getSnapshot(); const pending = controller.run('sample'); await vi.waitFor(() => expect(preview).toHaveBeenCalled());
  expect(state.getSnapshot()).toEqual(before); expect(request).toHaveBeenCalledTimes(1);
  finish({ outcome: 'finished', release }); expect(await pending).toBe('committed'); expect(release).toHaveBeenCalledTimes(1); expect(transact).toHaveBeenCalledTimes(1); expect(state.getNode('a')!.position).toEqual({ x: 10, y: 12 });
  controller.dispose(); state.destroy();
});

it.each(['reject', 'defer'] as const)('does not start a preview when host decision is %s', async decision => {
  const state = graph(); const preview = vi.fn(); const before = state.getSnapshot();
  const controller = createWorkflowLayoutController({ state, adapters: { sample: async () => [{ id: 'a', position: { x: 10, y: 12 } }] }, request: () => decision, preview });
  expect(await controller.run('sample')).toBe(decision === 'defer' ? 'proposed' : 'cancelled'); expect(preview).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(before); controller.dispose(); state.destroy();
});

it('does not commit a preview after a reentrant host graph change', async () => {
  const state = graph(); let finish!: (result: { outcome: 'finished'; release(): void }) => void; const release = vi.fn();
  const controller = createWorkflowLayoutController({ state, adapters: { sample: async () => [{ id: 'a', position: { x: 10, y: 12 } }] }, request: () => 'accept', preview: () => new Promise(resolve => { finish = resolve; }) });
  const pending = controller.run('sample'); await vi.waitFor(() => expect(finish).toBeTypeOf('function')); state.updateNode('b', { label: 'Host update' }); finish({ outcome: 'finished', release });
  expect(await pending).toBe('cancelled'); expect(release).toHaveBeenCalledTimes(1); expect(state.getNode('a')!.position).toEqual({ x: 0, y: 0 }); expect(state.getNode('b')!.label).toBe('Host update'); controller.dispose(); state.destroy();
});

it.each(['cancel', 'dispose', 'graph change'] as const)('settles a non-cooperative adapter when interrupted by %s', async interruption => {
  const state = graph(); let signal!: AbortSignal; let reject!: (error: Error) => void; const onError = vi.fn();
  const controller = createWorkflowLayoutController({ state, adapters: { slow: (_snapshot, context) => { signal = context.signal; return new Promise((_resolve, fail) => { reject = fail; }); } }, request: () => 'accept', onError });
  const pending = controller.run('slow');
  if (interruption === 'cancel') controller.cancel(); else if (interruption === 'dispose') controller.dispose(); else state.updateNode('b', { label: 'new' });
  const outcome = await Promise.race([pending, new Promise<'timeout'>(resolve => setTimeout(() => resolve('timeout'), 100))]);
  expect(outcome).toBe('cancelled'); expect(signal.aborted).toBe(true);
  const late = new Error('late adapter failure'); reject(late); await Promise.resolve(); await Promise.resolve();
  if (interruption === 'dispose') expect(onError).not.toHaveBeenCalled(); else expect(onError).toHaveBeenCalledWith(late, 'slow');
  controller.dispose(); state.destroy();
});

it.each(['cancel', 'dispose', 'graph change'] as const)('settles a non-cooperative preview and releases a late lease after %s', async interruption => {
  const state = graph(); let finish!: (result: { outcome: 'finished'; release(): void }) => void; let start!: () => void; const started = new Promise<void>(resolve => { start = resolve; }); const release = vi.fn();
  const controller = createWorkflowLayoutController({ state, adapters: { layout: async () => [{ id: 'a', position: { x: 5, y: 5 } }] }, request: () => 'accept', preview: () => { start(); return new Promise(resolve => { finish = resolve; }); } });
  const pending = controller.run('layout'); await started;
  if (interruption === 'cancel') controller.cancel(); else if (interruption === 'dispose') controller.dispose(); else state.updateNode('b', { label: 'new' });
  const outcome = await Promise.race([pending, new Promise<'timeout'>(resolve => setTimeout(() => resolve('timeout'), 100))]);
  expect(outcome).toBe('cancelled'); finish({ outcome: 'finished', release }); await Promise.resolve(); await Promise.resolve(); expect(release).toHaveBeenCalledTimes(1); expect(state.getNode('a')!.position).toEqual({ x: 0, y: 0 });
  controller.dispose(); state.destroy();
});

it('reports a late preview release failure after cancellation and consumes late preview rejections', async () => {
  const state = graph(); const onError = vi.fn(); let finish!: (result: { outcome: 'finished'; release(): void }) => void; let fail!: (error: Error) => void; let start!: () => void; let started = new Promise<void>(resolve => { start = resolve; }); let round = 0;
  const controller = createWorkflowLayoutController({ state, adapters: { layout: async () => [{ id: 'a', position: { x: 5, y: 5 } }] }, request: () => 'accept', onError, preview: () => { start(); return new Promise((resolve, reject) => { if (round++ === 0) finish = resolve; else fail = reject; }); } });
  const first = controller.run('layout'); await started; controller.cancel(); expect(await first).toBe('cancelled');
  const cleanup = new Error('late release failed'); finish({ outcome: 'finished', release() { throw cleanup; } }); await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(cleanup, 'layout'));
  started = new Promise<void>(resolve => { start = resolve; }); const second = controller.run('layout'); await started; controller.cancel(); expect(await second).toBe('cancelled');
  const error = new Error('late preview failed'); fail(error); await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error, 'layout'));
  controller.dispose(); state.destroy();
});
it.each([false, true])('does not apply a cancelled transaction (preview: %s)', async previewEnabled => {
  const state = graph(); const apply = vi.fn(() => 'proposed' as const); let controller!: ReturnType<typeof createWorkflowLayoutController>;
  controller = createWorkflowLayoutController({ state, adapters: { layout: () => [{ id: 'a', position: { x: 5, y: 5 } }] }, request: () => 'accept', apply,
    ...(previewEnabled ? { preview: async () => ({ outcome: 'finished' as const, release() {} }) } : {}),
    transact(operation) { controller.cancel(); return operation(); },
  });
  expect(await controller.run('layout')).toBe('cancelled'); expect(apply).not.toHaveBeenCalled(); controller.dispose(); state.destroy();
});
it.each([false, true])('does not apply an older transaction after a new run starts (preview: %s)', async previewEnabled => {
  const state = graph(); const apply = vi.fn(() => 'proposed' as const); let controller!: ReturnType<typeof createWorkflowLayoutController>; let newer: Promise<'committed' | 'cancelled' | 'proposed'> | undefined; let first = true;
  controller = createWorkflowLayoutController({ state, adapters: { layout: () => [{ id: 'a', position: { x: 5, y: 5 } }] }, request: () => 'accept', apply,
    ...(previewEnabled ? { preview: async () => ({ outcome: 'finished' as const, release() {} }) } : {}),
    transact(operation) { if (first) { first = false; newer = controller.run('layout'); } return operation(); },
  });
  expect(await controller.run('layout')).toBe('cancelled'); expect(await newer).toBe('proposed'); expect(apply).toHaveBeenCalledTimes(1); controller.dispose(); state.destroy();
});

it.each([false, true])('does not apply a disposed transaction (preview: %s)', async previewEnabled => {
  const state = graph(); const apply = vi.fn(() => 'proposed' as const); let controller!: ReturnType<typeof createWorkflowLayoutController>;
  controller = createWorkflowLayoutController({ state, adapters: { layout: () => [{ id: 'a', position: { x: 5, y: 5 } }] }, request: () => 'accept', apply,
    ...(previewEnabled ? { preview: async () => ({ outcome: 'finished' as const, release() {} }) } : {}),
    transact(operation) { controller.dispose(); return operation(); },
  });
  expect(await controller.run('layout')).toBe('cancelled'); expect(apply).not.toHaveBeenCalled(); state.destroy();
});
