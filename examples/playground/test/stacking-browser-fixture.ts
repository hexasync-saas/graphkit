import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'low', label: 'Low', position: { x: 60, y: 60 }, width: 180, height: 90, zIndex: 1 },
  { id: 'high', label: 'High', position: { x: 90, y: 75 }, width: 180, height: 90, zIndex: 5 },
  { id: 'end', label: 'End', position: { x: 400, y: 90 }, width: 100, height: 70, zIndex: 1 },
], edges: [{ id: 'edge', source: 'high', target: 'end', zIndex: 3 }] }, { zIndexMode: 'manual', jumps: false });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { stackingCanvas: canvas });
