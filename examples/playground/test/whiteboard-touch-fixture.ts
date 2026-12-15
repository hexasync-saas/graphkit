import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, createWorkflowWhiteboardSession, bindWorkflowWhiteboardPointer } from '../../../packages/graphkit/src/index.js';

const host = document.querySelector<HTMLElement>('#canvas')!;
let dispose = () => {};
function setup(controlled: boolean) {
  dispose(); host.replaceChildren();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', position: { x: 300, y: 150 }, label: 'Test', width: 100, height: 80 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const commits: unknown[] = []; const events: string[] = []; const errors: unknown[] = []; let nodeDown = 0;
  root.querySelector('[data-node-id="n"]')!.addEventListener('pointerdown', () => nodeDown++);
  const session = createWorkflowWhiteboardSession({ onCommit: gesture => { commits.push(gesture); return 'committed'; } });
  session.setTool('freehand'); session.subscribe(event => events.push(event.type));
  const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => canvas.screenToFlowPosition(point), onError: error => errors.push(error) });
  dispose = () => { binding.destroy(); session.dispose(); canvas.destroy(); };
  Object.assign(window, { whiteboardTouchProbe: { canvas, session, events, commits, errors, nodeDown: () => nodeDown } });
}
Object.assign(window, { setupWhiteboardTouch: setup }); setup(false);
