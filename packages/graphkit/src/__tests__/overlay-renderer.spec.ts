// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowOverlayRenderer } from '../overlay-renderer.js';

afterEach(() => document.body.replaceChildren());
const placement = { bounds: { x: 20, y: 30, width: 100, height: 40 }, zIndex: 4 };

it('coalesces synchronous nested placement changes and flushes after errors', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const onStackingChange = vi.fn(); const overlay = createWorkflowOverlayRenderer(scene, { onStackingChange });
  const factory = () => ({ update() {}, dispose() {} });
  overlay.batch(() => {
    overlay.mount('n', 'a', factory, null, placement);
    overlay.batch(() => overlay.mount('n', 'b', factory, null, placement));
    overlay.update('n', 'a', null, placement);
    expect(onStackingChange).not.toHaveBeenCalled();
  });
  expect(onStackingChange).toHaveBeenCalledTimes(1);
  expect(scene.querySelectorAll('[data-workflow-control-owner]')).toHaveLength(2);
  expect(() => overlay.batch(() => { overlay.remove('n', 'a'); throw new Error('failed'); })).toThrow('failed');
  expect(onStackingChange).toHaveBeenCalledTimes(2);
  expect(scene.querySelectorAll('[data-workflow-control-owner]')).toHaveLength(1);
  overlay.destroy();
});
it('retains both the operation and stacking errors when the batch flush fails', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const operationError = new Error('operation'); const stackingError = new Error('stacking');
  const overlay = createWorkflowOverlayRenderer(scene, { onStackingChange: () => { throw stackingError; } });
  try {
    overlay.batch(() => { overlay.mount('n', 'a', () => ({ update() {}, dispose() {} }), null, placement); throw operationError; });
    throw new Error('expected batch to fail');
  } catch (error) {
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toEqual([operationError, stackingError]);
  }
  expect(() => overlay.destroy()).toThrow('cleanup failed');
});

it('mounts and updates a host renderer in one canvas without disturbing another', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); document.body.append(first, second);
  const a = createWorkflowOverlayRenderer<{ label: string }>(first); const b = createWorkflowOverlayRenderer<{ label: string }>(second);
  const dispose = vi.fn(); const update = vi.fn();
  const factory = (container: HTMLElement, value: { label: string }) => { container.textContent = value.label; return { update, dispose }; };
  a.mount('node', 'toolbar', factory, { label: 'First' }, placement);
  b.mount('node', 'toolbar', factory, { label: 'Other' }, placement);
  expect(first.textContent).toContain('First'); expect(second.textContent).toContain('Other');
  a.update('node', 'toolbar', { label: 'Updated' }, { ...placement, bounds: { ...placement.bounds, x: 50 } });
  expect(update).toHaveBeenCalledWith({ label: 'Updated' }); expect(first.querySelector<HTMLElement>('[data-workflow-control-owner]')?.style.left).toBe('50px');
  expect(a.remove('node', 'toolbar')).toBe(true); expect(dispose).toHaveBeenCalledTimes(1); expect(second.textContent).toContain('Other');
  a.destroy(); b.destroy(); expect(dispose).toHaveBeenCalledTimes(2);
});
it('preserves focus while repositioning and uses host fallback on hide or removal', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); document.body.append(scene, fallback);
  const overlay = createWorkflowOverlayRenderer(scene, { focusFallback: () => fallback });
  overlay.mount('n', 'actions', container => { const button = document.createElement('button'); button.textContent = 'Edit'; container.append(button); return { update() {}, dispose() {} }; }, null, placement);
  const button = scene.querySelector<HTMLButtonElement>('button')!; button.focus();
  overlay.update('n', 'actions', null, { ...placement, bounds: { ...placement.bounds, x: 100 } }); expect(document.activeElement).toBe(button);
  overlay.update('n', 'actions', null, { ...placement, visible: false }); expect(document.activeElement).toBe(fallback);
  overlay.update('n', 'actions', null, placement); button.focus(); overlay.remove('n', 'actions'); expect(document.activeElement).toBe(fallback);
  overlay.destroy();
});
it('rejects duplicates and invalid placement before calling a host renderer, and cleans up on failures', () => {
  const scene = document.createElement('div'); document.body.append(scene); const overlay = createWorkflowOverlayRenderer(scene);
  const factory = vi.fn(() => ({ update() {}, dispose() {} }));
  expect(() => overlay.mount('a', 'b', factory, null, { ...placement, zIndex: NaN })).toThrow(TypeError); expect(factory).not.toHaveBeenCalled();
  overlay.mount('a', 'b', factory, null, placement); expect(() => overlay.mount('a', 'b', factory, null, placement)).toThrow(/already/); expect(factory).toHaveBeenCalledTimes(1);
  expect(() => overlay.mount('x', 'y', () => { throw new Error('mount failed'); }, null, placement)).toThrow('mount failed');
  expect(scene.querySelectorAll('[data-workflow-control-owner]')).toHaveLength(1);
  overlay.destroy(); expect(scene.childElementCount).toBe(0);
});
it('finishes cleanup for other overlays when one renderer throws during disposal', () => {
  const scene = document.createElement('div'); document.body.append(scene); const overlay = createWorkflowOverlayRenderer(scene); const other = vi.fn();
  overlay.mount('a', 'one', () => ({ update() {}, dispose() { throw new Error('dispose failed'); } }), null, placement);
  overlay.mount('b', 'two', () => ({ update() {}, dispose: other }), null, placement);
  expect(() => overlay.destroy()).toThrow(/cleanup failed/); expect(other).toHaveBeenCalledOnce(); expect(scene.childElementCount).toBe(0);
  expect(() => overlay.destroy()).not.toThrow();
});

