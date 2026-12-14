import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const options = { controlled: { nodes: true }, legendKinds: [{ kind: 'input', label: 'Input', shape: 'diamond' }] } as unknown as Parameters<typeof createWorkflowCanvas>[2];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, options);
Object.assign(window, { legendKindsCanvas: canvas });
