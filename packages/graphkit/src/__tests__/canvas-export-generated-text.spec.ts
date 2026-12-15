// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../canvas.js';
import * as snapshots from '../scene-snapshot.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
const rasterize = async () => new Blob(['png'], { type: 'image/png' });
it('passes the generated text resolver and the export cancellation signal to the scene capture', async () => {
  const capture = vi.spyOn(snapshots, 'captureWorkflowSceneWithScaleFactory').mockResolvedValue({ sceneSvgFactory: () => '<svg xmlns="http://www.w3.org/2000/svg"/>', extraBounds: [], fontFallback: null });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
  const controller = new AbortController(); const resolveGeneratedText = vi.fn(() => 'Item 2');
  const resolvePseudoBounds = vi.fn(() => ({ x: 0, y: 0, width: 10, height: 10 }));
  const resolveAncestorInkBounds = vi.fn(() => ({ x: 0, y: 0, width: 10, height: 10 }));
  await canvas.exportPng({ rasterize, signal: controller.signal, resolveGeneratedText, resolvePseudoBounds, resolveAncestorInkBounds });
  expect(capture).toHaveBeenCalledOnce(); expect(capture.mock.calls[0]![1].resolveGeneratedText).toBe(resolveGeneratedText);
  expect(capture.mock.calls[0]![1].resolvePseudoBounds).toBe(resolvePseudoBounds);
  expect(capture.mock.calls[0]![1].resolveAncestorInkBounds).toBe(resolveAncestorInkBounds);
  expect(capture.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal); expect(capture.mock.calls[0]![0].ownerDocument).toBe(document);
  canvas.destroy();
});
it('passes the resolver into an isolated culling stage and disposes the stage on a resolver failure', async () => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const failure = new Error('counter context unavailable'); const resolveGeneratedText = vi.fn(() => { throw failure; }); let disposed = false;
  const capture = vi.spyOn(snapshots, 'captureWorkflowSceneWithScaleFactory').mockImplementation(async (scene, options) => { expect(scene.ownerDocument).not.toBe(document); await options.resolveGeneratedText!(scene, { pseudo: '::before', content: 'counter(item)', signal: options.signal }); throw new Error('unreachable'); });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 0, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async ({ scene, detached }) => {
    const frame = document.createElement('iframe'); document.body.append(frame); const stageDoc = frame.contentDocument!; const copy = stageDoc.importNode(scene, true) as HTMLElement; stageDoc.body.append(copy);
    for (const proxy of copy.querySelectorAll<HTMLElement>('[data-workflow-culling-proxy]')) { const item = detached.find(node => node.id === proxy.dataset.workflowCullingProxy)!; proxy.replaceWith(stageDoc.importNode(item.element, true)); }
    return { scene: copy, dispose: () => { disposed = true; frame.remove(); } };
  } };
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); expect(host.querySelector('[data-workflow-culling-proxy="a"]')).not.toBeNull();
  await expect(canvas.exportPng({ rasterize, resolveGeneratedText })).rejects.toBe(failure); expect(capture).toHaveBeenCalledOnce(); expect(resolveGeneratedText).toHaveBeenCalledOnce(); expect(disposed).toBe(true); canvas.destroy();
});
it('propagates cancellation to a pending generated text capture and skips rasterization', async () => {
  let captureSignal: AbortSignal | undefined;
  vi.spyOn(snapshots, 'captureWorkflowSceneWithScaleFactory').mockImplementation((_scene, options) => new Promise((_resolve, reject) => { captureSignal = options.signal; captureSignal?.addEventListener('abort', () => reject(captureSignal?.reason), { once: true }); }));
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
  const controller = new AbortController(); const rasterizer = vi.fn(rasterize); const pending = canvas.exportPng({ rasterize: rasterizer, signal: controller.signal, resolveGeneratedText: () => new Promise(() => {}) });
  const cancelled = new Error('cancelled by host'); controller.abort(cancelled); await expect(pending).rejects.toBe(cancelled); expect(captureSignal?.aborted).toBe(true); expect(rasterizer).not.toHaveBeenCalled(); canvas.destroy();
});
it('aborts a pending host stage and disposes the stage if it resolves late', async () => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; }); vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; }); vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  let finish!: (stage: { scene: HTMLElement; dispose(): void }) => void; const dispose = vi.fn(); const stage = vi.fn(() => new Promise<{ scene: HTMLElement; dispose(): void }>(resolve => { finish = resolve; }));
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 0, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage };
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now()); expect(host.querySelector('[data-workflow-culling-proxy="a"]')).not.toBeNull();
  const controller = new AbortController(); const rasterizer = vi.fn(rasterize); const waiting = canvas.exportPng({ signal: controller.signal, rasterize: rasterizer }); expect(stage).toHaveBeenCalledOnce(); const reason = new Error('cancelled'); controller.abort(reason); await expect(waiting).rejects.toBe(reason);
  finish({ scene: document.createElement('div'), dispose }); await Promise.resolve(); expect(dispose).toHaveBeenCalledOnce(); expect(rasterizer).not.toHaveBeenCalled(); canvas.destroy();
});

it.each(['ignores abort', 'honors abort'] as const)('retains a failed export stage until its pending host callback %s', async mode => {
  const callbacks = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
  const failure = new Error('image failed'); let finish!: () => void; let callbackSignal: AbortSignal | undefined; let stageFrame: HTMLIFrameElement | undefined;
  const callback = (_element: Element, context: { signal?: AbortSignal }) => new Promise<string>((resolve, reject) => {
    callbackSignal = context.signal; finish = () => resolve('finished');
    if (mode === 'honors abort') context.signal?.addEventListener('abort', () => reject(context.signal?.reason), { once: true });
  });
  vi.spyOn(snapshots, 'captureWorkflowSceneWithScaleFactory').mockImplementation(async (scene, options) => {
    const pending = Promise.resolve(options.resolveGeneratedText!(scene, { pseudo: '::before', content: 'counter(x)', signal: options.signal }));
    options.onPendingWork!(pending); options.onResourceFailure!(failure); throw failure;
  });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 0, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage: async ({ scene, detached }) => {
    stageFrame = document.createElement('iframe'); document.body.append(stageFrame); const doc = stageFrame.contentDocument!; const copy = doc.importNode(scene, true) as HTMLElement; doc.body.append(copy);
    for (const proxy of copy.querySelectorAll<HTMLElement>('[data-workflow-culling-proxy]')) { const item = detached.find(node => node.id === proxy.dataset.workflowCullingProxy)!; proxy.replaceWith(doc.importNode(item.element, true)); }
    return { scene: copy, dispose: () => stageFrame!.remove() };
  } };
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { onlyRenderVisibleElements: true, culling: capability });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const frame = [...callbacks.values()]; callbacks.clear(); for (const callback of frame) callback(performance.now());
  await expect(canvas.exportPng({ rasterize, resolveGeneratedText: callback })).rejects.toBe(failure);
  expect(callbackSignal?.aborted).toBe(true); expect(callbackSignal?.reason).toBe(failure);
  if (mode === 'ignores abort') { expect(stageFrame?.isConnected).toBe(true); canvas.destroy(); expect(stageFrame?.isConnected).toBe(true); finish(); }
  await vi.waitFor(() => expect(stageFrame?.isConnected).toBe(false)); canvas.destroy();
});