it('rolls back an owned mount when stacking notification fails, preserving cleanup errors', () => {
  const scene = document.createElement('div'); document.body.append(scene); const failure = new Error('stacking failed'); const cleanup = new Error('dispose failed'); let calls = 0;
  const overlay = createWorkflowOverlayRenderer(scene, { onStackingChange: () => { if (++calls === 1) throw failure; } }); const dispose = vi.fn(() => { throw cleanup; });
  try { overlay.mount('n', 'key', () => ({ update() {}, dispose }), null, placement); throw new Error('expected failure'); }
  catch (error) { expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([failure, cleanup]); }
  expect(dispose).toHaveBeenCalledOnce(); expect(scene.querySelector('[data-workflow-control-owner="n"]')).toBeNull(); expect(() => overlay.mount('n', 'key', () => ({ update() {}, dispose() {} }), null, placement)).not.toThrow(); overlay.destroy(); scene.remove();
});
it('does not roll back a reentrant replacement when the original stacking callback fails', () => {
  const scene = document.createElement('div'); document.body.append(scene); const failure = new Error('stacking failed'); const oldDispose = vi.fn(); const newDispose = vi.fn(); let initial = true;
  const overlay = createWorkflowOverlayRenderer(scene, { onStackingChange: () => { if (!initial) return; initial = false; overlay.remove('n', 'key'); overlay.mount('n', 'key', container => { container.textContent = 'replacement'; return { update() {}, dispose: newDispose }; }, null, placement); throw failure; } });
  expect(() => overlay.mount('n', 'key', () => ({ update() {}, dispose: oldDispose }), null, placement)).toThrow(failure); expect(oldDispose).toHaveBeenCalledOnce(); expect(newDispose).not.toHaveBeenCalled(); expect(scene.textContent).toContain('replacement'); overlay.destroy(); expect(newDispose).toHaveBeenCalledOnce(); scene.remove();
});
it('keeps both disposal and rollback notification errors after a failed mount', () => {
  const scene = document.createElement('div'); document.body.append(scene); const stackFailure = new Error('stacking'); const disposeFailure = new Error('dispose');
  const overlay = createWorkflowOverlayRenderer(scene, { onStackingChange: () => { throw stackFailure; } });
  try { overlay.mount('n', 'key', () => ({ update() {}, dispose() { throw disposeFailure; } }), null, placement); throw new Error('expected failure'); }
  catch (error) { const outer = error as AggregateError; expect(outer.errors[0]).toBe(stackFailure); expect((outer.errors[1] as AggregateError).errors).toEqual([disposeFailure, stackFailure]); }
  expect(() => overlay.destroy()).toThrow(); scene.remove();
});
