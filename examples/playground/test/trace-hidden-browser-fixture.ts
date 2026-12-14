import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, hidden: true },
  { id: 'b', label: 'B', position: { x: 300, y: 0 } },
], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ba', source: 'b', target: 'a' }] }, { jumps: false, controlled: { nodes: true } });
Object.assign(window, { traceHiddenCanvas: canvas });
