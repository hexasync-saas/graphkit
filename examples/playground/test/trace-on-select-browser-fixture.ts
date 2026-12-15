import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const options = { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [{ id: 'a', label: 'A', position: { x: 20, y: 20 }, width: 180, height: 80 }, { id: 'b', label: 'B', position: { x: 330, y: 20 }, width: 180, height: 80 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, options);
Object.assign(window, { traceSelectCanvas: canvas });
