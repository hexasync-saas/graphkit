import { createWorkflowCanvas } from '../src/canvas.js';
Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
const host = document.querySelector<HTMLElement>('#host')!;
const nodes = (['stadium', 'diamond', 'ellipse'] as const).map((shape, i) => ({
  id: shape, shape, position: { x: 20 + i * 300, y: 20 },
  cardLook: { title: 'i'.repeat(100), icon: '◆' },
}));
const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false, controlled: { nodes: location.search.includes('controlled') } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { fixture: {
  read() { return nodes.map(({ id }) => { const node = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!; const path = node.querySelector<SVGPathElement>('[data-node-shape]')!; const bounds = path.getBBox(); return { id, height: node.offsetHeight, shapeHeight: bounds.height, d: path.getAttribute('d') }; }); },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
