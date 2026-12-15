// F12: a control rendered inside a handle receives a plain click (no capture before the drag threshold), Vue Flow-style:
// the click then bubbles to the handle and starts click-connect unless the content stops it. A bare handle click-connects;
// a real drag still connects and its trailing click is suppressed.
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!;
const clicks: string[] = [];
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
for (const [type, stop] of [['button', false], ['button-stop', true]] as const) registry.register('handle', type, container => {
  const button = document.createElement('button'); button.type = 'button'; button.textContent = '+'; button.dataset.content = type; button.style.cssText = 'width:18px;height:18px;padding:0';
  button.addEventListener('click', event => { clicks.push(type); if (stop) event.stopPropagation(); }); container.append(button);
  return { update() {}, dispose() { button.remove(); } };
});
const node = (id: string, x: number, handles: unknown[]) => ({ id, label: id, position: { x, y: 60 }, width: 120, height: 60, handles });
const canvas = createWorkflowCanvas(host, { nodes: [
  node('a', 40, [{ id: 'out', kind: 'source', side: 'right', type: 'button' }]),
  node('s', 40, []), node('b', 360, [{ id: 'in', kind: 'target', side: 'left' }]),
  node('c', 40, [{ id: 'out', kind: 'source', side: 'right', type: 'button-stop' }]), node('d', 40, [{ id: 'out', kind: 'source', side: 'right' }]),
].map((n, i) => ({ ...n, position: { x: n.position.x, y: 10 + i * 70 } })), edges: [] }, { renderers: registry, jumps: false });
Object.assign(window, { fixture: {
  point(selector: string) { const r = host.querySelector<HTMLElement>(selector)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; },
  read() { const state = canvas.getConnectionState(); return { clicks: [...clicks], connecting: state ? `${state.input}:${state.start.nodeId}` : null, edges: canvas.graphState.getSnapshot().edges.map(e => `${e.source}>${e.target}`) }; },
  cancel() { host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); },
  reset() { clicks.length = 0; },
} });
document.querySelector('#result')!.textContent = 'ready';
