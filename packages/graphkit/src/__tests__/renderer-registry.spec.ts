// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowRendererRegistry, type WorkflowRendererContext } from '../renderer-registry.js';

type Context = WorkflowRendererContext<{ label: string }, { x: number }, { select(): void }>;
const context = (label = 'A'): Context => ({ id: 'a', type: 'custom', state: { label }, geometry: { x: 2 }, commands: { select() {} } });

describe('framework-neutral renderer registry', () => {
  it('mounts, updates and disposes exactly once; registrations remain per instance', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<Context>(errors);
    const other = createWorkflowRendererRegistry<Context>(errors);
    const update = vi.fn(); const dispose = vi.fn();
    const container = document.createElement('div');
    const factory = vi.fn((target: Element, ctx: Context) => { target.textContent = ctx.state.label; return { update, dispose }; });
    const unregister = registry.register('node', 'custom', factory);
    expect(other.has('node', 'custom')).toBe(false);
    const handle = registry.mount('node', 'custom', container, context());
    expect(container.textContent).toBe('A');
    handle.update(context('B'));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ state: { label: 'B' } }));
    handle.dispose(); handle.dispose(); unregister();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(container.childNodes).toHaveLength(0);
    expect(() => handle.update(context())).toThrow(/disposed/);
    expect(errors).not.toHaveBeenCalled();
  });
  it('notifies changes and an old unregister cannot remove its replacement', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const events: string[] = [];
    const unsubscribe = registry.subscribe(({ kind, type }) => events.push(`${kind}:${type}`));
    const factory = () => ({ update() {}, dispose() {} });
    const old = registry.register('edge', 'custom', factory);
    const current = registry.register('edge', 'custom', factory);
    old(); expect(registry.has('edge', 'custom')).toBe(true);
    current(); unsubscribe();
    expect(registry.has('edge', 'custom')).toBe(false);
    expect(events).toEqual(['edge:custom', 'edge:custom', 'edge:custom']);
  });
  it('rolls back a failed initial registration and notifies subscribers of the rollback', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const failure = new Error('listener failed'); const observed: boolean[] = [];
    registry.subscribe(() => { if (registry.has('node', 'custom')) throw failure; });
    registry.subscribe(() => { observed.push(registry.has('node', 'custom')); });
    expect(() => registry.register('node', 'custom', () => ({ update() {}, dispose() {} }))).toThrow(failure);
    expect(registry.has('node', 'custom')).toBe(false);
    expect(observed).toEqual([true, false]);
  });
  it('restores the previous factory when replacing a registration fails', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const old = vi.fn(() => ({ update() {}, dispose() {} }));
    const replacement = vi.fn(() => ({ update() {}, dispose() {} }));
    const unregister = registry.register('node', 'custom', old);
    let fail = true;
    registry.subscribe(() => { if (fail) { fail = false; throw new Error('replacement failed'); } });
    expect(() => registry.register('node', 'custom', replacement)).toThrow('replacement failed');
    registry.mount('node', 'custom', document.createElement('div'), context()).dispose();
    expect(old).toHaveBeenCalledTimes(1); expect(replacement).not.toHaveBeenCalled();
    unregister(); expect(registry.has('node', 'custom')).toBe(false);
  });
  it('rolls back a failed unregister and allows it to be retried', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const unregister = registry.register('node', 'custom', () => ({ update() {}, dispose() {} }));
    let fail = true; registry.subscribe(() => { if (fail) { fail = false; throw new Error('unregister failed'); } });
    expect(unregister).toThrow('unregister failed');
    expect(registry.has('node', 'custom')).toBe(true);
    unregister(); expect(registry.has('node', 'custom')).toBe(false);
  });
  it('reports both notification and rollback notification failures', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const failure = new Error('always failed'); registry.subscribe(() => { throw failure; });
    let thrown: unknown;
    try { registry.register('node', 'custom', () => ({ update() {}, dispose() {} })); } catch (error) { thrown = error; }
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([failure, failure]);
    expect(registry.has('node', 'custom')).toBe(false);
  });
  it('does not overwrite a reentrant replacement when an earlier notification fails', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    const nested = vi.fn(() => ({ update() {}, dispose() {} }));
    let unregisterNested: (() => void) | undefined; let inside = false;
    registry.subscribe(() => { if (!inside) { inside = true; unregisterNested = registry.register('node', 'custom', nested); throw new Error('outer failed'); } });
    expect(() => registry.register('node', 'custom', () => ({ update() {}, dispose() {} }))).toThrow('outer failed');
    registry.mount('node', 'custom', document.createElement('div'), context()).dispose();
    expect(nested).toHaveBeenCalledTimes(1);
    unregisterNested!(); expect(registry.has('node', 'custom')).toBe(false);
  });
  it('rolls back only the failing key when a listener registers an unrelated type', () => {
    const registry = createWorkflowRendererRegistry<Context>(vi.fn());
    let nested = false;
    registry.subscribe(({ type }) => {
      if (type === 'custom' && !nested) {
        nested = true;
        registry.register('node', 'other', () => ({ update() {}, dispose() {} }));
        throw new Error('custom failed');
      }
    });
    expect(() => registry.register('node', 'custom', () => ({ update() {}, dispose() {} }))).toThrow('custom failed');
    expect(registry.has('node', 'custom')).toBe(false);
    expect(registry.has('node', 'other')).toBe(true);
  });
  it('reports mount failure and shows accessible fallback in HTML and SVG', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<Context>(errors);
    registry.register('handle', 'custom', () => { throw new Error('mount failed'); });
    for (const container of [document.createElement('div'), document.createElementNS('http://www.w3.org/2000/svg', 'g')]) {
      const handle = registry.mount('handle', 'custom', container, context());
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('handle a');
      expect(() => handle.update(context())).toThrow(/remount/);
      handle.dispose();
      expect(container.childNodes).toHaveLength(0);
    }
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ phase: 'mount', kind: 'handle', type: 'custom', id: 'a' }));
  });
  it('reports failed updates, disposes once, and permits a fresh mount', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<Context>(errors);
    const dispose = vi.fn();
    registry.register('node', 'custom', () => ({ update: () => { throw new Error('update failed'); }, dispose }));
    const container = document.createElement('div'); const handle = registry.mount('node', 'custom', container, context());
    handle.update(context('B'));
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ phase: 'update', id: 'a' }));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    handle.dispose(); expect(dispose).toHaveBeenCalledTimes(1);
    const next = registry.mount('node', 'custom', container, context()); next.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
  });
  it('cleans up an invalid renderer result and reports disposal failures', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<Context>(errors);
    const dispose = vi.fn(() => { throw undefined; });
    registry.register('node', 'custom', () => ({ dispose }) as unknown as { update(context: Context): void; dispose(): void });
    const container = document.createElement('div');
    const handle = registry.mount('node', 'custom', container, context());
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls.map(([failure]) => failure.phase)).toEqual(['mount', 'dispose']);
    handle.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

