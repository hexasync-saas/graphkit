import { createWorkflowCanvas } from '../src/canvas.js';
if (!location.search.includes('observer')) Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
if (location.search.includes('no-typed')) Object.defineProperty(HTMLElement.prototype, 'computedStyleMap', { configurable: true, value: undefined });
const host = document.querySelector<HTMLElement>('#host')!;
const nodes = Array.from({length: 30}, (_,i) => ({ id: `shape-${i}`, shape: (i % 2 ? 'ellipse' : 'diamond') as 'ellipse' | 'diamond', position: { x: 20 + i * 300, y: 20 }, cardLook: { title: 'i'.repeat(i + 1), icon: '◆', subtitle: i % 3 === 0 ? 'Detail'.repeat(i + 1) : undefined }, style: { width: 'max-content', ...(location.search.includes('asymmetric') ? { padding: '0 80px 0 0' } : {}) } }));
const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false, controlled: { nodes: location.search.includes('controlled') } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { fixture: {
  read() { return nodes.map(({ id }) => { const node = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!; const path = node.querySelector<SVGPathElement>('[data-node-shape]')!; const bounds = path.getBBox(); return { id, width: node.offsetWidth, padding: parseFloat(node.querySelector<HTMLElement>('[data-workflow-node-card]')!.style.paddingLeft), height: node.offsetHeight, shapeHeight: bounds.height, d: path.getAttribute('d') }; }); },
  zoom(zoom:number) { canvas.setViewport({x:0,y:0,zoom}); },
  switchPadding() {
    for (const { id } of nodes) host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.style.padding = '0 0 0 80px';
    canvas.updateNodeInternals(nodes.map(node => node.id));
  },
  switchShape() {
    canvas.setGraph({ nodes: nodes.map(node => node.id === 'shape-0' ? { ...node, shape: 'rect' as const, style: { width: '180px' } } : node), edges: [] });
    const card = host.querySelector<HTMLElement>('[data-node-id="shape-0"] [data-workflow-node-card]')!;
    const overview = card.querySelector<HTMLElement>('[data-card-overview]')!;
    return { display: card.style.display, columns: card.style.gridTemplateColumns, overviewDisplay: overview.style.display, overviewGap: overview.style.gap };
  },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
