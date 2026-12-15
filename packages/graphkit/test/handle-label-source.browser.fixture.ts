import { createWorkflowCanvas } from '../src/canvas.js';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#host')!, {
  nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [
    { id: null, kind: 'source', side: 'right' }, { id: 'input', kind: 'target', side: 'left' },
  ] }], edges: [],
}, { accessibility: { ariaLabelConfig: { 'handle.ariaLabel': 'Điểm kết nối' } } });
Object.assign(window, { fixture: { canvas } });
document.querySelector('#result')!.textContent = 'ready';
