import { createWorkflowCanvas } from '../src/canvas.js';
import { bindWorkflowEdgeToolbar } from '../src/edge-toolbar-binding.js';
const host = document.getElementById('host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 40, y: 80 } }, { id: 'b', label: 'B', position: { x: 400, y: 80 } }], edges: [] }, { jumps: false });
canvas.setViewport({ x: 0, y: 0, zoom: 1 }); let disposed = 0;
const binding = bindWorkflowEdgeToolbar(canvas, 'later', (container, edge) => { const button = document.createElement('button'); button.textContent = edge?.label ?? 'Missing'; container.append(button); return { update(next) { button.textContent = next?.label ?? 'Missing'; }, dispose() { disposed++; } }; }, { allowMissing: true, visible: true, anchor: { x: 260, y: 100 } });
Object.assign(window, { fixture: { canvas, binding, get disposed() { return disposed; } } });
