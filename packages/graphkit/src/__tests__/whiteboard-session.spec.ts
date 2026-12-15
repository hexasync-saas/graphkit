import { describe, expect, it, vi } from 'vitest';
import { createWorkflowWhiteboardSession, type WhiteboardGesture } from '../whiteboard-session.js';

describe('whiteboard gesture session', () => {
  it('does not capture select mode and produces detached freehand gesture and incremental events', async () => {
    const commit = vi.fn((_gesture: WhiteboardGesture) => 'committed' as const); const session = createWorkflowWhiteboardSession({ onCommit: commit });
    expect(session.begin({ x: 1, y: 2 })).toBe(false); session.setTool('freehand'); const events: string[] = [];
    session.subscribe(event => { events.push(`${event.type}:${event.point.x}`); event.point.x = 999; });
    session.begin({ x: -3, y: 5 }, { additive: true }); session.move({ x: 0, y: 8 }); session.move({ x: 3, y: 8 });
    const snapshot = session.getState()!; snapshot.points[0]!.x = 77;
    expect(await session.end()).toBe('committed');
    expect(commit.mock.calls[0]![0]).toEqual({ tool: 'freehand', additive: true, points: [{ x: -3, y: 5 }, { x: 0, y: 8 }, { x: 3, y: 8 }] });
    expect(events).toEqual(['start:-3', 'progress:0', 'progress:3', 'end:3']); expect(session.getState()).toBeNull();
  });
  it('keeps rectangle endpoints in either direction and emits no duplicate points', async () => {
    let captured: WhiteboardGesture | undefined; const session = createWorkflowWhiteboardSession({ onCommit: gesture => { captured = gesture; return 'proposed'; } });
    session.setTool('rectangle'); session.begin({ x: 12, y: 15 }); session.move({ x: -2, y: -3 }); session.move({ x: -4, y: -6 });
    expect(await session.end({ x: -4, y: -6 })).toBe('proposed'); expect(captured?.points).toEqual([{ x: 12, y: 15 }, { x: -4, y: -6 }]);
  });
  it('cancels active input on tool switch without invoking commit', () => {
    const commit = vi.fn(() => 'committed' as const); const session = createWorkflowWhiteboardSession({ onCommit: commit }); const events: string[] = [];
    session.subscribe(e => events.push(e.type)); session.setTool('lasso'); session.begin({ x: 1, y: 1 }); session.move({ x: 2, y: 2 }); session.setTool('erase');
    expect(events).toEqual(['start', 'progress', 'cancel']); expect(session.getState()).toBeNull(); expect(session.getTool()).toBe('erase'); expect(commit).not.toHaveBeenCalled();
  });
  it('aborts pending confirmation on cancel and never commits after the host observes its signal', async () => {
    let release!: () => void; const confirmation = new Promise<void>(resolve => { release = resolve; }); let commits = 0; let signal!: AbortSignal;
    const session = createWorkflowWhiteboardSession({ onCommit: async (_gesture, abort) => { signal = abort; await confirmation; if (abort.aborted) return 'cancelled'; commits++; return 'committed'; } });
    const events: string[] = []; session.subscribe(e => events.push(e.type)); session.setTool('erase'); session.begin({ x: 0, y: 0 }); const pending = session.end();
    session.cancel(); expect(signal.aborted).toBe(true); release(); expect(await pending).toBe('cancelled'); expect(commits).toBe(0); expect(events).toEqual(['start', 'cancel']);
  });
  it('does not let completion of an older cancelled gesture disturb a newer gesture', async () => {
    let release!: (value: 'committed') => void; const session = createWorkflowWhiteboardSession({ onCommit: () => new Promise(resolve => { release = resolve; }) });
    session.setTool('freehand'); session.begin({ x: 0, y: 0 }); const pending = session.end(); session.setTool('rectangle'); session.begin({ x: 2, y: 2 });
    release('committed'); expect(await pending).toBe('cancelled'); expect(session.getState()).toMatchObject({ tool: 'rectangle', points: [{ x: 2, y: 2 }] }); session.cancel();
  });
  it('cleans up progress listener errors and preserves host errors', async () => {
    const failure = new Error('host failure'); const session = createWorkflowWhiteboardSession({ onCommit: () => { throw failure; } });
    session.setTool('freehand'); const stop = session.subscribe(e => { if (e.type === 'progress') throw new Error('preview failure'); });
    session.begin({ x: 0, y: 0 }); expect(() => session.move({ x: 1, y: 1 })).toThrow('preview failure'); expect(session.getState()).toBeNull(); stop();
    session.begin({ x: 0, y: 0 }); await expect(session.end()).rejects.toBe(failure);
  });
  it('validates coordinates, rejects invalid outcomes and disposes safely', async () => {
    const session = createWorkflowWhiteboardSession({ onCommit: () => 'wrong' as never });
    session.setTool('lasso'); expect(() => session.begin({ x: Infinity, y: 0 })).toThrow(/finite/); session.begin({ x: 0, y: 0 });
    expect(() => session.move({ x: NaN, y: 1 })).toThrow(/finite/); await expect(session.end()).rejects.toThrow(/outcome/);
    session.dispose(); session.dispose(); expect(() => session.begin({ x: 0, y: 0 })).toThrow(/disposed/);
  });
});

