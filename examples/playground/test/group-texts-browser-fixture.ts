import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const options = { controlled: { nodes: true }, texts: { group: { expand: (name: string) => `Mở ${name}` } } } as unknown as Parameters<typeof createWorkflowCanvas>[2];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [{ id: 'g', label: 'Orders', position: { x: 20, y: 20 }, width: 180, height: 80, group: { expanded: false } }], edges: [] }, options);
let requests = 0; canvas.on('groupToggle', () => { requests++; Object.assign(window, { groupRequests: requests }); });
Object.assign(window, { groupTextsCanvas: canvas, groupRequests: 0 });
