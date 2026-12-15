import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#canvas');
if (!host) throw new Error('Missing canvas host.');
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'start', label: 'Start', position: { x: 20, y: 20 } }], edges: [] });
const events: unknown[] = []; const legacy: unknown[] = []; let reenter = false;
canvas.on('viewport', event => {
  const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!;
  events.push({ type: event.type, viewport: event.viewport, actual: canvas.getViewport(), transform: scene.style.transform });
  if (event.type === 'change' && reenter) { reenter = false; canvas.setViewportPolicy({ maxZoom: .25 }); }
});
canvas.on('viewportChange', view => legacy.push(view));
Object.assign(window, { viewportPolicyFixture: { canvas, events, legacy, reenter: () => { reenter = true; } } });
window.addEventListener('pagehide', event => { if (!event.persisted) canvas.destroy(); });
