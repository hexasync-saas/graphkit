// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
it.each([false, true])('keeps offscreen %s custom node suspended during hover without trace and restores it when tracing', custom => {
  const frames = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const flush = () => { const pending = [...frames.values()]; frames.clear(); for (const frame of pending) frame(performance.now()); };
  const resumed = vi.fn();
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  registry.register('node', 'custom', container => { container.textContent = 'Custom'; return { update() {}, dispose() {} }; });
  const culling: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async () => { throw new Error('unused'); }, customNode: () => ({ revision: () => 1, prepare: () => ({ proxy: document.createElement('div'), suspended() {}, resume: resumed, abort() {} }) }) };
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [ { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', ...(custom ? { type: 'custom' } : {}), position: { x: 1000, y: 0 }, width: 100, height: 50 }, { id: 'c', label: 'C', position: { x: 150, y: 0 }, width: 100, height: 50 }, { id: 'd', label: 'D', position: { x: 300, y: 0 }, width: 100, height: 50 } ], edges: [{ id: 'e', source: 'c', target: 'd' }] }, { onlyRenderVisibleElements: true, culling, renderers: registry });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); flush();
  const proxy = host.querySelector('[data-workflow-culling-proxy="b"]'); expect(proxy).not.toBeNull();
  const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const edge = host.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
  a.dispatchEvent(new Event('pointerenter')); expect(host.querySelector('[data-workflow-culling-proxy="b"]')).toBe(proxy); expect(edge.style.opacity).toBe('0.18');
  a.dispatchEvent(new Event('pointerleave')); expect(host.querySelector('[data-workflow-culling-proxy="b"]')).toBe(proxy); expect(edge.style.opacity).toBe(''); expect(resumed).not.toHaveBeenCalled();
  canvas.trace('a', { direction: 'both', depth: 1 }); expect(host.querySelector('[data-node-id="b"]')).not.toBeNull(); if (custom) expect(resumed).toHaveBeenCalledOnce();
  canvas.destroy();
});
