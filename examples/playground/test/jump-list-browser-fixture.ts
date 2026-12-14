import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 50, y: 30 }, width: 100, height: 50 },
  { id: 'b', label: 'B', position: { x: 300, y: 30 }, width: 100, height: 50 },
  { id: 'c', label: 'C', position: { x: 1500, y: 30 }, width: 100, height: 50 },
  { id: 'd', label: 'D', position: { x: 1800, y: 30 }, width: 100, height: 50 },
], edges: [...Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, source: 'a', target: 'c' })), ...Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, source: 'b', target: 'd' }))] }, { jumpThreshold: 100, jumpMaxChips: 0 });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { jumpListCanvas: canvas });
