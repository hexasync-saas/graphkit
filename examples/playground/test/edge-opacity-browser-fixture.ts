import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 240, y: 0 }, width: 120, height: 60 })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', label: 'Failure', labelShowBg: true, variant: 'failure', execution: 'failed' }] }, { jumps: false });
Object.assign(window, { edgeOpacityCanvas: canvas });
