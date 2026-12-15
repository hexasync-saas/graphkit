import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, {
  nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 30, y: 50 }, width: 100, height: 50 }], edges: [],
}, { snapGrid: [10, 20], navigation: { controlled: true }, jumps: false });
canvas.setViewport({ x: 20, y: 30, zoom: 2 });
Object.assign(window, { snapPositionFixture: { canvas } });
