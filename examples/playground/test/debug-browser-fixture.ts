import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, type WorkflowDebugEvent } from '@beehexa/graphkit';
const events: unknown[][] = [];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas-a')!, {
  nodes: [{ id: 'node', label: 'Node', position: { x: 30, y: 40 }, data: { secret: 'private-value' } }],
  edges: [{ id: 'missing', source: 'absent', target: 'node' }],
}, { debug: { enabled: true, sink: (...event: [WorkflowDebugEvent, unknown?]) => events.push(event) } });
Object.assign(window, { debugFixture: { canvas, events } });
