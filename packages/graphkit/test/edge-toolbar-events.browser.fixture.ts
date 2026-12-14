import { createWorkflowCanvas } from '../src/canvas.js';
import { bindWorkflowEdgeToolbar } from '../src/edge-toolbar-binding.js';
const host = document.querySelector<HTMLElement>('#host')!;
let canvas: ReturnType<typeof createWorkflowCanvas>; let binding: ReturnType<typeof bindWorkflowEdgeToolbar>; const events: string[] = []; let actions = 0; let trusted = false;
(window as unknown as { edgeToolbarEvents: unknown }).edgeToolbarEvents = {
  init() {
    canvas = createWorkflowCanvas(host, { nodes: [{ id: 'same', label: 'Same', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'same', source: 'same', target: 'b', selected: true }] }, { jumps: false });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.on('nodeClick', () => events.push('nodeClick')); canvas.on('nodeMouseMove', () => events.push('nodeMouseMove'));
    binding = bindWorkflowEdgeToolbar(canvas, 'same', container => { const button = document.createElement('button'); button.textContent = 'Edge action'; button.addEventListener('click', event => { actions++; trusted = event.isTrusted; }); container.append(button); return { update() {}, dispose() {} }; }, { visible: true, anchor: { x: 180, y: 130 } });
    const button = host.querySelector<HTMLButtonElement>('[data-workflow-control-key="edge-toolbar"] button')!; const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  },
  state() { return { events, actions, trusted }; },
  destroy() { binding.destroy(); canvas.destroy(); },
};
