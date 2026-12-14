import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'high', label: 'High', position: { x: 60, y: 60 }, width: 180, height: 100, zIndex: 100 },
], edges: [] }, { zIndexMode: 'manual', jumps: false });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
const overlay = canvas.createOverlayRenderer({ passThrough: true });
overlay.mount('high', 'custom', container => {
  const button = document.createElement('button'); button.textContent = 'Edit'; button.style.pointerEvents = 'auto'; container.append(button);
  return { update() {}, dispose() {} };
}, undefined, { bounds: { x: 60, y: 60, width: 180, height: 100 }, zIndex: 105 });
Object.assign(window, { hostOverlayCanvas: canvas, hostOverlay: overlay });
