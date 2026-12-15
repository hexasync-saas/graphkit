import { createWorkflowCanvas } from '../src/canvas.js';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#host')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'disabled', kind: 'source', side: 'right', canStart: false, canEnd: false }] },
  { id: 'b', label: 'B', position: { x: 300, y: 0 }, handles: [{ id: 'start', kind: 'source', side: 'right', canStart: true, canEnd: false }] },
  { id: 'c', label: 'C', position: { x: 600, y: 0 }, connectable: true, handles: [{ id: 'end', kind: 'target', side: 'left', canStart: false, canEnd: true }] },
], edges: [] }, { jumps: false });
const events: string[] = []; canvas.on('connection', event => events.push(event.type));
Object.assign(window, { fixture: { canvas, events } });
document.querySelector('#result')!.textContent = 'ready';
