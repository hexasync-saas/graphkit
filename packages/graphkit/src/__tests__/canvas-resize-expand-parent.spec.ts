// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

// The live resize preview enlarges the parent element; layout boxes must follow the inline size like a browser would.
function layoutFromStyle() {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.width) || 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.height) || 0; });
}

it.each([false, true])('expands the parent by the union of an expandParent child resized from se (controlled %s)', controlled => {
  layoutFromStyle(); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'p', label: 'Parent', position: { x: 0, y: 0 }, width: 200, height: 120, group: { expanded: true } },
    { id: 'c', label: 'Child', position: { x: 100, y: 60 }, width: 80, height: 40, parentId: 'p', expandParent: true, selected: true, resizable: true, resizeControls: { handles: ['se'], lines: [] } },
  ], edges: [] }, { jumps: false, controlled: { nodes: controlled } } as never);
  canvas.graphState.subscribeProposals(event => { if (!controlled || event.collection !== 'nodes') return; const graph = canvas.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(node => node.id === change.id)!, (change as { patch: object }).patch); canvas.graphState.sync({ nodes: [...graph.nodes], edges: [...graph.edges] }); });
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  try {
    const handle = host.querySelector<HTMLElement>('[data-resize-handle=se]')!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 50, 30)); root.dispatchEvent(pointer('pointermove', 100, 60));
    root.dispatchEvent(pointer('pointerup', 100, 60));
    const child = canvas.graphState.getNode('c')!; const parent = canvas.graphState.getNode('p')!;
    expect({ width: child.width, height: child.height }).toEqual({ width: 180, height: 100 });
    expect(parent.position).toEqual({ x: 0, y: 0 });
    expect({ width: parent.width, height: parent.height }).toEqual({ width: 280, height: 160 });
  } finally { canvas.destroy(); }
});
