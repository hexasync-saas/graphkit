// @vitest-environment jsdom
// F08 / CAP-3 (proposal): host content per resize control (Vue Flow ResizeControl slot) and per-position appearance.
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasOptions, type WorkflowResizeControlError, type WorkflowResizeControlRenderContext } from '../canvas.js';
import type * as Api from '../index.js';

const node = (extra: Record<string, unknown> = {}) => ({ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 80, selected: true, resizable: true, ...extra });
const ALL = ['e', 'line-e', 'line-n', 'line-s', 'line-w', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'];

function mount(options: WorkflowCanvasOptions, nodes = [node()]) {
  const host = document.createElement('div'); document.body.append(host);
  const failures: WorkflowResizeControlError[] = [];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { onResizeControlError: failure => failures.push(failure), ...options });
  return { host, canvas, failures, done: () => { canvas.destroy(); host.remove(); } };
}
/** A renderer that records every call per `nodeId:control`. */
function recorder(behaviour: { mount?(c: WorkflowResizeControlRenderContext, el: HTMLElement): void; update?(c: WorkflowResizeControlRenderContext): void; dispose?(c: WorkflowResizeControlRenderContext): void } = {}) {
  const mounts: WorkflowResizeControlRenderContext[] = []; const updates: WorkflowResizeControlRenderContext[] = []; const disposed: string[] = [];
  const render = (container: HTMLElement, context: WorkflowResizeControlRenderContext) => {
    mounts.push(context); const child = document.createElement('i'); child.textContent = context.control; container.append(child);
    behaviour.mount?.(context, container);
    return { update: (next: WorkflowResizeControlRenderContext) => { updates.push(next); behaviour.update?.(next); }, dispose: () => { disposed.push(`${context.nodeId}:${context.control}`); behaviour.dispose?.(context); } };
  };
  return { render, mounts, updates, disposed };
}

