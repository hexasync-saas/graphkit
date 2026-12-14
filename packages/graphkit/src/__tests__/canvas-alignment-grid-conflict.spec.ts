// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 7 }); return event;
}

it.each([false, true])('keeps grid position when alignment cannot survive selection rounding (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); let proposed: { nodes: { id: string; position: { x: number; y: number } }[] } | undefined;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'moving', label: 'Moving', selected: true, position: { x: 0, y: 0 }, width: 10, height: 10 },
    { id: 'peer', label: 'Peer', selected: true, position: { x: 30, y: 30 }, width: 10, height: 10 },
    { id: 'target', label: 'Target', position: { x: 11.2, y: 100 }, width: 10, height: 10 },
    { id: 'y-target', label: 'Y target', position: { x: 100, y: 4 }, width: 10, height: 10 },
  ], edges: [] }, { alignment: { tolerance: 5, snap: true }, snapGrid: [10, 10], multiDragSnapReference: 'selection', controlled: { nodes: controlled }, onChange: graph => { proposed = graph; } });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const moving = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
    moving.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0));
    expect(moving.style.left).toBe('10px'); expect(moving.style.top).toBe('-1px'); expect(host.querySelector('[data-alignment-guide=x]')).toBeNull(); expect(host.querySelector('[data-alignment-guide=y]')).not.toBeNull();
    root.dispatchEvent(pointer('pointerup', 10, 0));
    const graph = controlled ? proposed! : canvas.getSnapshot(); expect(graph.nodes.find(node => node.id === 'moving')?.position).toEqual({ x: 10, y: -1 }); expect(graph.nodes.find(node => node.id === 'peer')?.position).toEqual({ x: 40, y: 29 });
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the grid preview for a fractional guide approached from the opposite direction', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'moving', label: 'Moving', selected: true, position: { x: 0, y: 0 }, width: 10, height: 10, extent: [[-100, -100], [100, 100]] },
    { id: 'peer', label: 'Peer', selected: true, position: { x: 30, y: 30 }, width: 10, height: 10 },
    { id: 'target', label: 'Target', position: { x: -11.2, y: 100 }, width: 10, height: 10 },
  ], edges: [] }, { alignment: { tolerance: 5, snap: true }, snapGrid: [10, 10], multiDragSnapReference: 'selection' });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const moving = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
    moving.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', -10, 0));
    expect(moving.style.left).toBe('-10px'); expect(host.querySelector('[data-alignment-guide=x]')).toBeNull();
    root.dispatchEvent(pointer('pointerup', -10, 0)); expect(canvas.getSnapshot().nodes.find(node => node.id === 'moving')?.position.x).toBe(-10);
  } finally { canvas.destroy(); host.remove(); }
});
