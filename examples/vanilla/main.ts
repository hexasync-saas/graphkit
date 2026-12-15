import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

// A small order-handling graph: one branch and a merge, so the canvas routes edges around nodes. No styling option is
// passed: the icon dock, the cards (icon tile, title and the kind line from `cardLook.kindLabel`), the blue edges and the
// label pills are graphkit's default look, beehexa.design, in the system's light or dark theme.
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [
    { id: 'receive', label: 'Receive order', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 120 } },
    { id: 'check', label: 'Check stock', cardLook: { kindLabel: 'Decision' }, position: { x: 280, y: 120 } },
    { id: 'reserve', label: 'Reserve items', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 0 } },
    { id: 'backorder', label: 'Create backorder', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 240 } },
    { id: 'notify', label: 'Notify customer', cardLook: { kindLabel: 'Message' }, position: { x: 840, y: 120 } },
  ],
  edges: [
    { id: 'receive-check', source: 'receive', target: 'check' },
    { id: 'check-reserve', source: 'check', target: 'reserve', label: 'in stock' },
    { id: 'check-backorder', source: 'check', target: 'backorder', label: 'missing' },
    { id: 'reserve-notify', source: 'reserve', target: 'notify' },
    { id: 'backorder-notify', source: 'backorder', target: 'notify' },
  ],
}, { jumps: false });

canvas.fitView();
Object.assign(window, { graphkitCanvas: canvas });
