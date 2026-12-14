import { describe, expect, it, vi } from 'vitest';
import { createWorkflowConnectionSession, type WorkflowConnectionSessionEvent } from '../connection-session.js';

const source = { nodeId: 'a', id: 'out', kind: 'source' as const };
const target = { nodeId: 'b', id: 'in', kind: 'target' as const };
const point = { x: 0, y: 0 };

describe('connection session', () => {
  it('finishes a cached touch target without repeating validation and preserves a replacement gesture', () => {
    const validate = vi.fn(() => true); const start = new Event('touchstart'); const move = new Event('touchmove'); const end = new Event('touchend');
    const seen: { type: string; nativeEvent: Event | null | undefined }[] = [];
    const session = createWorkflowConnectionSession({ validate, onCommit: () => { session.beginClick(source, point); return 'committed'; } });
    const token = Symbol(); session.subscribe(event => seen.push({ type: event.type, nativeEvent: event.nativeEvent }));
    session.beginPointer(source, point, undefined, { nativeEvent: start, sourceTouch: true, internalToken: token });
    expect(session.getGestureToken()).toBe(token); session.movePointer({ x: 4, y: 0 }, target, { nativeEvent: move });
    session.endPointerCached({ nativeEvent: end });
    expect(validate).toHaveBeenCalledTimes(1); expect(session.getState()?.input).toBe('click');
    expect(seen.find(event => event.type === 'connectStart')?.nativeEvent).toBe(start);
    expect(seen.find(event => event.type === 'connectionProgress')?.nativeEvent).toBe(move);
    expect(seen.find(event => event.type === 'connectEnd')?.nativeEvent).toBe(end);
    session.dispose();
  });
  it.each(['pointer', 'click'] as const)('reports all %s reconnect end listener failures and preserves a replacement', input => {
    const session = createWorkflowConnectionSession({ onCommit: () => 'committed', dragThreshold: 0 });
    const first = new Error('first end'); const last = new Error('reconnect end'); const events: string[] = [];
    const end = input === 'pointer' ? 'connectEnd' : 'clickConnectEnd';
    session.subscribe(event => { events.push(`first:${event.type}`); if (event.type === end) { session.beginClick(source, point); throw first; } if (event.type === 'reconnectEnd') throw last; });
    session.subscribe(event => { events.push(`second:${event.type}`); if (event.type === end) throw undefined; });
    if (input === 'pointer') session.beginPointer(source, point, { edgeId: 'old', endpoint: 'target' });
    else session.beginClick(source, point, { edgeId: 'old', endpoint: 'target' });
    let failure: unknown; try { session.cancel(); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); const errors = (failure as AggregateError).errors;
    expect(errors[0]).toBeInstanceOf(AggregateError); expect(errors[0].errors).toEqual([first, undefined]); expect(errors[1]).toBe(last);
    expect(events).toContain(`second:${end}`); expect(events).toContain('second:reconnectEnd'); expect(session.getState()?.input).toBe('click'); session.dispose();
  });
  it('honors unsubscribe and disposal during an erroring notification', () => {
    const session = createWorkflowConnectionSession({ onCommit: () => 'committed' }); const first = new Error('listener'); const seen: string[] = [];
    let unsubscribe = () => {};
    session.subscribe(event => { if (event.type === 'clickConnectEnd') { unsubscribe(); seen.push('first'); throw first; } });
    unsubscribe = session.subscribe(event => { if (event.type === 'clickConnectEnd') seen.push('removed'); });
    session.subscribe(event => { if (event.type === 'clickConnectEnd') { seen.push('dispose'); session.dispose(); } });
    session.subscribe(event => { if (event.type === 'clickConnectEnd') seen.push('after dispose'); });
    session.beginClick(source, point); expect(() => session.cancel()).toThrow(first); expect(seen).toEqual(['first', 'dispose']);
  });
  it.each(['pointer', 'click'] as const)('ends a failed %s gesture with error without cancelling a replacement', input => {
    const events: WorkflowConnectionSessionEvent[] = []; const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({onCommit: commit, dragThreshold: 0});
    session.subscribe(event => {
      events.push(event);
      if ((event.type === 'connectEnd' || event.type === 'clickConnectEnd') && event.outcome === 'error') session.beginClick(source, point);
    });
    if (input === 'pointer') session.beginPointer(source, point); else session.beginClick(source, point);
    session.fail();
    expect(events.find(event => event.outcome === 'error')).toBeDefined();
    expect(session.getState()?.input).toBe('click'); expect(commit).not.toHaveBeenCalled(); session.dispose();
  });
  it.each(['pointer', 'click'] as const)('does not commit an asynchronous %s validator', input => {
    const commit = vi.fn(() => 'committed' as const); const events: WorkflowConnectionSessionEvent[] = [];
    const session = createWorkflowConnectionSession({ onCommit: commit, dragThreshold: 0, validate: (() => Promise.resolve(false)) as never });
    session.subscribe(event => events.push(event));
    try {
      if (input === 'pointer') { session.beginPointer(source, point); expect(() => session.endPointer(point, target)).toThrow(/validator.*boolean/i); }
      else { session.beginClick(source, point); expect(() => session.click(target, point)).toThrow(/validator.*boolean/i); }
      expect(commit).not.toHaveBeenCalled(); expect(session.getState()).toBeNull();
      expect(events.at(-1)).toMatchObject({ outcome: 'error' });
    } finally { session.dispose(); }
  });

  it('uses the start validator for pointer, end validator for click, and global fallback', () => {
    const from = vi.fn(() => true); const to = vi.fn(() => true); const global = vi.fn(() => false); const commit = vi.fn(() => 'proposed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit, validate: global, dragThreshold: 0 });
    session.beginPointer({ ...source, validate: from }, point);
    session.endPointer(point, { ...target, validate: to });
    expect(from).toHaveBeenCalledTimes(1); expect(to).not.toHaveBeenCalled(); expect(global).not.toHaveBeenCalled();
    session.beginClick({ ...source, validate: from }, point); session.click({ ...target, validate: to }, point);
    expect(to).toHaveBeenCalledTimes(1); expect(from).toHaveBeenCalledTimes(1); expect(global).not.toHaveBeenCalled();
    session.beginClick(source, point); session.click(target, point);
    expect(global).toHaveBeenCalledTimes(1); expect(commit).toHaveBeenCalledTimes(2);
  });
  it('does not commit after a handle validator cancels the session reentrantly', () => {
    const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit });
    session.beginClick(source, point);
    session.click({ ...target, validate: () => { session.cancel(); return true; } }, point);
    expect(session.getState()).toBeNull(); expect(commit).not.toHaveBeenCalled();
  });
  it('starts after threshold and publishes a proposed pointer connection in order', () => {
    const commit = vi.fn(() => 'proposed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit, dragThreshold: 2 });
    const events: string[] = [];
    session.subscribe((event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    expect(session.beginPointer(source, point)).toBe(true);
    session.movePointer({ x: 2, y: 0 }, target);
    expect(events).toEqual([]);
    session.movePointer({ x: 3, y: 0 }, target);
    session.endPointer({ x: 3, y: 0 }, target);
    expect(events).toEqual(['connectStart:', 'connectionProgress:', 'connect:proposed', 'connectEnd:proposed']);
    expect(commit).toHaveBeenCalledWith({ source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }, undefined);
    expect(session.getState()).toBeNull();
  });
  it('orders reconnect start/result/end and reports cancellation without claiming success', () => {
    const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'cancelled' });
    const events: string[] = [];
    session.subscribe((event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    session.beginPointer(source, point, { edgeId: 'old', endpoint: 'target' });
    session.endPointer(point, target);
    expect(events).toEqual(['connectStart:', 'reconnectStart:', 'connectEnd:cancelled', 'reconnectEnd:cancelled']);
    expect(session.getState()).toBeNull();
  });
  it('supports click connect, disabled targets and explicit cancellation', () => {
    const session = createWorkflowConnectionSession({ onCommit: () => 'committed' });
    const events: string[] = [];
    session.subscribe((event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    session.click(source, point);
    session.click({ ...target, canEnd: false }, point);
    expect(session.getState()?.input).toBe('click');
    session.click(target, point);
    expect(events).toEqual(['clickConnectStart:', 'connect:committed', 'clickConnectEnd:committed']);
    session.click(source, point); session.cancel();
    expect(events.at(-1)).toBe('clickConnectEnd:cancelled');
  });
  it('reports invalid targets and validates again at drop', () => {
    let valid = true;
    const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit, validate: () => valid, dragThreshold: 0 });
    const outcomes: unknown[] = []; session.subscribe((event) => { if (event.type === 'connectEnd') outcomes.push(event.outcome); });
    session.beginPointer(source, point); session.movePointer({ x: 2, y: 0 }, target);
    expect(session.getState()?.connection).not.toBeNull();
    valid = false; session.endPointer({ x: 2, y: 0 }, target);
    expect(outcomes).toEqual(['invalid']); expect(commit).not.toHaveBeenCalled();
  });
  it('cleans up after callbacks throw or dispose reentrantly', () => {
    const session = createWorkflowConnectionSession({ onCommit: () => { throw new Error('write failed'); }, dragThreshold: 0 });
    const ends: unknown[] = [];
    session.subscribe((event) => { if (event.type === 'connectEnd') ends.push(event.outcome); });
    session.beginPointer(source, point);
    expect(() => session.endPointer(point, target)).toThrow('write failed');
    expect(ends).toEqual(['error']); expect(session.getState()).toBeNull();
    session.subscribe((event) => { if (event.type === 'connectStart') session.dispose(); });
    session.beginPointer(source, point);
    expect(session.getState()).toBeNull();
    expect(() => session.beginPointer(source, point)).toThrow(/disposed/);
  });
  it('distinguishes click same-node restriction from pointer self-loop and supports loose mode', () => {
    const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit, mode: 'loose', dragThreshold: 0 });
    const other = { nodeId: 'a', id: 'other', kind: 'target' as const };
    session.click(source, point); session.click(other, point); expect(commit).not.toHaveBeenCalled();
    session.beginPointer(source, point); session.endPointer(point, other); expect(commit).toHaveBeenCalledTimes(1);
    session.beginPointer(source, point); session.endPointer(point, { ...target, kind: 'source' }); expect(commit).toHaveBeenCalledTimes(2);
  });
  it('does not revive or commit a gesture cancelled by its validation callback', () => {
    const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit, dragThreshold: 0, validate: () => { session.cancel(); return true; } });
    session.beginPointer(source, point); session.movePointer({ x: 4, y: 0 }, target);
    expect(session.getState()).toBeNull(); expect(commit).not.toHaveBeenCalled();
    session.beginPointer(source, point); session.endPointer(point, target);
    expect(session.getState()).toBeNull(); expect(commit).not.toHaveBeenCalled();
    session.click(source, point); session.click(target, point);
    expect(session.getState()).toBeNull(); expect(commit).not.toHaveBeenCalled();
  });
  it('carries host event, instance and original snapshot through reconnect in order', () => {
    const instance = Symbol('canvas');
    const originalEdge = Object.freeze({ id: 'old', source: 'a', target: 'c' });
    const down = new Event('pointerdown'); const move = new Event('pointermove'); const up = new Event('pointerup');
    const events: WorkflowConnectionSessionEvent[] = [];
    const session = createWorkflowConnectionSession({ dragThreshold: 1, onCommit: () => 'proposed' });
    session.subscribe((event) => events.push(event));
    session.beginPointer(source, point, { edgeId: 'old', endpoint: 'target' }, { nativeEvent: down, instance, originalEdge });
    session.movePointer({ x: 3, y: 0 }, target, { nativeEvent: move });
    session.endPointer({ x: 3, y: 0 }, target, { nativeEvent: up });
    expect(events.map(({ type }) => type)).toEqual(['connectStart', 'reconnectStart', 'connectionProgress', 'reconnect', 'connectEnd', 'reconnectEnd']);
    expect(events.map(({ nativeEvent }) => nativeEvent)).toEqual([move, move, move, up, up, up]);
    expect(events.every((event) => event.instance === instance && event.originalEdge !== originalEdge)).toBe(true);
    expect(events.every((event) => event.originalEdge === event.state.originalEdge)).toBe(true);
    expect(events.map(event => event.originalEdge)).toEqual(events.map(() => originalEdge));
    expect(events.map(({ isValid }) => isValid)).toEqual([null, null, true, true, true, true]);
    expect(events.at(-1)?.outcome).toBe('proposed');
  });
  it('keeps target validity distinct from commit outcome and missing events', () => {
    const events: WorkflowConnectionSessionEvent[] = [];
    let valid = true;
    const session = createWorkflowConnectionSession({ dragThreshold: 0, validate: () => valid, onCommit: () => 'cancelled' });
    session.subscribe((event) => events.push(event));
    session.beginPointer(source, point); session.endPointer(point, target);
    expect(events.at(-1)).toMatchObject({ type: 'connectEnd', outcome: 'cancelled', isValid: true, nativeEvent: null });
    valid = false; session.beginPointer(source, point); session.endPointer(point, target);
    expect(events.at(-1)).toMatchObject({ type: 'connectEnd', outcome: 'invalid', isValid: false });
    session.beginPointer(source, point); session.endPointer(point);
    expect(events.at(-1)).toMatchObject({ type: 'connectEnd', outcome: 'invalid', isValid: null });
  });
  it('retains validated same-node click validity without committing and carries keyboard cancellation', () => {
    const events: WorkflowConnectionSessionEvent[] = [];
    const commit = vi.fn(() => 'committed' as const);
    const session = createWorkflowConnectionSession({ onCommit: commit });
    const key = new Event('keydown');
    session.subscribe((event) => events.push(event));
    session.click(source, point, { nativeEvent: key });
    session.click({ nodeId: 'a', id: 'in', kind: 'target' }, point, { nativeEvent: key });
    expect(events.at(-1)).toMatchObject({ type: 'clickConnectEnd', outcome: 'invalid', isValid: true, nativeEvent: key });
    expect(commit).not.toHaveBeenCalled();
    session.click(source, point); session.cancel({ nativeEvent: key });
    expect(events.at(-1)).toMatchObject({ type: 'clickConnectEnd', outcome: 'cancelled', nativeEvent: key });
  });

  it('isolates cyclic edge metadata including mutable built-ins between listeners, calls and host', () => {
    class Opaque { value = 1; }
    const opaque = new Opaque(); const callback = () => 7;
    const original: { id: string; date: Date; map: Map<unknown, unknown>; set: Set<unknown>; self?: unknown; opaque: Opaque; callback: () => number } = { id: 'old', date: new Date(1000), map: new Map(), set: new Set(), opaque, callback };
    original.self = original; original.map.set('edge', original); original.set.add(original);
    const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' }); const observations: number[] = [];
    const input = new Event('pointerdown');
    session.subscribe(event => { const value = event.originalEdge as typeof original; if (!value) return; value.date.setTime(9999); value.map.clear(); value.set.clear(); });
    session.subscribe(event => { const value = event.originalEdge as typeof original; if (!value) return; observations.push(value.date.getTime()); expect(value.self).toBe(value); expect(value.map.get('edge')).toBe(value); expect(value.set.has(value)).toBe(true); expect(value.opaque).toBe(opaque); expect(value.callback).toBe(callback); expect(event.state.originalEdge).toBe(value); if (event.type === 'connectStart') expect(event.nativeEvent).toBe(input); });
    session.beginPointer(source, point, { edgeId: 'old', endpoint: 'target' }, { originalEdge: original, nativeEvent: input });
    original.date.setTime(5000); original.map.clear(); original.set.clear();
    const snapshot = session.getState()!.originalEdge as typeof original; snapshot.date.setTime(7000); snapshot.map.clear(); snapshot.set.clear();
    session.endPointer(point, target);
    expect(observations).toEqual([1000, 1000, 1000, 1000, 1000]); expect(original.date.getTime()).toBe(5000); session.dispose();
  });
});

