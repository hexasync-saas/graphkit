// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../index.js';

// Decision 5: exportPng captures at the first route-frame end that leaves no route pending.
const graph = { nodes: [
  { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 400, height: 200, group: { expanded: true } },
  { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 60 } },
  { id: 'b', label: 'B', position: { x: 600, y: 0 } },
], edges: [{ id: 'e', source: 'a', target: 'b' }] };

let restore: (() => void)[] = [];
afterEach(() => { for (const undo of restore.splice(0)) undo(); });

const setup = () => {
  const frames = new Map<number, FrameRequestCallback>(); let sequence = 0;
  const host = document.createElement('div'); document.body.append(host);
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  const canvas = createWorkflowCanvas(host, structuredClone(graph));
  const flush = () => { const callbacks = [...frames.values()]; frames.clear(); for (const callback of callbacks) try { callback(16); } catch { /* route failures surface through export */ } };
  restore.push(() => { canvas.destroy(); host.remove(); request.mockRestore(); cancel.mockRestore(); });
  return { canvas, frames, flush };
};
const rasterize = () => vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
const state = (promise: Promise<unknown>) => { const s = { settled: false }; promise.then(() => { s.settled = true; }, () => { s.settled = true; }); return s; };

it('resolves at the first route frame during a continuous zoom (the browser fixture export-during-zoom covers the real repro)', async () => {
  const { canvas, flush } = setup(); flush();
  let zoom = 1; canvas.setViewport({ x: 0, y: 0, zoom });
  const exporting = canvas.exportPng({ rasterize: rasterize() });
  // The zoom keeps changing between frames, as in an animation; one route frame is enough.
  zoom *= 1.01; canvas.setViewport({ x: 0, y: 0, zoom }); flush();
  canvas.setViewport({ x: 0, y: 0, zoom: zoom * 1.01 });
  await expect(exporting).resolves.toBeInstanceOf(Blob);
});

it('does not schedule a second route frame from its own toggle resize', () => {
  const { canvas, frames, flush } = setup(); flush();
  canvas.setViewport({ x: 0, y: 0, zoom: 1.5 });
  expect(frames.size).toBe(1);
  flush();
  expect(frames.size).toBe(0);
});

it('stays pending under a host livelock and rejects with signal.reason on abort', async () => {
  const { canvas, flush } = setup(); flush();
  let zoom = 1; canvas.setViewport({ x: 0, y: 0, zoom: 1.2 }); const unsubscribe = canvas.onRoutesChange(() => { zoom += 0.01; canvas.setViewport({ x: 0, y: 0, zoom }); });
  const controller = new AbortController(); const raster = rasterize();
  const exporting = canvas.exportPng({ rasterize: raster, signal: controller.signal }); const s = state(exporting);
  flush(); await Promise.resolve(); flush(); await Promise.resolve();
  expect(s.settled).toBe(false);
  const reason = new Error('cancelled'); controller.abort(reason);
  await expect(exporting).rejects.toBe(reason); expect(raster).not.toHaveBeenCalled(); unsubscribe();
});

it('rejects with the destroyed error when destroyed while waiting for the route frame', async () => {
  const { canvas, flush } = setup(); flush();
  canvas.setViewport({ x: 0, y: 0, zoom: 1.3 });
  const exporting = canvas.exportPng({ rasterize: rasterize() });
  canvas.destroy();
  await expect(exporting).rejects.toThrow('Workflow canvas has been destroyed.');
});
