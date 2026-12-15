// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, shiftKey: true });
  Object.defineProperty(event, 'pointerId', { value: 7 }); return event;
}
function setup(controlled = false, enabled = true) {
  const pending = new Map<number, FrameRequestCallback>(); let id = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { pending.set(++id, callback); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(handle => { pending.delete(handle); });
  const tick = () => { const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach(callback => callback(0)); };
  const host = document.createElement('div'); document.body.append(host);
  const proposals: { x: number; y: number; zoom: number }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'outside', label: 'Outside', position: { x: 205, y: 25 }, width: 10, height: 10 }], edges: [] }, {
    selectionAutoPan: { enabled }, navigation: { controlled, request: next => { proposals.push({ ...next }); return controlled ? 'defer' : 'accept'; } },
  });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 200 }, clientHeight: { value: 100 } });
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, toJSON: () => ({}) });
  canvas.setGesturePolicy({ selectionMode: 'partial' });
  return { canvas, root, proposals, tick };
}
function drag(root: HTMLElement) { root.dispatchEvent(pointer('pointerdown', 50, 10)); root.dispatchEvent(pointer('pointermove', 190, 50)); }

it('pans while selecting beyond the viewport, keeping the flow-space anchor and selecting newly exposed nodes', () => {
  const { canvas, root, tick } = setup(); drag(root); tick(); tick();
  expect(canvas.getViewport().x).toBeLessThan(-15);
  root.dispatchEvent(pointer('pointerup', 190, 50));
  expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['outside']); canvas.destroy();
});
it('does not pan when disabled and stops panning on cancellation', () => {
  const disabled = setup(false, false); drag(disabled.root); disabled.tick(); expect(disabled.canvas.getViewport().x).toBe(0); disabled.canvas.destroy();
  vi.restoreAllMocks();
  const active = setup(); drag(active.root); active.tick(); const x = active.canvas.getViewport().x;
  active.root.dispatchEvent(pointer('pointercancel', 190, 50)); active.tick(); expect(active.canvas.getViewport().x).toBe(x); active.canvas.destroy();
});
it('waits for a controlled host to apply a proposal before continuing', () => {
  const { canvas, root, proposals, tick } = setup(true); drag(root); tick();
  expect(proposals).toHaveLength(1); expect(canvas.getViewport().x).toBe(0);
  tick(); expect(proposals).toHaveLength(1);
  canvas.setViewport(proposals[0]!); tick(); expect(proposals).toHaveLength(2);
  root.dispatchEvent(pointer('pointercancel', 190, 50)); tick(); expect(proposals).toHaveLength(2); canvas.destroy();
});