describe('renderResizeControl', () => {
  it('mounts one canvas-owned container per control with a complete context, and keeps the default glyph', () => {
    const r = recorder(); const m = mount({ renderResizeControl: r.render }, [node({ resizeControls: { handles: ['se', 'e'], lines: ['e'] } })]);
    try {
      expect(r.mounts.map(c => c.control).sort()).toEqual(ALL);
      const se = r.mounts.find(c => c.control === 'se')!;
      expect(se).toEqual({ nodeId: 'a', control: 'se', variant: 'handle', direction: 'se', enabled: true, width: 100, height: 80 });
      expect(Object.isFrozen(se)).toBe(true);
      expect(r.mounts.find(c => c.control === 'line-n')).toMatchObject({ variant: 'line', direction: 'n', enabled: false });
      expect(r.mounts.filter(c => c.enabled).map(c => c.control).sort()).toEqual(['e', 'line-e', 'se']);
      const button = m.host.querySelector<HTMLElement>('[data-resize-handle=se]')!; const container = button.querySelector<HTMLElement>('[data-resize-slot=se]')!;
      expect(container.textContent).toBe('se'); expect(container.style.getPropertyValue('pointer-events')).toBe('none');
      expect(button.querySelector<HTMLElement>('[data-resize-glyph]')!.style.display).toBe('block');
      expect(m.host.querySelector('[data-resize-line=e] [data-resize-slot=line-e]')?.textContent).toBe('line-e');
      expect(m.failures).toEqual([]);
    } finally { m.done(); }
  });

  it('updates only on a size or enabled change, never remounts, and disposes on removal and destroy', () => {
    const r = recorder(); const m = mount({ renderResizeControl: r.render }, [node(), node({ id: 'b', label: 'B', position: { x: 300, y: 10 } })]);
    try {
      m.canvas.graphState.updateNode('a', { label: 'A2' }); m.canvas.graphState.updateNode('a', { position: { x: 20, y: 20 } });
      expect(r.updates).toEqual([]);
      m.canvas.graphState.updateNode('a', { width: 160 });
      expect(r.updates.length).toBe(12); expect(r.updates.every(c => c.nodeId === 'a' && c.width === 160 && c.height === 80)).toBe(true);
      m.canvas.graphState.updateNode('a', { resizeControls: { handles: ['n', 'ne', 'e', 'se', 's', 'sw', 'w'] } });
      expect(r.updates.slice(12).map(c => `${c.control}:${c.enabled}`)).toEqual(['nw:false']);
      expect(r.mounts.length).toBe(24);
      m.canvas.graphState.removeNodes(['a']); expect(r.disposed.filter(k => k.startsWith('a:')).length).toBe(12);
    } finally { m.done(); }
    expect(r.disposed.length).toBe(24);
  });

  it('isolates a render that throws on one control: the canvas mounts, the rest render, the failure is reported', () => {
    const r = recorder({ mount: (c, el) => { if (c.control === 'se') { el.append(document.createElement('b')); throw new Error('se broke'); } } });
    const m = mount({ renderResizeControl: r.render });
    try {
      expect(m.host.querySelector('[data-node-id=a]')).not.toBeNull();
      expect(m.failures).toEqual([{ kind: 'resize-control', type: 'se', id: 'a', phase: 'mount', error: new Error('se broke'), failed: true }]);
      expect(m.host.querySelector('[data-resize-slot=se]')!.childElementCount).toBe(0);
      expect(m.host.querySelectorAll('[data-resize-slot] i').length).toBe(11);
      m.canvas.graphState.updateNode('a', { width: 150 });
      expect(r.updates.map(c => c.control)).not.toContain('se'); expect(r.updates.length).toBe(11);
    } finally { m.done(); }
    expect(r.disposed).not.toContain('a:se'); expect(r.disposed.length).toBe(11);
  });

  it('rejects an invalid instance as a mount failure and reports to the lifecycle without a listener', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { renderResizeControl: (_c, ctx) => (ctx.control === 'n' ? { update: 5 } : undefined) as never });
    const diagnostics: string[] = []; canvas.lifecycle.subscribe(event => { if (event.type === 'error') diagnostics.push(`${event.diagnostic.code}:${event.diagnostic.elementId}`); });
    try { canvas.graphState.addNodes([node()]); expect(diagnostics).toEqual(['RESIZE_CONTROL_RENDERER_FAILED:a']); expect(host.querySelector('[data-node-id=a]')).not.toBeNull(); }
    finally { canvas.destroy(); host.remove(); }
  });

  it('marks a control failed when update throws: disposed, emptied, reported, no more calls', () => {
    const r = recorder({ update: c => { if (c.control === 'e') throw new Error('e update'); } }); const m = mount({ renderResizeControl: r.render });
    try {
      m.canvas.graphState.updateNode('a', { width: 150 });
      expect(m.failures.map(f => `${f.type}:${f.phase}:${f.failed}`)).toEqual(['e:update:true']);
      expect(r.disposed).toEqual(['a:e']); expect(m.host.querySelector('[data-resize-slot=e]')!.childElementCount).toBe(0);
      m.canvas.graphState.updateNode('a', { width: 170 });
      expect(r.updates.filter(c => c.control === 'e').length).toBe(1); expect(r.updates.length).toBe(23);
    } finally { m.done(); }
    expect(r.disposed.filter(k => k === 'a:e').length).toBe(1);
  });

  it.each(['remove', 'resizable-false', 'destroy'] as const)('keeps bookkeeping when dispose throws (%s)', path => {
    const r = recorder({ dispose: c => { if (c.control === 'nw') throw new Error('nw dispose'); } }); const m = mount({ renderResizeControl: r.render });
    let destroyed = false;
    try {
      if (path === 'remove') { expect(() => m.canvas.graphState.removeNodes(['a'])).not.toThrow(); expect(m.host.querySelector('[data-node-id=a]')).toBeNull(); expect(m.canvas.graphState.getNode('a')).toBeUndefined(); }
      if (path === 'resizable-false') { expect(() => m.canvas.graphState.updateNode('a', { resizable: false })).not.toThrow(); expect(m.host.querySelector('[data-resize-controls]')).toBeNull(); }
      if (path === 'destroy') { expect(() => m.canvas.destroy()).not.toThrow(); destroyed = true; }
      expect(r.disposed.length).toBe(12); expect(m.host.querySelectorAll('[data-resize-slot] i').length).toBe(0);
      expect(m.failures.map(f => `${f.type}:${f.phase}`)).toEqual(['nw:dispose']);
    } finally { if (!destroyed) m.canvas.destroy(); m.host.remove(); }
  });

  it('remounts for a different node id on setGraph and keeps the controls for the same id', () => {
    const r = recorder(); const m = mount({ renderResizeControl: r.render });
    try {
      m.canvas.setGraph({ nodes: [node({ width: 120 })], edges: [] });
      expect(r.mounts.length).toBe(12); expect(r.disposed).toEqual([]); expect(r.updates.length).toBe(12);
      m.canvas.setGraph({ nodes: [node({ id: 'z', label: 'Z' })], edges: [] });
      expect(r.disposed.length).toBe(12); expect(r.mounts.slice(12).every(c => c.nodeId === 'z')).toBe(true); expect(r.mounts.length).toBe(24);
    } finally { m.done(); }
    expect(r.disposed.length).toBe(24);
  });

  it('survives removeNodes called inside render and disposes every mounted instance', () => {
    let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
    const r = recorder({ mount: c => { if (c.control === 'ne' && canvas) canvas.graphState.removeNodes(['a']); } });
    const host = document.createElement('div'); document.body.append(host);
    canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { renderResizeControl: r.render });
    try {
      expect(() => canvas!.graphState.addNodes([node()])).not.toThrow();
      expect(canvas.graphState.getNode('a')).toBeUndefined(); expect(host.querySelector('[data-node-id=a]')).toBeNull();
      expect(r.disposed.length).toBe(r.mounts.length);
    } finally { canvas.destroy(); host.remove(); }
  });

  it('survives updateNode inside update, delivering the latest size to every control', () => {
    let nested = false; let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
    const r = recorder({ update: c => { if (c.control === 'n' && c.width === 150 && !nested) { nested = true; canvas!.graphState.updateNode('a', { width: 175 }); } } });
    const m = mount({ renderResizeControl: r.render }); canvas = m.canvas;
    try {
      expect(() => m.canvas.graphState.updateNode('a', { width: 150 })).not.toThrow();
      for (const control of ALL) expect(r.updates.filter(c => c.control === control).at(-1)!.width).toBe(175);
    } finally { m.done(); }
  });

  it('survives removeNodes inside update', () => {
    let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
    const r = recorder({ update: () => canvas!.graphState.removeNodes(['a']) }); const m = mount({ renderResizeControl: r.render }); canvas = m.canvas;
    try {
      expect(() => m.canvas.graphState.updateNode('a', { width: 140 })).not.toThrow();
      // The canvas defers a re-entrant removal until the running sync ends, so that sync may finish its updates first.
      expect(m.canvas.graphState.getNode('a')).toBeUndefined(); expect(m.host.querySelector('[data-node-id=a]')).toBeNull(); expect(r.updates.length).toBeLessThanOrEqual(12); expect(r.disposed.length).toBe(12); expect(m.failures).toEqual([]);
    } finally { m.done(); }
  });

  it('marks controls with mounted content through data-resize-content and drops it on mount or update failure', () => {
    const r = recorder({ mount: c => { if (c.control === 'n') throw new Error('n'); }, update: c => { if (c.control === 'e') throw new Error('e'); } });
    const m = mount({ renderResizeControl: r.render });
    try {
      const has = (control: string) => m.host.querySelector(`[data-resize-handle=${control}]`)!.hasAttribute('data-resize-content');
      expect([has('se'), has('n'), has('e')]).toEqual([true, false, true]);
      expect(m.host.querySelector('[data-resize-line=e]')!.hasAttribute('data-resize-content')).toBe(true);
      m.canvas.graphState.updateNode('a', { width: 150 }); expect(has('e')).toBe(false); expect(has('se')).toBe(true);
    } finally { m.done(); }
  });

  it('never throws from reporting: a throwing listener falls back to the lifecycle diagnostic', () => {
    const r = recorder({ mount: c => { if (c.control === 'w') throw new Error('w'); } });
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { renderResizeControl: r.render, onResizeControlError: () => { throw new Error('listener'); } });
    const diagnostics: string[] = []; canvas.lifecycle.subscribe(event => { if (event.type === 'error') diagnostics.push(event.diagnostic.code); });
    try { expect(() => canvas.graphState.addNodes([node()])).not.toThrow(); expect(diagnostics).toEqual(['RESIZE_CONTROL_RENDERER_FAILED']); }
    finally { canvas.destroy(); host.remove(); }
  });

  it('rejects a non-function renderer or error listener', () => {
    const host = document.createElement('div');
    expect(() => createWorkflowCanvas(host, { nodes: [], edges: [] }, { renderResizeControl: {} as never })).toThrow(new TypeError('Invalid resize control renderer.'));
    expect(() => createWorkflowCanvas(host, { nodes: [], edges: [] }, { renderResizeControl: () => {}, onResizeControlError: 'x' as never })).toThrow(new TypeError('Invalid resize control error listener.'));
  });

  it('keeps the existing behaviour without the new options', () => {
    const m = mount({}, [node()]);
    try { expect(m.host.querySelector('[data-resize-slot]')).toBeNull(); expect(m.host.querySelector<HTMLElement>('[data-resize-glyph]')!.style.display).toBe('block'); }
    finally { m.done(); }
  });
});