it('preserves collection cycles when the canvas snapshot is supplied to a session', async () => {
  const { snapshotWorkflowEventData } = await import('../canvas-events.js');
  const original: { id: string; map: Map<string, unknown>; self?: unknown } = { id: 'old', map: new Map() };
  original.self = original; original.map.set('edge', original);
  const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'cancelled' });
  let received: typeof original | undefined;
  session.subscribe(event => { if (event.type === 'reconnectStart') received = event.originalEdge as typeof original; });
  session.beginPointer(source, point, { edgeId: 'old', endpoint: 'target' }, { originalEdge: snapshotWorkflowEventData(original) });
  expect(received?.self).toBe(received); expect(received?.map.get('edge')).toBe(received); expect(received?.map).not.toBe(original.map); session.dispose();
});

describe('connection validator failures', () => {
  it.each(['move', 'end', 'click'] as const)('ends an active %s gesture with error and preserves the validator error', mode => {
    const failure = new Error('validator failed'); const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
    const events: WorkflowConnectionSessionEvent[] = []; session.subscribe(event => events.push(event));
    if (mode === 'click') {
      session.beginClick(source, point); expect(() => session.click({ ...target, validate: () => { throw failure; } }, point)).toThrow(failure);
      expect(events.at(-1)).toMatchObject({ type: 'clickConnectEnd', outcome: 'error' });
    } else {
      session.beginPointer({ ...source, validate: () => { throw failure; } }, point);
      expect(() => mode === 'move' ? session.movePointer(point, target) : session.endPointer(point, target)).toThrow(failure);
      expect(events.at(-1)).toMatchObject({ type: 'connectEnd', outcome: 'error' });
    }
    expect(session.getState()).toBeNull(); session.dispose();
  });
  it('preserves the validator and cleanup failure together', () => {
    const validation = new Error('validator'); const cleanup = new Error('listener');
    const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
    session.subscribe(event => { if (event.type === 'connectEnd') throw cleanup; });
    session.beginPointer({ ...source, validate: () => { throw validation; } }, point);
    let failure: unknown; try { session.endPointer(point, target); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors).toEqual([validation, cleanup]); session.dispose();
  });
  it('does not terminate a new gesture started when the failing validator cancels its own gesture', () => {
    const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
    const failure = new Error('old validator');
    session.beginPointer({ ...source, validate: () => { session.cancel(); session.beginClick(target, point); throw failure; } }, point);
    expect(() => session.endPointer(point, target)).toThrow(failure); expect(session.getState()).toMatchObject({ input: 'click', start: target }); session.dispose();
  });
});
it('keeps the fixed endpoint when reconnecting loose same-kind handles and validates the oriented result', () => {
  const validate = vi.fn(() => true); const commit = vi.fn(() => 'committed' as const); const session = createWorkflowConnectionSession({ mode: 'loose', dragThreshold: 0, validate, onCommit: commit });
  const fixedTarget = { nodeId: 'old-target', id: 'right', kind: 'source' as const }; const newSource = { nodeId: 'new-source', id: 'other', kind: 'source' as const };
  session.beginPointer(fixedTarget, point, { edgeId: 'old', endpoint: 'source' }); session.endPointer(point, newSource);
  const expected = { source: 'new-source', sourceHandle: 'other', target: 'old-target', targetHandle: 'right' }; expect(validate).toHaveBeenCalledWith(expected); expect(commit).toHaveBeenCalledWith(expected, { edgeId: 'old', endpoint: 'source' });
  const fixedSource = { nodeId: 'old-source', id: 'left', kind: 'target' as const }; const newTarget = { nodeId: 'new-target', id: 'other', kind: 'target' as const };
  session.beginClick(fixedSource, point, { edgeId: 'old', endpoint: 'target' }); session.click(newTarget, point);
  const expectedNext = { source: 'old-source', sourceHandle: 'left', target: 'new-target', targetHandle: 'other' }; expect(validate).toHaveBeenCalledWith(expectedNext); expect(commit).toHaveBeenCalledWith(expectedNext, { edgeId: 'old', endpoint: 'target' }); session.dispose();
});

it('does not cancel a replacement gesture when an invalid validator result arrives reentrantly', () => {
  const commit = vi.fn(() => 'committed' as const); let session: ReturnType<typeof createWorkflowConnectionSession>;
  session = createWorkflowConnectionSession({ onCommit: commit, dragThreshold: 0, validate: (() => {
    session.cancel(); session.beginClick(target, point); return Promise.resolve(false);
  }) as never });
  try {
    session.beginPointer(source, point);
    expect(() => session.endPointer(point, target)).toThrow(/validator.*boolean/i);
    expect(session.getState()).toMatchObject({ input: 'click', start: { nodeId: 'b' } }); expect(commit).not.toHaveBeenCalled();
  } finally { session.dispose(); }
});
