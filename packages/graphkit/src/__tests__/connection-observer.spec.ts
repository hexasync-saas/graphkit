import { expect, it, vi } from 'vitest';
import { createWorkflowConnectionSession } from '../connection-session.js';
import { observeWorkflowConnection } from '../connection-observer.js';
const from = { nodeId: 'a', id: 'out', kind: 'source' as const };
const target = { nodeId: 'b', id: 'in', kind: 'target' as const };
it('observes pointer, validity, native events, controlled outcome and viewport changes independently', () => {
  const session = createWorkflowConnectionSession({
    onCommit: () => 'proposed',
    dragThreshold: 0,
  });
  let zoom = 2;
  let viewport = () => {};
  const cleanup = vi.fn();
  const observer = observeWorkflowConnection(session, {
    screenToFlow: (p) => ({ x: p.x / zoom, y: p.y / zoom }),
    subscribeViewport: (listener) => {
      viewport = listener;
      return cleanup;
    },
  });
  const events: unknown[] = [];
  observer.subscribe((event) => events.push(event));
  const down = new Event('pointerdown');
  const move = new Event('pointermove');
  const up = new Event('pointerup');
  session.beginPointer(from, { x: 10, y: 20 }, undefined, {
    nativeEvent: down,
  });
  expect(observer.get()).toMatchObject({
    inProgress: true,
    to: { x: 5, y: 10 },
  });
  session.movePointer({ x: 30, y: 40 }, target, { nativeEvent: move });
  expect(observer.get()).toMatchObject({
    session: { isValid: true },
    to: { x: 15, y: 20 },
  });
  zoom = 1;
  viewport();
  expect(observer.get().to).toEqual({ x: 30, y: 40 });
  expect((events.at(-1) as { nativeEvent: unknown }).nativeEvent).toBeNull();
  session.endPointer({ x: 30, y: 40 }, target, { nativeEvent: up });
  expect(observer.get()).toEqual({
    inProgress: false,
    session: null,
    to: null,
  });
  expect(events.at(-1)).toMatchObject({ nativeEvent: up, outcome: 'proposed' });
  observer.destroy();
  expect(cleanup).toHaveBeenCalledTimes(1);
  session.dispose();
});
it('replays current session at attach, isolates sessions, click cancel, and listener-owned copies', () => {
  const first = createWorkflowConnectionSession({
    onCommit: () => 'committed',
  });
  const second = createWorkflowConnectionSession({
    onCommit: () => 'committed',
  });
  first.click(from, { x: 1, y: 2 });
  const a = observeWorkflowConnection(first, { screenToFlow: (p) => p });
  const b = observeWorkflowConnection(second, { screenToFlow: (p) => p });
  expect(a.get().inProgress).toBe(true);
  expect(b.get().inProgress).toBe(false);
  const seen = vi.fn();
  a.subscribe((event) => {
    if (event.state.session)
      expect(() => {
        (event.state.session!.pointer as { x: number }).x = 999;
      }).toThrow();
  });
  a.subscribe(seen);
  first.movePointer({ x: 4, y: 5 }, target);
  expect(seen).toHaveBeenCalledWith(
    expect.objectContaining({
      state: expect.objectContaining({ to: { x: 4, y: 5 } }),
    }),
  );
  const esc = new Event('keydown');
  first.cancel({ nativeEvent: esc });
  expect(seen.mock.calls.at(-1)?.[0]).toMatchObject({
    state: { inProgress: false },
    nativeEvent: esc,
    outcome: 'cancelled',
  });
  expect(b.get().inProgress).toBe(false);
  a.destroy();
  b.destroy();
  first.dispose();
  second.dispose();
});
it('keeps new reentrant gesture state and does not deliver stale notifications', () => {
  let session: ReturnType<typeof createWorkflowConnectionSession>;
  session = createWorkflowConnectionSession({
    dragThreshold: 0,
    onCommit: () => {
      session.beginClick(from, { x: 7, y: 8 });
      return 'committed';
    },
  });
  const observer = observeWorkflowConnection(session, {
    screenToFlow: (p) => p,
  });
  const seen: unknown[] = [];
  observer.subscribe((event) => seen.push(event.state));
  session.beginPointer(from, { x: 0, y: 0 });
  session.endPointer({ x: 1, y: 2 }, target);
  expect(observer.get()).toMatchObject({
    inProgress: true,
    session: { input: 'click' },
    to: { x: 7, y: 8 },
  });
  expect(seen.at(-1)).toMatchObject({ session: { input: 'click' } });
  observer.destroy();
  session.dispose();
});

it('reflects invalid target and keeps cancelled outcomes distinct from validity', () => {
  let valid = false;
  const session = createWorkflowConnectionSession({
    dragThreshold: 0,
    validate: () => valid,
    onCommit: () => 'cancelled',
  });
  const observer = observeWorkflowConnection(session, {
    screenToFlow: (p) => p,
  });
  const events: unknown[] = [];
  observer.subscribe((value) => events.push(value));
  session.beginPointer(from, { x: 0, y: 0 });
  session.movePointer({ x: 3, y: 0 }, target);
  expect(observer.get().session?.isValid).toBe(false);
  session.endPointer({ x: 3, y: 0 }, target);
  expect(events.at(-1)).toMatchObject({ outcome: 'invalid' });
  valid = true;
  session.beginPointer(from, { x: 0, y: 0 });
  session.movePointer({ x: 3, y: 0 }, target);
  expect(observer.get().session?.isValid).toBe(true);
  session.endPointer({ x: 3, y: 0 }, target);
  expect(events.at(-1)).toMatchObject({ outcome: 'cancelled' });
  observer.destroy();
  session.dispose();
});

it('clears the observed in-progress state when validation throws', () => {
  const error = new Error('validator'); const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
  const observer = observeWorkflowConnection(session, { screenToFlow: point => point }); const events: unknown[] = []; observer.subscribe(event => events.push(event));
  session.beginPointer({ ...from, validate: () => { throw error; } }, { x: 0, y: 0 });
  expect(() => session.movePointer({ x: 1, y: 0 }, target)).toThrow(error);
  expect(observer.get().inProgress).toBe(false); expect(events.at(-1)).toMatchObject({ outcome: 'error' }); observer.destroy(); session.dispose();
});

it.each(['pointer', 'click'] as const)('clears the observer when a %s start listener fails', mode => {
  const error = new Error('start listener'); const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
  const observer = observeWorkflowConnection(session, { screenToFlow: point => point }); const observed: unknown[] = []; observer.subscribe(event => observed.push(event));
  session.subscribe(event => { if (event.type === (mode === 'pointer' ? 'connectStart' : 'clickConnectStart')) throw error; });
  expect(() => mode === 'pointer' ? session.beginPointer(from, { x: 0, y: 0 }) : session.beginClick(from, { x: 0, y: 0 })).toThrow(error);
  expect(session.getState()).toBeNull(); expect(observer.get().inProgress).toBe(false); expect(observed.at(-1)).toMatchObject({ outcome: 'error' });
  observer.destroy(); session.dispose();
});
it('keeps a new connection alive if a failing start listener cancels and restarts', () => {
  const error = new Error('old start'); const session = createWorkflowConnectionSession({ dragThreshold: 0, onCommit: () => 'committed' });
  let first = true; session.subscribe(event => { if (first && event.type === 'connectStart') { first = false; session.cancel(); session.beginClick(target, { x: 2, y: 0 }); throw error; } });
  expect(() => session.beginPointer(from, { x: 0, y: 0 })).toThrow(error);
  expect(session.getState()).toMatchObject({ input: 'click', start: target }); session.dispose();
});
