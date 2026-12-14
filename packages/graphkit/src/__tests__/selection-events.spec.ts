import { describe, expect, it, vi } from 'vitest';
import { createWorkflowSelectionGesturePublisher } from '../selection-events.js';

type Node = { id: string; data: { value: number } };
type Edge = { id: string; source: string; target: string };
const selected = (value: number) => ({ nodes: [{ id: 'a', data: { value } }], edges: [] as Edge[] });

describe('selection gesture publisher', () => {
  it('reports committed, proposed and cancelled outcomes without inferring host state', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const events: string[] = [];
    const down = new Event('pointerdown'); const up = new Event('pointerup'); const seen = vi.fn(event => events.push(`${event.kind}:${event.phase}:${event.outcome ?? ''}`)); publisher.subscribe(seen);
    const box = publisher.start('box', selected(1), down)!; publisher.progress(box, selected(1), down, selected(2)); publisher.end(box, selected(1), 'proposed', up, selected(2));
    expect(seen.mock.calls[2]![0]).toMatchObject({ selection: { nodes: [{ data: { value: 1 } }] }, proposal: { nodes: [{ data: { value: 2 } }] }, nativeEvent: up });
    const drag = publisher.start('drag', selected(2), down)!; publisher.end(drag, selected(3), 'committed', up);
    const cancel = publisher.start('box', selected(3), down)!; publisher.end(cancel, selected(3), 'cancelled', up);
    expect(events).toEqual(['box:start:', 'box:progress:', 'box:end:proposed', 'drag:start:', 'drag:end:committed', 'box:start:', 'box:cancel:cancelled']); publisher.destroy();
  });
  it('delivers detached snapshots to each listener and preserves native event identity', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const event = new Event('pointermove'); const input = selected(1); const values: number[] = [];
    publisher.subscribe(change => { change.selection.nodes[0]!.data.value = 99; });
    publisher.subscribe(change => { values.push(change.selection.nodes[0]!.data.value); expect(change.nativeEvent).toBe(event); });
    publisher.start('box', input, event); expect(values).toEqual([1]); expect(input.nodes[0]!.data.value).toBe(1); publisher.destroy();
  });
  it('queues reentrant end after every listener sees progress and ignores stale tokens', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const calls: string[] = []; let token!: symbol;
    publisher.subscribe(event => { calls.push(`one:${event.phase}`); if (event.phase === 'progress') publisher.end(token, selected(1), 'committed', null); });
    publisher.subscribe(event => calls.push(`two:${event.phase}`)); token = publisher.start('drag', selected(1), null)!; calls.length = 0;
    expect(publisher.progress(token, selected(1), null)).toBe(true); expect(calls).toEqual(['one:progress', 'two:progress', 'one:end', 'two:end']);
    const next = publisher.start('box', selected(2), null)!; expect(publisher.end(token, selected(1), 'committed', null)).toBe(false); expect(publisher.end(next, selected(2), 'cancelled', null)).toBe(true); publisher.destroy();
  });
  it('removes subscriptions, ends safely on disposal and rejects invalid outcomes', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const listener = vi.fn(); const stop = publisher.subscribe(listener); stop(); stop();
    const token = publisher.start('box', selected(1), null)!; expect(listener).not.toHaveBeenCalled();
    expect(() => publisher.end(token, selected(1), 'invalid' as never, null)).toThrow(TypeError);
    publisher.destroy(); publisher.destroy(); expect(publisher.progress(token, selected(1), null)).toBe(false); expect(publisher.end(token, selected(1), 'committed', null)).toBe(false); expect(() => publisher.start('box', selected(1), null)).toThrow(/disposed/);
  });
  it('does not leave an unreachable active gesture when a start observer throws', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const stop = publisher.subscribe(() => { throw new Error('listener failed'); });
    let failure: unknown; try { publisher.start('box', selected(1), null); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors.map(error => error.message)).toEqual(['listener failed', 'listener failed']);
    stop(); expect(publisher.start('box', selected(1), null)).toBeDefined(); publisher.destroy();
  });
});

describe('selection publisher failure lifecycle', () => {
  it.each(['start', 'progress'] as const)('cancels the active gesture after a %s listener fails', phase => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const failure = new Error(phase); const native = new Event('pointermove'); const events: string[] = [];
    publisher.subscribe(event => events.push(`${event.phase}:${event.outcome ?? ''}`));
    const stop = publisher.subscribe(event => { if (event.phase === phase) throw failure; });
    if (phase === 'start') expect(() => publisher.start('box', selected(1), native)).toThrow(failure);
    else { const token = publisher.start('box', selected(1), native)!; expect(() => publisher.progress(token, selected(2), native)).toThrow(failure); }
    expect(events.at(-1)).toBe('cancel:cancelled'); stop(); expect(publisher.start('drag', selected(3), native)).toBeDefined(); publisher.destroy();
  });
  it('preserves both the listener and cancellation errors', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const start = new Error('start'); const cancel = new Error('cancel');
    publisher.subscribe(event => { if (event.phase === 'start') throw start; if (event.phase === 'cancel') throw cancel; });
    let failure: unknown; try { publisher.start('box', selected(1), null); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors).toEqual([start, cancel]); publisher.destroy();
  });
  it('does not cancel a new gesture started by a failing progress listener', () => {
    const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const failure = new Error('old'); let first!: symbol; let second: symbol | undefined;
    publisher.subscribe(event => { if (event.phase === 'progress') { publisher.end(first, selected(1), 'cancelled', null); second = publisher.start('drag', selected(2), null); throw failure; } });
    first = publisher.start('box', selected(1), null)!; expect(() => publisher.progress(first, selected(1), null)).toThrow(failure);
    expect(second).toBeDefined(); expect(publisher.end(second!, selected(2), 'committed', null)).toBe(true); publisher.destroy();
  });
});

