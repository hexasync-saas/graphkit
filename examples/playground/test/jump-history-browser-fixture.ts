import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
let decision: 'accept' | 'reject' | 'defer' = 'reject';
let trusted = false;
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
  { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 50 },
], edges: [{ id: 'main', source: 'a', target: 'b' }, { id: 'jump', source: 'a', target: 'b' }] }, { jumpThreshold: 100, navigation: { minZoom: 0.1, maxZoom: 4, request: () => decision } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
host.addEventListener('pointerdown', event => { if (event.isTrusted && (event.target as Element).closest('[data-jump="jump"]')) trusted = true; }, true);
Object.assign(window, { jumpHistoryProbe: { canvas, setDecision: (value: typeof decision) => { decision = value; }, trusted: () => trusted } });
