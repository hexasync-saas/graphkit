import { createWorkflowCanvas, createWorkflowLayoutController, createWorkflowLayeredLayout, createWorkflowTreeLayout } from '../src/index.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'g', label: 'Group', position: { x: 100, y: 100 }, group: { expanded: true }, style: { width: '500px', height: '200px' } },
  { id: 'a', label: 'Child', parentId: 'g', position: { x: 20, y: 20 }, width: 40, height: 30 },
], edges: [] }, { jumps: false });
const size = (node: { id: string; width?: number; height?: number }) => { const element = host.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`); return { width: element?.offsetWidth || node.width || 240, height: element?.offsetHeight || node.height || 48 }; };
const controller = createWorkflowLayoutController({ state: canvas.graphState, adapters: { tree: createWorkflowTreeLayout({ size }), layered: createWorkflowLayeredLayout({ size }) }, request: () => 'accept' });
Object.assign(window, { fixture: { async run() { const outcomes = []; for (const name of ['tree', 'layered']) outcomes.push(await controller.run(name, { direction: 'right' })); const before = canvas.graphState.getNode('g')!; const element = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const renderedBefore = element.getBoundingClientRect().width; element.style.width = '600px'; return { outcomes, width: before.width ?? null, height: before.height ?? null, renderedBefore, renderedAfter: element.getBoundingClientRect().width }; }, destroy() { controller.dispose(); canvas.destroy(); } } });
