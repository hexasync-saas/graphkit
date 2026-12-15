import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id:'n', label:'Node', position:{x:60,y:60}, width:200, height:120, selected:true, resizable:true, resizeControls: { handles: ['e'], lines: [] } }], edges:[] });
Object.assign(window, { fixture: {
 read() { const button=host.querySelector<HTMLElement>('[data-resize-handle=e]')!; const r=button.getBoundingClientRect(); return { handles:[...host.querySelectorAll<HTMLElement>('[data-resize-handle]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.resizeHandle), lines:[...host.querySelectorAll<HTMLElement>('[data-resize-line]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.resizeLine), point:{x:r.left+r.width/2,y:r.top+r.height/2}, width:canvas.getSnapshot().nodes[0]!.width }; },
 update(value: { handles?: ('e'|'w')[]; lines?: ('n'|'e'|'s'|'w')[] }) { canvas.graphState.updateNode('n', { resizeControls:value }); },
 destroy() {canvas.destroy();}
}});
document.querySelector('#result')!.textContent='ready';
