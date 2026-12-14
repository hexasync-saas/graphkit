import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'g0', label: 'G0', position: { x: 100, y: 20 }, group: { expanded: true }, width: 500, height: 400 },
  { id: 'g1', label: 'G1', parentId: 'g0', position: { x: 10, y: 20 }, group: { expanded: true }, width: 400, height: 300 },
  { id: 'g2', label: 'G2', parentId: 'g1', position: { x: 10, y: 20 }, group: { expanded: true }, width: 300, height: 200 },
  { id: 'a', label: 'A', parentId: 'g2', position: { x: 30, y: 20 }, width: 20, height: 20, selected: true },
  { id: 'b', label: 'B', parentId: 'g2', position: { x: 80, y: 50 }, width: 20, height: 20, selected: true },
  { id: 'selected-group', label: 'Selected', position: { x: 300, y: 10 }, group: { expanded: true }, width: 200, height: 100, selected: true },
  { id: 'selected-child', label: 'Nested', parentId: 'selected-group', position: { x: 50, y: 20 }, width: 20, height: 20, selected: true },
], edges: [] }, { jumps: false });
let outcome: string | undefined; let trusted = false;
const button = document.querySelector<HTMLButtonElement>('#outside')!;
button.textContent = 'Align left'; Object.assign(button.style, { position: 'fixed', top: '0', right: '0', zIndex: '100000' });
button.addEventListener('click', event => { trusted = event.isTrusted; outcome = canvas.alignSelected('left'); });
Object.assign(window, { alignmentFixture: {
  point() { const r = button.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
  read() { const nodes = canvas.getSnapshot().nodes; return { outcome, trusted, positions: ['a', 'b', 'selected-group', 'selected-child'].map(id => ({ id, x: canvas.getNodeBounds(id)?.x, parentId: nodes.find(n => n.id === id)?.parentId ?? null, relativeX: nodes.find(n => n.id === id)?.position.x })) }; },
} });