it('preserves reentrant tool changes during pending gesture cancellation', async () => {
  let release!: (value: 'cancelled') => void;
  const session = createWorkflowWhiteboardSession({ onCommit: () => new Promise(resolve => { release = resolve; }) });
  session.setTool('freehand'); session.begin({ x: 0, y: 0 }); const pending = session.end();
  session.subscribe(event => { if (event.type === 'cancel') session.setTool('select'); });
  expect(session.begin({ x: 2, y: 2 })).toBe(false); expect(session.getTool()).toBe('select'); expect(session.getState()).toBeNull();
  release('cancelled'); expect(await pending).toBe('cancelled');
});
it('settles cancellation while host confirmation ignores its signal, then reports unexpected late failure', async () => {
  let fail!: (error: Error) => void; const late = vi.fn(); const events: string[] = [];
  const session = createWorkflowWhiteboardSession({ onCommit: () => new Promise((_resolve, reject) => { fail = reject; }), onLateError: late });
  session.subscribe(event => events.push(event.type)); session.setTool('erase'); session.begin({ x: 0, y: 0 }); const pending = session.end(); session.cancel(); expect(await pending).toBe('cancelled'); expect(events).toEqual(['start', 'cancel']);
  const failure = new Error('confirmation failed'); fail(failure); await Promise.resolve(); expect(late).toHaveBeenCalledWith(failure); expect(events).toEqual(['start', 'cancel']); session.dispose();
});

it.each([undefined, new Error('synchronous commit failure')])('reports a synchronous failure after reentrant cancellation (%s)', async failure => {
  const late = vi.fn(); let session: ReturnType<typeof createWorkflowWhiteboardSession>;
  session = createWorkflowWhiteboardSession({ onCommit: () => { session.cancel(); session.begin({ x: 5, y: 6 }); throw failure; }, onLateError: late });
  session.setTool('erase'); session.begin({ x: 0, y: 0 });
  expect(await session.end()).toBe('cancelled'); expect(late).toHaveBeenCalledOnce(); expect(late).toHaveBeenCalledWith(failure);
  expect(session.getState()?.points).toEqual([{ x: 5, y: 6 }]); session.dispose();
});

it('does not report the abort reason thrown after reentrant cancellation', async () => {
  const late = vi.fn(); let session: ReturnType<typeof createWorkflowWhiteboardSession>;
  session = createWorkflowWhiteboardSession({ onCommit: (_gesture, signal) => { session.cancel(); throw signal.reason; }, onLateError: late });
  session.setTool('erase'); session.begin({ x: 0, y: 0 }); expect(await session.end()).toBe('cancelled'); expect(late).not.toHaveBeenCalled(); session.dispose();
});

it('surfaces a synchronous late failure asynchronously after reentrant disposal', async () => {
  const queued: VoidFunction[] = []; const scheduling = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { queued.push(callback); });
  const late = vi.fn(); const failure = new Error('late after disposal'); let session: ReturnType<typeof createWorkflowWhiteboardSession>;
  session = createWorkflowWhiteboardSession({ onCommit: () => { session.dispose(); throw failure; }, onLateError: late });
  try {
    session.setTool('erase'); session.begin({ x: 0, y: 0 }); expect(await session.end()).toBe('cancelled');
    expect(queued).toHaveLength(1); queued.shift()!(); expect(late).not.toHaveBeenCalled(); expect(queued).toHaveLength(1); expect(() => queued.shift()!()).toThrow(failure);
  } finally { scheduling.mockRestore(); session.dispose(); }
});
it('settles a pending end on disposal without waiting for the host', async () => {
  const session = createWorkflowWhiteboardSession({ onCommit: () => new Promise(() => {}) }); session.setTool('freehand'); session.begin({ x: 0, y: 0 }); const pending = session.end(); session.dispose(); expect(await pending).toBe('cancelled');
});

it('does not commit a replacement gesture started by a progress listener during end', async () => {
  const commit = vi.fn(() => 'committed' as const); const session = createWorkflowWhiteboardSession({ onCommit: commit });
  const events: string[] = []; session.setTool('freehand');
  session.subscribe(event => {
    events.push(event.type);
    if (event.type === 'progress') { session.cancel(); session.setTool('rectangle'); session.begin({x: 30, y: 40}); }
  });
  session.begin({x: 0, y: 0});
  expect(await session.end({x: 5, y: 5})).toBe('cancelled');
  expect(events).toEqual(['start', 'progress', 'cancel', 'start']);
  expect(commit).not.toHaveBeenCalled();
  expect(session.getState()).toEqual({tool:'rectangle', points:[{x:30,y:40}], additive:false});
  session.dispose();
});

