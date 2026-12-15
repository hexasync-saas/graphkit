// F30: alignment under position-dependent host CSS with a nonzero node origin (L2018 shape),
// without culling. 'step' (origin [.5,0], model width 100) is dragged so its left edge is 262;
// host CSS widens it to 140px while its left is 26x, so its RENDERED right edge (402) is within
// tolerance of the target's right edge (400). Vue Flow measures DOM dimensions (getDimensions ->
// offsetWidth), so guides/snap must use the rendered box: snap -> left 260, right 400, guide x=400.
import { createWorkflowCanvas } from '../src/canvas.js';

async function run() {
  await document.fonts.ready;
  const query = new URLSearchParams(location.search);
  const snap = query.get('snap') !== 'false'; const controlled = query.has('controlled');
  const host = document.querySelector<HTMLElement>('#host')!;
  const style = document.createElement('style'); document.head.append(style);
  let proposal: { x: number } | undefined;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'step', label: 'Step', origin: [0.5, 0], position: { x: 150, y: 0 }, width: 100, height: 40 },
    { id: 'target', label: 'Target', position: { x: 300, y: 200 }, width: 100, height: 40 },
  ], edges: [] }, { jumps: false, alignment: { tolerance: 5, snap }, controlled: { nodes: controlled },
    onChange(next) { proposal = next.nodes.find(node => node.id === 'step')?.position; } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); canvas.setAutoPanPolicy({ node: { enabled: false } });
    style.textContent = '[data-node-id="step"] { width: 100px !important } [data-node-id="step"][style*="left: 26"] { width: 140px !important }';
    const node = host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const target = host.querySelector<HTMLElement>('[data-node-id="target"]')!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const start = node.getBoundingClientRect();
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: start.left + 10, clientY: start.top + 10 }));
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, button: 0, clientX: start.left + 172, clientY: start.top + 10 }));
    const rect = node.getBoundingClientRect(); const t = target.getBoundingClientRect();
    const guide = host.querySelector('[data-alignment-guide="x"]')?.getAttribute('x1') ?? null;
    const preview = { left: rect.left - t.left + 300, right: rect.right - t.left + 300, styleLeft: node.style.left, guide };
    root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: start.left + 172, clientY: start.top + 10 }));
    if (controlled && proposal) canvas.setGraph({ nodes: canvas.graphState.getNodes().map(n => n.id === 'step' ? { ...n, position: { x: proposal!.x, y: n.position.y } } : n), edges: [] });
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const after = node.isConnected ? node.getBoundingClientRect() : host.querySelector<HTMLElement>('[data-node-id="step"]')!.getBoundingClientRect();
    const t2 = host.querySelector<HTMLElement>('[data-node-id="target"]')!.getBoundingClientRect();
    return { snap, controlled, preview, proposal, committed: { left: after.left - t2.left + 300, right: after.right - t2.left + 300 } };
  } finally { canvas.destroy(); style.remove(); }
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
