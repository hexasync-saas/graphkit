import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!;
const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
const actions: string[] = [];
renderers.register('edge-label', 'action', container => {
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); rect.setAttribute('x','-60'); rect.setAttribute('y','-70'); rect.setAttribute('width','120'); rect.setAttribute('height','30'); rect.setAttribute('fill','red'); container.append(rect);
  const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
  foreign.setAttribute('x', '-60'); foreign.setAttribute('y', '-20'); foreign.setAttribute('width', '240'); foreign.setAttribute('height', '80');
  const button = document.createElement('button'); button.textContent = 'Action'; button.addEventListener('click', () => actions.push('action'));
  foreign.append(button);
  for (const mode of ['open', 'closed'] as const) {
    const owner = document.createElement('span'); owner.dataset.shadowMode = mode; if (mode === 'closed') owner.dataset.noDrag = '';
    const shadow = owner.attachShadow({ mode }); const nested = document.createElement('button'); nested.textContent = mode;
    nested.addEventListener('click', () => actions.push(mode)); shadow.append(nested); foreign.append(owner);
  }
  container.append(foreign); return { update() {}, dispose() {} };
});
const canvas = createWorkflowCanvas(host, {
  nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }],
  edges: [{ id: 'e', source: 'a', target: 'b', label: 'EDGE LABEL', labelShowBg: true, labelStyle: { fontSize: '50px', fill: 'red' } }],
}, { renderers, jumps: false });
const events: string[] = []; canvas.on('edgeClick', event => { if (event.target.kind === 'edge') events.push(event.target.edge.id); });
const point = (selector: string) => {
  const element = host.querySelector<Element>(selector)!; const rect = element.getBoundingClientRect();
  for (let y = Math.ceil(rect.top); y < rect.bottom; y += 2) for (let x = Math.ceil(rect.left); x < rect.right; x += 2) {
    if (document.elementFromPoint(x, y) === element) return { x, y };
  }
  throw new Error(`No clickable point for ${selector}`);
};
Object.assign(window, { fixture: { canvas, events, actions, point } });
document.querySelector('#result')!.textContent = 'ready';
