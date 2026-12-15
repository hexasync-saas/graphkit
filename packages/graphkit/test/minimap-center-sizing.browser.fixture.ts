import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
host.style.width = '300px'; host.style.height = '180px';
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 0, y: 0 }, width: 80, height: 40 }], edges: [] }, { minimap: { autoHide: false, width: 200, height: 120 }, composition: { minimap: { placement: { horizontal: 'center', vertical: 'top' } } } });
const minimap = host.querySelector<HTMLElement>('.graphkit-minimap')!;
Object.assign(window, { fixture: {
  read() { const bounds = minimap.getBoundingClientRect(); return { width: bounds.width, height: bounds.height }; },
  place(horizontal: 'left' | 'center' | 'right', vertical: 'top' | 'center' | 'bottom') { canvas.setComposition({ minimap: { placement: { horizontal, vertical } } }); },
  resize(width: number, height: number) { host.style.width = `${width}px`; host.style.height = `${height}px`; canvas.setComposition({ minimap: { placement: { horizontal: 'center', vertical: 'top' } } }); },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
