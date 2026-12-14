import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { controls: { placement: { horizontal: 'center', vertical: 'top' } } } });
const controls = host.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.parentElement!;
const pane = host.querySelector<HTMLElement>('.graphkit-canvas')!;
Object.assign(window, { fixture: {
  place(horizontal: 'left' | 'center' | 'right', vertical: 'top' | 'center' | 'bottom') { canvas.setComposition({ controls: { placement: { horizontal, vertical } } }); },
  bounds() { const c = controls.getBoundingClientRect(), p = pane.getBoundingClientRect(); return { left:c.left, right:c.right, top:c.top, bottom:c.bottom, paneLeft:p.left, paneRight:p.right, paneTop:p.top, paneBottom:p.bottom, translate:controls.style.translate }; },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
