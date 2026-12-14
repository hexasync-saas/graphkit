import { createWorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';
import '@beehexa/design-tokens/css';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 20, y: 70 }, width: 100, height: 60 },
  { id: 'b', label: 'B', position: { x: 350, y: 170 }, width: 100, height: 60 },
], edges: [
  { id: 'one', source: 'a', target: 'b' },
  { id: 'two', source: 'a', target: 'b', type: 'straight', label: 'Override', possible: false, selectable: true, reconnectable: true },
] }, { jumps: false, defaultEdgeOptions: { type: 'step', label: 'Default', possible: true, selectable: false, reconnectable: false }, defaultMarkerColor: 'rebeccapurple' });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { defaultEdgeFixture: { canvas } });
