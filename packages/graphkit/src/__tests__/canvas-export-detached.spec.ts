// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';

it('exports the rendered scene without updating host renderers, notifying routes or mutating live DOM', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let updates = 0;
  registry.register('edge', 'custom', container => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', 'M0 0L100 100'); container.append(path); return { update() { updates++; }, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'custom', label: 'Route' }] }, { renderers: registry, jumps: false });
  const scene = host.querySelector('[data-workflow-scene]')!; const mutations: MutationRecord[] = []; const observer = new MutationObserver(records => mutations.push(...records)); observer.observe(scene, { subtree: true, attributes: true, childList: true, characterData: true });
  const before = updates; const routes = vi.fn(); const unsubscribe = canvas.onRoutesChange(routes);
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
  expect(updates).toBe(before); expect(routes).not.toHaveBeenCalled(); expect([...mutations, ...observer.takeRecords()]).toHaveLength(0);
  expect(rasterize.mock.calls[0]![0]).toContain('data-renderer-edge="e"'); unsubscribe(); observer.disconnect(); canvas.destroy(); host.remove();
});

it('does not temporarily reveal hidden jumps or custom visuals in the live scene', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }, { id: 'c', label: 'C', position: { x: 1000, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c' }] });
  expect(host.querySelector<SVGElement>('[data-edge-id="ac"]')?.style.display).toBe('none');
  const mutations: MutationRecord[] = []; const observer = new MutationObserver(records => mutations.push(...records)); observer.observe(host, { subtree: true, attributes: true, childList: true, characterData: true });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
  expect([...mutations, ...observer.takeRecords()]).toHaveLength(0); expect(host.querySelector<SVGElement>('[data-edge-id="ac"]')?.style.display).toBe('none');
  const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml'); expect((exported.querySelector('[data-edge-id="ac"]') as SVGElement).style.display).not.toBe('none');
  observer.disconnect(); canvas.destroy(); host.remove();
});

