import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const mode = new URLSearchParams(location.search).get('mode') ?? 'valid';
const events: { type: string; outcome?: string; native: string | null }[] = [];
const canvas = createWorkflowCanvas(host, {
  nodes: [
    { id: 'a', label: 'A', position: { x: 80, y: 100 }, width: 100, height: 60, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 380, y: 100 }, width: 100, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [],
}, { jumps: false, connection: { radius: 8, autoPan: false, touchBehavior: 'vue-flow', ...(['reentry', 'escape'].includes(mode) ? { dragThreshold: 0 } : {}) } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
let replaced = false; let hostTouchEnds = 0; let otherClicks = 0;
const other = document.createElement('button'); other.id = 'other-action'; other.textContent = 'Other action'; other.style.cssText = 'position:fixed;left:850px;top:20px'; document.body.append(other); other.addEventListener('click', () => { otherClicks++; });
if (mode === 'host-stop' || mode === 'host-stop-tap') host.addEventListener('touchend', event => { hostTouchEnds++; event.stopPropagation(); });
canvas.on('connection', event => {
  events.push({ type: event.type, ...(event.outcome ? { outcome: event.outcome } : {}), native: event.nativeEvent?.type ?? null });
  if (mode === 'reentry' && event.type === 'connectStart' && !replaced) {
    replaced = true;
    host.querySelector('.graphkit-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!.click();
  }
});
Object.assign(window, { fixture: {
  points() {
    const center = (selector: string) => { const r = host.querySelector(selector)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    return { a: center('[data-node-id="a"] [data-handle-kind="source"]'), b: center('[data-node-id="b"] [data-handle-kind="target"]') };
  },
  disableTarget() { canvas.graphState.updateNode('b', { handles: [{ id: 'in', kind: 'target', side: 'left', canEnd: false }] }); },
  moveTarget() { canvas.graphState.updateNode('b', { position: { x: 600, y: 100 } }); },
  read() { return { state: canvas.getConnectionState()?.input ?? null, events: [...events], edges: canvas.getSnapshot().edges.length, hostTouchEnds, otherClicks }; },
  destroy() { canvas.destroy(); },
} });
