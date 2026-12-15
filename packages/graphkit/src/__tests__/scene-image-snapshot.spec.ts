// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { captureWorkflowScene, type WorkflowSceneCaptureOptions } from '../scene-snapshot.js';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';

const png = 'data:image/png;base64,iVBORw0KGgo=';
beforeEach(() => {
  vi.stubGlobal('Image', class { src = ''; naturalWidth = 1; naturalHeight = 1; async decode() {} });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
});
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

function image(src: string): HTMLImageElement {
  const element = document.createElement('img'); element.src = src;
  Object.defineProperties(element, { naturalWidth: { value: 1 }, naturalHeight: { value: 1 } });
  return element;
}

it('resolves each image independently, including data URLs, and falls back on undefined', async () => {
  const scene = document.createElement('div'); const first = image('https://example.test/shared.gif');
  const second = image('https://example.test/shared.gif'); const inline = image('data:image/gif;base64,R0lGODlh');
  scene.append(first, second, inline); document.body.append(scene);
  const resolveImageSnapshot = vi.fn(async (element: HTMLImageElement) => element === second ? undefined : png);
  const resolveImage = vi.fn(async () => png);
  const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage, resolveImageSnapshot } as WorkflowSceneCaptureOptions);
  expect(resolveImageSnapshot.mock.calls.map(([element]) => element)).toEqual([first, second, inline]);
  expect(resolveImage).toHaveBeenCalledOnce(); expect(result.sceneSvg).toContain(png);
  expect(first.src).toBe('https://example.test/shared.gif');
});

it('rejects a snapshot callback that changes the source image', async () => {
  const scene = document.createElement('div'); const source = image('https://example.test/a.gif'); scene.append(source); document.body.append(scene);
  await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImageSnapshot: async (element: HTMLImageElement) => { element.src = 'https://example.test/b.gif'; return png; } } as WorkflowSceneCaptureOptions)).rejects.toThrow(/image snapshot.*changed/i);
});

it('rejects an image snapshot with different intrinsic dimensions', async () => {
  vi.stubGlobal('Image', class { src = ''; naturalWidth = 2; naturalHeight = 1; async decode() {} });
  const scene = document.createElement('div'); scene.append(image('https://example.test/a.gif')); document.body.append(scene);
  await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImageSnapshot: async () => png } as WorkflowSceneCaptureOptions)).rejects.toThrow(/intrinsic dimensions/i);
});

it('leaves CSS-replaced images to the CSS resource resolver', async () => {
  const scene = document.createElement('div'); const source = image('https://example.test/a.gif');
  source.style.content = 'url("https://example.test/replacement.png")'; scene.append(source); document.body.append(scene);
  const resolveImageSnapshot = vi.fn(async () => png); const resolveImage = vi.fn(async () => png);
  await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImageSnapshot, resolveImage });
  expect(resolveImageSnapshot).not.toHaveBeenCalled(); expect(resolveImage).toHaveBeenCalledWith('https://example.test/replacement.png', undefined);
});

it('cancels a pending image snapshot and cleans up its measurement document', async () => {
  const scene = document.createElement('div'); scene.append(image('https://example.test/a.gif')); document.body.append(scene);
  const controller = new AbortController(); let ready!: () => void;
  const started = new Promise<void>(resolve => { ready = resolve; });
  const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, measureClone: { width: 20, height: 20, selectors: [] }, signal: controller.signal, resolveImageSnapshot: () => { ready(); return new Promise<string>(() => {}); } });
  await started; controller.abort(new Error('cancelled')); await expect(pending).rejects.toThrow('cancelled');
  expect(document.querySelector('iframe')).toBeNull();
});

it('closes a bitmap that completes after cancellation', async () => {
  const scene = document.createElement('div'); scene.append(image('https://example.test/a.gif')); document.body.append(scene);
  const controller = new AbortController(); let ready!: () => void; let finish!: (value: { width: number; height: number; close: () => void }) => void;
  const started = new Promise<void>(resolve => { ready = resolve; }); const close = vi.fn();
  vi.stubGlobal('createImageBitmap', () => { ready(); return new Promise(resolve => { finish = resolve; }); });
  const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, signal: controller.signal, resolveImageSnapshot: async () => png });
  await started; controller.abort(new Error('cancelled')); await expect(pending).rejects.toThrow('cancelled');
  finish({ width: 1, height: 1, close }); await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it('observes a source mutation even when the callback restores the attribute', async () => {
  const scene = document.createElement('div'); const source = image('https://example.test/a.gif'); scene.append(source); document.body.append(scene);
  await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImageSnapshot: async element => {
    element.src = 'https://example.test/b.gif'; element.src = 'https://example.test/a.gif'; return png;
  } })).rejects.toThrow(/image snapshot source changed/i);
});

it('rejects clone mutation while an image snapshot is pending', async () => {
  const scene = document.createElement('div'); scene.append(image('https://example.test/a.gif')); document.body.append(scene);
  let cloned: HTMLImageElement | undefined;
  await expect(captureWorkflowScene(scene, {
    bounds: { x: 0, y: 0, width: 20, height: 20 },
    prepareClone: clone => { cloned = clone.querySelector('img')!; },
    resolveImageSnapshot: async () => { cloned!.setAttribute('srcset', 'https://example.test/other.png 1x'); return png; },
  })).rejects.toThrow(/image snapshot clone changed/i);
});

it('calls the host for an image without a source and permits the fallback', async () => {
  const scene = document.createElement('div'); const source = document.createElement('img'); scene.append(source); document.body.append(scene);
  const resolveImageSnapshot = vi.fn(() => undefined);
  await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImageSnapshot });
  expect(resolveImageSnapshot).toHaveBeenCalledWith(source, { currentSrc: '', signal: undefined });
});

it('passes the snapshot hook through controlled canvas export without changing graph state', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let source!: HTMLImageElement;
  registry.register('node', 'custom', container => { source = image('https://example.test/a.gif'); container.append(source); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry, controlled: { nodes: true } });
  const before = canvas.getSnapshot(); const resolveImageSnapshot = vi.fn(async () => png);
  const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
  try {
    await canvas.exportPng({ resolveImageSnapshot, rasterize });
    expect(resolveImageSnapshot).toHaveBeenCalledWith(source, expect.objectContaining({ currentSrc: 'https://example.test/a.gif' }));
    expect(rasterize).toHaveBeenCalledOnce(); expect(canvas.getSnapshot()).toEqual(before);
  } finally { canvas.destroy(); host.remove(); }
});