it('waits for an already scheduled route without cancelling it or rendering an extra time', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let commands!: WorkflowCanvasRendererContext['commands']; let updates = 0;
  registry.register('node', 'custom', (_element, context) => { commands = context.commands; return { update() { updates++; }, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { renderers: registry, jumps: false });
  let sequence = 0; const frames = new Map<number, FrameRequestCallback>();
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  commands.requestMeasurement(); await Promise.resolve(); expect(frames.size).toBe(1);
  const pendingRoute = [...frames.keys()][0]!; const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const exporting = canvas.exportPng({ rasterize }); expect(rasterize).not.toHaveBeenCalled(); expect(cancel).not.toHaveBeenCalledWith(pendingRoute);
  const callbacks = [...frames.entries()]; frames.clear(); for (const [, callback] of callbacks) callback(16);
  const afterRoute = updates; await exporting; expect(updates).toBe(afterRoute); expect(rasterize).toHaveBeenCalledOnce();
  canvas.destroy(); host.remove(); request.mockRestore(); cancel.mockRestore();
});

it('aborts an export waiting for a pending route without cancelling the route', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let commands!: WorkflowCanvasRendererContext['commands'];
  registry.register('node', 'custom', (_element, context) => { commands = context.commands; return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  let sequence = 0; const frames = new Map<number, FrameRequestCallback>();
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  commands.requestMeasurement(); await Promise.resolve(); const route = [...frames.keys()][0]!; const controller = new AbortController();
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); const exporting = canvas.exportPng({ rasterize, signal: controller.signal });
  controller.abort(new Error('cancelled')); await expect(exporting).rejects.toThrow('cancelled'); expect(frames.has(route)).toBe(true); expect(rasterize).not.toHaveBeenCalled();
  canvas.destroy(); host.remove(); request.mockRestore(); cancel.mockRestore();
});

it('destroys a pending snapshot sandbox and rejects export when the canvas is destroyed', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('node', 'custom', container => { const img = document.createElement('img'); img.src = 'https://example.test/image.png'; container.append(img); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const exporting = canvas.exportPng({ rasterize, resolveImage: () => new Promise(() => {}) }); expect(document.querySelector('iframe')).not.toBeNull();
  canvas.destroy(); await expect(exporting).rejects.toThrow(/destroyed/); expect(document.querySelector('iframe')).toBeNull(); expect(rasterize).not.toHaveBeenCalled(); host.remove();
});

it('isolates concurrent sandboxes when one export aborts', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('node', 'custom', container => { const img = document.createElement('img'); img.src = 'https://example.test/image.png'; container.append(img); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  const firstController = new AbortController(); let finish!: (url: string) => void;
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const first = canvas.exportPng({ rasterize, signal: firstController.signal, resolveImage: () => new Promise(() => {}) });
  const second = canvas.exportPng({ rasterize, resolveImage: () => new Promise<string>(resolve => { finish = resolve; }) });
  expect(document.querySelectorAll('iframe')).toHaveLength(2); firstController.abort(new Error('cancelled')); await expect(first).rejects.toThrow('cancelled');
  expect(document.querySelectorAll('iframe')).toHaveLength(1); finish('data:image/png;base64,AAA='); await expect(second).resolves.toBeInstanceOf(Blob);
  expect(document.querySelectorAll('iframe')).toHaveLength(0); expect(rasterize).toHaveBeenCalledOnce(); canvas.destroy(); host.remove();
});

it('destroys one canvas during export without cancelling another canvas export', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('node', 'custom', container => { const img = document.createElement('img'); img.src = 'https://example.test/image.png'; container.append(img); return { update() {}, dispose() {} }; });
  const firstHost = document.createElement('div'); const secondHost = document.createElement('div'); document.body.append(firstHost, secondHost);
  const graph = { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }], edges: [] };
  const firstCanvas = createWorkflowCanvas(firstHost, graph, { renderers: registry }); const secondCanvas = createWorkflowCanvas(secondHost, graph, { renderers: registry });
  let finish!: (url: string) => void; const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  try {
    const first = firstCanvas.exportPng({ rasterize, resolveImage: () => new Promise(() => {}) });
    const second = secondCanvas.exportPng({ rasterize, resolveImage: () => new Promise<string>(resolve => { finish = resolve; }) });
    expect(document.querySelectorAll('iframe')).toHaveLength(2); firstCanvas.destroy();
    await expect(first).rejects.toThrow(/destroyed/); expect(document.querySelectorAll('iframe')).toHaveLength(1);
    finish('data:image/png;base64,AAA='); await expect(second).resolves.toBeInstanceOf(Blob);
    expect(rasterize).toHaveBeenCalledOnce(); expect(secondCanvas.getSnapshot().nodes[0]?.id).toBe('a');
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
  } finally { firstCanvas.destroy(); secondCanvas.destroy(); firstHost.remove(); secondHost.remove(); }
});

it('rejects instead of exporting stale routes when the pending route update fails', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let commands!: WorkflowCanvasRendererContext['commands'];
  registry.register('node', 'custom', (_element, context) => { commands = context.commands; return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  let sequence = 0; const frames = new Map<number, FrameRequestCallback>(); const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; }); const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  commands.requestMeasurement(); await Promise.resolve(); const unsubscribe = canvas.onRoutesChange(() => { throw new Error('route failed'); });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); const exporting = canvas.exportPng({ rasterize });
  const callbacks = [...frames.values()]; frames.clear(); expect(() => callbacks[0]!(16)).toThrow('route failed'); callbacks[1]?.(16); // Export waits on the route-frame end; it requests no frame of its own (decision 5).
  await expect(exporting).rejects.toThrow('route failed'); expect(rasterize).not.toHaveBeenCalled(); unsubscribe(); canvas.destroy(); host.remove(); request.mockRestore(); cancel.mockRestore();
});

it('aborts a host media resolver without changing the live renderer or leaving a sandbox', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('node', 'video', container => { container.append(document.createElement('video')); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', type: 'video', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  const controller = new AbortController(); const media = host.querySelector('video'); const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  const resolveMediaSnapshot = vi.fn(() => new Promise<string>(() => {}));
  const exporting = canvas.exportPng({ rasterize, signal: controller.signal, resolveMediaSnapshot }); controller.abort(new Error('cancelled'));
  await expect(exporting).rejects.toThrow('cancelled'); expect(resolveMediaSnapshot).toHaveBeenCalledOnce(); expect(host.querySelector('video')).toBe(media); expect(document.querySelector('iframe')).toBeNull(); expect(rasterize).not.toHaveBeenCalled(); canvas.destroy(); host.remove();
});
