// F4 (round 3): during a started connection, a singular host transform (scale(0)) must not reach observers as NaN.
// The connection observer's screenToFlow and the geometry observer's screenToPane are public converters; a direct
// refresh reports the error the canvas uses for screenToFlowPosition, and gesture, scroll and viewport paths stay quiet.
import { createWorkflowCanvas } from '../src/canvas.js';

const uncaught: string[] = [];
const describe = (run: () => unknown) => { const mark = uncaught.length; try { const value = JSON.parse(JSON.stringify(run() ?? null)); return { value, uncaught: uncaught.slice(mark) }; } catch (error) { return { error: `${(error as Error).name}: ${(error as Error).message}`, uncaught: uncaught.slice(mark) }; } };
async function run() {
  await document.fonts.ready;
  const host = document.querySelector<HTMLElement>('#host')!;
  window.addEventListener('error', event => { const message = String(event.message); if (!message.includes('setPointerCapture')) uncaught.push(message); });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] }, { id: 'b', label: 'B', position: { x: 200, y: 100 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] }], edges: [] }, { jumps: false });
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); await frame(); await frame();
    const handle = host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const box = handle.getBoundingClientRect(); const at = (type: string, x: number, y: number, target: Element) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: 1, clientX: x, clientY: y, pointerId: 7, isPrimary: true, pointerType: 'mouse' }));
    at('pointerdown', box.left + box.width / 2, box.top + box.height / 2, handle); at('pointermove', 120, 60, root); at('pointermove', 140, 70, root);
    const started = canvas.getConnectionState()?.started ?? false;
    const observer = canvas.createConnectionObserver(); const geometry = canvas.createConnectionGeometryObserver();
    const before = { flow: observer.get().to, pane: (geometry.get() as { to?: unknown }).to };
    host.style.transform = 'scale(0)';
    const position = describe(() => canvas.screenToFlowPosition({ x: 140, y: 70 }));
    const refresh = describe(() => { observer.refresh(); return observer.get().to; });
    const refreshGeometry = describe(() => { geometry.refresh(); return (geometry.get() as { to?: unknown }).to; });
    const gesture = describe(() => { at('pointermove', 160, 80, root); return { started: canvas.getConnectionState()?.started ?? false, to: observer.get().to }; });
    const scroll = describe(() => { document.dispatchEvent(new Event('scroll')); return { started: canvas.getConnectionState()?.started ?? false, to: observer.get().to }; });
    const viewport = describe(() => { canvas.setViewport({ x: 5, y: 0, zoom: 1 }); return { started: canvas.getConnectionState()?.started ?? false, to: observer.get().to }; });
    await frame(); await frame();
    host.style.transform = ''; at('pointercancel', 160, 80, root);
    observer.destroy(); geometry.destroy();
    return { started, before, position, refresh, refreshGeometry, gesture, scroll, viewport, uncaught };
  } finally { canvas.destroy(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
