import { expect, it, vi } from 'vitest';
import { createWorkflowLifecycle } from '../lifecycle.js';
import { observeWorkflowNodesInitialized } from '../nodes-initialized.js';
const measured = (id: string, hidden = false) => ({
  id,
  hidden,
  width: 100,
  height: 50,
  handleBoundsResolved: true,
});
it('tracks empty, visible and hidden measurements and dynamic option changes', () => {
  const lifecycle = createWorkflowLifecycle();
  const visible = observeWorkflowNodesInitialized(lifecycle);
  const all = observeWorkflowNodesInitialized(lifecycle, {
    includeHiddenNodes: true,
  });
  expect(visible.get()).toBe(false);
  expect(all.get()).toBe(false);
  lifecycle.mount();
  lifecycle.setNodeMeasurements([]);
  expect(visible.get()).toBe(false);
  lifecycle.setNodeMeasurements([{ id: 'a' }]);
  expect(visible.get()).toBe(false);
  lifecycle.setNodeMeasurements([measured('a'), { id: 'b', hidden: true }]);
  expect(visible.get()).toBe(true);
  expect(all.get()).toBe(false);
  lifecycle.setNodeMeasurements([measured('a'), measured('b', true)]);
  expect(all.get()).toBe(true);
  expect(lifecycle.getSnapshot().nodesMeasured).toBe(true);
  lifecycle.setNodeMeasurements([measured('a'), { id: 'b', hidden: true }]);
  expect(all.get()).toBe(false);
  expect(visible.get()).toBe(true);
  visible.setOptions({ includeHiddenNodes: true });
  expect(visible.get()).toBe(false);
  lifecycle.setNodeMeasurements([{ id: 'b', hidden: true }]);
  visible.setOptions({});
  expect(visible.get()).toBe(true);
  visible.destroy();
  all.destroy();
  lifecycle.dispose();
});
it('requires positive dimensions and resolved handle bounds; resets on graph changes and dispose', () => {
  const lifecycle = createWorkflowLifecycle();
  lifecycle.mount();
  const observer = observeWorkflowNodesInitialized(lifecycle);
  const listener = vi.fn();
  observer.subscribe(listener);
  lifecycle.setNodeMeasurements([{ id: 'a', width: 100, height: 50 }]);
  expect(observer.get()).toBe(false);
  lifecycle.setNodeMeasurements([
    { id: 'a', width: 100, height: 0, handleBoundsResolved: true },
  ]);
  expect(observer.get()).toBe(false);
  lifecycle.setNodeMeasurements([measured('a')]);
  expect(observer.get()).toBe(true);
  lifecycle.setNodeMeasurements([measured('a'), { id: 'b' }]);
  expect(observer.get()).toBe(false);
  lifecycle.setNodeMeasurements([measured('a'), measured('b')]);
  expect(observer.get()).toBe(true);
  lifecycle.dispose();
  expect(observer.get()).toBe(false);
  expect(listener.mock.calls.map(([v]) => v)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  expect(() => observer.setOptions({})).toThrow(/destroyed/);
});
it('handles reentrant option changes without sending stale state to later listeners', () => {
  const lifecycle = createWorkflowLifecycle();
  lifecycle.mount();
  const observer = observeWorkflowNodesInitialized(lifecycle);
  const second = vi.fn();
  observer.subscribe((value) => {
    if (value) observer.setOptions({ includeHiddenNodes: true });
  });
  observer.subscribe(second);
  lifecycle.setNodeMeasurements([measured('a'), { id: 'b', hidden: true }]);
  expect(observer.get()).toBe(false);
  expect(second).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledWith(false, true);
  observer.destroy();
  lifecycle.setNodeMeasurements([measured('a'), measured('b', true)]);
  expect(second).toHaveBeenCalledTimes(1);
  lifecycle.dispose();
});

it('cleans up after a listener throws while the lifecycle is disposed', () => {
  const lifecycle = createWorkflowLifecycle();
  lifecycle.mount();
  lifecycle.setNodeMeasurements([measured('a')]);
  const observer = observeWorkflowNodesInitialized(lifecycle);
  observer.subscribe((value) => {
    if (!value) throw new Error('observer failed');
  });
  expect(() => lifecycle.dispose()).toThrow('observer failed');
  expect(observer.get()).toBe(false);
  expect(() => observer.setOptions({})).toThrow(/destroyed/);
  observer.destroy();
});
