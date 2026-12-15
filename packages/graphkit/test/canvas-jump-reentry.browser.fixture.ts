import { createWorkflowCanvas } from '../src/canvas.js';

const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
  { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 },
  { id: 'c', label: 'C', position: { x: 900, y: 0 }, width: 100, height: 50 },
], edges: [] }, { navigation: { jumpAnimation: true }, jumps: false });
const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
const events: string[] = []; let nested = false; let firstSession: number | undefined; let secondSession: number | undefined;
canvas.on('viewport', event => {
  events.push(`${event.type}:${event.session}`);
  if (event.type === 'start' && !nested) { firstSession = event.session; nested = true; canvas.focusNode('c'); }
  else if (event.type === 'start') secondSession = event.session;
  const done = event.type === 'end' && event.session === secondSession;
  document.querySelector('#result')!.textContent = JSON.stringify({ events, viewport: canvas.getViewport(), nested, firstSession, secondSession, done });
  if (done) {
    canvas.destroy();
  }
});
canvas.focusNode('b');
