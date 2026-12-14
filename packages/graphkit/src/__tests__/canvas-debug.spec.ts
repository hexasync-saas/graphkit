import { expect, it, vi } from 'vitest';
import type { WorkflowCanvas } from '../canvas.js';
import { createWorkflowDebugObserver } from '../canvas-debug.js';

function source() {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const on = vi.fn((name: string, callback: (...args: unknown[]) => void) => {
    let group = listeners.get(name);
    if (!group) {
      group = new Set();
      listeners.set(name, group);
    }
    group.add(callback);
    return () => {
      group!.delete(callback);
    };
  });
  return {
    on,
    listeners,
    emit(name: string, payload: unknown) {
      for (const listener of [...(listeners.get(name) ?? [])])
        listener(payload);
    },
  };
}
it('is opt-in, sends only static event names and releases every subscription', () => {
  const events = source();
  const sink = vi.fn();
  const consoleLog = vi.spyOn(console, 'log');
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
  );
  expect(events.on).not.toHaveBeenCalled();
  debug.setEnabled(true);
  events.emit('nodeClick', {
    node: { data: { secret: 'not-for-debug' } },
    nativeEvent: { token: 'private' },
  });
  events.emit('error', { diagnostic: { message: 'private' } });
  events.emit('nodeMouseMove', { secret: 'private' });
  expect(sink.mock.calls).toEqual([['nodeClick'], ['error']]);
  expect(consoleLog).not.toHaveBeenCalled();
  debug.setEnabled(false);
  expect(
    [...events.listeners.values()].every((group) => group.size === 0),
  ).toBe(true);
  events.emit('nodeClick', {});
  expect(sink).toHaveBeenCalledTimes(2);
  debug.setEnabled(true);
  events.emit('nodeClick', {});
  expect(sink).toHaveBeenCalledTimes(3);
  debug.destroy();
  debug.destroy();
  expect(
    [...events.listeners.values()].every((group) => group.size === 0),
  ).toBe(true);
  expect(() => debug.setEnabled(true)).toThrow(/disposed/);
  consoleLog.mockRestore();
});
it('supports reentrant disabling from a sink', () => {
  const events = source();
  let debug!: ReturnType<typeof createWorkflowDebugObserver>;
  const sink = vi.fn(() => debug.setEnabled(false));
  debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
  );
  debug.setEnabled(true);
  events.emit('nodeClick', {});
  events.emit('error', {});
  expect(sink).toHaveBeenCalledTimes(1);
  expect(debug.isEnabled()).toBe(false);
  expect(
    [...events.listeners.values()].every((group) => group.size === 0),
  ).toBe(true);
  debug.destroy();
});
it('rolls back prior subscriptions when registration fails', () => {
  const events = source();
  const original = events.on.getMockImplementation()!;
  events.on.mockImplementation((name, callback) => {
    if (name === 'error') throw new Error('subscription failed');
    return original(name, callback);
  });
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    vi.fn(),
  );
  expect(() => debug.setEnabled(true)).toThrow('subscription failed');
  expect(debug.isEnabled()).toBe(false);
  expect(
    [...events.listeners.values()].every((group) => group.size === 0),
  ).toBe(true);
  debug.destroy();
});
it('forwards raw payload only when explicitly requested and enables high frequency events', () => {
  const events = source();
  const sink = vi.fn();
  const payload = { data: { secret: 'host-owned' } };
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
    { includePayload: true, includeHighFrequency: true },
  );
  debug.setEnabled(true);
  events.emit('nodeMouseMove', payload);
  expect(sink).toHaveBeenCalledWith('nodeMouseMove', payload);
  debug.destroy();
});
it('gives the host sanitizer explicit access without forwarding raw payload', () => {
  const events = source();
  const sink = vi.fn();
  const sanitize = vi.fn((_name, _payload) => ({ safe: true }));
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
    { sanitize },
  );
  debug.setEnabled(true);
  events.emit('error', { secret: 'private' });
  expect(sanitize).toHaveBeenCalledTimes(1);
  expect(sink).toHaveBeenCalledWith('error', { safe: true });
  debug.destroy();
});
it('snapshots payload policy and does not emit after reentrant sanitizer disposal', () => {
  const events = source();
  const sink = vi.fn();
  const settings = { includePayload: false };
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
    settings,
  );
  settings.includePayload = true;
  debug.setEnabled(true);
  events.emit('nodeClick', { secret: 'host-data' });
  expect(sink.mock.calls).toEqual([['nodeClick']]);
  debug.destroy();
  let second!: ReturnType<typeof createWorkflowDebugObserver>;
  second = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
    {
      sanitize: () => {
        second.destroy();
        return 'late';
      },
    },
  );
  second.setEnabled(true);
  events.emit('nodeClick', {});
  expect(sink).toHaveBeenCalledTimes(1);
});
it('keeps discrete phases of combined events while suppressing high-frequency progress by default', () => {
  const events = source();
  const sink = vi.fn();
  const debug = createWorkflowDebugObserver(
    events as unknown as WorkflowCanvas,
    sink,
  );
  debug.setEnabled(true);
  events.emit('move', { type: 'progress' });
  events.emit('move', { type: 'start' });
  events.emit('selectionGesture', { phase: 'progress' });
  events.emit('selectionGesture', { phase: 'end' });
  events.emit('connection', { type: 'connectionProgress' });
  events.emit('connection', { type: 'connectEnd' });
  events.emit('viewport', { type: 'change' });
  events.emit('viewport', { type: 'end' });
  expect(sink.mock.calls).toEqual([
    ['move'],
    ['selectionGesture'],
    ['connection'],
    ['viewport'],
  ]);
  debug.destroy();
});
