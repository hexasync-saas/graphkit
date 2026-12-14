import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const custom = location.search.includes('custom');
const canvas = createWorkflowCanvas(host, { nodes: [{ id:'n', label:'Node', position:{x:30,y:30}, width:100, height:50 }], edges:[] }, {
  controlled: { nodes: location.search.includes('controlled') },
  minimap: { autoHide:false, ...(custom ? { nodeRenderer(group) { const rect = document.createElementNS('http://www.w3.org/2000/svg','rect'); rect.setAttribute('width','100'); rect.setAttribute('height','50'); group.append(rect); return { update() {}, dispose() {} }; } } : {}) },
});
const node=host.querySelector<HTMLElement>('[data-node-id=n]')!;
Object.assign(window, { fixture: {
  point() { const r=node.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; },
  dragging() { return host.querySelector('[data-minimap-node=n]')?.classList.contains('graphkit-minimap-dragging') ?? false; },
  cancel() { node.dispatchEvent(new PointerEvent('pointercancel', {bubbles:true,pointerId:1,pointerType:'mouse'})); },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent='ready';
