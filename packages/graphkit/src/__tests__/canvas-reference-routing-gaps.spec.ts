// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { routeEdges } from '../routing/index.js';

it('holds jump decisions during a pending layout until the host finishes it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ac', source: 'a', target: 'b' }] };
  const canvas = createWorkflowCanvas(host, graph, { jumpThreshold: 500 });
  try {
    expect(host.querySelector('[data-jump="ac"]')).not.toBeNull();
    const previousRoute = canvas.getEdgeRoute('ac')!.path;
    canvas.setViewerState({ layoutPending: true });
    canvas.setGraph({ ...graph, nodes: graph.nodes.map(n => n.id === 'b' ? { ...n, position: { x: 250, y: 0 } } : n) });
    expect(host.querySelector('[data-jump="ac"]')).not.toBeNull();
    expect(canvas.getEdgeRoute('ac')!.path).toBe(previousRoute);
    canvas.setViewerState({ layoutPending: false });
    expect(canvas.getEdgeRoute('ac')!.path).not.toBe(previousRoute);
    expect(host.querySelector('[data-jump="ac"]')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('holds blocked-route jump classification while an unrelated obstacle is dragged', () => {
  const callbacks: FrameRequestCallback[] = [];
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { callbacks.push(cb); return callbacks.length; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 },
    { id: 'b', label: 'B', position: { x: 0, y: 300 }, width: 100, height: 100 },
    { id: 'wall', label: 'Wall', position: { x: -1000, y: 150 }, width: 2100, height: 50, selected: true },
  ], edges: [
    { id: 'main', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' },
    { id: 'blocked', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' },
  ] }, { jumpThreshold: 1000 });
  const event = (type: string, x: number) => { const value = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }); Object.defineProperty(value, 'pointerId', { value: 4 }); return value; };
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const wall = host.querySelector<HTMLElement>('[data-node-id="wall"]')!;
    expect(host.querySelector('[data-jump="blocked"]')).not.toBeNull();
    wall.dispatchEvent(event('pointerdown', 0)); wall.dispatchEvent(event('pointermove', 3000));
    callbacks.splice(0).forEach(cb => cb(0));
    expect(host.querySelector('[data-jump="blocked"]')).not.toBeNull();
    wall.dispatchEvent(event('pointerup', 3000));
    expect(host.querySelector('[data-jump="blocked"]')).toBeNull();
  } finally { canvas.destroy(); host.remove(); raf.mockRestore(); }
});

it('routes an expanded shaped group using the rectangular frame geometry', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = [
    { id: 'g', label: 'G', position: { x: 0, y: 0 }, width: 100, height: 100, shape: 'diamond' as const, group: { expanded: true } },
    { id: 'child', label: 'Child', parentId: 'g', position: { x: 20, y: 20 }, width: 20, height: 20 },
    { id: 'b', label: 'B', position: { x: 400, y: -50 }, width: 100, height: 100 },
    { id: 'c', label: 'C', position: { x: 400, y: 100 }, width: 100, height: 100 },
  ];
  const edges = [{ id: 'gb', source: 'g', target: 'b' }, { id: 'gc', source: 'g', target: 'c' }];
  const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false });
  try {
    const expected = routeEdges(nodes.map(n => ({ id: n.id, x: n.position.x, y: n.position.y, w: n.width, h: n.height, ...('parentId' in n ? { parent: n.parentId } : {}) })), edges);
    expect(canvas.getEdgeRoute('gb')?.path).toBe(expected.get('gb')?.path);
    expect(canvas.getEdgeRoute('gc')?.path).toBe(expected.get('gc')?.path);
  } finally { canvas.destroy(); host.remove(); }
});
