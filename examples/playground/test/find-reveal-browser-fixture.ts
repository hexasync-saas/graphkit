import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, type WorkflowCanvas } from '@beehexa/graphkit';
const host = document.querySelector<HTMLElement>('#canvas')!;
let canvas!: WorkflowCanvas;
canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'Visible', position: { x: 0, y: 0 } },
  { id: 'b', label: 'Hidden target', position: { x: 350, y: 0 }, hidden: true },
], edges: [] }, { controlled: { nodes: true }, onChange(next) { canvas.setGraph(next); }, async findReveal(node) {
  const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => item.id === node.id ? { ...item, hidden: false } : item) }); return 'committed';
} });
let trusted = false; host.addEventListener('keydown', event => { if (event.isTrusted && event.key === 'Enter') trusted = true; }, true);
Object.assign(window, { findRevealProbe: { canvas, trusted: () => trusted } });
