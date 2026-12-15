import '@beehexa/design-tokens/css';
import { bindWorkflowNodeRotation, createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import type { WorkflowCanvasNode } from '../../../packages/graphkit/src/index.js';

const host = document.querySelector<HTMLElement>('#canvas')!;
let dispose = () => {};
function setup(controlled: boolean) {
  dispose(); host.replaceChildren();
  const graph = { nodes: [{ id: 'a', label: 'Rotate', position: { x: 200, y: 150 }, width: 100, height: 100, data: { angle: 0 } }], edges: [] };
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: controlled } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const trusted: boolean[] = []; const recordPointer = (event: PointerEvent) => { trusted.push(event.isTrusted); };
  host.addEventListener('pointerdown', recordPointer, { once: true, capture: true });
  const events: string[] = []; const outcomes: string[] = []; const requests: number[] = [];
  const binding = bindWorkflowNodeRotation(canvas, {
    nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'),
    angle: node => (node.data as { angle: number }).angle,
    withAngle: (node: WorkflowCanvasNode, angle: number) => ({ ...node, data: { ...(node.data as object), angle } }),
    request: plan => { requests.push((plan.after.nodes[0]!.data as { angle: number }).angle); return controlled ? 'defer' : 'accept'; },
    onEvent: event => events.push(event.type), onOutcome: outcome => outcomes.push(outcome),
  });
  dispose = () => { host.removeEventListener('pointerdown', recordPointer, true); binding.destroy(); canvas.destroy(); };
  Object.assign(window, { rotationViewport: { canvas, events, outcomes, requests, trusted } });
}
Object.assign(window, { setupRotationViewport: setup }); setup(false);
