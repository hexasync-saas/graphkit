import { describe, expect, it } from 'vitest';
import { createWorkflowResizeSession, resizeWorkflowRect } from '../resize-session.js';

describe('workflow resize', () => {
  it('anchors the opposite corner and clamps dimensions and extent', () => {
    const rect = { x: 20, y: 30, width: 100, height: 80 };
    expect(resizeWorkflowRect(rect, 'nw', { x: -100, y: -80 }, { minWidth: 30, maxWidth: 150, extent: { x: 0, y: 0, width: 200, height: 200 } }))
      .toEqual({ x: 0, y: 0, width: 120, height: 110 });
    expect(resizeWorkflowRect(rect, 'se', { x: -200, y: -200 }, { minWidth: 30, minHeight: 20 }))
      .toEqual({ x: 20, y: 30, width: 30, height: 20 });
  });
  it('preserves aspect ratio with edge and corner handles', () => {
    const rect = { x: 0, y: 0, width: 100, height: 50 };
    expect(resizeWorkflowRect(rect, 'w', { x: -50, y: 0 }, { keepAspectRatio: true })).toEqual({ x: -50, y: 0, width: 150, height: 75 });
    expect(resizeWorkflowRect(rect, 'se', { x: 100, y: 5 }, { keepAspectRatio: true, maxHeight: 75 })).toEqual({ x: 0, y: 0, width: 150, height: 75 });
  });
  it('supports Vue Flow aspect anchors and corner choice without changing the legacy default', () => {
    const rect = { x: 20, y: 30, width: 100, height: 50 };
    const limits = { keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' as const };
    expect(resizeWorkflowRect(rect, 'w', { x: -50, y: 0 }, limits)).toEqual({ x: -30, y: 5, width: 150, height: 75 });
    expect(resizeWorkflowRect(rect, 'n', { x: 0, y: -25 }, limits)).toEqual({ x: -30, y: 5, width: 150, height: 75 });
    expect(resizeWorkflowRect(rect, 'se', { x: -40, y: -5 }, limits)).toEqual({ x: 20, y: 30, width: 90, height: 45 });
    expect(resizeWorkflowRect(rect, 'w', { x: -50, y: 0 }, { ...limits, extent: { x: 0, y: 20, width: 200, height: 100 } })).toEqual({ x: 0, y: 20, width: 120, height: 60 });
    expect(resizeWorkflowRect(rect, 'w', { x: -50, y: 0 }, { keepAspectRatio: true })).toEqual({ x: -30, y: 30, width: 150, height: 75 });
  });
  it('rejects invalid geometry and unsatisfiable constraints', () => {
    expect(() => resizeWorkflowRect({ x: 0, y: 0, width: -1, height: 5 }, 'e', { x: 1, y: 0 })).toThrow();
    expect(() => resizeWorkflowRect({ x: 0, y: 0, width: 10, height: 5 }, 'e', { x: 1, y: 0 }, { minWidth: 20, maxWidth: 10 })).toThrow();
  });
  it('allows zero dimensions unless aspect ratio must be computed', () => {
    expect(resizeWorkflowRect({ x: 0, y: 0, width: 0, height: 5 }, 'e', { x: 3, y: 0 }).width).toBe(3);
    expect(resizeWorkflowRect({ x: 0, y: 0, width: 3, height: 5 }, 'e', { x: -10, y: 0 }).width).toBe(0);
    expect(() => resizeWorkflowRect({ x: 0, y: 0, width: 0, height: 5 }, 'e', { x: 3, y: 0 }, { keepAspectRatio: true })).toThrow(/aspect ratio/i);
  });
  it('emits start, accepted progress and end with an honest commit outcome', () => {
    const events: string[] = [];
    const session = createWorkflowResizeSession({ shouldResize: (rect) => rect.width < 130, onCommit: () => 'proposed' });
    session.subscribe((event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    session.begin('n', { x: 0, y: 0, width: 100, height: 50 }, 'e');
    expect(session.move({ x: 20, y: 0 })?.width).toBe(120);
    expect(session.move({ x: 40, y: 0 })?.width).toBe(120);
    expect(session.end()).toBe('proposed');
    expect(events).toEqual(['resizeStart:', 'resize:', 'resizeEnd:proposed']);
  });
  it('reports handle direction relative to the last accepted size and skips unchanged moves', () => {
    const checks: number[][] = []; const events: number[][] = [];
    const session = createWorkflowResizeSession({
      shouldResize: (rect, _state, direction) => { checks.push([...direction]); return rect.width !== 130; },
      onCommit: () => 'proposed',
    });
    session.subscribe(event => { if (event.direction) events.push([...event.direction]); });
    session.begin('n', { x: 0, y: 0, width: 100, height: 50 }, 'nw');
    session.move({ x: 0, y: 0 });
    session.move({ x: -20, y: 5 });
    session.move({ x: -20, y: 5 });
    session.move({ x: -30, y: 5 }); // rejected; it must not become the comparison point
    session.move({ x: -25, y: 0 });
    expect(checks).toEqual([[-1, 1], [-1, 0], [-1, -1]]);
    expect(events).toEqual([[-1, 1], [-1, -1]]);
    expect(session.end()).toBe('proposed');
  });
  it('isolates direction metadata between validator and listeners, including reentrant movement', () => {
    const seen: number[][] = []; const session = createWorkflowResizeSession({
      shouldResize: (_rect, _state, direction) => { (direction as unknown as number[])[0] = 0; }, onCommit: () => 'committed',
    });
    session.subscribe(event => {
      if (event.type === 'resize' && event.state.rect.width === 15) session.move({ x: 10, y: 0 });
      if (event.direction) (event.direction as unknown as number[])[0] = 0;
    });
    session.subscribe(event => { if (event.direction) seen.push([...event.direction]); });
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    session.move({ x: 5, y: 0 });
    expect(seen).toEqual([[1, 0]]); session.dispose();
  });
  it('passes each native event by identity to validation, commit and isolated lifecycle notifications', () => {
    const start = new Event('pointerdown'); const move = new Event('pointermove'); const finish = new Event('pointerup'); const cancel = new Event('pointercancel');
    const events: Array<Event | undefined> = []; const callbacks: Array<Event | undefined> = [];
    const session = createWorkflowResizeSession({
      shouldResize: (_rect, _state, _direction, event) => { callbacks.push(event); },
      onCommit: (_state, event) => { callbacks.push(event); return 'proposed'; },
    });
    session.subscribe(event => { events.push(event.nativeEvent); event.state.rect.width = 999; });
    session.subscribe(event => { expect(event.state.rect.width).not.toBe(999); events.push(event.nativeEvent); });
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e', {}, start);
    session.move({ x: 5, y: 0 }, move); expect(session.end(finish)).toBe('proposed');
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e'); session.cancel(cancel);
    expect(callbacks).toEqual([move, finish]);
    expect(events).toEqual([start, start, move, move, finish, finish, undefined, undefined, cancel, cancel]);
    expect(events[0]).toBe(start); expect(events[2]).toBe(move); expect(events[4]).toBe(finish); expect(events[8]).toBe(cancel);
  });
  it('cancels without committing and clears state even when a callback throws', () => {
    let commits = 0;
    const session = createWorkflowResizeSession({ onCommit: () => { commits++; throw new Error('commit failed'); } });
    const events: string[] = [];
    session.subscribe((event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 's');
    session.cancel();
    expect(commits).toBe(0);
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 's');
    expect(() => session.end()).toThrow('commit failed');
    expect(session.getState()).toBeNull();
    expect(events).toEqual(['resizeStart:', 'resizeEnd:cancelled', 'resizeStart:', 'resizeEnd:error']);
  });
  it('isolates callback snapshots and permits a new gesture from a completion callback', () => {
    let calls = 0;
    const session = createWorkflowResizeSession({ onCommit: () => {
      if (calls++ === 0) session.begin('next', { x: 0, y: 0, width: 5, height: 5 }, 'e');
      return 'committed';
    } });
    session.subscribe((event) => { event.state.rect.width = 999; });
    session.begin('first', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    expect(session.move({ x: 5, y: 0 })?.width).toBe(15);
    session.end();
    expect(session.getState()?.id).toBe('next');
    expect(session.getState()?.rect.width).toBe(5);
  });
  it('ends with the last valid state when a validation callback throws', () => {
    const session = createWorkflowResizeSession({ onCommit: () => 'committed', shouldResize: () => { throw new Error('invalid resize'); } });
    const events: { type: string; state: { rect: { width: number } }; outcome?: string }[] = [];
    session.subscribe(event => events.push(event));
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    expect(() => session.move({ x: 5, y: 0 })).toThrow('invalid resize');
    expect(session.getState()).toBeNull();
    expect(events.at(-1)).toMatchObject({ type: 'resizeEnd', outcome: 'error', state: { rect: { width: 10 } } });
    session.dispose();
    expect(() => session.move({ x: 1, y: 0 })).toThrow(/disposed/);
  });
  it('does not deliver stale resize progress after a reentrant move or cancel', () => {
    const session = createWorkflowResizeSession({ onCommit: () => 'committed' });
    const seen: string[] = [];
    session.subscribe(event => { if (event.type === 'resize' && event.state.rect.width === 15) session.move({ x: 10, y: 0 }); });
    session.subscribe(event => { if (event.type === 'resize') seen.push(String(event.state.rect.width)); });
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    expect(session.move({ x: 5, y: 0 })?.width).toBe(20);
    expect(seen).toEqual(['20']);
    session.dispose();
    const cancel = createWorkflowResizeSession({ onCommit: () => 'committed' }); const events: string[] = [];
    cancel.subscribe(event => { if (event.type === 'resize') cancel.cancel(); });
    cancel.subscribe(event => events.push(event.type));
    cancel.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    expect(cancel.move({ x: 5, y: 0 })).toBeNull();
    expect(events).toEqual(['resizeStart', 'resizeEnd']);
    cancel.dispose();
    const restart = createWorkflowResizeSession({ onCommit: () => 'committed' });
    restart.subscribe(event => { if (event.type === 'resize') { restart.cancel(); restart.begin('n', { x: 0, y: 0, width: 99, height: 10 }, 'e'); } });
    restart.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    expect(restart.move({ x: 5, y: 0 })).toBeNull();
    expect(restart.getState()?.rect.width).toBe(99);
    restart.dispose();
  });
  it('retains both commit and end-listener errors while clearing the active session', () => {
    const session = createWorkflowResizeSession({ onCommit: () => { throw new Error('commit failed'); } });
    session.subscribe((event) => { if (event.type === 'resizeEnd') throw new Error('listener failed'); });
    session.begin('n', { x: 0, y: 0, width: 10, height: 10 }, 'e');
    try { session.end(); throw new Error('expected failure'); }
    catch (error) {
      expect(error).toBeInstanceOf(AggregateError);
      expect((error as AggregateError).errors.map((failure: Error) => failure.message)).toEqual(['commit failed', 'listener failed']);
    }
    expect(session.getState()).toBeNull();
  });
  it('rejects overflow and incompatible aspect bounds', () => {
    expect(() => resizeWorkflowRect({ x: Number.MAX_VALUE, y: 0, width: Number.MAX_VALUE, height: 10 }, 'e', { x: 1, y: 0 })).toThrow();
    expect(() => resizeWorkflowRect({ x: 0, y: 0, width: 100, height: 50 }, 'e', { x: 1, y: 0 }, { keepAspectRatio: true, minWidth: 100, maxHeight: 20 })).toThrow();
  });
});

describe('resize error lifecycle', () => {
  const rect = { x: 0, y: 0, width: 100, height: 50 };
  it('emits one error end when a start listener fails', () => {
    const failure = new Error('start'); const native = new Event('pointerdown');
    const session = createWorkflowResizeSession({ onCommit: () => 'committed' }); const events: unknown[] = [];
    session.subscribe(event => events.push(event)); session.subscribe(event => { if (event.type === 'resizeStart') throw failure; });
    expect(() => session.begin('a', rect, 'se', {}, native)).toThrow(failure);
    expect(events.at(-1)).toMatchObject({ type: 'resizeEnd', outcome: 'error', nativeEvent: native }); expect(session.getState()).toBeNull(); session.dispose();
  });
  it.each(['predicate', 'listener', 'geometry'] as const)('ends the active resize when %s fails', mode => {
    const failure = new Error('resize failed'); const native = new Event('pointermove');
    const session = createWorkflowResizeSession({ shouldResize: () => { if (mode === 'predicate') throw failure; }, onCommit: () => 'committed' }); const events: unknown[] = [];
    session.subscribe(event => events.push(event)); session.subscribe(event => { if (mode === 'listener' && event.type === 'resize') throw failure; });
    session.begin('a', rect, 'se'); expect(() => session.move({ x: mode === 'geometry' ? NaN : 5, y: 0 }, native)).toThrow();
    expect(events.at(-1)).toMatchObject({ type: 'resizeEnd', outcome: 'error', nativeEvent: native }); expect(session.getState()).toBeNull(); session.dispose();
  });
  it('preserves both the initiating and end notification errors', () => {
    const initial = new Error('predicate'); const end = new Error('end'); const session = createWorkflowResizeSession({ shouldResize: () => { throw initial; }, onCommit: () => 'committed' });
    session.subscribe(event => { if (event.type === 'resizeEnd') throw end; }); session.begin('a', rect, 'se');
    let failure: unknown; try { session.move({ x: 5, y: 0 }); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors).toEqual([initial, end]); session.dispose();
  });
  it('preserves a replacement resize created during a failing callback', () => {
    const error = new Error('old'); const session = createWorkflowResizeSession({ shouldResize: () => { session.cancel(); session.begin('b', rect, 'e'); throw error; }, onCommit: () => 'committed' });
    session.begin('a', rect, 'se'); expect(() => session.move({ x: 5, y: 0 })).toThrow(error); expect(session.getState()?.id).toBe('b'); session.dispose();
  });
});
it('delivers resize start before reentrant cancellation to every listener',()=>{
 const session=createWorkflowResizeSession({onCommit:()=> 'committed'});const observed:string[]=[];
 session.subscribe(event=>{if(event.type==='resizeStart')session.cancel();});session.subscribe(event=>observed.push(`${event.type}:${event.outcome??''}`));
 try{session.begin('a',{x:0,y:0,width:10,height:10},'e');expect(observed).toEqual(['resizeStart:','resizeEnd:cancelled']);}finally{session.dispose();}
});
it('orders cancellation and replacement start across listeners and preserves native event identity',()=>{
 const session=createWorkflowResizeSession({onCommit:()=> 'committed'});const events:string[]=[];const cancelEvent=new Event('pointercancel');let replaced=false;
 session.subscribe(event=>{if(event.type==='resizeStart'&&!replaced){replaced=true;session.cancel(cancelEvent);session.begin('b',{x:0,y:0,width:20,height:10},'e');}});
 session.subscribe(event=>{events.push(`${event.type}:${event.state.id}`);if(event.type==='resizeEnd')expect(event.nativeEvent).toBe(cancelEvent);});
 try{session.begin('a',{x:0,y:0,width:10,height:10},'e');expect(events).toEqual(['resizeStart:a','resizeEnd:a','resizeStart:b']);expect(session.getState()?.id).toBe('b');}finally{session.dispose();}
});
it('drains a reentrant terminal notification before propagating a start listener failure',()=>{
 const session=createWorkflowResizeSession({onCommit:()=> 'committed'});const failure=new Error('start failed');const events:string[]=[];
 session.subscribe(event=>{if(event.type==='resizeStart'){session.cancel();throw failure;}});session.subscribe(event=>events.push(`${event.type}:${event.outcome??''}`));
 try{expect(()=>session.begin('a',{x:0,y:0,width:10,height:10},'e')).toThrow(failure);expect(events).toEqual(['resizeStart:','resizeEnd:cancelled']);expect(session.getState()).toBeNull();}finally{session.dispose();}
});
it('retains every end-listener failure alongside a commit failure',()=>{
 const commit=new Error('commit'),second=new Error('second');const session=createWorkflowResizeSession({onCommit:()=>{throw commit;}});const observed:string[]=[];
 session.subscribe(event=>{if(event.type==='resizeEnd'){observed.push('first');throw undefined;}});session.subscribe(event=>{if(event.type==='resizeEnd'){observed.push('second');throw second;}});session.begin('n',{x:0,y:0,width:10,height:10},'e');
 let failure:unknown;try{session.end();}catch(error){failure=error;}expect(observed).toEqual(['first','second']);expect(failure).toBeInstanceOf(AggregateError);const errors=(failure as AggregateError).errors;expect(errors[0]).toBe(commit);expect(errors[1]).toBeInstanceOf(AggregateError);expect((errors[1] as AggregateError).errors).toEqual([undefined,second]);expect(session.getState()).toBeNull();session.dispose();
});
