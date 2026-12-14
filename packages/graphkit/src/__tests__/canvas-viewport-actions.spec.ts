// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function setup(controlled = false, decision: 'accept' | 'defer' | 'reject' = 'accept') {
  const host = document.createElement('div'); document.body.append(host);
  const proposals: { x: number; y: number; zoom: number }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { controlled, request: next => { proposals.push({ ...next }); return decision; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { configurable: true, value: 800 }, clientHeight: { configurable: true, value: 600 } });
  return { canvas, root, proposals, dispose: () => { canvas.destroy(); host.remove(); } };
}

it('zooms about the pane center and centers at max zoom by default', async () => {
  const { canvas, dispose } = setup();
  expect(await canvas.zoomIn()).toBe('committed');
  expect(canvas.getViewport()).toEqual({ x: -80, y: -60, zoom: 1.2 });
  expect(await canvas.zoomOut()).toBe('committed');
  expect(canvas.getViewport().zoom).toBeCloseTo(1);
  expect(await canvas.setCenterAsync({ x: 100, y: 200 })).toBe('committed');
  expect(canvas.getViewport()).toEqual({ x: 200, y: -100, zoom: 2 });
  dispose();
});

it('supports partial viewport, panning and directional fit padding', async () => {
  const { canvas, dispose } = setup();
  expect(await canvas.setViewportAsync({ x: 10 })).toBe('committed');
  expect(await canvas.panByAsync({ x: 20, y: -10 })).toBe('committed');
  expect(canvas.getViewport()).toEqual({ x: 30, y: -10, zoom: 1 });
  expect(await canvas.fitBoundsAsync({ x: 0, y: 0, width: 1000, height: 400 }, { padding: { left: '100px', right: '100px' } })).toBe('committed');
  expect(canvas.getViewport()).toEqual({ x: 100, y: 180, zoom: 0.6 });
  dispose();
});

it.each(['defer', 'reject'] as const)('reports %s without claiming a controlled commit', async decision => {
  const { canvas, proposals, dispose } = setup(true, decision);
  expect(await canvas.setCenterAsync({ x: 100, y: 100 }, { zoom: 1 })).toBe(decision === 'defer' ? 'proposed' : 'cancelled');
  expect(proposals.at(-1)).toEqual({ x: 300, y: 200, zoom: 1 });
  expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  dispose();
});

it('does not navigate an unmeasured pane or a zero pan and rejects invalid geometry', async () => {
  const { canvas, root, dispose } = setup();
  expect(await canvas.panByAsync({ x: 0, y: 0 })).toBe('cancelled');
  expect(() => canvas.zoomToAsync(NaN)).toThrow(TypeError);
  expect(() => canvas.fitBoundsAsync({ x: 0, y: 0, width: -1, height: 2 })).toThrow();
  Object.defineProperty(root, 'clientWidth', { value: 0 });
  expect(await canvas.zoomIn()).toBe('cancelled');
  expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  dispose();
});
