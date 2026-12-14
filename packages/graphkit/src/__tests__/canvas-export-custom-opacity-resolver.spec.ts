// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

function fixture() {
  const host = document.createElement('div');
  document.body.append(host);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('edge', 'custom', () => ({ update() {}, dispose() {} }));
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 } },
      { id: 'b', label: 'B', position: { x: 300, y: 0 } },
      { id: 'c', label: 'C', position: { x: 0, y: 200 } },
      { id: 'd', label: 'D', position: { x: 300, y: 200 } },
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', type: 'custom', source: 'c', target: 'd' }],
  }, { renderers, jumps: false });
  return { host, canvas, dispose: () => { canvas.destroy(); host.remove(); } };
}

it('resolves trace-dimmed custom edge opacity for the detached export without altering the live scene', async () => {
  const f = fixture();
  try {
    f.canvas.trace('a', { direction: 'out', depth: 'all' });
    const live = f.host.querySelector<SVGElement>('[data-renderer-edge=e2]')!;
    let source = '';
    const resolveCustomEdgeOpacity = vi.fn((id: string, context: { signal: AbortSignal }) => {
      expect(id).toBe('e2');
      expect(context.signal.aborted).toBe(false);
      return 0.4;
    });
    await f.canvas.exportPng({ resolveCustomEdgeOpacity, rasterize: async svg => { source = svg; return new Blob(['png'], { type: 'image/png' }); } });
    const exported = new DOMParser().parseFromString(source, 'image/svg+xml').querySelector<SVGElement>('[data-renderer-edge=e2]')!;
    expect(exported.style.opacity).toBe('0.4');
    expect(live.style.opacity).toBe('0.2');
    expect(resolveCustomEdgeOpacity).toHaveBeenCalledOnce();
  } finally { f.dispose(); }
});

it('rejects invalid or failing host opacity values and does not rasterize', async () => {
  const f = fixture();
  try {
    f.canvas.trace('a', { direction: 'out', depth: 'all' });
    const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
    for (const value of [-0.1, 1.1, NaN, Infinity]) {
      await expect(f.canvas.exportPng({ resolveCustomEdgeOpacity: () => value, rasterize })).rejects.toThrow(/opacity/i);
    }
    const failure = new Error('host opacity failed');
    await expect(f.canvas.exportPng({ resolveCustomEdgeOpacity: () => { throw failure; }, rasterize })).rejects.toBe(failure);
    expect(rasterize).not.toHaveBeenCalled();
  } finally { f.dispose(); }
});

it('does not ask the host for non-dimmed custom edges', async () => {
  const f = fixture();
  try {
    const resolveCustomEdgeOpacity = vi.fn(() => 0.4);
    await f.canvas.exportPng({ resolveCustomEdgeOpacity, rasterize: async () => new Blob(['png'], { type: 'image/png' }) });
    expect(resolveCustomEdgeOpacity).not.toHaveBeenCalled();
  } finally { f.dispose(); }
});
