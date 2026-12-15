// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

const canvases: WorkflowCanvas[] = [];
afterEach(() => { for (const canvas of canvases.splice(0)) canvas.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(document, 'fonts'); document.body.replaceChildren(); });
function setup(culling = false) {
  vi.stubGlobal('ResizeObserver', undefined);
  const fonts = new EventTarget() as EventTarget & { ready: Promise<void> };
  fonts.ready = new Promise(() => {});
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  let callback: FrameRequestCallback | undefined;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => { callback = fn; return 19; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => { callback = undefined; });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 20 }], edges: [] }, { jumps: false, onlyRenderVisibleElements: culling, controlled: { nodes: true } });
  canvases.push(canvas);
  const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  return { canvas, element, fonts, cancel, flush() { const next = callback; callback = undefined; next?.(0); } };
}
it('remeasures changed nodes on font completion and keeps controlled state host-owned', () => {
  const f = setup(); const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  Object.defineProperty(f.element, 'offsetWidth', { configurable: true, value: 90 });
  f.fonts.dispatchEvent(new Event('loadingdone')); f.fonts.dispatchEvent(new Event('loadingdone')); f.flush();
  expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'dimensions', id: 'a', dimensions: { width: 90, height: 20 } }] }]);
  expect(f.canvas.graphState.getNode('a')?.width).toBe(40);
  Object.defineProperty(f.element, 'offsetWidth', { configurable: true, value: 100 });
  f.fonts.dispatchEvent(new Event('loadingerror')); f.flush();
  expect(proposals).toHaveLength(2);
});
it.each([false, true])('cancels queued font measurement and detaches listeners on destroy (culling=%s)', culling => {
  const f = setup(culling); const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  f.fonts.dispatchEvent(new Event('loadingdone'));
  f.canvas.destroy(); f.flush(); f.fonts.dispatchEvent(new Event('loadingdone')); f.flush();
  expect(f.cancel).toHaveBeenCalled(); expect(proposals).toEqual([]);
});

it('remeasures under culling fallback while the controlled host owns graph changes', () => {
  const f = setup(true); const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  Object.defineProperty(f.element, 'offsetWidth', { configurable: true, value: 90 });
  f.fonts.dispatchEvent(new Event('loadingdone')); f.flush();
  expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'dimensions', id: 'a', dimensions: { width: 90, height: 20 } }] }]);
  expect(f.canvas.graphState.getNode('a')?.width).toBe(40);
  expect(f.element.isConnected).toBe(true);
});