it('does not deliver an obsolete start to later listeners after a replacement gesture starts', () => {
  const session = createWorkflowWhiteboardSession({onCommit:()=> 'committed'}); let first = true;
  session.subscribe(event => { if (event.type === 'start' && first) { first = false; session.cancel(); session.begin({x:2,y:2}); } });
  const starts: number[] = []; session.subscribe(event => { if (event.type === 'start') starts.push(event.point.x); });
  session.setTool('freehand'); expect(session.begin({x:1,y:1})).toBe(false); expect(starts).toEqual([2]); session.dispose();
});

it('cancels a failed start and preserves both listener and cleanup errors', () => {
  const failure = new Error('start'); const cleanup = new Error('cancel'); const events: string[] = [];
  const session = createWorkflowWhiteboardSession({onCommit: () => 'committed'});
  session.subscribe(event => { events.push(event.type); if (event.type === 'start') throw failure; if (event.type === 'cancel') throw cleanup; });
  session.setTool('freehand');
  expect(() => session.begin({x:0,y:0})).toThrow(expect.objectContaining({errors:[failure,cleanup]}));
  expect(events).toEqual(['start','cancel']); expect(session.getState()).toBeNull(); session.dispose();
});

it('does not cancel a replacement gesture after an obsolete start listener throws', () => {
  const failure = new Error('obsolete'); let first = true;
  const session = createWorkflowWhiteboardSession({onCommit: () => 'committed'});
  session.subscribe(event => { if (event.type === 'start' && first) {first = false; session.cancel(); session.begin({x:2,y:2}); throw failure;} });
  session.setTool('freehand'); expect(() => session.begin({x:1,y:1})).toThrow(failure);
  expect(session.getState()?.points).toEqual([{x:2,y:2}]); session.dispose();
});

it.each(['start', 'progress', 'end', 'cancel'] as const)('reports every %s subscriber failure, including undefined', async type => {
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' });
  const first = new Error('first'); const seen: string[] = [];
  session.subscribe(event => { if (event.type === type) { seen.push('first'); throw first; } });
  session.subscribe(event => { if (event.type === type) { seen.push('second'); throw undefined; } });
  session.setTool('rectangle');
  let failure: unknown; let threw = false;
  try {
    session.begin({ x: 0, y: 0 });
    if (type === 'progress') session.move({ x: 1, y: 1 });
    else if (type === 'end') await session.end();
    else if (type === 'cancel') session.cancel();
  } catch (error) { failure = error; threw = true; }
  expect(threw).toBe(true); expect(failure).toBeInstanceOf(AggregateError);
  expect((failure as AggregateError).errors).toEqual([first, undefined]); expect(seen).toEqual(['first', 'second']);
  expect(session.getState()).toBeNull(); session.dispose();
});

it('keeps all progress and cancellation failures while cleaning up', () => {
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' });
  const first = new Error('first'); const second = new Error('second'); const cleanup = new Error('cleanup');
  session.subscribe(event => { if (event.type === 'progress') throw first; if (event.type === 'cancel') throw cleanup; });
  session.subscribe(event => { if (event.type === 'progress') throw second; });
  session.setTool('freehand'); session.begin({ x: 0, y: 0 });
  try { session.move({ x: 1, y: 1 }); throw new Error('expected failure'); }
  catch (error) { const errors = (error as AggregateError).errors; expect((errors[0] as AggregateError).errors).toEqual([first, second]); expect(errors[1]).toBe(cleanup); }
  expect(session.getState()).toBeNull(); session.dispose();
});

it('retains a replacement gesture when progress subscribers fail', () => {
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' });
  const first = new Error('first'); const second = new Error('second');
  session.subscribe(event => { if (event.type === 'progress') throw first; });
  session.subscribe(event => { if (event.type === 'progress') { session.cancel(); session.begin({ x: 9, y: 9 }); throw second; } });
  session.setTool('rectangle'); session.begin({ x: 0, y: 0 });
  expect(() => session.move({ x: 1, y: 1 })).toThrow(expect.objectContaining({ errors: [first, second] }));
  expect(session.getState()?.points).toEqual([{ x: 9, y: 9 }]); session.dispose();
});

it('throws a single undefined subscriber failure unchanged', () => {
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' });
  session.subscribe(event => { if (event.type === 'progress') throw undefined; });
  session.setTool('freehand'); session.begin({ x: 0, y: 0 });
  let threw = false; let caught: unknown = 'not thrown';
  try { session.move({ x: 1, y: 1 }); } catch (error) { threw = true; caught = error; }
  expect(threw).toBe(true); expect(caught).toBeUndefined(); expect(session.getState()).toBeNull(); session.dispose();
});