it('does not skip a reentrant queued progress that a late subscriber can observe',()=>{
 const publisher=createWorkflowSelectionGesturePublisher<Node,Edge>();let token!:symbol;let unsubscribe=()=>{};let safeDuringDelivery=true;const seen:string[]=[];
 unsubscribe=publisher.subscribe(event=>{if(event.phase!=='progress')return;unsubscribe();safeDuringDelivery=publisher.canSkipUnobservedProgress();publisher.progress(token,selected(2),null);publisher.subscribe(next=>seen.push(`${next.phase}:${next.selection.nodes[0]!.data.value}`));});
 expect(publisher.canSkipUnobservedProgress()).toBe(false);token=publisher.start('drag',selected(1),null)!;publisher.progress(token,selected(1),null);expect(safeDuringDelivery).toBe(false);expect(seen).toEqual(['progress:2']);publisher.destroy();
});

it('retains every start and cancellation listener failure, including undefined', () => {
  const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const start = new Error('start'); const cancel = new Error('cancel');
  publisher.subscribe(event => { if (event.phase === 'start') throw undefined; if (event.phase === 'cancel') throw cancel; });
  publisher.subscribe(event => { if (event.phase === 'start') throw start; if (event.phase === 'cancel') throw undefined; });
  let failure: unknown; try { publisher.start('box', selected(1), null); } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(AggregateError); const [startErrors, cancelErrors] = (failure as AggregateError).errors;
  expect(startErrors).toBeInstanceOf(AggregateError); expect((startErrors as AggregateError).errors).toEqual([undefined, start]);
  expect(cancelErrors).toBeInstanceOf(AggregateError); expect((cancelErrors as AggregateError).errors).toEqual([cancel, undefined]);
  publisher.destroy();
});

it('preserves queued listener errors while respecting unsubscribe and destroy during reentry', () => {
  const publisher = createWorkflowSelectionGesturePublisher<Node, Edge>(); const first = new Error('first'); const second = new Error('second'); const seen: string[] = []; let token!: symbol; let stop = () => {};
  publisher.subscribe(event => { if (event.phase === 'progress') { seen.push('progress'); stop(); publisher.end(token, selected(1), 'cancelled', null); throw first; } if (event.phase === 'cancel') { seen.push('cancel'); throw second; } });
  stop = publisher.subscribe(event => { if (event.phase === 'progress') seen.push('removed'); });
  token = publisher.start('box', selected(1), null)!; let failure: unknown; try { publisher.progress(token, selected(1), null); } catch (error) { failure = error; }
  expect(seen).toEqual(['progress', 'cancel']); expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors).toEqual([first, second]); publisher.destroy();
  const disposed = createWorkflowSelectionGesturePublisher<Node, Edge>(); const untouched = vi.fn(); disposed.subscribe(() => { disposed.destroy(); throw undefined; }); disposed.subscribe(untouched);
  let caught = false; try { disposed.start('box', selected(1), null); } catch (error) { caught = true; expect(error).toBeUndefined(); }
  expect(caught).toBe(true); expect(untouched).not.toHaveBeenCalled();
});
it('drains reentrant selection notifications in order and preserves all failures',()=>{
 const publisher=createWorkflowSelectionGesturePublisher<Node,Edge>();const first=new Error('first'),second=new Error('second');const seen:string[]=[];let token!:symbol;
 publisher.subscribe(event=>{if(event.phase!=='progress')return;const value=event.selection.nodes[0]!.data.value;seen.push(`a${value}`);if(value===1){publisher.progress(token,selected(2),null);publisher.progress(token,selected(3),null);throw first;}if(value===2)throw second;});
 publisher.subscribe(event=>{if(event.phase==='progress')seen.push(`b${event.selection.nodes[0]!.data.value}`);else if(event.phase==='cancel')seen.push('cancel');});
 token=publisher.start('drag',selected(0),null)!;let failure:unknown;try{publisher.progress(token,selected(1),null);}catch(error){failure=error;}
 expect(seen).toEqual(['a1','b1','a2','b2','a3','b3','cancel']);expect(failure).toBeInstanceOf(AggregateError);expect((failure as AggregateError).errors).toEqual([first,second]);publisher.destroy();
});
it('stops draining reentrant selection notifications after destroy',()=>{
 const publisher=createWorkflowSelectionGesturePublisher<Node,Edge>();const seen:number[]=[];let token!:symbol;
 publisher.subscribe(event=>{if(event.phase!=='progress')return;const value=event.selection.nodes[0]!.data.value;seen.push(value);if(value===1){publisher.progress(token,selected(2),null);publisher.progress(token,selected(3),null);}if(value===2)publisher.destroy();});
 token=publisher.start('drag',selected(0),null)!;expect(publisher.progress(token,selected(1),null)).toBe(false);expect(seen).toEqual([1,2]);
});
