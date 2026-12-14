import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.getElementById('host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 200 } }, { id: 'b', label: 'B', position: { x: 420, y: 200 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const overlay = canvas.createOverlayRenderer<{ text: string }>({ passThrough: true }); let disposed = 0; let clicks = 0;
overlay.mount('host-label', 'label', (container, context) => { const button = document.createElement('button'); button.textContent = context.text; Object.assign(button.style, { pointerEvents: 'auto', width: '80px', height: '30px', background: 'rgb(240, 0, 220)', border: '0' }); button.addEventListener('click', () => { clicks++; }); container.append(button); return { update(next) { button.textContent = next.text; }, dispose() { disposed++; } }; }, { text: 'HTML label' }, { bounds: { x: 250, y: 80, width: 180, height: 80 }, zIndex: 3 });
Object.assign(window, { fixture: { canvas, overlay, get disposed() { return disposed; }, get clicks() { return clicks; } } });
