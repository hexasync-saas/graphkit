import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#canvas');
if (!host) throw new Error('Missing canvas host.');
const canvas = createWorkflowCanvas(host, {
  nodes: [
    { id: 'start', label: 'Start', position: { x: 20, y: 40 }, width: 140, height: 70 },
    { id: 'end', label: 'End', position: { x: 300, y: 40 }, width: 140, height: 70 },
  ],
  edges: [{ id: 'link', source: 'start', target: 'end' }],
});
canvas.setViewport({ x: 25, y: 15, zoom: 1 });
Object.assign(window, { themeTestCanvas: canvas });
window.addEventListener('pagehide', event => { if (!event.persisted) canvas.destroy(); });
