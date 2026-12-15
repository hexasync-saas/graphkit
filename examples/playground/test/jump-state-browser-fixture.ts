import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 },
  { id: 'b', label: 'B', position: { x: 0, y: 300 }, width: 100, height: 100 },
  { id: 'wall', label: 'Wall', position: { x: -1000, y: 150 }, width: 2100, height: 50, selected: true },
], edges: [
  { id: 'main', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' },
  { id: 'blocked', source: 'a', target: 'b', sourcePort: 'bottom', targetPort: 'top' },
] }, { jumpThreshold: 1000 });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
let trusted = false;
host.addEventListener('pointermove', event => { if (event.isTrusted) trusted = true; });
Object.assign(window, { jumpStateCanvas: canvas, jumpStateTrusted: () => trusted });