it('does not recreate fallback or dispose twice when an update disposes itself before throwing', () => {
  const failures: { phase: string; error: unknown }[] = []; const registry = createWorkflowRendererRegistry<Context>(failure => failures.push(failure));
  const container = document.createElement('div'); const error = new Error('update failed'); const dispose = vi.fn();
  let handle: ReturnType<typeof registry.mount>;
  registry.register('node', 'custom', target => { target.textContent = 'content'; return { update() { handle.dispose(); throw error; }, dispose }; });
  handle = registry.mount('node', 'custom', container, context()); handle.update(context('next'));
  expect(dispose).toHaveBeenCalledOnce(); expect(container.childNodes).toHaveLength(0);
  expect(failures).toEqual([expect.objectContaining({ phase: 'update', error })]);
  expect(() => handle.update(context())).toThrow(/disposed/);
});

it('does not recreate fallback when failure cleanup reentrantly disposes the handle', () => {
  const failures: { phase: string; error: unknown }[] = []; const registry = createWorkflowRendererRegistry<Context>(failure => failures.push(failure));
  const container = document.createElement('div'); const error = new Error('update failed'); let handle: ReturnType<typeof registry.mount>;
  const dispose = vi.fn(() => handle.dispose());
  registry.register('node', 'custom', target => { target.textContent = 'content'; return { update() { throw error; }, dispose }; });
  handle = registry.mount('node', 'custom', container, context()); handle.update(context('next'));
  expect(dispose).toHaveBeenCalledOnce(); expect(container.childNodes).toHaveLength(0);
  expect(failures).toEqual([expect.objectContaining({ phase: 'update', error })]);
});