describe('resizeAppearance.positions', () => {
  it('styles only its own control, after the variant-wide values', () => {
    const m = mount({}, [node({ resizeAppearance: { handleClassName: 'all', positions: { se: { className: 'corner', style: { backgroundColor: 'red' } }, 'line-e': { className: 'edge' } } } })]);
    try {
      const se = m.host.querySelector<HTMLElement>('[data-resize-handle=se] [data-resize-decoration=handle]')!;
      expect(se.className).toBe('all corner'); expect(se.style.backgroundColor).toBe('red');
      expect(m.host.querySelector('[data-resize-handle=sw] [data-resize-decoration=handle]')!.className).toBe('all');
      expect(m.host.querySelector('[data-resize-visual-line=e]')!.className).toBe('edge'); expect(m.host.querySelector('[data-resize-visual-line=w]')!.className).toBe('');
    } finally { m.done(); }
  });

  it.each([
    ['null', null], ['an array', []], ['an unknown position', { middle: {} }], ['a null entry', { se: null }],
    ['a control character in a class', { se: { className: 'a\nb' } }], ['an invalid style', { se: { style: { color: {} } } }],
    ['a __proto__ key', JSON.parse('{"__proto__":{"className":"x"}}')],
  ])('rejects %s and applies nothing on updateNode', (_name, positions) => {
    const m = mount({}, [node({ resizeAppearance: { handleClassName: 'kept' } })]);
    try {
      expect(() => m.canvas.graphState.updateNode('a', { resizeAppearance: { handleClassName: 'next', positions } as never })).toThrow(TypeError);
      expect(m.canvas.graphState.getNode('a')!.resizeAppearance).toEqual({ handleClassName: 'kept' });
      expect(m.host.querySelector('[data-resize-handle=se] [data-resize-decoration=handle]')!.className).toBe('kept');
    } finally { m.done(); }
  });
});

it('exports the new public types from the package entry', () => {
  expectTypeOf<Api.WorkflowResizeControlRendererFactory>().toEqualTypeOf<(container: HTMLElement, context: Api.WorkflowResizeControlRenderContext) => Api.WorkflowResizeControlRenderInstance | void>();
  expectTypeOf<Api.WorkflowResizeControlRenderContext['control']>().toEqualTypeOf<Api.WorkflowResizeControlPosition>();
  expectTypeOf<Api.WorkflowResizeControlError['phase']>().toEqualTypeOf<'mount' | 'update' | 'dispose'>();
  expectTypeOf<Api.WorkflowCanvasOptions['renderResizeControl']>().toEqualTypeOf<Api.WorkflowResizeControlRendererFactory | undefined>();
  expectTypeOf<NonNullable<Api.WorkflowResizeAppearance['positions']>>().toEqualTypeOf<Partial<Record<Api.WorkflowResizeControlPosition, { className?: string; style?: Api.WorkflowCanvasNode['style'] }>>>();
});
