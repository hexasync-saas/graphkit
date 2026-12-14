// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('holds routes until a previously unmeasured visible node has a nonzero measured size', () => {
  let ready = false;
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId ? (this.dataset.nodeId === 'b' && !ready ? 0 : 100) : 0; });
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId ? (this.dataset.nodeId === 'b' && !ready ? 0 : 50) : 0; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 400, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false, routing: { requireMeasured: true } });
  try {
    expect(canvas.getEdgeRoute('ab')).toBeUndefined();
    ready = true; canvas.updateNodeInternals('b');
    const measured = canvas.getEdgeRoute('ab')!.path;
    ready = false;
    const current = canvas.getSnapshot(); canvas.setGraph({ ...current, nodes: current.nodes.map(node => node.id === 'b' ? { ...node, position: { x: 700, y: 0 } } : node) });
    expect(canvas.getEdgeRoute('ab')!.path).toBe(measured);
    ready = true; canvas.updateNodeInternals('b'); expect(canvas.getEdgeRoute('ab')!.path).not.toBe(measured);
  } finally { canvas.destroy(); host.remove(); width.mockRestore(); height.mockRestore(); }
});

it('keeps an unrelated drawn route stable while dragging an obstacle and reroutes after release', () => {
  const callbacks: FrameRequestCallback[] = [];
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { callbacks.push(cb); return callbacks.length; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 },
    { id: 'b', label: 'B', position: { x: 0, y: 300 }, width: 100, height: 100 },
    { id: 'wall', label: 'Wall', position: { x: 1000, y: 150 }, width: 2100, height: 50, selected: true },
  ], edges: [{ id: 'main', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' }] }, { jumps: false });
  const event = (type: string, x: number) => { const value = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(value, 'pointerId', { value: 4 }); return value; };
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const before = canvas.getEdgeRoute('main')!; expect(before.clear).toBe(true);
    const wall = host.querySelector<HTMLElement>('[data-node-id="wall"]')!;
    wall.dispatchEvent(event('pointerdown', 1000)); wall.dispatchEvent(event('pointermove', -1000)); callbacks.splice(0).forEach(cb => cb(0));
    expect(canvas.getEdgeRoute('main')).toEqual(before);
    wall.dispatchEvent(event('pointerup', -1000)); expect(canvas.getEdgeRoute('main')!.clear).toBe(false);
  } finally { canvas.destroy(); host.remove(); raf.mockRestore(); }
});

it('retains legacy fallback routing when measurement holding is not enabled', () => {
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(0);
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(0);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 400, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false });
  try { expect(canvas.getEdgeRoute('ab')).toBeDefined(); } finally { canvas.destroy(); host.remove(); width.mockRestore(); height.mockRestore(); }
});

it('invalidates retained routes when a nonmoving node changes shape during drag', () => {
  const callbacks: FrameRequestCallback[] = []; const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { callbacks.push(cb); return callbacks.length; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 },
    { id: 'b', label: 'B', position: { x: 0, y: 300 }, width: 100, height: 100 },
    { id: 'wall', label: 'Wall', position: { x: 1000, y: 150 }, width: 2100, height: 50, selected: true },
  ], edges: [{ id: 'main', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' }] }, { jumps: false });
  const event = (type: string, x: number) => { const value = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(value, 'pointerId', { value: 4 }); return value; };
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const wall = host.querySelector<HTMLElement>('[data-node-id="wall"]')!;
    wall.dispatchEvent(event('pointerdown', 1000)); wall.dispatchEvent(event('pointermove', -1000)); callbacks.splice(0).forEach(cb => cb(0));
    expect(canvas.getEdgeRoute('main')!.clear).toBe(true);
    const snapshot = canvas.getSnapshot(); canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map(node => node.id === 'a' ? { ...node, shape: 'diamond' } : node) });
    expect(canvas.getEdgeRoute('main')!.clear).toBe(false);
    wall.dispatchEvent(event('pointercancel', -1000));
  } finally { canvas.destroy(); host.remove(); raf.mockRestore(); }
});
