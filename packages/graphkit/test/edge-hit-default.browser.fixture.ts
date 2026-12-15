import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!;
const renderers = createWorkflowRendererRegistry(() => {});
renderers.register('edge', 'line', (_element, context) => {
  const edge = context;
  const update = () => context.commands.setEdgeInteractionPath!(`M100 ${edge.id === 'one' ? 100 : 115} L300 ${edge.id === 'one' ? 100 : 115}`);
  update();
  return { update, dispose() {} };
});
const canvas = createWorkflowCanvas(host, {
  nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }],
  edges: [{ id: 'one', source: 'a', target: 'b', type: 'line', zIndex: 10 }, { id: 'two', source: 'a', target: 'b', type: 'line', zIndex: 0 }],
}, { renderers, jumps: false, elevateNodesOnSelect: false, elevateEdgesOnSelect: false });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
const events: string[] = [];
canvas.on('edgeClick', event => { if (event.target.kind === 'edge') events.push(event.target.edge.id); });
const point = (x: number, y: number) => {
  const hit = host.querySelector<SVGPathElement>('[data-edge-hit="one"]')!;
  const p = new DOMPoint(x, y).matrixTransform(hit.getScreenCTM()!);
  return { x: p.x, y: p.y, target: document.elementFromPoint(p.x, p.y)?.closest('[data-edge-hit]')?.getAttribute('data-edge-hit') ?? null };
};
Object.assign(window, { fixture: { canvas, events, point } });
document.querySelector('#result')!.textContent = 'ready';
