import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.getElementById('host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 100, y: 130 }, width: 160, height: 80, selected: true }, { id: 'b', label: 'B', position: { x: 450, y: 160 }, width: 140, height: 70 }], edges: [] }, { jumps: false });
let disposed = 0;
const binding = canvas.bindNodeToolbar('a', (container, nodes) => { const button = document.createElement('button'); button.textContent = nodes[0]?.label ?? ''; container.append(button); return { update(next) { button.textContent = next[0]?.label ?? ''; }, dispose() { disposed++; } }; });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { fixture: { canvas, binding, get disposed() { return disposed; } } });
