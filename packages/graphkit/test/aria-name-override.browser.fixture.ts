import { createWorkflowCanvas } from '../src/canvas.js';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#host')!, {
  nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, ariaLabel: null, domAttributes: { 'aria-labelledby': 'external-name' } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }],
  edges: [{ id: 'e', source: 'a', target: 'b', ariaLabel: null, domAttributes: { 'aria-labelledby': 'external-name' } }],
}, { jumps: false });
Object.assign(window, { fixture: { canvas } });
document.querySelector('#result')!.textContent = 'ready';
