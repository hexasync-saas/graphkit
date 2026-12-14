import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#canvas');
if (!host) throw new Error('Missing canvas host.');
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'start', label: 'Start', position: { x: 20, y: 20 } }], edges: [] }, { keymap: { next: 'j' } });
Object.assign(window, { helpTestCanvas: canvas });
window.addEventListener('pagehide', event => { if (!event.persisted) canvas.destroy(); });
