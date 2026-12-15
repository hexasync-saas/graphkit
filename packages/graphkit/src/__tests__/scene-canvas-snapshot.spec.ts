// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { captureWorkflowScene } from '../scene-snapshot.js';

const bounds = { x: 0, y: 0, width: 10, height: 10 };
const image = 'data:image/png;base64,QUJD';

it('reads every fallback before invoking an asynchronous canvas resolver', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<canvas width="10" height="10"></canvas><canvas width="10" height="10"></canvas>'; document.body.append(scene);
  const canvases = [...scene.querySelectorAll('canvas')]; const order: string[] = [];
  const read = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) { order.push(`read${canvases.indexOf(this)}`); return image; });
  try {
    const result = await captureWorkflowScene(scene, { bounds, resolveCanvasSnapshot: async element => { order.push(`resolve${canvases.indexOf(element)}`); await Promise.resolve(); return undefined; } });
    expect(order).toEqual(['read0', 'read1', 'resolve0', 'resolve1']); expect(result.sceneSvg.match(/data:image\/png/g)).toHaveLength(2);
  } finally { read.mockRestore(); scene.remove(); }
});

it('rejects invalid snapshots and mutations, and aborts a pending resolver', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<canvas width="10" height="10"></canvas>'; document.body.append(scene);
  const canvas = scene.querySelector('canvas')!; const read = vi.spyOn(canvas, 'toDataURL').mockReturnValue(image);
  try {
    await expect(captureWorkflowScene(scene, { bounds, resolveCanvasSnapshot: () => 'https://example.test/frame.png' })).rejects.toThrow(/image data URL/);
    await expect(captureWorkflowScene(scene, { bounds, resolveCanvasSnapshot: async element => { element.width = 20; return undefined; } })).rejects.toThrow(/source changed/);
    canvas.width = 10;
    let clone: HTMLElement | undefined;
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: value => { clone = value; }, resolveCanvasSnapshot: () => { clone!.querySelector('canvas')!.style.width = '1px'; return undefined; } })).rejects.toThrow(/clone changed/);
    const controller = new AbortController(); let started!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const capture = captureWorkflowScene(scene, { bounds, signal: controller.signal, resolveCanvasSnapshot: () => { started(); return new Promise<string>(() => {}); } });
    await waiting; controller.abort(new Error('stopped')); await expect(capture).rejects.toThrow('stopped');
  } finally { read.mockRestore(); scene.remove(); }
});
